import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fresh, learn, recommend } from "../src/learning.js";
import { byId, selectedWork } from "../src/data.js";
import { caseHtml } from "../scripts/studies.mjs";

const library = [
  {url:"1", tags:["vision"]}, {url:"2", tags:["GPU"]},
  {url:"3", tags:["GPU","evaluation"]},
];

test("feedback changes rank online and ignores text fields", () => {
  const a = learn(fresh, {tags:["GPU"], question:"private", job:"private"});
  assert.equal(a.weights.GPU, 0.425);
  assert.equal(recommend(a, library).url, "2");
  assert.equal(JSON.stringify(a).includes("private"),false);
  const b = learn(a, {...library[1], type:"dismiss"});
  assert.ok(b.weights.GPU < 0);
  assert.equal(recommend(b, library).url,"1");
  assert.deepEqual(learn(b, {type:"reset"}),fresh);
  assert.deepEqual(fresh.weights,{});
});

test("seen URLs rotate and turning off clears the model", () => {
  let state = fresh;
  for (let i=0; i<60; i++) state = learn(state, {url:String(i), tags:["GPU"]});
  assert.equal(state.seen.length,16);
  assert.ok(state.weights.GPU < 2);
  const off = learn(state,{type:"toggle"});
  assert.deepEqual(off,{...fresh,enabled:false});
  assert.equal(learn(off,library[0]),off);
  assert.deepEqual(learn(off,{type:"toggle"}),fresh);
});

test("every study renders without a script and has a unique canonical URL",async () => {
  const template = await readFile("index.html","utf8");
  for(const id of selectedWork){
    const page = caseHtml(id,template);
    assert.ok(page.includes("https://ymrohit.com/work/"+id+"/"));
    assert.ok(page.includes(byId(id).title));
    assert.ok(!page.includes("<script"));
  }
});

test("kernel chart reproduces recorded stability gates and authorship",async () => {
  const rows = JSON.parse(await readFile("src/kernels.json","utf8"));
  assert.equal(new Set(rows.map(([name]) => name)).size,69);
  assert.equal(rows.filter(r => r[3]==="LM").length,65);
  assert.equal(rows.filter(r => r[3]==="seed").length,4);
  for (const [name,mean,runs] of rows) {
    assert.equal(runs.length,5);
    const average = runs.reduce((a,b) => a+b)/5;
    const sd = Math.sqrt(runs.reduce((s,v) => s+(v-average)**2,0)/5);
    assert.ok(Math.abs(average-mean)<0.00011,name);
    assert.ok(average-sd>1,name);
  }
});

test("the reading catalog contains 32 distinct public entries", async () => {
  const items = JSON.parse(await readFile("src/readings.json","utf8"));
  const urls = [...items.map(r => r.url), ...byId("neurips").relatedLinks.map(r => r.url)];
  assert.equal(new Set(urls).size,32);
  for(const url of urls) assert.match(url,/^https:\/\/(huggingface.co|ymrohit-halo-competition-entries.static.hf.space)\//);
});
