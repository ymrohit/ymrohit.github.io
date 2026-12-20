// Only this worker sees visitor questions. All assets are fetched at initialization.
import * as ort from "./vendor/onnxruntime/ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime/", self.location.href).href;
ort.env.wasm.numThreads = 1;
const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
const QUERY = 98, DOC = 80, WIDTH = 384;
const post = (type, fields) => self.postMessage({ type, ...fields });
const tensor = (data, shape) => new ort.Tensor("float32", data, shape);
const indices = (data, shape) => new ort.Tensor("int64", BigInt64Array.from(data, BigInt), shape);
let state, early;
const readers = import("./first-reader.js"+self.location.search).catch(()=>null);

async function asset(name,signal) {
  const response = await fetch(new URL("./v3/" + name, self.location.href), { cache:"no-cache",signal });
  if (!response.ok) throw Error(name + " missing");
  return response;
}

function wordpiece(vocab, value) {
  const ids = [];
  const text = value.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
  for (const token of text.match(/[a-z0-9]+|[^\sa-z0-9]/g) || []) {
    const pieces = [];
    let start = 0;
    while (start < token.length && token.length <= 100) {
      let end = token.length;
      let id;
      while (end > start) {
        id = vocab.get((start ? "##" : "") + token.slice(start, end));
        if (id !== undefined) break;
        end--;
      }
      if (id === undefined) break;
      pieces.push(id);
      start = end;
    }
    if (start === token.length) ids.push(...pieces);
    else ids.push(100);
  }
  return ids;
}

function pad(values, size) {
  if (values.length > size - 2) throw Error("Input exceeds encoder capacity");
  const row = new Int32Array(size);
  row.set([101, ...values, 102]);
  return row;
}

function decodeBlock(bytes, offset) {
  const bits = bytes[offset + 16] | bytes[offset + 17] << 8;
  const exp = bits >> 10;
  return exp ? (1024 + (bits & 1023)) * 2 ** (exp - 25) : bits * 2 ** -24;
}

async function encode(model, table, rows, width) {
  const result = new Float32Array(rows.length * width * WIDTH);
  for (let start = 0; start < rows.length; start += 8) {
    const batch = rows.slice(start, start + 8);
    const length = Math.max(...batch.map(row => row.indexOf(102) + 1));
    const mask = new Float32Array(batch.length * length);
    const words = new Float32Array(mask.length * WIDTH);
    for (let b = 0; b < batch.length; b++) {
      for (let t = 0; t < length; t++) {
        const id = batch[b][t];
        const token = b * length + t;
        mask[token] = Number(id !== 0);
        let out = token * WIDTH;
        for (let block = 0; block < WIDTH / 32; block++) {
          const base = (id * WIDTH / 32 + block) * 18;
          const scale = decodeBlock(table, base);
          for (let j = base; j < base + 16; j++) {
            words[out++] = ((table[j] & 15) - 8) * scale;
            words[out++] = ((table[j] >> 4) - 8) * scale;
          }
        }
      }
    }
    const { hidden } = await model.run({
      words: tensor(words, [batch.length, length, WIDTH]), mask: tensor(mask, [batch.length, length]),
    });
    for (let i = 0; i < batch.length; i++) {
      result.set(hidden.data.subarray(i * length * WIDTH, (i + 1) * length * WIDTH), (start + i) * width * WIDTH);
    }
    hidden.dispose();
  }
  return tensor(result, [rows.length, width, WIDTH]);
}

// Public text is static for most visits, while every question is encoded here.
// The optional snapshot contains no answer pointers, labels or visitor data.
async function digest(input) {
  if (!self.crypto?.subtle) return "";
  const hash = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
}

async function memoryKey(vocabulary, table, docs, catalog, models) {
  const inputs = [
    "pooled-v1", vocabulary, await digest(table), ...models,
    docs.map(({id,title,text,url})=>[id,title,text,url]),
    catalog.map(({key,text,url})=>[key,text,url]),
  ];
  return digest(new TextEncoder().encode(JSON.stringify(inputs)));
}

async function unpack(buffer, key) {
  if (!buffer || buffer.byteLength<128 || !key) return null;
  const head = new TextDecoder().decode(new Uint8Array(buffer,0,128));
  const payload = new Uint16Array(buffer,128);
  if (head.slice(0,64)!==key || await digest(payload)!==head.slice(64)) return null;
  // Half-precision lookup also works in browsers without Float16Array.
  const values = Float32Array.from({length:65536}, (_,bits)=>{
    const exponent = (bits >> 10) & 31;
    const fraction = bits & 1023;
    return (bits & 32768 ? -1 : 1) * (exponent ? (1024+fraction)*2**(exponent-25) : fraction*2**-24);
  });
  return Float32Array.from(payload, bits=>values[bits]);
}

// Chrome can evict large assets between two ordinary page navigations.
// Keep only fixed public binaries here. The build fingerprints their bytes.
// Keys never depend on a visitor, their questions or the pages they read.
function binaryLoader(fingerprints) {
  // Use the actual decoded binary lengths. Content-Length may be compressed.
  const total = Object.values(fingerprints || {}).reduce((sum,file)=>sum+file.bytes,0);
  let received = 0, last = 0;
  const advance = bytes => {
    received += bytes;
    if (!total) return;
    const percent = Math.min(100,Math.floor(received*100/total));
    if (percent <= last) return;
    last = percent;
    post("progress", percent===100 ?
      {stage:"loading", text:"Starting local AI"} :
      {stage:"loading", text:"Loading local AI", percent});
  };
  const download = async response => {
    if (!total || !response.body?.pipeThrough || typeof TransformStream==="undefined") {
      const bytes = await response.arrayBuffer();
      advance(bytes.byteLength);
      return bytes;
    }
    const stream = response.body.pipeThrough(new TransformStream({
      transform(chunk,controller) {
        advance(chunk.byteLength);
        controller.enqueue(chunk);
      },
    }));
    return new Response(stream).arrayBuffer();
  };
  const available = (async () => {
    try {
      if (fingerprints && self.crypto?.subtle) return await caches.open("ymrohit-public-models");
    } catch { /* No storage permission. The direct download still works. */ }
    return null;
  })();
  return async (path,signal) => {
    const url = new URL("./" + path, self.location.href);
    const expected = fingerprints?.[path]?.sha256;
    const cache = expected && await available;
    const read = async () => {
      if (cache) {
        try {
          const hit = await cache.match(url);
          if (hit) {
            const bytes = await hit.arrayBuffer();
            if (await digest(bytes) === expected) {
              advance(bytes.byteLength);
              return bytes;
            }
          }
        } catch { /* Missing or damaged entries are recoverable. */ }
      }
      const response = await fetch(url, {cache:"no-cache",signal});
      if (!response.ok) throw Error(path + " missing");
      const bytes = await download(response);
      // Validate network responses as well as cache hits. A tab may still
      // have an older build open when an updated file reaches the edge.
      if (expected && self.crypto?.subtle && await digest(bytes)!==expected)
        throw Error(path+" changed during loading");
      if (cache) {
        try {
          // Reuse the key, replacing the old version instead of accumulating copies.
          await cache.put(url,new Response(bytes));
        } catch { /* Storage may be full. Inference does not require it. */ }
      }
      return bytes;
    };
    // If two tabs open together, the second can reuse the first transfer.
    // A network error must still be reported to the interface for manual retry.
    if (cache) {
      let entered = false;
      try {
        if (navigator.locks) return await navigator.locks.request("ymrohit:" + path, {signal}, () => {
          entered = true;
          return read();
        });
      } catch (error) {
        if (entered || signal?.aborted) throw error;
      }
    }
    return read();
  };
}

// Deliver the verified public text independently of the model download.
// A slow connection must not prevent someone from following a chart link.
async function evidence(revision) {
  const bytes=await (await asset("evidence.json")).arrayBuffer();
  const docs=JSON.parse(new TextDecoder().decode(bytes));
  const current=!!revision && await digest(bytes).catch(()=>"")===revision;
  if (!docs.length || new Set(docs.map(d=>d.id)).size!==docs.length)
    throw Error("Inconsistent public records");
  // Never draw a number after the underlying statement has been replaced.
  for (const doc of docs) {
    if (!doc.text.startsWith(doc.excerpt)) delete doc.excerpt;
    if (!doc.visual?.values?.every(v=>doc.text.toLowerCase().includes(v.toLowerCase()))) {
      delete doc.visual;
      delete doc.facet;
    }
  }
  // A changed claim or URL also invalidates all of its edited readings.
  await Promise.all(docs.filter(d=>d.plain).map(async d=>{
    const {text,why,example,digest:expected}=d.plain;
    const input=JSON.stringify([d.id,d.title,d.text,d.url,text,why,example]);
    const actual=await digest(new TextEncoder().encode(input)).catch(()=>"");
    if (!actual || actual!==expected || ![text,why,example].every(s=>typeof s==="string" && s)) delete d.plain;
  }));
  const refs=new Map(docs.map(d=>[d.id,[d.id,d.title,d.text,d.url]]));
  await Promise.all(docs.filter(d=>d.visual?.figure).map(async d=>{
    const {figure,requires,signature}=d.visual;
    const input=JSON.stringify([figure,Array.isArray(requires) && requires.map(id=>refs.get(id))]);
    const actual=await digest(new TextEncoder().encode(input)).catch(()=>"");
    if (actual!==signature) delete d.visual.figure;
    delete d.visual.requires;
    delete d.visual.signature;
  }));
  for (const doc of docs) if (!doc.plain) delete doc.feature;
  post("evidence",{current,records:docs.map(({id,title,text,url,facet,visual,feature,plain,excerpt})=>({id,title,text,url,facet,visual,feature,plain,excerpt}))});
  return {docs,current};
}

// The optional conversation model is one lossless asset. Authenticate before
// decoding. Each block gets its own aligned buffer for typed-array views.
// If a browser cannot unpack it, the existing planner still answers.
async function loadReader(base, packed) {
  if (!packed || typeof DecompressionStream !== "function" ||
      await digest(packed) !== "5470325578867bd9cc3d9c2aa730ffe357e7615e918fff5a06603a72d7ac177b") return null;
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  const data = await new Response(stream).arrayBuffer();
  if (data.byteLength !== 1352806) return null;
  let offset = 0;
  function block(size) {
    const start=offset;
    offset+=size;
    return new Uint8Array(data.slice(start,offset));
  }
  const heads = {
    context:new Float32Array(block(171500).buffer),
    scope:makePointer(block(78840)),
    position:makePointer(block(78840)),
    focus:makeFocus(block(4112)),
    opening:makeOpening(block(14476)),
    reply:learnSelection(block(19796),5),
    repeat:learnSelection(block(19992),6),
    alignment:makeAlignment(block(134280)),
  };
  const session=await joinReader(base,data.slice(offset));
  return session ? {...heads,session} : null;
}

// Only the differences from the fixed encoder travel.
async function joinReader(base,patch) {
  if (!base || !patch || await digest(patch) !== "03bb1b8ca91177a383f7e1249258135d86d2086d522d4e6282c61197d6ba2b2d") return null;
  const size=new DataView(patch).getUint32(0,true);
  const header=JSON.parse(new TextDecoder().decode(new Uint8Array(patch,4,size)));
  if (header.base!==await digest(base) || header.size>18000000) return null;
  const out=new Uint8Array(header.size), original=new Uint8Array(base),delta=new Uint8Array(patch);
  let dst=0, src=4+size;
  for (const [p,j,n] of header.parts) {
    out.set(delta.subarray(src,src+p-dst),dst);
    out.set(original.subarray(j,j+n),p);
    src+=p-dst;
    dst=p+n;
  }
  out.set(delta.subarray(src),dst);
  if (await digest(out)!==header.target) return null;
  return ort.InferenceSession.create(out,{...options,graphOptimizationLevel:"basic"});
}
async function support(tokens,record) {
  const {detail,vocab,table}=state;
  const cut=tokens.length+2;
  const ids=[101,...tokens,102,...wordpiece(vocab,record.text),102];
  if (ids.length>256 || ids.length<=cut+1) return null;
  const N=ids.length,words=new Float32Array(N*WIDTH);
  for(let t=0;t<N;t++) {
    let k=t*WIDTH;
    for(let r=0;r<WIDTH/32;r++) {
      const offset=(ids[t]*WIDTH/32+r)*18;
      const scale=decodeBlock(table,offset);
      for (let j=offset;j<offset+16;j++) {
        words[k++]=((table[j]&15)-8)*scale;
        words[k++]=((table[j]>>4)-8)*scale;
      }
    }
  }
  const inputs={words:tensor(words,[1,N,WIDTH]),mask:tensor(new Float32Array(N).fill(1),[1,N]),
                segment:tensor(new Float32Array(N).fill(1,cut),[1,N])};
  let scores;
  try {
    ({scores}=await detail.session.run(inputs));
    const s=scores.data;
    if(s.length!==N*3 || !s.every(Number.isFinite)) return null;
    let gap=-Infinity, start=-1,end=-1;
    for(let i=cut;i<N-1;i++) for(let j=i;j<Math.min(N-1,i+28);j++) {
      const value=s[3*i+1]+s[3*j+2]-s[1]-s[2];
      if(value>gap) {gap=value;start=i-cut;end=j-cut;}
    }
    return {evidence:s[0],gap,start,end};
  } finally {
    scores?.dispose();
    Object.values(inputs).forEach(t=>t.dispose());
  }
}


async function load(catalog = [], fingerprints, revision) {
  post("progress", { stage: "loading", text: "Loading the local model" });
  const binary = binaryLoader(fingerprints);
  const extras=new AbortController();
  const {signal}=extras;
  const vocabulary = asset("vocab.txt").then(r=>r.text());
  const lexicon = vocabulary.then(text=>new Map(text.trimEnd().split(/\r?\n/).map((word,i)=>[word,i])));
  const records = evidence(revision);
  // Give the small reader the link first. Neither a missing file nor a
  // stalled optional download can hold up the complete reader indefinitely.
  const boot = Promise.all([records,lexicon,readers,binary("v3/first.bin",signal)]).then(
    ([{docs,current},vocab,lib,buffer])=>{
      if (signal.aborted || !lib || !current) return;
      early={docs,vocab,read:lib.firstReader(buffer,docs),confident:lib.confident};
      post("quick-ready",{});
    }
  ).catch(()=>{early=null;});
  let timer;
  await Promise.race([boot,new Promise(resolve=>{timer=setTimeout(resolve,3400);})]);
  clearTimeout(timer);
  const modes=Promise.all([readers,binary("v3/requests.bin",signal)])
    .then(([lib,buffer])=>lib?.responseMode(buffer)).catch(()=>null);
  const auxiliary = Promise.all([readers,binary("v3/letters.bin",signal),records])
    .then(([lib,buffer,{docs,current}])=>current && lib ? {
      score:lib.firstReader(buffer,docs),rescue:lib.rescue
    } : null).catch(()=>null);
  const spelling = Promise.all([import("./spelling.js"+self.location.search),asset("spelling.json",signal).then(r=>r.json()),lexicon])
    .then(([lib,counts,vocab])=>lib.spellingGuide(counts,vocab.keys())).catch(()=>null);
  const runtime = binary("vendor/onnxruntime/ort-wasm-simd-threaded.wasm").then(bytes => {
    ort.env.wasm.wasmBinary = new Uint8Array(bytes);
  });
  const network = async (name, fingerprint=false, abort)=>{
    const [bytes] = await Promise.all([binary("v3/" + name,abort),runtime]);
    const hash = fingerprint ? await digest(bytes) : "";
    return {session:await ort.InferenceSession.create(bytes, options),hash,raw:name==="encoder.onnx"?bytes:undefined};
  };
  const helpers=[
    network("related.onnx",true,signal), binary("v3/memory.bin",signal),
    network("positions.onnx",false,signal),modes,auxiliary,spelling,binary("v3/reader.bin",signal),
  ].map(p=>p.catch(()=>null));
  const [words, weights, {docs}, base, plan, language, grammar, conversation] = await Promise.all([
    vocabulary, binary("v3/words.bin"), records,
    network("encoder.onnx",true),network("planner.onnx"),network("writer.onnx"),
    asset("writer.json").then(r=>r.json()),network("dialogue.onnx"),
  ]);
  // Start the grace period only once all required data is available. A
  // stalled helper must not strand a queued question or a second tab's lock.
  const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1200);});
  const [projection,snapshot,pointer,chooseMode,assist,suggest,patch] =
    await Promise.all(helpers.map(task=>Promise.race([task,deadline])));
  clearTimeout(timer);
  extras.abort();
  ort.env.wasm.wasmBinary = undefined;
  const {session:encoder} = base, {session:planner} = plan;
  const {session:writer} = language, related=projection?.session;
  const additional=patch ? loadReader(base.raw,patch).catch(()=>null) : Promise.resolve(null);
  const vocab = await lexicon;
  const table = new Uint8Array(weights);
  if (table.length !== vocab.size * WIDTH / 32 * 18)
    throw Error("Inconsistent model assets");
  const key = await memoryKey(words, table, docs, catalog, [base.hash, projection?.hash || ""]).catch(()=>"");
  const cache = await unpack(snapshot,key).catch(()=>null);
  post("progress", {stage:"loading",text:cache ? "Reading public evidence" : "Encoding public evidence"});
  const {inputs, vectors:prepared} = await memory(docs, vocab, encoder, table, catalog, cache);
  const raw = new Float32Array(docs.length*WIDTH);
  docs.forEach((_,i)=>raw.set(pool(inputs.dh.data,inputs.d.data.subarray(i*DOC,(i+1)*DOC),i*DOC),i*WIDTH));
  const detail=await additional;
  state = {detail,vocab,table,docs,chooseMode,assist,suggest,encoder,planner,writer,grammar,inputs,related,key,
    dialogue:conversation.session,positions:pointer?.session,records:tensor(raw,[docs.length,WIDTH]),
    core:coreMemory(docs,inputs),turnVectors:new Map()};
  if (catalog.length) {
    try {
      const vectors = prepared || await buildIndex(catalog);
      self.postMessage({type:"index", vectors}, Object.values(vectors).map(v => v.buffer));
    } catch {
      post("index-error", {});
    }
  }
  post("ready", { records: docs.length,verifiedReader:!!detail });
}

// Mean-pool valid tokens, excluding the padded tail.
function pool(hidden, row, offset) {
  const v = new Float32Array(WIDTH);
  for (let token=0; token<row.length && row[token]; token++) {
    for (let i=0; i<WIDTH; i++) v[i] += hidden[(offset+token)*WIDTH + i];
  }
  const norm = Math.hypot(...v) || 1;
  return v.map(value => value / norm);
}

// Train one shared projection offline and reuse it for page elements, evidence
// and questions. Preserve some general language similarity for new content.
async function project(rows) {
  if (!state.related) return rows;
  const batch = new Float32Array(rows.length * WIDTH);
  rows.forEach((v,i)=>batch.set(v,i*WIDTH));
  const matrix = tensor(batch, [rows.length, WIDTH]);
  try {
    const { projected } = await state.related.run({vectors:matrix});
    try {
      return rows.map((raw,i)=>{
        const adapted = raw.map((x,j)=>.35*x+.65*projected.data[i*WIDTH+j]);
        const norm = Math.hypot(...adapted)||1;
        return adapted.map(x => x / norm);
      });
    } finally { projected.dispose(); }
  } finally { matrix.dispose(); }
}

async function buildIndex(catalog) {
  const {inputs, vocab, encoder, table, docs} = state;
  const index = {};
  for (let i=0; i<docs.length; i++) {
    index["record/"+docs[i].id] = pool(inputs.dh.data, inputs.d.data.subarray(i*DOC,(i+1)*DOC), i*DOC);
  }
  for (let i=0; i<catalog.length; i+=8) {
    const chunk = catalog.slice(i,i+8);
    const rows = chunk.map(({text,url,key}) => {
      const source = docs.find(d => d.url === url);
      const value = source && !key.startsWith("work/") ? source.title + ". " + source.text + ". " + text : text;
      return pad(wordpiece(vocab, value).slice(0,DOC-2),DOC);
    });
    const hidden = await encode(encoder,table,rows,DOC);
    chunk.forEach(({key},j) => { index[key] = pool(hidden.data,rows[j],j*DOC); });
    hidden.dispose();
  }
  const keys = Object.keys(index);
  const projected = await project(Object.values(index));
  return Object.fromEntries(keys.map((key,i)=>[key,projected[i]]));
}

async function memory(docs, vocab, encoder, table, catalog, cache) {
  const names = docs.map(d => wordpiece(vocab, d.title.replace(" · CV", "")));
  const rows = docs.map((d, i) => pad([...names[i], vocab.get("."), ...wordpiece(vocab, d.text)], DOC));
  const keys = [...docs.map(doc=>"record/"+doc.id), ...catalog.map(item=>item.key)];
  const lengths = rows.map(row=>(row.indexOf(102)+1)*WIDTH);
  let dh, vectors;
  if (cache && cache.length === lengths.reduce((a,b)=>a+b,0) + keys.length * WIDTH) {
    const hidden = new Float32Array(rows.length * DOC * WIDTH);
    let offset = 0;
    lengths.forEach((length,i)=>{
      hidden.set(cache.subarray(offset,offset+length),i*DOC*WIDTH);
      offset += length;
    });
    dh = tensor(hidden,[rows.length,DOC,WIDTH]);
    vectors = {};
    for (const key of keys) {
      vectors[key] = cache.slice(offset,offset+WIDTH);
      offset += WIDTH;
    }
  } else {
    dh = await encode(encoder, table, rows, DOC);
  }
  const n = indices(names.map(name => name.length), [docs.length]);
  const d = indices(rows.flatMap(row => [...row]), [docs.length, DOC]);
  return { inputs:{ d, dh, n }, vectors };
}

// The writer generates function words and pointers to immutable source spans.
// Coverage and number checks fail closed to the cited source if a frame is stale.
async function realize(doc, previous) {
  const { writer, grammar: { fields, vocab, width } } = state;
  const frame = doc.frame;
  const locked = () => ({ ...doc, sentence: doc.text, mode: "source" });
  if (!frame || !Object.values(frame).every(value => doc.text.includes(value))) return locked();
  const a = parseFloat(frame.before), b = parseFloat(frame.after);
  const diff = Number.isFinite(a+b) ? (b-a)/Math.max(Math.abs(a),Math.abs(b),1e-9) : 0;
  const same = Boolean(frame.who && previous?.frame?.who === frame.who);
  const context = tensor(Float32Array.from([...fields.map(f => Number(f in frame)), diff, Number(same)]), [1,fields.length+2]);
  let hidden = tensor(new Float32Array(width), [1,1,width]);
  const parts = [], used = new Set();
  let index = 0, ended = false;
  for (let i=0; i<26; i++) {
    const one = new Float32Array(vocab.length);
    one[index] = 1;
    const word = tensor(one,[1,1,one.length]);
    const { scores, state: next } = await writer.run({ context, word, hidden });
    index = scores.data.indexOf(Math.max(...scores.data));
    hidden.dispose();
    scores.dispose();
    word.dispose();
    hidden = next;
    const token = vocab[index];
    if (token === "<end>") { ended = true; break; }
    if (token?.startsWith("$")) {
      const key = token.slice(1);
      if (!frame[key] || used.has(key)) break;
      used.add(key);
      parts.push(frame[key]);
    } else {
      if (!token || token === "<start>" || (token === "He" && !same)) break;
      if (token === "He") used.add("who");
      parts.push(token);
    }
  }
  hidden.dispose();
  context.dispose();
  if (!ended || !Object.keys(frame).every(key => used.has(key))) return locked();
  if (frame.before && (!diff || !parts.includes(diff > 0 ? "rose" : "fell"))) return locked();
  if (frame.before && parts.indexOf(frame.before) > parts.indexOf(frame.after)) return locked();
  if (frame.delta && !parts.includes(diff > 0 ? "gain" : "reduction")) return locked();
  const sentence = parts.join(" ").replace(/ ([,.])/g, "$1");
  const excerpt = doc.excerpt && sentence.endsWith(doc.text.slice(doc.excerpt.length)) ?
    sentence.slice(0, sentence.length - (doc.text.length-doc.excerpt.length)) : undefined;
  return { ...doc, sentence, excerpt, mode: "generated" };
}

// The static set encoder was trained on the original records. The separate
// conversation model sees *all* records, including the extended study data.
// Gather by schema so a shuffled or edited file is still valid.
function coreMemory(docs,inputs) {
  const rows=docs.flatMap((d,i)=>d.extension ? [] : [i]);
  if (rows.length===docs.length) return {records:docs,inputs};
  const subset={};
  for (const [name,source] of Object.entries(inputs)) {
    const width=source.data.length/docs.length;
    const data=new source.data.constructor(width*rows.length);
    rows.forEach((i,j)=>data.set(source.data.subarray(i*width,(i+1)*width),j*width));
    subset[name]=new ort.Tensor(source.type,data,[rows.length,...source.dims.slice(1)]);
  }
  return {records:rows.map(i=>docs[i]),inputs:subset};
}

async function original(row,hidden,priorIds) {
  const {planner,core:{inputs,records}}=state;
  if (!records.length) return [];
  const prior=tensor(Float32Array.from(records,d=>priorIds.indexOf(d.id)+1),[1,records.length]);
  const q=indices(row,[1,row.length]);
  const sources=[];
  try {
    const {logits,steps}=await planner.run({...inputs,qh:hidden,q,prior});
    try {
      const slots=records.length+1;
      for (let i=0;i<logits.dims[1];i++) {
        const values=logits.data.subarray(i*slots,(i+1)*slots);
        if (!values.every(Number.isFinite)) throw Error("Non-finite planner output");
        const pointer=values.indexOf(Math.max(...values));
        if (pointer===records.length) break;
        const source=records[pointer];
        if (!source || sources.includes(source)) throw Error("Invalid evidence pointer");
        sources.push(source);
      }
      return sources;
    } finally {logits.dispose();steps.dispose();}
  } finally {q.dispose();prior.dispose();}
}

// Only compact question vectors survive between submitted turns, in worker RAM.
// Source positions come back from the visible UI after any personalised ordering.
const WINDOW=8;
async function listItem(wordStates,history,review) {
  const {positions,docs}=state;
  if (!positions) return null;
  let address;
  try {
    ({address}=await positions.run({wordStates,history}));
    const scores=address.data;
    if (scores.length!==docs.length || !scores.every(Number.isFinite))
      throw Error("Invalid list reference");
    const mass=Math.max(...scores);
    const target=docs[scores.indexOf(mass)];
    // A single item needs strong support. Accept a lower score only
    // when the second conversation ensemble independently chose it too.
    const agrees=review?.confidence>=2/3 && review.sources?.length===1 && review.sources[0]===target;
    return mass>=(agrees ? .8 : .995) ? target : null;
  } catch {
    // Keep the two existing ensembles usable if this optional reader fails.
    state.positions=null;
    return null;
  } finally {address?.dispose();}
}

async function discuss(vector,previous,wordStates) {
  const {docs,dialogue,records,turnVectors}=state;
  const count=docs.length;
  const turns=new Float32Array(WINDOW);
  const history=new Float32Array(WINDOW*3*count);
  const questions=new Float32Array(WINDOW*WIDTH);
  previous.slice(-WINDOW).reverse().forEach(({id,sources},i)=>{
    turns[i]=1;
    const past=turnVectors.get(id);
    if (past) questions.set(past,i*WIDTH);
    sources.slice(0,3).forEach((key,slot)=>{
      const index=docs.findIndex(doc=>doc.id===key);
      if (index>=0) history[(i*3+slot)*count+index]=1;
    });
  });
  const values={query:tensor(vector,[1,WIDTH]),questions:tensor(questions,[1,WINDOW,WIDTH]),
    history:tensor(history,[1,WINDOW,3,count]),turns:tensor(turns,[1,WINDOW])};
  try {
    const outputs=await dialogue.run({...values,records});
    try {
      const {ranking,choice,revision,proposal}=outputs;
      function read(scores,decision) {
        if (scores.length!==count || decision.length!==5 ||
            !scores.every(Number.isFinite) || !decision.every(Number.isFinite))
          throw Error("Invalid conversation output");
        const n=decision.indexOf(Math.max(...decision))-1;
        if (n<=0) return {sources:n===0 ? [] : null};
        const ordered=Array.from(docs,(_,i)=>i).sort((a,b)=>scores[b]-scores[a]);
        const sources=ordered.slice(0,n).map(i=>docs[i]);
        const gap=scores[ordered[n-1]]-scores[ordered[n]];
        const score=decision[n+1];
        const confidence=1/decision.reduce((sum,x)=>sum+Math.exp(x-score),0);
        return {sources,gap,confidence};
      }
      const first=read(ranking.data,choice.data);
      const second=revision && proposal && read(revision.data,proposal.data);
      const item=previous.some(t=>t.sources.length>1) ?
        await listItem(wordStates,values.history,second) : null;
      const recent=previous.at(-1);
      const observed=recent?.sources[0] || recent?.unverified;
      const pos=docs.findIndex(d=>d.id===observed);
      const place=scores=>!scores || pos<0?Infinity:1+scores.reduce((n,x)=>n+Number(x>scores[pos]),0);
      const rank=Math.max(place(ranking.data),place(revision?.data));
      return {first:first.sources,second,item,rank,stats:{left:place(ranking.data),right:place(revision?.data),gap:second?.gap,confidence:second?.confidence}};
    } finally {Object.values(outputs).forEach(t=>t.dispose());}
  } finally {Object.values(values).forEach(v=>v.dispose());}
}

// Only revise a choice when the second ensemble separates its entire set
// from the next record. Narrowing a comparison requires stronger evidence.
function reconsider(sources,review,contextual) {
  if (!review?.sources?.length) return sources;
  // Check set size as well as separation. A confidence below two to
  // one is too uncertain to add claims to an existing answer.
  if (sources.length && review.sources.length>sources.length && review.confidence<2/3) return sources;
  // Direct questions carry no conversational evidence. Ask for a
  // tenfold lead there, allowing context to break a closer decision.
  const margin=review.sources.length<sources.length ? 8 : contextual ? 2 : Math.log(10);
  return review.gap>=margin ? review.sources : sources;
}

// Validate the whole input on both paths. Never return an answer to a prefix.
function issue(question,tokens) {
  if (question.length>400 || tokens.length>QUERY-2) return "That’s too much for one question. Split it into shorter parts and try again.";
  if (!tokens.length || tokens.every(t=>t===100)) return "Try a question about Rohit’s work in words.";
}

// The token model may separate two self-contained questions. Only compose
// in input order when each has independent evidence. Descriptive phrases
// and conjunctions within a topic retain the whole-question prediction.
function separate(answer,auxiliary) {
  if (!answer?.clauses) return;
  const parts=answer.clauses.map(early.read);
  if (parts.some(p=>p.refusal>.95)) return {outside:true};
  const records=parts.map(p=>p.scores[0].record);
  if (records[0]===records[1]) return;
  if (!parts.some(p=>p.count===1 && early.confident(p))) return;
  if (!auxiliary && parts.some(p=>p.count!==1 || !early.confident(p))) return {defer:true};
  for (let i=0;i<parts.length;i++) {
    const p=parts[i];
    if (p.count===1 && early.confident(p)) continue;
    if (!auxiliary || !p.count || p.agreement<2 || p.refusal>.05 || p.probability<.65) return;
    const alt=auxiliary.score(answer.clauses[i]);
    if (p.count!==alt.count) return;
    if (p.count===1) {
      if (p.scores[0].score<.48 || !early.confident(alt) || alt.scores[0].record!==records[i]) return;
      continue;
    }
    // One specific request alongside an overview. Both readers must
    // independently include the selected example in their proposed sets.
    if (p.probability<.8 || alt.probability<.8 || alt.refusal>.05 || alt.agreement<2) return;
    const supported=new Map(p.scores.slice(0,p.count).map(({record,score})=>[record,score]));
    // If one record already covers both clauses, leave the choice to the
    // whole-question model. Otherwise an elaboration can add a false topic.
    if (supported.has(records[1-i]) && alt.scores.slice(0,alt.count).some(s=>s.record===records[1-i])) return;
    const best=alt.scores.slice(0,alt.count).filter(s=>supported.has(s.record))
      .map(s=>({record:s.record,mean:(s.score+supported.get(s.record))/2}))
      .sort((a,b)=>b.mean-a.mean)[0];
    if (!best || best.mean<.48) return;
    records[i]=best.record;
  }
  if (records[0]===records[1]) return;
  return {records};
}

// A short first turn or an unambiguous request to reread its evidence can
// finish before the ONNX runtime loads. All other dialogue waits.
function quick({id,question,history=[],priorIds=[]}) {
  const start=performance.now();
  const later={id,deferred:true};
  if (!early) return later;
  const inputIssue=issue(question,wordpiece(early.vocab,question));
  if (inputIssue) return {id,inputIssue,sources:[],answer:inputIssue};
  const answer=early.read(question);
  if (history.length || priorIds.length) {
    const {reference,length,missing}=answer;
    // Confident topic changes must never take the previous answer's
    // citations. A position, comparison or older reference needs history.
    if (!reference || reference.confidence<.95 || length>14 || missing ||
        answer.clauses || early.confident(answer)) return later;
    const ids=history.at(-1)?.sources ?? priorIds;
    if (ids.length<1 || ids.length>3 || new Set(ids).size!==ids.length) return later;
    const records=ids.map(key=>early.docs.find(row=>row.id===key));
    if (records.some(row=>!row?.plain)) return later;
    const {action}=reference;
    const key={plain:"text",why:"why",example:"example"}[action];
    const sources=records.map(row=>({...row,mode:key ? action : "source",
      sentence:key ? row.plain[key] : row.text,excerpt:undefined}));
    return {id,sources,answer:sources.map(d=>d.sentence).join(" "),primary:sources[0].id,
      action,early:true,passes:0,corpusSize:early.docs.length,latencyMs:Math.round(performance.now()-start)};
  }
  const split=separate(answer);
  if (split?.outside || split?.defer || (!split && !early.confident(answer))) return later;
  const selected=split?.records ?? answer.scores.slice(0,answer.count).map(s=>s.record);
  const define=selected.length===1 && answer.definition>.9 && !!selected[0].plain;
  const sources=selected.map(record=>({
    ...record, sentence:define ? record.plain.text : record.text,mode:define ? "plain":"source",
    excerpt:define ? undefined : record.excerpt,
  }));
  return {id,sources,answer:sources.map(d=>d.sentence).join(" "),primary:sources[0]?.id,
    action:define ? "define" : !sources.length ? answer.action : undefined,early:true,ordered:!!split,passes:0,
    corpusSize:early.docs.length,latencyMs:Math.round(performance.now()-start)};
}

// Early and directly opened evidence may have no MiniLM vector yet. Recover
// the visible, submitted turns on demand. A draft never enters this memory.
async function recover(previous) {
  const {turnVectors,vocab,encoder,table}=state;
  for (const {id,question} of previous.slice(-WINDOW)) {
    if (!id || turnVectors.has(id) || !question || question.length>400) continue;
    const tokens=wordpiece(vocab,question);
    if (issue(question,tokens)) continue;
    const row=pad(tokens,tokens.length+2);
    const hidden=await encode(encoder,table,[row],row.length);
    try { turnVectors.set(id,pool(hidden.data,row,0)); }
    finally { hidden.dispose(); }
  }
}

// Parameters of the learned context classifier. Its input is a question alone.
function contextScore(vector,tokens) {
  const h=state.detail.context;
  const hidden=32, first=30522, bias=first+hidden*384, last=bias+hidden;
  let score=h[last+hidden];
  for(const token of tokens)score+=h[token];
  for(let i=0;i<hidden;i++){
    let v=h[bias+i], k=first+i*384;
    for(let j=0;j<384;j++)v+=h[k+j]*vector[j];
    score+=Math.tanh(v)*h[last+i];
  }
  return score;
}

// Quantized dialogue pointer. It reads the same frozen token states as the site.
// A second pair of logits identifies a contiguous subject reference for substitution.
function makePointer(bytes) {
  let offset=0;
  function read(count){const x=new Float32Array(bytes.buffer,offset,count);offset+=count*4;return x}
  function dense(n,k) {
    const scale=read(k),v=new Int8Array(bytes.buffer,offset,n*k);offset+=n*k;
    const w=Float32Array.from(v,(x,i)=>x*scale[Math.floor(i/n)]),b=read(k);
    return (input,place=0,act=false,gain=1)=>{
      const out=new Float32Array(k);
      for(let i=0;i<k;i++) {
        let value=0;
        for(let j=0,t=n*i;j<n;j++,t++)value+=input[place+j]*w[t];
        const z=value*gain+b[i];out[i]=act?Math.tanh(z):z;
      }
      return out;
    };
  }
  const proj=dense(384,80),mean=dense(384,64),cut=dense(240,48),edit=dense(48,2),
    fuse=dense(144,64),readout=dense(64,9);
  if(offset!==bytes.byteLength)throw Error("Incomplete dialogue parameters");
  return (hidden,vector,tokens)=>{
    const len=tokens.length;
    const window=new Float32Array(80*(len+4)),both=new Float32Array(144);
    both.fill(-Infinity,0,80);
    for(let i=0;i<=len+1;i++) {
      const h=proj(hidden,i*WIDTH);
      for(let j=0;j<h.length;j++) {
        window[(i+1)*80+j]=Math.tanh(h[j]);
        if(i && i<=len)both[j]=Math.max(both[j],h[j]);
      }
    }
    both.set(mean(vector,0,true,15),80);
    const logits=readout(fuse(both,0,true));
    const op=logits.indexOf(Math.max(...logits));
    const sorted=Array.from(logits).sort((a,b)=>b-a);
    const gap=sorted[0]-sorted[1];
    if(!logits.every(Number.isFinite))throw Error("Non-finite topic estimate");
    let span=null;
    if(op>=3){
      let best=-Infinity,index=-1,second=-Infinity;
      const base=edit(cut(window,0,true));
      let max=base[0]+base[1];
      for(let j=1;j<=len;j++){
        const [a,b]=edit(cut(window,j*80,true));
        if(a>best){index=j-1;best=a}
        const score=best+b;
        if(score>max && len-(j-index)>=2){
          second=max;max=score;span={start:index,end:j,lead:score-base[0]-base[1]};
        }else second=Math.max(second,score);
      }
      if(span)span.margin=max-second;
    }
    return {logits,op,gap,span};
  };
}
const inferLink=(hidden,vector,tokens)=>{
  const original=state.detail.scope(hidden,vector,tokens);
  const placed=state.detail.position(hidden,vector,tokens);
  const oldRef=original.op>=3 && original.span?.lead>1;
  const newRef=placed.op>=3 && placed.span?.lead>1;
  if(!newRef)return oldRef && original.op!==6 && placed.gap>3.5 && placed.op<3 && original.gap<1.4?placed:original;
  // A specialist must give both a source position and a confident phrase.
  if(original.op!==placed.op && (placed.gap<1.8 || placed.span.margin<2))return original;
  if(!oldRef || placed.op===original.op || placed.gap>original.gap+.5)return placed;
  return original;
};

// Calibrate the pointer against the two dialogue distributions and evidence similarities.
// This head has no title, project ID or answer text inputs.
function makeFocus(raw) {
  const w=new Float32Array(raw.buffer);
  return (signal,vector,tokens,anchor,other,rankings)=>{
    const same=other===anchor,competing=other && !same;
    let cosine=0,overlap=0;
    if(competing){
      const m=state.records.data,k=state.docs.indexOf(anchor)*WIDTH,d=state.docs.indexOf(other)*WIDTH;
      for (let i=0;i<WIDTH;i++) {
        cosine+=m[k+i]*m[d+i];overlap+=vector[i]*m[d+i];
      }
    }
    const joined=Boolean(competing && anchor.url && other.url && (anchor.url===other.url ||
      anchor.url.startsWith(other.url+"/") || other.url.startsWith(anchor.url+"/")));
    const top=Math.max(...signal.logits);
    const [fresh,detail,branch,...rest]=Array.from(signal.logits,x=>Math.max(-12,x-top)/5);
    const x=[fresh,detail,branch,Math.max(...rest),Math.max(-2,Math.min(2,contextScore(vector,tokens)/3)),
      Number(!!competing),Number(same),2*cosine,2*overlap,Number(joined),
      Math.log(rankings.left)/4,Math.log(rankings.right)/4,
      Math.min(1,(rankings.gap||0)/8),rankings.confidence||0];
    let sum=0;
    for(let h=0;h<w.length;h+=257) {
      let logit=w[h+256];
      for(let i=0;i<16;i++){
        let val=w[h+224+i];
        for(let j=0;j<14;j++)val+=w[h+14*i+j]*x[j];
        logit+=Math.tanh(val)*w[h+240+i];
      }
      sum+=logit;
    }
    return {focus:sum/(w.length/257),cosine,overlap,joined};
  };
}
function referencePlan(previous,signal,tokens,manualChoice=false) {
  const {op,gap,span}=signal;
  const groups=previous.slice(-WINDOW).map(t=>t.sources.map(id=>state.docs.find(d=>d.id===id)).filter(Boolean)).filter(g=>g.length);
  const last=groups.at(-1)||[];
  const recent=previous.at(-1);
  // A verified, named failed lookup is a bookmark, never a new citation.
  // Carry it at most one turn and only if its source was actually shown.
  const bookmark=!recent?.sources?.length && recent?.unverified;
  if(!last.length || !recent?.sources?.length && !(bookmark && last.length===1 && last[0].id===bookmark))return null;
  if(bookmark && (op!==1 || gap<1.65))return null;
  const unique=items=>Array.from(new Set(items));
  const subjects=unique(groups.flat());
  const recents=unique(groups.slice().reverse().flat());
  let candidate=last.length===1?last[0]:null;
  let ordinal=false, alternatives=[], words=tokens;
  const many=groups.some(g=>g.length>1);
  // The role and span logits are independent evidence. Strong boundaries
  // can settle a close decision, but a weak old reference must never be
  // silently reinterpreted as a request about the most recent subject.
  const canBind=span && span.lead>1.0 && (gap>1.0 || (span.lead>2 && gap>.44));
  if(op>=3 && op!==6 && !canBind && subjects.length>=2)return null;
  if(op>=3 && canBind && subjects.length>=2){
    const list=last.length>1 ? last : subjects;
    const chosen=op===3?list[0]:op===4?(last.length>1?null:recents[1]):op===5?list[1]:op===6?last.at(-1):op===8?list[2]:null;
    if(op===7)alternatives=last.length>1?last.slice(0,3):recents.slice(0,2).reverse();
    else if(!chosen || (many && last.length===1))return null;
    candidate=chosen;ordinal=true;
    const left=tokens.slice(0,span.start),right=tokens.slice(span.end);
    words=[...left,...(left.length && right.length>1?wordpiece(state.vocab,"it"):[]),...right];
  } else if(last.length>1 && op===1 && gap>=1.2) {
    // Multiple visible results may support mutually exclusive interpretations.
    alternatives=last.slice(0,3);
  } else if(many || !candidate)return null;
  return {candidate,alternatives,words,ordinal};
}
// Estimate whether a submitted question opens a particular topic. Title overlap
// is numerical supervision for the model, never a shortcut for answering a question.
function makeOpening(bytes) {
  const scale=new Float32Array(bytes.buffer,0,36);
  const weights=new Int8Array(bytes.buffer,36*4,36*390);
  const rest=new Float32Array(bytes.buffer,36*(4+390));
  return (record,turn)=>{
    const prior=state.turnVectors.get(turn.id);
    if(!prior || !turn.question)return -Infinity;
    const q=wordpiece(state.vocab,turn.question);
    const n=wordpiece(state.vocab,record.title);
    if(!q.length || !n.length)return -Infinity;
    const x=q.filter(v=>!n.includes(v)).length;
    const y=n.filter(v=>!q.includes(v)).length;
    const counters=[1-x/q.length,1-y/n.length,Math.min(1,x/10),Math.min(1,y/10),Math.min(1,q.length/16),Math.min(1,n.length/14)];
    let score=rest[72];
    for(let i=0;i<36;i++){
      let s=0,t=0;
      for(let j=0;j<384;j++)s+=weights[390*i+j]*prior[j];
      for(let j=0;j<6;j++)t+=weights[390*i+384+j]*counters[j];
      score+=rest[36+i]*Math.tanh((s*.60+t*.87)*scale[i]+rest[i]);
    }
    return score;
  };
}

// Read a typed answer only when the page is actually displaying a question
// with two or three choices. The distribution includes "continue normally".
function learnSelection(data,width){
  const scale=new Float32Array(data.buffer,0,48);
  const w=new Int8Array(data.buffer,192,384*48);
  const params=new Float32Array(data.buffer,192+384*48);
  return vector=>{
    const h=new Float32Array(48);
    for(let i=0;i<h.length;i++){
      let q=0;
      for(let j=0;j<384;j++)q+=vector[j]*w[384*i+j];
      h[i]=Math.tanh(q*scale[i]+params[i]);
    }
    const logits=Array.from({length:width},(_,i)=>{
      let z=params[288+i];
      for(let j=0;j<h.length;j++)z+=h[j]*params[48+i*48+j];
      return z;
    });
    const top=Math.max(...logits);
    const probability=1/logits.reduce((n,x)=>n+Math.exp(x-top),0);
    const index=logits.indexOf(top);
    return Number.isFinite(probability) && probability>=.965 ? index : 0;
  };
}
function positionReply(vector,count) {
  const index=state.detail.reply(vector);
  return index===4 ? count-1 : index<=count ? index-1 : -1;
}
async function readChoice(data) {
  const {history,question,id}=data;
  const prompt=history?.at(-1);
  const options=prompt?.pending;
  if(!state.detail || !state.chooseMode || !Array.isArray(options) || options.length<2 ||
    options.length>3 || !prompt.question || typeof prompt.question!=="string")return;
  const prior=history.slice(0,-1);
  if(!options.every(key=>prior.some(row=>row.sources?.includes(key))))return;
  const tokens=wordpiece(state.vocab,question);
  if(tokens.length>12 || issue(question,tokens))return;
  const row=pad(tokens,tokens.length+2);
  const h=await encode(state.encoder,state.table,[row],tokens.length+2);
  let position;
  try {position=positionReply(pool(h.data,row,0),options.length);}
  finally {h.dispose();}
  if(position<0)return;
  const key=options[position];
  // Evaluate once more with the original submitted question. A selection
  // never bypasses the reader, even if the earlier prompt is stale.
  const answer=await ask({type:"ask",question:prompt.question,id,choice:key,
      history:prior,priorIds:prior.at(-1)?.sources||[]});
  if(answer.resolved===key)return {...answer,replyTo:prompt.question};
}

// The two inputs are encoded independently. Cache projected evidence only.
// The query vector is temporary and disappears as soon as this request returns.
function makeAlignment(bytes) {
  let offset=0;
  function layer(width,height,squash=true) {
    const scale=new Float32Array(bytes.buffer,offset,height);offset+=4*height;
    const w=new Int8Array(bytes.buffer,offset,width*height);offset+=width*height;
    const bias=new Float32Array(bytes.buffer,offset,height);offset+=4*height;
    const matrix=Float32Array.from(w,(v,i)=>v*scale[Math.floor(i/width)]);
    return (x,start=0)=>{
      const out=new Float32Array(height);
      for(let i=0;i<height;i++){
        let z=bias[i];
        for(let k=0,t=i*width;k<width;k++,t++)z+=matrix[t]*x[start+k];
        out[i]=squash?Math.tanh(z):z;
      }
      return out;
    };
  }
  const d=128,toQ=layer(WIDTH,d),poolQ=layer(d*2,d),toD=layer(WIDTH,d),biasD=layer(d,1,false);
  const memory=new WeakMap();
  function makeQ(input,n) {
    const joined=new Float32Array(2*d);joined.fill(-2,0,d);
    for(let j=1;j<=n;j++) {
      const h=toQ(input,j*WIDTH);
      for(let i=0;i<d;i++){joined[i]=Math.max(joined[i],h[i]);joined[i+d]+=h[i]/n;}
    }
    return poolQ(joined);
  }
  async function calculate(tokens,run) {
    const n=tokens.length+2;
    const h=await encode(state.encoder,state.table,[pad(tokens,n)],n);
    try{return run(h.data,tokens.length);}finally{h.dispose();}
  }
  async function score(tokens,record,prompt) {
    const q=prompt || await calculate(tokens,makeQ);
    if(!memory.has(record)) {
      const body=wordpiece(state.vocab,record.text);
      if(!body.length || body.length>=256)return null;
      const rows=await calculate(body,(data,n)=>Array.from({length:n},(_,i)=>{
        const key=toD(data,(i+1)*WIDTH);
        return [key,biasD(key)[0]];
      }));
      memory.set(record,rows);
    }
    const rows=memory.get(record);
    const amounts=rows.map(([key,bias])=>{
      let s=0;
      for(let i=0;i<d;i++)s+=q[i]*key[i];
      return s*.46+bias;
    });
    const top=Math.max(...amounts);
    const strength=top+.6*Math.log(amounts.reduce((z,s)=>z+Math.exp((s-top)/.6),0));
    return Number.isFinite(strength)?{strength,at:amounts.indexOf(top)}:null;
  }
  return {makeQ,score};
}

async function assessDetail(words,doc,prompt) {
    const raw=await support(words,doc);
    if(!raw)return null;
    const title=doc.title.replace(/ · CV$/,"");
    const full=await support(words,{text:title+". "+doc.text});
    if(!full)return null;
  const joint=.62*raw.evidence+.38*full.evidence;
  const independent=await state.detail.alignment.score(words,doc,prompt);
  if(!independent)return null;
  const {strength,at}=independent;
  // A short span found by both readers is preferable to a broad match.
  const agrees=at>=raw.start && at<=raw.end && raw.end-raw.start<8;
  const score=.61*joint+.39*strength+(agrees ? .35 : 0);
  // Check alignment in document coordinates, independently of the title.
  const offset=wordpiece(state.vocab,title+". ").length;
  const stable=agrees && raw.start+offset===full.start && raw.end+offset===full.end;
  return {raw,full,joint,strength,agrees,stable,score};
}
const enough=(a,limit)=>!!a && a.score>=limit &&
  (a.raw.gap>=0 || a.strength>=2.4 || (a.agrees && a.strength>1.5));

// A bare "and the other one?" can carry a predicate across subjects.
// Re-read the old question, remove its old reference, and evaluate it
// against a different earlier record. Never transfer the old answer.
async function replayDetail(previous,vector,tokens) {
  if(tokens.length>18 || previous.length<3)return;
  const last=previous.at(-1);
  const prior=last.resolved || last.unverified;
  if(!prior || last.pending || last.sources.length>1 || last.resolved && last.sources[0]!==prior)return;
  const turns=previous.slice(-WINDOW);
  const past=turns.slice(0,-1);
  if (past.some(x=>x.sources.length>1))return;
  const mentioned=past.flatMap(x=>x.sources);
  const order=Array.from(new Set(mentioned));
  if(order.length<2 || !order.includes(prior))return;
  const which=state.detail.repeat(vector);
  if(!which)return;
  const origin=last.taskId===undefined ? last : turns.find(x=>x.id===last.taskId);
  if(!origin?.question || !Number.isSafeInteger(origin.id))return;
  const key=which===5?mentioned.slice().reverse().find(k=>k!==prior)
    :which===4?order.at(-1):order[which-1];
  const anchor=state.docs.find(d=>d.id===key);
  if(!anchor)return;
  const old=wordpiece(state.vocab,origin.question);
  if (issue(origin.question,old))return;
  const row=pad(old,old.length+2);
  const h=await encode(state.encoder,state.table,[row],old.length+2);
  let cue;
  try {cue=inferLink(h.data,pool(h.data,row,0),old);}
  finally {h.dispose();}
  if(!cue || cue.op===0 || cue.op===2)return;
  const plan=referencePlan(turns.slice(0,turns.indexOf(origin)).filter(t=>!t.pending),cue,old);
  if(!plan || plan.words.length<2)return;
  const value=await assessDetail(plan.words,anchor);
  if(!value)return;
  return enough(value,1.1) ? {selected:anchor,taskId:origin.id} : {unverified:true,anchor,taskId:origin.id};
}
// Resolve the referent and check the requested detail separately.
// Never interpolate a number or use the reconstructed question as answer text.
async function readThread({previous,signal,tokens,vector,sources,rankings,question,id,selected,choice}) {
  if(!selected && !choice) {
    const repeat=await replayDetail(previous,vector,tokens);
    if(repeat)return repeat;
  }
  let plan=referencePlan(previous,signal,tokens);
  if(!plan)return;
  let {candidate:anchor,alternatives,ordinal,words}=plan;
  const current=sources[0];
  const latest=previous.at(-1)?.sources || [];
  // Comparisons can be subsets of a longer list. Preserve a selection from
  // outside this subset rather than treating the subset as the complete list.
  if(latest.length>1 && current && !latest.includes(current.id))return;
  if(!ordinal && latest.length>1 && current)return;
  const check=doc=>assessDetail(words,doc,words===tokens?signal.aligned:null);
  if(alternatives.length) {
    if(selected || alternatives.length<2)return;
    const enabled=[];
    for (const record of alternatives){
      const evidence=await check(record);
      if(enough(evidence,ordinal ? .78 : 1.68) && (ordinal || evidence.strength>1.2 && evidence.joint>1.4))enabled.push(record);
    }
    if(enabled.length>1) {
      if(choice && enabled.some(d=>d.id===choice))return {selected:enabled.find(d=>d.id===choice)};
      return {clarify:enabled.map(d=>({id:d.id,title:d.title.replace(/ · CV$/,"")}))};
    }
    if(signal.op===7 && ordinal) {
      if(current && (signal.gap<2.35 || !enabled.length || enabled[0]!==current))return;
      if(enabled.length===1)return {selected:enabled[0]};
      return {unverified:true};
    }
    return;
  }
  if(!anchor || (selected && !ordinal))return;
  if(ordinal) {
    if(selected && selected!==anchor)return;
    const value=await check(anchor);
    if(!value)return;
    if(enough(value,.68))return {selected:anchor};
    if(!selected && current!==anchor && signal.span.lead>1.85)return {unverified:true,anchor};
    return;
  }
  if(selected)return;
  const {focus,cosine,joined}=state.detail.focus(signal,vector,tokens,anchor,current,rankings);
  // Separate entries in the same source collection can still be
  // evidence from the same project. Compare host and collection path.
  const sharedCollection=()=>{
    if(!anchor?.url || !current?.url)return false;
    try {
      const a=new URL(anchor.url),b=new URL(current.url);
      const folder=new URL(".",a);
      return folder.pathname.split("/").filter(Boolean).length>=3 && folder.href===new URL(".",b).href;
    } catch {return false;}
  };
  // Broad sections may refer to multiple distinct projects. Give a
  // common address less weight as the number of documents on it grows.
  const popularity=joined?state.docs.reduce((n,d)=>n+Number(d.url===anchor.url),0):0;
  const related=joined ? cosine+.15/Math.max(1,Math.sqrt(popularity))>.57 : sharedCollection();
  const specific=signal.op===1 || signal.op===6;
  const turn=previous.at(-1);
  if(!turn?.question && !current)return;
  const explicit=state.detail.opening(anchor,turn.unverified ? previous.at(-2) : turn);
  const shortBranch=signal.op===2 && signal.gap<1.6 && focus> -2.6;
  const openQuestion=signal.op===0 && signal.gap<.8 && previous.length===1;
  if(sources.length>1 && !(previous.length===1 && (openQuestion || specific && signal.gap>=1.05)))return;
  const established=(turn.resolved===anchor.id || turn.unverified===anchor.id) && signal.op===1 && signal.gap>2 && focus>1;
  const local=established || explicit>=Math.log(19) && (specific || shortBranch || openQuestion);
  // A strong retrieval after a weak reference may be an explicit topic switch.
  if(current && current!==anchor && previous.length>1 && signal.gap<1.4 &&
     rankings.confidence>.93 && cosine<.5 && focus<2)return;

  // Two measurements can use the same terminology. A high-confidence
  // lookup on those words alone can select a different experiment. Only
  // keep the last subject if the reference is clear and all three views
  // agree on a short span that outscores the competing passage.
  const linked=specific && signal.gap>3 && focus>3 && sources.length===1;
  let value;
  if(linked && current!==anchor && turn.sources?.[0]===anchor.id) {
    value=await check(anchor);
    if(value?.stable && value.joint>3 && value.strength>0 && value.raw.gap>0) {
      const rival=await check(current);
      if(rival && value.score>rival.score+1.6)return {selected:anchor};
    }
  }

  // A precise continuation can belong in a neighbouring source.
  // The existing dialogue model can already retrieve those directly.
  // A resolved reference is as useful as a name. A later refusal can
  // keep that reference for one turn if the continuation is confident.
  if(!established && current && current!==anchor && explicit< -3 &&
     (related && (rankings.confidence>.98 || (cosine>.53 && focus<5)) ||
      (rankings.confidence>.975 && focus<5)))return;
  // On very clear openers, an uncertain branch or new-topic prediction
  // may be a question about a missing detail in that very same record.
  const conflict=current && current!==anchor && !!turn.question && (specific || shortBranch || openQuestion);
  const tentative=explicit>=3.1 && !selected;
  if(!Number.isFinite(focus)||!local && !tentative && !conflict && (focus< -1.25 || signal.op===2 || signal.op===0 && current))return;
  value??=await check(anchor);
  if(!value)return;
  if(current!==anchor && sources.length>1) {
    if(enough(value,3.15))return {selected:anchor};
    if(openQuestion && value.joint< -1.7 && value.strength<0)return {unverified:true,anchor};
    return;
  }
  const bound=async()=>{
    const title=anchor.title.replace(/ · CV$/,"");
    const hint="About "+title+". "+question;
    if(issue(hint,wordpiece(state.vocab,hint)))return;
    return (await ask({id,question:hint,type:"preview",quiet:true})).supporting;
  };
  if(current===anchor) {
    if(explicit>3.1 && (value.score<.45 && value.raw.gap< -1.2 ||
        value.score<.55 && Math.min(value.strength,value.joint)< -1.7)) {
      // A low answerability score may veto an otherwise precise selection.
      // Keep a single, strongly linked result only if the token comparison
      // and both passage readings locate the same short span. Check that
      // an independent lookup with the subject supplied still agrees.
      if(linked && signal.op===1 && value.stable && value.strength>0) {
        const ids=await bound();
        if(ids?.length===1 && ids[0]===anchor.id)return {selected:anchor};
      }
      return {unverified:true,anchor};
    }
    if(focus>=0)return {selected:anchor};
    return;
  }
  // A focused question following a clear introduction can remain within
  // the current record even when an unrelated source contains a similar fact.
  if(local && current) {
    if(enough(value,1.52) && value.strength> -3.5 && (value.joint>1 || value.raw.gap>1 || value.score>3.2))return {selected:anchor};
    if(signal.gap>3 && value.agrees && value.strength>2 && value.score>.72)return {selected:anchor};
    if(signal.gap<1.2 && focus<2.2 && previous.length>1) {
      const rival=await check(current);
      if(enough(rival,2.3) && value.score<.6)return;
    }
    if(!related || focus>=2.2 || signal.gap>2.2) return {unverified:true,anchor};
    if(related && !openQuestion && signal.gap>.55 && value.score< -2 &&
       value.strength> -1 && value.raw.gap< -3)return {unverified:true,anchor};
  }
  if(!current) {
    if(tentative && enough(value,2.5) && signal.op<=6)return {selected:anchor};
    if(specific && value.agrees && value.strength>2.7 && focus>=2.4 && value.score>.85)return {selected:anchor};
    if(enough(value,1.52) && (focus>=-.3 && specific || local))return {selected:anchor};
    if(enough(value,1.05) && signal.op<7 && value.strength> -1.25) {
      const ids=await bound();
      if(ids?.length===1 && ids[0]===anchor.id && (focus>1.7 || value.score>=2.1))return {selected:anchor};
    }
    if(focus>=1.5)return {unverified:true,anchor};
    return;
  }
  if(previous.length===1 && specific && !related && focus>1.6 && value.score< -2.7 && value.strength< -1.2)return {unverified:true,anchor};
  if(!conflict) {
    if(tentative && enough(value,4.5) && (await bound())?.[0]===anchor.id)return {selected:anchor};
    return;
  }
  // The name of the experiment is often absent from a natural first
  // question. Compare what the two sources actually support. Related
  // chapters frequently contain the intended next step or explanation.
  const direct=signal.op===1 || signal.op===6 && signal.gap<1.8;
  if(enough(value,1.6) && focus> -2.5 && (direct || shortBranch)) {
    const rival=await check(current);
    if(!rival)return;
    const margin=value.score-rival.score;
    if(!related && (direct || margin>0) && (margin>-.9 || value.score>4))return {selected:anchor};
    if(related && direct && (margin>=1 || (value.score>=4 && margin> -1.5 && focus>0)))return {selected:anchor};
    const names=await bound();
    if(names?.length===1 && names[0]===anchor.id && (direct && focus>1 && margin> -1.6 || margin>1.4 && previous.length===1))return {selected:anchor};
  }
  if(!related && (specific || shortBranch) && (value.score< -1.35 || focus>4.5 && value.score<.75) && value.raw.gap<0) {
    // Evidence in a different experiment cannot supply a missing quantity.
    // Long topical jumps need an independent link from the conversation.
    if(focus>2.9 && (cosine<.44 || explicit>-.8) && (previous.length===1 || explicit> -2.6) || focus>1.2 && cosine<.26 && previous.length===1)
      return {unverified:true,anchor};
  }

}

async function ask({id,question,priorIds=[],history=[],type,quiet=false,choice}) {
  let recovered=false,signal,rankings,clarify,unverified,resolved,taskId;
  const start = performance.now();
  const {vocab,table,docs,encoder,inputs}=state;
  let primary, action, inputIssue, suggestion, ordered=false;
  const finish = (answer, sources = [], passes = 0) => ({
    id, answer, sources, passes, primary, action, inputIssue, recovered, clarify, unverified, resolved, taskId, suggestion, ordered, corpusSize: docs.length, latencyMs: Math.round(performance.now() - start),
  });
  const tokens = wordpiece(vocab, question);
  inputIssue=issue(question,tokens);
  if (inputIssue) return finish(inputIssue);
  const length = tokens.length + 2;
  const row = pad(tokens, length);
  if (!quiet) post("progress", { id, stage: "encoding", text: "Reading your question" });
  const qh = await encode(encoder, table, [row], length);
  const vector=pool(qh.data,row,0);
  const previous=history.length?history:priorIds.length?[{sources:priorIds}]:[];
  if (!quiet) post("progress", {id,stage:"reasoning",text:previous.length?"Following the discussion":"Comparing sources"});
  let sources,selected,passes=0,affinity=Infinity;
  try {
    if (type==="ask") await recover(previous);
    const {first,second,item,rank,stats}=await discuss(vector,previous,qh);
    rankings=stats;
    if(type==="ask" && state.detail && state.chooseMode) {
      try { signal=inferLink(qh.data,vector,tokens);signal.aligned=state.detail.alignment.makeQ(qh.data,tokens.length); } catch { /* retain baseline */ }
    }
    affinity=rank;
    sources=first;
    // An empty selection is a learned refusal. Only a deliberate deferral
    // calls the token-level reader, which reuses a block for four passes.
    if (sources===null) {
      passes=4;
      sources=await original(row,qh,priorIds);
    }
    sources=reconsider(sources,second,previous.length>0);
    // Only resolve an existing selection among previously displayed lists.
    // Never pull in unseen evidence or undo a refusal.
    if (item && sources.length) {
      const groups=previous.slice(-WINDOW).filter(t=>t.sources.length>1);
      const listed=doc=>groups.some(t=>t.sources.includes(doc.id));
      if (listed(item) && sources.every(listed)) selected=item;
    }
  } finally { qh.dispose(); }
  if (type==="ask") {
    const previousIds=new Set(previous.map(t=>t.id));
    for (const key of state.turnVectors.keys()) if (!previousIds.has(key)) state.turnVectors.delete(key);
    state.turnVectors.set(id,vector);
    while (state.turnVectors.size>WINDOW) state.turnVectors.delete(state.turnVectors.keys().next().value);
  }
  // When there is no new selection, a fully covered, short reference can
  // corroborate the full reader. Scope checks still have priority.
  const reread=previous.length && !sources.length && early?.read(question);
  const vote=reread && !reread.missing && !reread.clauses && reread.length<=14 && reread.reference;
  const request=state.chooseMode?.(vector,vote);
  // Assess scope independently of both the result and the wording task.
  // Requests outside this profile must not borrow the previous claim.
  const short=early && !previous.length && early.read(question);
  const split=separate(short,state.assist);
  if (split?.outside) {
    if (type==="preview") return {id,supporting:[]};
    return finish("The public profile doesn’t cover every part of that question. Try asking about one part at a time.",[],passes);
  }
  if (request==="unsupported") {
    if (type==="preview") return {id,supporting:[]};
    return finish("I couldn’t find enough evidence in Rohit’s public profile to answer that.",[],passes);
  }
  if (type==="ask" && state.suggest) {
    const edit=state.suggest(question);
    if (edit!==question && edit.length<=400) suggestion=edit;
  }
  if (state.assist && !previous.length) {
    const opinion=state.assist.score(question);
    // The two small readers rely on different representations of a word.
    // Agreement may recover a missed first topic. A narrower result never
    // replaces the full planner's comparison or a contextual reference.
    const sameSet=short && short.count===opinion.count && short.count>0 &&
      short.scores.slice(0,short.count).every(({record})=>
        opinion.scores.slice(0,opinion.count).some(other=>other.record===record));
    if (sameSet && early.confident(opinion) && short.count>=sources.length &&
        (early.confident(short) || (!sources.length && short.agreement===3 && !short.missing))) {
      sources=opinion.scores.slice(0,opinion.count).map(row=>row.record);
    } else if (!sources.length || suggestion) {
      const corroborated=sameSet && short.probability>.85 && short.refusal<.01 && short.agreement>=2;
      const recovery=state.assist.rescue(opinion,!!sources.length,!!suggestion,corroborated);
      if (recovery && recovery.length>=sources.length) sources=recovery;
    }
  }
  const pair=split?.records;
  // Never shrink a comparison, reverse a refusal, or drop an existing
  // citation in order to answer a perceived second part.
  ordered=!!(pair && sources.length && sources.every(s=>pair.includes(s)));
  if (ordered) sources=pair;
  if (selected) sources=[selected];
  const recent=previous.at(-1)?.sources || [];
  const prior=recent.map(key=>docs.find(doc=>doc.id===key)).filter(Boolean);
  const follow=prior.length && ["plain","why","proof","example","method"].includes(request);
  if (follow) {
    if (!selected) sources=prior;
    action=request;
  } else if (request==="define" || (!request && sources.length===1 && short?.definition>.9 && sources[0].plain)) action="define";
  else if (["cv","start","experience","reset","back"].includes(request) &&
      (!sources.length || ["cv","experience","start","reset"].includes(request) || !previous.length)) {
    action=request;
    sources=[];
  }
  if (signal && state.detail && !ordered && !action) {
    try {
      if ((!previous.length || !previous.some(t=>t.sources?.length)) &&
          signal.op===7 && signal.gap>3 && signal.span?.lead>2.4) {
        suggestion=undefined;
        return finish("Which project or result do you mean? Name it so I can check the right source.",[],passes);
      }
      const outcome=await readThread({previous,signal,tokens,vector,sources,rankings,question,id,selected,choice});
      taskId=outcome?.taskId;
      if(outcome?.clarify) {
        clarify=outcome.clarify;suggestion=undefined;
        return finish("Which one did you mean?",[],passes);
      }
      if(outcome?.unverified){
        unverified=outcome.anchor?.id;
        return finish("I couldn’t find enough evidence in Rohit’s public profile to answer that.",[],passes);
      }
      if(outcome?.selected){
        recovered=sources[0]!==outcome.selected || sources.length!==1;
        resolved=outcome.selected.id;
        sources=[outcome.selected];
        suggestion=undefined;
      }
    } catch(err) { /* Use the planner’s original sources if the extra reader fails. */ }
  }

  // Choose the most relevant *cited* passage for a companion visual.
  // Never expose query embeddings to the page or update weights from a draft.
  if (follow || ordered) primary=sources[0].id;
  else if (sources.length) {
    const [questionVector, ...items] = await project([vector, ...sources.map(source=>{
      const i = docs.indexOf(source) * DOC;
      return pool(inputs.dh.data, inputs.d.data.subarray(i,i+DOC), i);
    })]);
    const similarity = new Map(sources.map((doc,i)=>[doc,items[i].reduce((sum,x,j)=>sum+x*questionVector[j],0)]));
    sources.sort((a,b)=>similarity.get(b)-similarity.get(a));
    primary = sources[0].id;
  }
  if (type === "preview") return { id, primary, supporting:sources.map(s=>s.id) };
  if (!sources.length && action && action!=="define") return finish("",[],passes);
  if (!sources.length) return finish("I couldn’t find enough evidence in Rohit’s public profile to answer that.", [], passes);
  post("progress", { id, stage: "writing", text: "Composing the answer" });
  const cited = [];
  for (const doc of sources) {
    const mode=action==="define" ? "plain" : action;
    const key={plain:"text",why:"why",example:"example"}[mode];
    const sentence=doc.plain?.[key];
    if (sentence) cited.push({...doc,sentence,mode,excerpt:undefined});
    else if (follow || resolved) cited.push({...doc,sentence:doc.text,mode:"source",excerpt:undefined});
    else cited.push(await realize(doc,cited.at(-1)));
  }
  return finish(cited.map(s => s.sentence).join(" "), cited, passes);
}

async function handle(data) {
  try {
    if (data.type === "load") await load(data.catalog,data.fingerprints,data.revision);
    if (data.type==="forget") state?.turnVectors.clear();
    let reply;
    if(data.type==="ask" && data.history?.at(-1)?.pending) {
      try { reply=await readChoice(data); } catch { /* use regular dialogue if unavailable */ }
    }
    if (data.type === "ask" || data.type === "preview") post("answered", reply || await ask(data));
  } catch (error) {
    post("error", { id: data.id, error: String(error.message || error) });
  }
}

// Keep preview and answer inference serial on the same WASM instance.
let pending = Promise.resolve();
self.addEventListener("message", ({ data }) => {
  if (data.type==="quick") {
    // This path owns no ONNX session and must not join its loading queue.
    try { post("answered",quick(data)); }
    catch { post("answered",{id:data.id,deferred:true}); }
    return;
  }
  pending = pending.then(() => handle(data));
});
