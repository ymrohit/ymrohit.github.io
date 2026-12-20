import { pageMetadata } from "./page-metadata.mjs";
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
  assert.equal(versions.length,8);
  assert.equal(snapshot.workers.previous.sha256,versions.at(-2).files["/profile-worker.js"]);
  assert.equal(snapshot.workers.current.sha256,versions.at(-1).files["/profile-worker.js"]);
  assert.equal(snapshot.workers.current.readerSha256,versions.at(-1).files["/v3/reader.bin"]);
  assert.notEqual(snapshot.workers.previous.sha256,snapshot.workers.current.sha256);
  assert.equal(scores.shared,51);
  assert.equal(scores.followups,33);
  assert.equal(scores.initial,12);
  assert.equal(scores.intermediate,28);
  assert.equal(scores.retained,29);
  assert.equal(scores.gains,17);
  assert.deepEqual(scores.losses,[]);
  assert.equal(indirect.predictions.filter(r=>r.detail &&
    r.first.length===1 && r.first[0]===r.source).length,32);
});

test("the conversational score requires both turns, the right evidence and the literal fact",()=>{
  assert.ok(snapshot.trials.every(r => r.openingAnswer && JSON.stringify(r.previous.first)===JSON.stringify(r.current.first)));
  const row=snapshot.trials.find(r=>r.record==="reporting" && r.target==="97 tests");
  assert.equal(passed(row,"previous"),false);
  assert.equal(passed(row,"current"),true);
  for (const change of [{first:[]},{first:["reporting","qa"]},{action:"show"},
      {answer:"No number"},{sources:["reporting","controls"]},{sources:["controls"]}]) {
    assert.equal(passed({...row,current:{...row.current,...change}},"current"),false);
  }
  const absent=snapshot.trials.find(r=>r.question===row.question && r.target===null);
  assert.equal(passed(absent,"previous"),false);
  assert.equal(passed(absent,"current"),true);
  for (const change of [{choices:["qa","reporting"]},{sources:["qa"]},{first:[]},{action:"show"}]) {
    assert.equal(passed({...absent,current:{...absent.current,...change}},"current"),false);
  }
});

test("the graphic, unsupported cases, paired answers and latency use separate denominators",()=>{
  const {previous,current,kept,supported,absent}=scores;
  assert.deepEqual([previous.matched,current.matched,kept,supported],[13,55,13,120]);
  assert.deepEqual([previous.flagged,current.flagged,absent],[28,22,60]);
  assert.deepEqual([previous.trios,current.trios],[0,10]);
  assert.deepEqual([previous.median,current.median,previous.p95,current.p95],[18,114.5,59.05,222.2]);
  assert.deepEqual([current.missedOpening,current.noSource,current.other],[15,29,21]);
  for(const stats of [previous,current])
    assert.equal(stats.matched+stats.missedOpening+stats.noSource+stats.other,supported);
  assert.equal((html.match(/class="hit"/g)||[]).length,previous.matched+current.matched);
  assert.equal((html.match(/class="miss"/g)||[]).length,2*supported-previous.matched-current.matched);
  assert.equal((html.match(/class="recorded-answers"/g)||[]).length,3);
  pageMetadata(html);
  assert.doesNotMatch(html,/\/home\/|localhost|\bclient-ui\d+/);
  assert.doesNotMatch(html,/unreleased|still an experiment/i);
  assert.match(html,/29 of 32/);
  assert.deepEqual(scores.openings,{title:73,decoy:70,unpunctuated:32});
  assert.deepEqual([scores.branches.earlier,scores.branches.ask,scores.branches.switch],[17,16,17]);
  for(const k of ["button0","button1","typed0","typed1"])assert.equal(scores.branches[k],scores.branches.ask);
  assert.equal(scores.prototype.matched,53);
  assert.deepEqual(scores.grounding.removeSentence,{n:66,anyCitation:15});
  assert.deepEqual(scores.grounding.changedValues,{n:40,both:29,stale:0});
});

test("the reviewed export stays tied to the evidence and cannot silently change the study",()=>{
  const raw=readFileSync("public/work/profile-reasoner/trials.json");
  assert.equal(createHash("sha256").update(raw).digest("hex"),"21ce01af153bed0e0e2e47a10f47ac1dcf52475536747edf4132d8cf854225aa");
  assert.equal(snapshot.comparisonSha256,"f8d22da44c5d6c7bc9b4223c44df72a493c56926c0b2f972ab271023e6fb7476");
  assert.doesNotMatch(raw.toString(),/\b(?:https?:\/\/|file:\/\/)|\/home\/|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  for (const change of [
    s=>{s.workers.previous.sha256="other";}, s=>{s.evidenceSha256="other";},
    s=>{s.trials.pop();}, s=>{s.trials[0].target="unrelated value";},
    s=>{s.trials[1].current.sources=["unrecognised"];}, s=>{s.trials[1].question="different";},
    s=>{s.trials[2].target="inserted number";}, s=>{s.workers.current.readerSha256="other";}, s=>{s.workers.current.sha256="other";},
    s=>{s.workers.current.warmMs.pop();},
  ]) {
    const copy=structuredClone(snapshot);
    change(copy);
    assert.throws(()=>scoreStudy(inputs,copy));
  }
});
