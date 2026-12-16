import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { grids, move } from "../src/shapes.js";
import { chapterAt, chapterPath, chapterFor, chaptersFor, openingCandidates, owner, stories } from "../src/articles.js";
import measurements from "../src/measurements.json" with {type:"json"};
import kernels from "../src/kernels.json" with {type:"json"};
import docs from "../public/v3/evidence.json" with {type:"json"};
import observations from "../src/reproductions.json" with {type:"json"};

test("every article figure cites the complete, unchanged record set it illustrates",()=>{
  const sources=new Map(docs.map(d=>[d.id,[d.id,d.title,d.text,d.url]]));
  assert.equal(sources.size,docs.length);
  assert.equal(owner("unknown"),null);
  assert.equal(owner(undefined),null);
  const charts=docs.filter(d=>d.visual?.figure);
  for(const d of charts) {
    const {figure,requires,signature}=d.visual;
    assert.equal(requires[0],d.id);
    assert.ok(requires.every(id=>sources.has(id)));
    const content=JSON.stringify([figure,requires.map(id=>sources.get(id))]);
    assert.equal(createHash("sha256").update(content).digest("hex"),signature,d.id);
    assert.ok(owner(figure),figure);
  }
  for(const [id,series] of Object.entries(stories)) {
    assert.deepEqual(chaptersFor({id},docs),series);
    assert.deepEqual(chaptersFor({id},[]),[]);
    assert.equal(new Set(series.map(row=>row[0])).size,6);
    for(const [figure,title,body,more,url] of series) {
      assert.equal(owner(figure),id);
      const path=chapterPath(id,figure);
      assert.deepEqual(chapterAt(path),{project:id,figure,path});
      assert.deepEqual(chapterFor(figure),{path,title});
      assert.ok(title&&body&&more&&new URL(url).protocol==="https:");
    }
  }
});

test("two separate shape sweeps cover all 69 operators with no missing or duplicate marks",()=>{
  const seen=new Set();
  for(const [part,grid] of grids.entries()) {
    const {major,points,losses,defaultPoint}=grid;
    assert.equal(points.length,[376,440][part]);
    const ops=new Set(points.map(p=>p.name));
    assert.equal(ops.size,[32,37][part]);
    ops.forEach(name=>{assert.ok(!seen.has(name));seen.add(name);});
    assert.equal(new Set(points.map(p=>[p.name,p.type,p.m,p.n].join("."))).size,points.length);
    assert.ok(points.every(p=>Number.isFinite(p.value)&&p.value>0&&p.value!==1));
    assert.equal(losses,[38,51][part]);
    assert.equal(major.find(g=>g.key==="16,384 × 2,048").losses,[30,46][part]);
    assert.equal(points[defaultPoint].value,Math.min(...points.map(p=>p.value)));
  }
  assert.deepEqual(seen,new Set(kernels.map(([name])=>name)));
});

test("keyboard navigation visits every cell in the same order as the plot",()=>{
  for(const grid of grids) {
    const {lines,points}=grid;
    assert.deepEqual(lines.flat(),points);
    for (const [index,p] of points.entries()) {
      assert.equal(p.index,index);
      assert.equal(move(grid,index,"Home"),0);
      assert.equal(move(grid,index,"End"),points.length-1);
      assert.equal(move(grid,index,"Tab"),null);
      assert.equal(move(grid,index,"ArrowRight"),Math.min(index+1,points.length-1));
      assert.equal(move(grid,index,"ArrowLeft"),Math.max(index-1,0));
      for(const [key,shift] of Object.entries({ArrowDown:1,ArrowUp:-1,PageUp:-2,PageDown:2})) {
        const to=points[move(grid,index,key)];
        assert.equal(to.row,Math.max(0,Math.min(lines.length-1,p.row+shift)));
        if (lines[p.row].length===lines[to.row].length) assert.equal(to.col,p.col);
      }
    }
  }
});

test("the plots preserve seed replicates, paired timing and the two memory baselines",()=>{
  const {arms,inkling}=measurements;
  assert.equal(Object.keys(arms).length,4);
  assert.equal(Object.values(arms).flat().length,12);
  assert.ok(Object.values(arms).flat().every(x=>x>1 && x<1.16));
  assert.deepEqual(inkling.memory,[53.63,22.66]);
  assert.deepEqual(inkling.short,[51.06,20.23]);
  assert.equal(inkling.decoder.length,24);
  assert.equal(inkling.pairs.length,3);
  for(const [i,metric] of ["speed","time"].entries()) {
    const median=a=>a.sort((a,b)=>a-b)[1];
    const rows=inkling.pairs.map(pair=>pair[metric]);
    assert.deepEqual([0,1].map(i=>median(rows.map(r=>r[i]))),inkling[metric]);
    const change=median(rows.map(([x,y])=>100*(y/x-1)));
    assert.ok(Math.abs(change-inkling.changes[i+1])<.01);
  }
  for(const pair of inkling.pairs)assert.match(pair.digest,/^[a-f0-9]{64}$/);
});

test("all 6,003 loss values, quantisation rows and peaks agree with the reported comparisons",()=>{
  const {curves,peaks,quant,revisions}=observations;
  assert.equal(Object.keys(revisions).length,5);
  for(const sha of Object.values(revisions)) assert.match(sha,/^[a-f0-9]{40}$/);
  assert.deepEqual(Object.keys(curves),["1.0","1.01","1.02"]);
  for(const values of Object.values(curves)) {
    assert.equal(values.length,2001);
    assert.ok(values.every(v=>v>=0 && Number.isFinite(v)));
  }
  assert.ok(Math.max(...curves["1.0"])<1e-20);
  assert.deepEqual(peaks,[1279,663]);
  assert.deepEqual(["1.01","1.02"].map(k=>curves[k].indexOf(Math.max(...curves[k]))),peaks);
  assert.equal(Object.values(quant).flat().length,16);
  for(const rows of Object.values(quant)) {
    assert.deepEqual(rows.map(row=>row[0]),["Baseline","NVFP4","FourOverSix","RaZeR"]);
    const [base,nv,four,razer]=rows.map(row=>row[2]);
    assert.ok(base<razer && razer<Math.min(nv,four));
  }
});

test("bandit means, interval widths and the six-policy counterexample stay distinct",()=>{
  const {regrets,widths,history,laps}=observations;
  assert.equal(Object.keys(regrets).length,3);
  for(const rows of Object.values(regrets)) {
    assert.deepEqual(rows.map(row=>row[0]),["HP-GP-TS","PE-GP-TS","PE-GP-UCB"]);
    assert.ok(Math.max(rows[0][1],rows[1][1])<rows[2][1]);
    assert.ok(rows.every(([,mean,se])=>mean>0 && se>0));
  }
  assert.deepEqual(Object.keys(widths),["Blog","Fb1","Fb2"]);
  for(const [orca,pcp] of Object.values(widths)) {
    assert.deepEqual([orca[0],pcp[0]],["ORCA","PCP"]);
    assert.ok(orca[1]>pcp[1] && Math.abs(orca[3]-pcp[3])<.01);
    assert.ok([orca,pcp].every(row=>Math.abs(row[3]-.9)<.01));
  }
  assert.deepEqual(history,["011","010","110","100","101"]);
  assert.deepEqual(laps,{"1":14,"8":24});
});

test("specific passages retain their own ranking vector and a supported parent headline",()=>{
  const candidates=openingCandidates(docs);
  const entries=new Map(candidates.map(row=>[row.key,row.record.id]));
  assert.equal(candidates.length,entries.size);
  assert.equal(entries.get("record/rates"),"neurips");
  assert.equal(entries.get("record/tiles"),"inkling");
  assert.equal(entries.get("record/shapes"),"kernel");
  assert.equal(entries.get("record/razer"),"razer");
  assert.ok(!openingCandidates(docs.filter(r=>r.id!=="neurips")).some(r=>r.key==="record/rates"));
});
