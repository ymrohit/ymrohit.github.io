// Only this worker sees visitor questions. All assets are fetched at initialization.
import * as ort from "./vendor/onnxruntime/ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime/", self.location.href).href;
ort.env.wasm.numThreads = 1;
const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
const QUERY = 44, DOC = 80, WIDTH = 384;
const post = (type, fields) => self.postMessage({ type, ...fields });
const tensor = (data, shape) => new ort.Tensor("float32", data, shape);
const indices = (data, shape) => new ort.Tensor("int64", BigInt64Array.from(data, BigInt), shape);
let state;

async function asset(name) {
  const response = await fetch(new URL("./v3/" + name, self.location.href));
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

async function load(catalog = []) {
  post("progress", { stage: "loading", text: "Loading the local model" });
  const [vocabulary, weights, docs, encoder, planner, writer, grammar] = await Promise.all([
    asset("vocab.txt").then(r => r.text()),
    asset("words.bin").then(r => r.arrayBuffer()),
    asset("evidence.json").then(r => r.json()),
    ...["encoder.onnx", "planner.onnx", "writer.onnx"].map(async name =>
      ort.InferenceSession.create(await (await asset(name)).arrayBuffer(), options)),
    asset("writer.json").then(r => r.json()),
  ]);
  const vocab = new Map(vocabulary.trimEnd().split(/\r?\n/).map((word, i) => [word, i]));
  const table = new Uint8Array(weights);
  if (table.length !== vocab.size * WIDTH / 32 * 18 || new Set(docs.map(d => d.id)).size !== docs.length)
    throw Error("Inconsistent model assets");
  post("progress", { stage: "loading", text: "Encoding public evidence" });
  const inputs = await memory(docs, vocab, encoder, table);
  state = { vocab, table, docs, encoder, planner, writer, grammar, inputs };
  if (catalog.length) {
    try {
      const vectors = await buildIndex(catalog);
      self.postMessage({type:"index", vectors, records:docs.map(({title,text,url})=>({title,text,url}))}, Object.values(vectors).map(v => v.buffer));
    } catch {
      post("index-error", {});
    }
  }
  post("ready", { records: docs.length });
}

// Mean-pool only real tokens. Retain no question text or question embeddings.
function pool(hidden, row, offset) {
  const v = new Float32Array(WIDTH);
  for (let token=0; token<row.length && row[token]; token++) {
    for (let i=0; i<WIDTH; i++) v[i] += hidden[(offset+token)*WIDTH + i];
  }
  const norm = Math.hypot(...v) || 1;
  return v.map(value => value / norm);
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
  return index;
}

async function memory(docs, vocab, encoder, table) {
  const names = docs.map(d => wordpiece(vocab, d.title.replace(" · CV", "")));
  const rows = docs.map((d, i) => pad([...names[i], vocab.get("."), ...wordpiece(vocab, d.text)], DOC));
  const dh = await encode(encoder, table, rows, DOC);
  const n = indices(names.map(name => name.length), [docs.length]);
  const d = indices(rows.flatMap(row => [...row]), [docs.length, DOC]);
  return { d, dh, n };
}

// The writer generates function words and pointers to immutable source spans.
// Coverage and number checks fail closed to the cited source if a frame is stale.
async function realize(doc, previous) {
  const { writer, grammar: { fields, vocab, width } } = state;
  const frame = doc.frame || { direct: doc.text };
  const locked = () => ({ ...doc, sentence: doc.text, mode: "source" });
  if (!Object.values(frame).every(value => doc.text.includes(value))) return locked();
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
  if (frame.direct) return locked();
  const sentence = parts.join(" ").replace(/ ([,.])/g, "$1");
  return { ...doc, sentence, mode: "generated" };
}

async function ask({ id, question, priorIds = [], type }, runtime = state) {
  const start = performance.now();
  const { vocab, table, docs, encoder, planner, inputs } = runtime;
  const trace = [];
  let primary;
  const finish = (answer, sources = [], passes = 0) => ({
    id, answer, sources, passes, trace, primary, corpusSize: docs.length, latencyMs: Math.round(performance.now() - start),
  });
  const tokens = wordpiece(vocab, question);
  if (tokens.length > QUERY - 2) return finish("That question is too long for the local model. Try one part at a time.");
  if (!tokens.length || tokens.every(t => t === 100)) return finish("Please ask a question about Rohit’s work.");
  const row = pad(tokens, QUERY);
  post("progress", { id, stage: "encoding", text: "Reading your question" });
  const qh = await encode(encoder, table, [row], QUERY);
  const prior = tensor(Float32Array.from(docs, d => Number(priorIds.includes(d.id))), [1, docs.length]);
  post("progress", { id, stage: "reasoning", text: "Comparing sources" });
  const q = indices(row, [1, QUERY]);
  const { logits, steps } = await planner.run({ ...inputs, qh, q, prior });
  q.dispose();
  const sources = [];
  const slots = docs.length + 1;
  for (let i = 0; i < logits.dims[1]; i++) {
    const values = logits.data.subarray(i * slots, (i + 1) * slots);
    if (!values.every(Number.isFinite)) throw Error("Non-finite planner output");
    const pointer = values.indexOf(Math.max(...values));
    if (pointer === docs.length) break;
    const source = docs[pointer];
    if (!source || sources.includes(source)) throw Error("Invalid evidence pointer");
    sources.push(source);
  }
  const passes = steps.dims[1];
  // Auxiliary relevance scores from each pass, separate from final pointer decisions.
  for (let i = 0; i < passes; i++) {
    const scores = steps.data.subarray(i * docs.length, (i + 1) * docs.length);
    const best = scores.indexOf(Math.max(...scores));
    trace.push({ title: docs[best].title, logit: scores[best] });
  }
  prior.dispose();
  logits.dispose();
  steps.dispose();
  // Choose the most relevant *cited* passage for a companion visual.
  // Never expose query embeddings to the page or update weights from a draft.
  if (sources.length) {
    const questionVector = pool(qh.data,row,0);
    let score = -Infinity;
    for (const source of sources) {
      const i = docs.indexOf(source) * DOC;
      const v = pool(inputs.dh.data, inputs.d.data.subarray(i,i+DOC),i);
      const similarity = v.reduce((sum,x,j) => sum + x*questionVector[j],0);
      if (similarity>score) { primary=source.id; score=similarity; }
    }
  }
  qh.dispose();
  if (type === "preview") return { id, primary };
  if (!sources.length) return finish("I couldn’t find enough evidence in Rohit’s public profile to answer that.", [], passes);
  post("progress", { id, stage: "writing", text: "Composing the answer" });
  const cited = [];
  for (const doc of sources) cited.push(await realize(doc, cited.at(-1)));
  return finish(cited.map(s => s.sentence).join(" "), cited, passes);
}

// Change one numeric span in a disposable copy of the evidence. The original
// embeddings, history, writer and planner weights are never modified.
async function challenge({ id, record, question, original, replacement }) {
  const { docs, vocab, encoder, table } = state;
  const doc = docs.find(d => d.id === record);
  const valid = v => typeof v === "string" && /^\d{1,5}(\.\d{1,2})?$/.test(v);
  if (!doc || !valid(original) || !doc.text.includes(original) ||
      (replacement !== null && !valid(replacement))) throw Error("Invalid test value");
  const before = await ask({ question });
  const changed = replacement === null ? docs.filter(d => d !== doc) :
    docs.map(d => d !== doc ? d : { ...d, frame: undefined, text: d.text.replace(original, replacement) });
  const inputs = await memory(changed, vocab, encoder, table);
  try {
    const after = await ask({ question }, { ...state, docs: changed, inputs });
    // A hypothetical result must never inherit a citation to the real claim.
    return { id, before: before.answer, after: after.answer, used: after.sources.some(s => s.id === record),
      passes: after.passes, records: changed.length };
  } finally {
    Object.values(inputs).forEach(t => t.dispose());
  }
}

async function match({ id, lines }) {
  if (!Array.isArray(lines) || lines.length > 12) throw Error("Too many requirements");
  const rows = [];
  for (const question of lines) {
    const result = await ask({ question });
    rows.push({ question, sources: result.sources, tooLong: !result.passes });
  }
  return { id, rows };
}

async function handle(data) {
  try {
    if (data.type === "load") await load(data.catalog);
    if (data.type === "ask" || data.type === "preview") post("answered", await ask(data));
    if (data.type === "challenge") post("answered", await challenge(data));
    if (data.type === "match") post("answered", await match(data));
  } catch (error) {
    post("error", { id: data.id, error: String(error.message || error) });
  }
}

// Serialise requests so a long experiment cannot overlap another WASM run.
let pending = Promise.resolve();
self.addEventListener("message", ({ data }) => {
  pending = pending.then(() => handle(data));
});
