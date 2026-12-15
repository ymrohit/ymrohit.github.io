import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fresh, update, rank, closest, unit } from "../src/learning.js";
import { byId, selectedWork } from "../src/data.js";
import { caseHtml } from "../scripts/studies.mjs";

const library = ["x","y","xy"].map(key=>({key}));
const index = {x:unit([1,0]),y:unit([0,1]),xy:unit([1,1]),z:unit([-1,-1])};

test("positive evidence changes rank, a skip reverses it, text is excluded", () => {
  const a = update(fresh(), {ids:["y"], question:"private", job:"private"}, index);
  assert.equal(a.weights[1], .625);
  assert.equal(rank(library,index,a)[0].key,"y");
  assert.equal(JSON.stringify(a).includes("private"),false);
  const b = update(a, {ids:["y"], type:"skip"}, index);
  assert.ok(b.weights[1] < 0);
  assert.equal(rank(library,index,b)[0].key,"x");
  assert.deepEqual(update(b,{type:"reset"}),fresh());
  assert.equal(closest(library,index,["z"]),null);
  assert.equal(closest(library,index,["x","y"]).key,"xy");
});

test("semantic neighbours work for arbitrary new content and IDs", () => {
  const data = {...index, neverSeen:unit([.03,.89]), extra:unit([.002,.97])};
  const a = update(fresh(),{ids:["neverSeen"]},data);
  assert.equal(rank([{key:"x"},{key:"extra"}],data,a)[0].key,"extra");
  assert.equal(update(a,{ids:["job description"]},data),a);
});

test("reading pauses get less weight, never repeat in a row and opt-out clears memory",()=>{
  const a=update(fresh(),{type:"dwell",ids:["y"]},index);
  assert.ok(a.weights[1]>0 && a.weights[1]<.625);
  assert.equal(update(a,{type:"dwell",ids:["y"]},index),a);
  assert.equal(rank(library,index,a,[],true)[0].key,"xy");
  const off = update(a,{type:"toggle"});
  assert.deepEqual(off,{...fresh(),enabled:false});
  assert.equal(update(off,{ids:["x"]},index),off);
  assert.deepEqual(update(off,{type:"toggle"}),fresh());
  assert.deepEqual(rank(library,index,off,["y"]),library);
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
