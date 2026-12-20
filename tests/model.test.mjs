import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const load = name => readFile(new URL("../"+name, import.meta.url));
const asset = key => load("public/v3/"+key);
const digest = body => createHash("sha256").update(body).digest("hex");
const reports = [
  ["ml/interview-initial.json", "tests/recruiters.txt"],
  ["ml/interview-results.json", "tests/recruiters.txt"],
  ["ml/field-results.json", "tests/field.txt"],
];

test("the release uses the same models, public corpus and worker as the browser comparison", async () => {
  const shipped = await Promise.all(reports.slice(1).map(async ([path])=>JSON.parse(await load(path))));
  const paths = {
    worker:"profile-worker.js", planner:"v3/planner.onnx", corpus:"v3/evidence.json",
    encoder:"v3/encoder.onnx", table:"v3/words.bin", vocab:"v3/vocab.txt", writer:"v3/writer.onnx",
    positions:"v3/positions.onnx",
    firstReader:"first-reader.js",
    spelling:"spelling.js",
    reader:"v3/reader.bin",
    first:"v3/first.bin",
    letters:"v3/letters.bin",
    request:"v3/requests.bin",
    frequencies:"v3/spelling.json",
    grammar:"v3/writer.json", related:"v3/related.onnx", memory:"v3/memory.bin", dialogue:"v3/dialogue.onnx"
  };
  for (const [key,path] of Object.entries(paths)) {
    const body = await load("public/"+path);
    for (const results of shipped) {
      assert.deepEqual({sha256:digest(body),bytes:body.length},results.current.files[key],path);
    }
  }
  const vocab = (await asset("vocab.txt")).toString().trimEnd().split("\n");
  assert.equal(vocab.length,30522);
  assert.equal((await asset("words.bin")).length,vocab.length*12*18);
  const snapshot = await asset("memory.bin");
  assert.equal(digest(snapshot.subarray(128)),snapshot.subarray(64,128).toString());
});

for (const [path,suiteName] of reports) test(path+" matches the versioned questions and individual predictions",async()=>{
  const results=JSON.parse(await load(path));
  assert.equal(results.suite,suiteName);
  const suite = await load(suiteName);
  assert.equal(digest(suite),results.sha256);
  const cases=suite.toString().trim().split("\n").map(row=>row.split("|"));
  for(const key of ["previous","current"]){
    const {metrics,predictions}=results[key];
    assert.equal(predictions.length,cases.length);
    for(const [i,{q,expected,predicted,correct}] of predictions.entries()){
      assert.deepEqual([expected,q],cases[i].slice(0,2));
      const actual=predicted.length?[...predicted].sort().join(" "):"-";
      assert.equal(correct,actual===expected.split(" ").sort().join(" "),q);
    }
    assert.equal(metrics.total,cases.length);
    assert.equal(metrics.exact,predictions.filter(p=>p.correct).length);
    assert.equal(metrics.correct_declines,predictions.filter(p=>p.expected==="-" && !p.predicted.length).length);
    assert.equal(metrics.supported_exact,metrics.exact-metrics.correct_declines);
    const supported=predictions.filter(p=>p.expected!=="-");
    assert.equal(metrics.supported,supported.length);
    assert.equal(metrics.unsupported,cases.length-supported.length);
    assert.equal(metrics.at_least_one_reference,supported.filter(p=>p.predicted.some(key=>p.expected.split(" ").includes(key))).length);
    assert.equal(metrics.declined_supported,supported.filter(p=>!p.predicted.length).length);
  }
});

test("each public fact and chart has verifiable spans, a source and no supervision",async()=>{
  const docs = JSON.parse(await asset("evidence.json"));
  assert.equal(new Set(docs.map(d=>d.id)).size,docs.length);
  for (const doc of docs) {
    assert.ok(doc.text && doc.title && doc.facet && doc.visual,doc.id);
    assert.match(doc.url,/^(https:\/\/|#(?:experience|xeal-ai|xeal-python|anthology|hertfordshire|education|recognition)$|mailto:)/);
    assert.ok(!("queries" in doc || "questions" in doc || "samples" in doc));
    if (doc.excerpt) assert.ok(doc.text.startsWith(doc.excerpt),doc.id);
    for(const span of Object.values(doc.frame || {})) assert.ok(doc.text.includes(span),doc.id);
    for(const value of doc.visual.values) assert.ok(doc.text.toLowerCase().includes(value.toLowerCase()),doc.id);
    if(["sequence","series","timeline","honour"].includes(doc.visual.kind))
      assert.equal(doc.visual.labels.length,doc.visual.values.length,doc.id);
  }
});
