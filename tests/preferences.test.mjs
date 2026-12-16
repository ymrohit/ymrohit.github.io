import { test } from "node:test";
import assert from "node:assert/strict";
import { observe, passage, initialReading, presentation } from "../src/reading.js";
import { companion, fresh, unit, distinctIllustrations } from "../src/learning.js";

test("format predictions can change their mind without a topic or a user profile",()=>{
  let state=initialReading();
  const predict=()=>presentation(state).mode;
  assert.equal(predict(),"balanced");
  for(const ms of [20,360,60000,NaN]) assert.equal(passage(state,ms,24,"prose"),state);
  for(const ms of [800,910,770]) state=passage(state,ms,24,"prose");
  assert.equal(predict(),"brief");
  for(let i=0;i<3;i++) state=observe(state,"method",1);
  assert.equal(predict(),"method");
  assert.equal(state.count,6);
  for(let i=0;i<8;i++) state=observe(state,"source",1);
  assert.equal(predict(),"source");
  assert.deepEqual(Object.keys(state).sort(),["count","covariance","weights"]);
  assert.equal(presentation(initialReading()).mode,"balanced");
});

test("a few sustained reads can favour detail without a button press",()=>{
  let state=initialReading();
  for (let i=0;i<3;i++) state=passage(state,8500,23,"prose");
  assert.equal(presentation(state).mode,"method");
  assert.equal(presentation(observe(initialReading(),"chart",1)).mode,"chart");
  for (let i=0;i<1000;i++) state=observe(state,["method","source","chart","brief"][i%4],i%3?-1:1);
  const entries=[...state.weights,...state.covariance.flat()];
  assert.ok(entries.every(Number.isFinite));
  assert.ok(state.covariance.every((row,i)=>row[i]>0));
  assert.ok(entries.every(v=>Math.abs(v)<2));
});

test("additional reading stays close to the cited record and cannot cross sources",()=>{
  const rows=[["a","public"],["b","different"],["c","public"],["d","public"]]
    .map(([id,url])=>({id,url,visual:{kind:"compare"}}));
  const index={"record/a":unit([1,0]),"record/b":unit([1,0]),"record/c":unit([0,1]),"record/d":unit([.9,.1])};
  const state=fresh();
  const deep=presentation(observe(initialReading(),"method",1));
  assert.equal(companion(rows[0],rows,index,state,deep),rows[3]);
  assert.equal(companion(rows[0],rows,index,state,presentation(initialReading())),null);
  assert.equal(companion(rows[0],rows,index,{...state,seen:["record/d"]},deep),null);
  assert.equal(companion(rows[0],rows,index,{...state,enabled:false},deep),null);
});

test("invalid timing and gesture values cannot corrupt preferences",()=>{
  const state=initialReading();
  for (const invalid of [Infinity,NaN,-Infinity]) {
    assert.equal(observe(state,"source",1,invalid),state);
    assert.equal(observe(state,"chart",invalid),state);
    assert.equal(passage(state,6000,invalid,"prose"),state);
  }
  assert.equal(observe(state,"constructor",1),state);
});

test("a featured study shows distinct measurements in learned order",()=>{
  const v={kind:"count",labels:["Studies"],values:["5"]};
  const rows=[{id:"first",visual:{...v,figure:"overview"}},{id:"copy",visual:{...v}},
    {id:"other",visual:{...v,labels:["Studies checked"]}},
    {id:"same chart",visual:{...v,figure:"overview",labels:["Comparisons"]}}];
  assert.deepEqual(distinctIllustrations(rows).map(r=>r.id),["first","other"]);
  assert.deepEqual(distinctIllustrations(rows.reverse()).map(r=>r.id),["same chart","other","copy"]);
});
