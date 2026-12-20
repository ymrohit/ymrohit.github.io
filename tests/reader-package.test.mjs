import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import manifest from "../ml/reader-release.json" with { type:"json" };
import launch from "../ml/launch-results.json" with { type:"json" };

const hash = buffer=>createHash("sha256").update(buffer).digest("hex");
const packed=readFileSync("public/v3/reader.bin");
const decoded=gunzipSync(packed);
const worker=readFileSync("public/profile-worker.js","utf8");

test("the shipped reader contains each reviewed weight block exactly once",()=>{
  assert.equal(packed.length,manifest.bytes);
  assert.equal(hash(packed),manifest.sha256);
  assert.equal(launch.versions.at(-1).files["/v3/reader.bin"],manifest.sha256);
  assert.ok(worker.includes(manifest.sha256));
  assert.doesNotMatch(worker,/atob\(|trials\.json|launch-results|conversation-20261218/);
  assert.equal(decoded.length,manifest.decodedBytes);
  assert.deepEqual(manifest.blocks.map(b=>b.name),[
    "context","scope","position","focus","opening","reply","repeat","alignment","adapter"
  ]);
  let offset = 0;
  for(const {name,bytes,sha256} of manifest.blocks){
    const block=decoded.subarray(offset,offset+bytes);
    assert.equal(block.length,bytes);
    assert.equal(hash(block),sha256,name);
    offset+=bytes;
  }
  assert.equal(offset,decoded.length);
  // Even expanding the optional model once stays inside the previous bundle.
  assert.ok(Buffer.byteLength(worker)+decoded.length < 765925+830970);
});

test("the patch reconstructs the frozen evidence network from the shipped MiniLM encoder",()=>{
  const base=readFileSync("public/v3/encoder.onnx");
  const delta=decoded.subarray(-manifest.blocks.at(-1).bytes);
  const head=4+delta.readUInt32LE(0);
  const {parts,size,target,base:original} = JSON.parse(delta.subarray(4,head));
  assert.equal(hash(base),original);
  assert.ok(size>0 && size<=18000000);
  let src=head, dst=0;
  const model=Buffer.alloc(size);
  for(const [p,j,n] of parts) {
    assert.ok(p>=dst && j>=0 && n>0 && j+n<=base.length && p+n<=size);
    delta.copy(model,dst,src,src+p-dst);
    src+=p-dst;
    base.copy(model,p,j,j+n);
    dst=p+n;
  }
  assert.equal(delta.length-src,size-dst);
  delta.copy(model,dst,src);
  assert.equal(hash(model),target);
});
