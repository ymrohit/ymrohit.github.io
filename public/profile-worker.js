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
    return {session:await ort.InferenceSession.create(bytes, options),hash};
  };
  const helpers=[
    network("related.onnx",true,signal), binary("v3/memory.bin",signal),
    network("positions.onnx",false,signal),modes,auxiliary,spelling,
  ].map(p=>p.catch(()=>null));
  const [words, weights, {docs}, base, plan, language, grammar, conversation] = await Promise.all([
    vocabulary, binary("v3/words.bin"), records,
    network("encoder.onnx",true),network("planner.onnx"),network("writer.onnx"),
    asset("writer.json").then(r=>r.json()),network("dialogue.onnx"),
  ]);
  // Start the grace period only once all required data is available. A
  // stalled helper must not strand a queued question or a second tab's lock.
  const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1200);});
  const [projection,snapshot,pointer,chooseMode,assist,suggest] =
    await Promise.all(helpers.map(task=>Promise.race([task,deadline])));
  clearTimeout(timer);
  extras.abort();
  ort.env.wasm.wasmBinary = undefined;
  const {session:encoder} = base, {session:planner} = plan;
  const {session:writer} = language, related=projection?.session;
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
  state = {vocab,table,docs,chooseMode,assist,suggest,encoder,planner,writer,grammar,inputs,related,key,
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
  post("ready", { records: docs.length });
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
      return {first:first.sources,second,item};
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

async function ask({id,question,priorIds=[],history=[],type}) {
  const start = performance.now();
  const {vocab,table,docs,encoder,inputs}=state;
  let primary, action, inputIssue, suggestion, ordered=false;
  const finish = (answer, sources = [], passes = 0) => ({
    id, answer, sources, passes, primary, action, inputIssue, suggestion, ordered, corpusSize: docs.length, latencyMs: Math.round(performance.now() - start),
  });
  const tokens = wordpiece(vocab, question);
  inputIssue=issue(question,tokens);
  if (inputIssue) return finish(inputIssue);
  const length = tokens.length + 2;
  const row = pad(tokens, length);
  post("progress", { id, stage: "encoding", text: "Reading your question" });
  const qh = await encode(encoder, table, [row], length);
  const vector=pool(qh.data,row,0);
  const previous=history.length?history:priorIds.length?[{sources:priorIds}]:[];
  post("progress", {id,stage:"reasoning",text:previous.length?"Following the discussion":"Comparing sources"});
  let sources,selected,passes=0;
  try {
    if (type==="ask") await recover(previous);
    const {first,second,item}=await discuss(vector,previous,qh);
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
    else if (follow) cited.push({...doc,sentence:doc.text,mode:"source",excerpt:undefined});
    else cited.push(await realize(doc,cited.at(-1)));
  }
  return finish(cited.map(s => s.sentence).join(" "), cited, passes);
}

async function handle(data) {
  try {
    if (data.type === "load") await load(data.catalog,data.fingerprints,data.revision);
    if (data.type==="forget") state?.turnVectors.clear();
    if (data.type === "ask" || data.type === "preview") post("answered", await ask(data));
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
