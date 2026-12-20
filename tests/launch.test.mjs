import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";

const digest = data => createHash("sha256").update(data).digest("hex");
const raw = await readFile("tests/launch.txt","utf8");
const topicFile = await readFile("tests/launch-topics.json","utf8");
const report = JSON.parse(await readFile("ml/launch-results.json","utf8"));
const topics = JSON.parse(topicFile);
const sessions = raw.trim().split("\n\n").map(g=>g.split("\n"));
const initial = report.versions[0], current=report.versions.at(-1);

test("the comparison spans the first deployed worker, the initial V3 and today's files",async()=>{
  assert.deepEqual(report.versions.map(v=>v.commit.slice(0,7)),[
    "3c435dd","af0d40f","0c1619a","145a913","0556060","94e9a51","735d5b8","current"
  ]);
  assert.equal(initial.records,67);
  assert.equal(current.records,108);
  for(const [path,hash] of Object.entries(current.files)){
    assert.equal(digest(await readFile("public"+path)),hash,path);
  }
  const evidence=JSON.parse(await readFile("public/v3/evidence.json","utf8"));
  const currentIds = new Set(evidence.map(row=>row.id));
  assert.ok(current.predictions.every(p=>p.sources.every(id=>currentIds.has(id))));
  for(const v of report.versions){
    assert.match(v.files["/profile-worker.js"],/^[a-f0-9]{64}$/);
    const corpus=v.protocol==="text"?"/profile-reasoner-corpus.json":"/v3/evidence.json";
    assert.match(v.files[corpus],/^[a-f0-9]{64}$/);
  }
});

test("recalculate every score from frozen questions, full source sets and the era-specific key",()=>{
  assert.equal(report.questionsSha256,digest(raw));
  assert.equal(report.topicsSha256,digest(topicFile));
  assert.equal(report.questionsSha256,"eab14702bd756d1605c5c0210d66dc124bd4bb4fc3da8d6140ac41d7bf4a8399");
  assert.equal(report.topicsSha256,"e6565b7af759e530cca7a84da86c88dc08c6a88fd26bfb58d79e49ea9b0b912d");
  assert.equal(Object.keys(topics).length,16);
  assert.equal(sessions.length,20);
  assert.ok(sessions.every(g=>g.length===3));
  for(const version of report.versions){
    const family=version.protocol==="text"?"august":"v3";
    const mapping=new Map();
    for(const [topic,keys] of Object.entries(topics)){
      for(const key of keys[family]){
        assert.ok(!mapping.has(key));
        mapping.set(key,topic);
      }
    }
    let i=0;
    const totals={};
    for(const [gi,lines] of sessions.entries()){
      for(const [ti,line] of lines.entries()){
        const [target,question]=line.split("|");
        assert.ok(question.trim());
        const expected=target==="-"?[]:target.split(" ").sort();
        assert.ok(expected.every(t=>Object.hasOwn(topics,t)));
        const p=version.predictions[i++];
        assert.deepEqual([p.group,p.turn,p.expected],[gi+1,ti+1,expected]);
        const selected=Array.from(new Set(p.sources.map(id=>mapping.get(id)??"other/"+id))).sort();
        const match=selected.length===expected.length && expected.every((id,j)=>id===selected[j]);
        assert.deepEqual(p.topics,selected);
        assert.equal(p.match,match);
        for(const subset of ["all",ti?"followups":"openers",expected.length?"supported":"unsupported"]){
          totals[subset]??={matched:0,total:0};
          totals[subset].total++;
          totals[subset].matched+=Number(match);
        }
      }
    }
    assert.equal(i,version.predictions.length);
    assert.deepEqual(totals,version.metrics);
  }
});

test("a broader topic definition changes both endpoints equally",()=>{
  // Preserve the pre-run key above. This separate check never changes its scores.
  const aliases={"other/universal-router":"portfolio","other/review":"kernel"};
  const alternate=version=>version.predictions.filter(p=>{
    const mapped=[...new Set(p.topics.map(k=>aliases[k]??k))].sort();
    return JSON.stringify(p.expected)===JSON.stringify(mapped);
  }).length;
  assert.deepEqual(report.versions.map(alternate),[26,11,44,45,47,47,47,52]);
  assert.equal(alternate(current)-alternate(initial),current.metrics.all.matched-initial.metrics.all.matched);
});
