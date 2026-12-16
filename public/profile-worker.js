// Only this worker sees visitor questions. All assets are fetched at initialization.
import * as ort from "./vendor/onnxruntime/ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime/", self.location.href).href;
ort.env.wasm.numThreads = 1;
const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
const QUERY = 98, DOC = 80, WIDTH = 384;
const post = (type, fields) => self.postMessage({ type, ...fields });
const tensor = (data, shape) => new ort.Tensor("float32", data, shape);
const indices = (data, shape) => new ort.Tensor("int64", BigInt64Array.from(data, BigInt), shape);
let state;

async function asset(name) {
  const response = await fetch(new URL("./v3/" + name, self.location.href), { cache:"no-cache" });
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
  return async path => {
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
      const response = await fetch(url, {cache:"no-cache"});
      if (!response.ok) throw Error(path + " missing");
      const bytes = await download(response);
      if (cache) {
        try {
          // Reuse the key, replacing the old version instead of accumulating copies.
          if (await digest(bytes) === expected) await cache.put(url,new Response(bytes));
        } catch { /* Storage may be full. Inference does not require it. */ }
      }
      return bytes;
    };
    // If two tabs open together, the second can reuse the first transfer.
    // A network error must still be reported to the interface for manual retry.
    if (cache) {
      let entered = false;
      try {
        if (navigator.locks) return await navigator.locks.request("ymrohit:" + path, () => {
          entered = true;
          return read();
        });
      } catch (error) {
        if (entered) throw error;
      }
    }
    return read();
  };
}

// Deliver the verified public text independently of the model download.
// A slow connection must not prevent someone from following a chart link.
async function evidence() {
  const docs=await (await asset("evidence.json")).json();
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
  const refs=new Map(docs.map(d=>[d.id,[d.id,d.title,d.text,d.url]]));
  await Promise.all(docs.filter(d=>d.visual?.figure).map(async d=>{
    const {figure,requires,signature}=d.visual;
    const input=JSON.stringify([figure,Array.isArray(requires) && requires.map(id=>refs.get(id))]);
    const actual=await digest(new TextEncoder().encode(input)).catch(()=>"");
    if (actual!==signature) delete d.visual.figure;
    delete d.visual.requires;
    delete d.visual.signature;
  }));
  post("evidence",{records:docs.map(({id,title,text,url,facet,visual,feature})=>({id,title,text,url,facet,visual,feature}))});
  return docs;
}

async function load(catalog = [], fingerprints) {
  post("progress", { stage: "loading", text: "Loading the local model" });
  const binary = binaryLoader(fingerprints);
  const runtime = binary("vendor/onnxruntime/ort-wasm-simd-threaded.wasm").then(bytes => {
    ort.env.wasm.wasmBinary = new Uint8Array(bytes);
  });
  const network = async (name, fingerprint=false)=>{
    const [bytes] = await Promise.all([binary("v3/" + name),runtime]);
    const hash = fingerprint ? await digest(bytes) : "";
    return {session:await ort.InferenceSession.create(bytes, options),hash};
  };
  const [vocabulary, weights, docs, base, plan, language, grammar, projection, snapshot, conversation] = await Promise.all([
    asset("vocab.txt").then(r => r.text()),
    binary("v3/words.bin"),
    evidence(),
    network("encoder.onnx",true), network("planner.onnx"), network("writer.onnx"),
    asset("writer.json").then(r => r.json()),
    network("related.onnx",true).catch(()=>({session:null,hash:""})),
    binary("v3/memory.bin").catch(()=>null),
    network("dialogue.onnx"),
  ]);
  ort.env.wasm.wasmBinary = undefined;
  const {session:encoder} = base, {session:planner} = plan;
  const {session:writer} = language, {session:related} = projection;
  const vocab = new Map(vocabulary.trimEnd().split(/\r?\n/).map((word, i) => [word, i]));
  const table = new Uint8Array(weights);
  if (table.length !== vocab.size * WIDTH / 32 * 18)
    throw Error("Inconsistent model assets");
  const key = await memoryKey(vocabulary, table, docs, catalog, [base.hash, projection.hash]).catch(()=>"");
  const cache = await unpack(snapshot,key).catch(()=>null);
  post("progress", {stage:"loading",text:cache ? "Reading public evidence" : "Encoding public evidence"});
  const {inputs, vectors:prepared} = await memory(docs, vocab, encoder, table, catalog, cache);
  const raw = new Float32Array(docs.length*WIDTH);
  docs.forEach((_,i)=>raw.set(pool(inputs.dh.data,inputs.d.data.subarray(i*DOC,(i+1)*DOC),i*DOC),i*WIDTH));
  state = {vocab,table,docs,encoder,planner,writer,grammar,inputs,related,key,
    dialogue:conversation.session,records:tensor(raw,[docs.length,WIDTH]),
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
async function discuss(vector,previous) {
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
    const {ranking,choice}=await dialogue.run({...values,records});
    try {
      if (!ranking.data.every(Number.isFinite) || !choice.data.every(Number.isFinite))
        throw Error("Invalid conversation output");
      // A joint decision between accepting the original plan, declining or
      // selecting a set of one to three records from the entire memory.
      const decision=choice.data.indexOf(Math.max(...choice.data));
      if (decision===0) return null;
      const ordered=Array.from(docs,(_,i)=>i).sort((a,b)=>ranking.data[b]-ranking.data[a]);
      return ordered.slice(0,decision-1).map(i=>docs[i]);
    } finally {ranking.dispose();choice.dispose();}
  } finally {Object.values(values).forEach(v=>v.dispose());}
}

async function ask({id,question,priorIds=[],history=[],type}) {
  const start = performance.now();
  const {vocab,table,docs,encoder,inputs}=state;
  let primary;
  const finish = (answer, sources = [], passes = 0) => ({
    id, answer, sources, passes, primary, corpusSize: docs.length, latencyMs: Math.round(performance.now() - start),
  });
  const tokens = wordpiece(vocab, question);
  if (tokens.length > QUERY - 2) return finish("That question is too long for the local model. Try one part at a time.");
  if (!tokens.length || tokens.every(t => t === 100)) return finish("Please ask a question about Rohit’s work.");
  const length = tokens.length + 2;
  const row = pad(tokens, length);
  post("progress", { id, stage: "encoding", text: "Reading your question" });
  const qh = await encode(encoder, table, [row], length);
  const vector=pool(qh.data,row,0);
  const previous=history.length?history:priorIds.length?[{sources:priorIds}]:[];
  post("progress", {id,stage:"reasoning",text:previous.length?"Following the discussion":"Comparing sources"});
  let sources,passes=0;
  try {
    sources=await discuss(vector,previous);
    // An empty selection is a learned refusal. Only a deliberate deferral
    // calls the token-level reader, which reuses a block for four passes.
    if (sources===null) {
      passes=4;
      sources=await original(row,qh,priorIds);
    }
  } finally { qh.dispose(); }
  if (type==="ask") {
    const previousIds=new Set(previous.map(t=>t.id));
    for (const key of state.turnVectors.keys()) if (!previousIds.has(key)) state.turnVectors.delete(key);
    state.turnVectors.set(id,vector);
    while (state.turnVectors.size>WINDOW) state.turnVectors.delete(state.turnVectors.keys().next().value);
  }
  // Choose the most relevant *cited* passage for a companion visual.
  // Never expose query embeddings to the page or update weights from a draft.
  if (sources.length) {
    const [questionVector, ...items] = await project([vector, ...sources.map(source=>{
      const i = docs.indexOf(source) * DOC;
      return pool(inputs.dh.data, inputs.d.data.subarray(i,i+DOC), i);
    })]);
    const similarity = new Map(sources.map((doc,i)=>[doc,items[i].reduce((sum,x,j)=>sum+x*questionVector[j],0)]));
    sources.sort((a,b)=>similarity.get(b)-similarity.get(a));
    primary = sources[0].id;
  }
  if (type === "preview") return { id, primary, supporting:sources.map(s=>s.id) };
  if (!sources.length) return finish("I couldn’t find enough evidence in Rohit’s public profile to answer that.", [], passes);
  post("progress", { id, stage: "writing", text: "Composing the answer" });
  const cited = [];
  for (const doc of sources) cited.push(await realize(doc, cited.at(-1)));
  return finish(cited.map(s => s.sentence).join(" "), cited, passes);
}

async function handle(data) {
  try {
    if (data.type === "load") await load(data.catalog,data.fingerprints);
    if (data.type==="forget") state?.turnVectors.clear();
    if (data.type === "ask" || data.type === "preview") post("answered", await ask(data));
  } catch (error) {
    post("error", { id: data.id, error: String(error.message || error) });
  }
}

// Keep preview and answer inference serial on the same WASM instance.
let pending = Promise.resolve();
self.addEventListener("message", ({ data }) => {
  pending = pending.then(() => handle(data));
});
