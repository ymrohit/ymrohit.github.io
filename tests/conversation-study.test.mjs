import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { scoreStudy, passed } from "../scripts/conversation-metrics.mjs";
import { caseHtml, interview } from "../scripts/studies.mjs";
import { projects } from "../scripts/cv-content.mjs";
import launch from "../ml/launch-results.json" with { type:"json" };
import indirect from "../ml/indirect-results.json" with { type:"json" };
import evidence from "../public/v3/evidence.json" with { type:"json" };
import snapshot from "../public/work/profile-reasoner/trials.json" with { type:"json" };

const inputs = {launch,indirect,evidence,checks:interview.checks};
const scores = scoreStudy(inputs);
const html = caseHtml("profile-reasoner",readFileSync("index.html","utf8"));

test("the released benchmark, the project view and the public CV use the same endpoints",()=>{
  const versions=launch.versions;
  assert.equal(interview.history.length,versions.length);
  assert.deepEqual(interview.indirect,indirect.counts);
  const cv=projects.find(p => p.links[0][0]==="profile-reasoner");
  const {matched,total}=versions.at(-1).metrics.all;
  assert.equal(cv.result,versions[0].metrics.all.matched+" to "+matched+" matches out of "+total);
  assert.ok(cv.body.includes(evidence.length+" public records"));
  assert.equal(versions.length,7);
  assert.equal(snapshot.workers.published.sha256,versions.at(-1).files["/profile-worker.js"]);
  assert.notEqual(snapshot.workers.published.sha256,snapshot.workers.prototype.sha256);
  assert.equal(scores.shared,51);
  assert.equal(scores.followups,33);
  assert.equal(scores.retained,28);
  assert.equal(scores.gains,17);
  assert.deepEqual(scores.losses.map(r=>r.source),["inkling"]);
  assert.equal(snapshot.indirect.prototype.filter((r,i)=>indirect.predictions[i].detail &&
    r.first.length===1 && r.first[0]===r.source).length,32);
});

test("the conversational score requires both turns, the right evidence and the literal fact",()=>{
  assert.ok(snapshot.trials.every(r => r.openingAnswer && JSON.stringify(r.published.first)===JSON.stringify(r.prototype.first)));
  const row=snapshot.trials.find(r=>r.record==="reporting" && r.target==="97 tests");
  assert.equal(passed(row,"published"),false);
  assert.equal(passed(row,"prototype"),true);
  for (const change of [{first:[]},{first:["reporting","qa"]},{action:"show"},
      {answer:"No number"},{sources:["reporting","controls"]},{sources:["controls"]}]) {
    assert.equal(passed({...row,prototype:{...row.prototype,...change}},"prototype"),false);
  }
  const absent=snapshot.trials.find(r=>r.question===row.question && r.target===null);
  assert.equal(passed(absent,"published"),false);
  assert.equal(passed(absent,"prototype"),true);
  for (const change of [{choices:["qa","reporting"]},{sources:["qa"]},{first:[]},{action:"show"}]) {
    assert.equal(passed({...absent,prototype:{...absent.prototype,...change}},"prototype"),false);
  }
});

test("the graphic, unsupported cases, paired answers and latency use separate denominators",()=>{
  const {published,prototype,kept,supported,absent}=scores;
  assert.deepEqual([published.matched,prototype.matched,kept,supported],[13,53,13,120]);
  assert.deepEqual([published.flagged,prototype.flagged,absent],[28,22,60]);
  assert.deepEqual([published.trios,prototype.trios],[0,9]);
  assert.deepEqual([published.median,prototype.median,published.p95,prototype.p95],[18,112.5,57,217.35]);
  assert.deepEqual([prototype.missedOpening,prototype.noSource,prototype.other],[15,29,23]);
  for(const stats of [published,prototype])
    assert.equal(stats.matched+stats.missedOpening+stats.noSource+stats.other,supported);
  assert.equal((html.match(/class="hit"/g)||[]).length,published.matched+prototype.matched);
  assert.equal((html.match(/class="miss"/g)||[]).length,2*supported-published.matched-prototype.matched);
  assert.equal((html.match(/class="recorded-answers"/g)||[]).length,3);
  assert.doesNotMatch(html,/<script|\/home\/|localhost|\bclient-ui\d+/);
  assert.match(html,/Unreleased prototype/);
});

test("the reviewed export stays tied to the evidence and cannot silently change the study",()=>{
  const raw=readFileSync("public/work/profile-reasoner/trials.json");
  assert.equal(createHash("sha256").update(raw).digest("hex"),"f8d22da44c5d6c7bc9b4223c44df72a493c56926c0b2f972ab271023e6fb7476");
  assert.doesNotMatch(raw.toString(),/\b(?:https?:\/\/|file:\/\/)|\/home\/|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  for (const change of [
    s=>{s.workers.published.sha256="other";}, s=>{s.evidenceSha256="other";},
    s=>{s.trials.pop();}, s=>{s.trials[0].target="unrelated value";},
    s=>{s.trials[1].prototype.sources=["unrecognised"];}, s=>{s.trials[1].question="different";},
    s=>{s.trials[2].target="inserted number";}, s=>{s.indirect.prototype[0].source="other";},
    s=>{s.workers.prototype.warmMs.pop();},
  ]) {
    const copy=structuredClone(snapshot);
    change(copy);
    assert.throws(()=>scoreStudy(inputs,copy));
  }
});
