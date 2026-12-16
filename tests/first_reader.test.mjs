import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import {confident, firstReader} from "../public/first-reader.js";
import {spellingGuide} from "../public/spelling.js";

const data = file=>readFileSync("public/v3/"+file);
const lines = name=>readFileSync("tests/"+name+".txt","utf8").trim().split("\n").filter(Boolean);
const records=JSON.parse(data("evidence.json"));
const packed=data("first.bin");
const bytes=packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength);
const reader=firstReader(bytes,records);

test("Every edited reading binds its language to this exact record and link",()=>{
  for(const {id,title,text,url,plain} of records) {
    assert.ok(plain?.text && plain.why && plain.example,id);
    const input=JSON.stringify([id,title,text,url,plain.text,plain.why,plain.example]);
    assert.equal(plain.digest,createHash("sha256").update(input).digest("hex"),id);
  }
});

test("Short reader and script fit in 750 kB and support the cold-visit goal",()=>{
  assert.ok(packed.length+readFileSync("public/first-reader.js").length<=750000);
  const reverse=firstReader(bytes,[...records].reverse());
  let n=0;
  const cases=lines("cold-goals");
  for(const line of cases){
    const [expected,q]=line.split("|");
    const selected=reader(q);
    if (!confident(selected)) continue;
    n++;
    const ids=r=>r.scores.slice(0,r.count).map(x=>x.record.id);
    const key=ids(selected).sort().join(" ") || selected.action;
    assert.equal(key,expected.split(" ").sort().join(" "),q);
    assert.deepEqual(ids(reverse(q)),ids(selected),q);
  }
  assert.equal(cases.length,20);
  assert.ok(n>=18);
});

test("Unsupported questions cannot get a quick answer even as a first turn",()=>{
  let count=0;
  for(const suite of ["recruiters","field","sessions","discussions","visits"]){
    for(const row of lines(suite)){
      const [target,q]=row.split("|");
      if(target!=="-") continue;
      assert.equal(confident(reader(q)),false,q);
      count++;
    }
  }
  assert.equal(count,80);
});

test("An opening greeting and a term definition do not require the full download",()=>{
  for(const question of ["hi","hello?","where do i start","what can i ask you?"]){
    const r=reader(question);
    assert.ok(confident(r),question);
    assert.equal(r.action,"start",question);
  }
  for(const q of ["What is a GPU kernel?","What is Halo?"]){
    const r=reader(q);
    assert.ok(confident(r) && r.count===1 && r.definition>.9,q);
  }
});

test("Suggestions leave technical words, links, email and code alone",()=>{
  const check=spellingGuide(JSON.parse(data("spelling.json")),data("vocab.txt").toString().trimEnd().split("\n"));
  for(const s of ["C, C++ or C#?", "TypeScript and Node.js", "Perl or Bash?", "Is Go a fit?",
                  "Gemma, NeurIPS and PyTorch", "NumPy and pandas", "Rust or Triton?",
                  "have you used AWS Lambda?", "Did you try Azure or Docker?", "UKPostCodeIO",
                  "Kubernetes on Linux", "GitLab or GitHub?", "CUDA and NVIDIA",
                  "https://example.com/strenghts", "conatct@example.org", "if (conatct) {}"]){
    assert.equal(check(s),s);
  }
  assert.equal(check("How can I conatct you?"),"How can I contact you?");
});
