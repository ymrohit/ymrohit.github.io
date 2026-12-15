import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const asset = (key) => readFile(new URL("../public/v3/" + key, import.meta.url));

test("the shipped vocabulary, packed embeddings and model payload agree", async () => {
  const names = ["words.bin", "encoder.onnx", "writer.onnx", "writer.json", "vocab.txt", "planner.onnx"];
  const files = await Promise.all(names.map(asset));
  const words = files[4].toString().trimEnd().split("\n");
  assert.equal(words.length, 30522);
  assert.equal(files[0].length, words.length * 12 * 18);
  assert.ok(files.reduce((total, f) => total + f.length, 0) < 20_000_000);
  const results = JSON.parse(await readFile(new URL("../ml/results.json", import.meta.url)));
  assert.equal(createHash("sha256").update(files[5]).digest("hex"), results.planner.sha256);
});

test("each fact has a distinct key, a source and supported copy fields", async () => {
  const docs = JSON.parse(await asset("evidence.json"));
  assert.equal(new Set(docs.map(d => d.id)).size, docs.length);
  for (const doc of docs) {
    assert.ok(doc.text && doc.title);
    assert.match(doc.url, /^(https:\/\/|#(?:experience|xeal-ai|xeal-python|anthology|hertfordshire|education)$|mailto:)/);
    for (const span of Object.values(doc.frame || {})) {
      assert.ok(doc.text.includes(span), doc.id);
    }
  }
});
