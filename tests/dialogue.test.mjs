import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";

const digest=data=>createHash("sha256").update(data).digest("hex");
const json=async path=>JSON.parse(await readFile(path));
const comparisons=[
  ["tests/discussions.txt","ml/discussion-results.json","020bce0d3fda891cb08036dbe0c83060f34736b1e1d12f164cd6922602c9a064"],
  ["tests/visits.txt","ml/visit-results.json","72b7e870274480d4af99d8ccdd03b9d55975624566668a4481b7203f98d3bf66"],
  ["tests/sessions.txt","ml/session-results.json","28a0b6fedc87657a61b885bb3719b02832e900a41299c485b3fa90b93dad8bd2"]
];

for (const [suite,reportPath,reserve] of comparisons) {

  test(suite+" uses the same browser files and model as this checkout",async()=>{
    const result=await json(reportPath);
    const manifest=await json("ml/dialogue-models.json");
    const graph=await readFile("public/v3/dialogue.onnx");
    assert.equal(manifest.bytes,graph.length);
    assert.equal(manifest.sha256,digest(graph));
    assert.equal(manifest.window,8);
    const reader=await json("ml/list-model.json");
    const model=await readFile("public/v3/positions.onnx");
    assert.equal(reader.bytes,model.length);
    assert.equal(reader.sha256,digest(model));
    assert.equal(reader.window,manifest.window);
    assert.equal(reader.slots,3);
    assert.equal(result.current.files["/v3/positions.onnx"],reader.sha256);
    for (const [name,hash] of Object.entries(reader.encoder))
      assert.equal(digest(await readFile("public/v3/"+name)),hash);
    assert.ok(manifest.members.every(m=>m.rows>0 && m.params>0));
    assert.equal(result.current.files["/v3/dialogue.onnx"],manifest.sha256);
    for(const path of ["/profile-worker.js", "/v3/evidence.json", "/v3/reader.bin", ...["/first-reader.js","/spelling.js","/v3/first.bin","/v3/letters.bin","/v3/requests.bin","/v3/spelling.json"]])
      assert.ok(result.current.files[path],path);
    for(const [path,hash] of Object.entries(result.current.files)){
      assert.equal(digest(await readFile("public"+path)),hash,path);
    }
    assert.equal(result.baseline_commit,"05560602e73a4241d2d4b663b53363706ce22d41");
    assert.equal(result.previous.files["/profile-worker.js"],"41de57a141de00130bfc1a2a4cca8b69ce21507d3b80695a0676635bf6d8927f");
  });

  test(suite+" resolves references against the answers each worker actually gave",async()=>{
    const report=await json(reportPath);
    const input=await readFile(suite);
    assert.equal(report.suite,suite);
    assert.equal(digest(input),report.sha256);
    assert.equal(report.sha256,reserve);
    const groups=input.toString().trim().split("\n\n").map(g=>g.split("\n"));
    const publicIds=new Set((await json("public/v3/evidence.json")).map(r=>r.id));
    for(const version of ["previous","current"]) {
      const {metrics,predictions}=report[version];
      let idx=0;
      for (const [group,questions] of groups.entries()) {
        const previous=[];
        for(const [i,line] of questions.entries()) {
          const r=predictions[idx++];
          assert.deepEqual([r.group,r.turn,r.reference+"|"+r.q],[group+1,i+1,line]);
          const expected=new Set();
          for(const id of r.reference.split(" ")) {
            if(id==="-")continue;
            if(!id.startsWith("@")){
              assert.ok(publicIds.has(id));
              expected.add(id);
              continue;
            }
            const [turn,slot]=id.slice(1).split(".").map(Number);
            assert.ok(turn>0 && turn<=i && slot>0 && slot<=3);
            // A missing earlier slot is still an unmet request.
            expected.add(previous[turn-1][slot-1] || id);
          }
          assert.deepEqual(r.expected,[...expected].sort());
          assert.ok(r.predicted.length<=3 && r.predicted.every(id=>publicIds.has(id)));
          assert.equal(new Set(r.predicted).size,r.predicted.length);
          assert.equal(r.exact,r.predicted.length===expected.size && r.predicted.every(id=>expected.has(id)));
          previous.push(r.predicted);
        }
      }
      assert.equal(predictions.length,idx);
      const count=f=>predictions.filter(f).length;
      const sorted=predictions.map(r=>r.ms).sort((a,b)=>a-b);
      assert.deepEqual(metrics,{
        total:idx,exact:count(r=>r.exact),
        followups:count(r=>r.turn>1),followup_exact:count(r=>r.turn>1 && r.exact),
        supported:count(r=>r.expected.length),supported_exact:count(r=>r.expected.length && r.exact),
        overlap:count(r=>r.predicted.some(id=>r.expected.includes(id))),
        declined_supported:count(r=>r.expected.length && !r.predicted.length),
        unsupported:count(r=>!r.expected.length),correct_declines:count(r=>!r.expected.length && r.exact),
        positional:count(r=>r.reference.includes("@")),positional_exact:count(r=>r.reference.includes("@") && r.exact),
        median_ms:(sorted[Math.floor((idx-1)/2)]+sorted[Math.floor(idx/2)])/2
      });
    }
  });
}

test("indirect follow-ups keep both the supplied history and the real two-turn results",async()=>{
  const input=await readFile("tests/cases/indirect.txt");
  const rows=input.toString().split("\n").filter(s=>s && !s.startsWith("#"));
  const result=await json("ml/indirect-results.json");
  const docs=await json("public/v3/evidence.json");
  const titles=new Map(docs.map(r=>[r.id,r.title]));
  assert.equal(digest(input),"8a327525b9c8291c5bdd0f62399dcb10891d223553a4a0fb90840a7be9d6b9d9");
  assert.equal(result.promptsSha256,digest(input));
  assert.deepEqual(result.files,(await json("ml/launch-results.json")).versions.at(-1).files);
  assert.equal(result.predictions.length,rows.length);
  const counts={details:0,retained:0,matched_first:0,matched_both:0,controls:0,controls_retained:0};
  for(const [i,p] of result.predictions.entries()){
    assert.deepEqual(rows[i].split("|"),[p.source,p.detail?"+":"-",p.question]);
    assert.equal(p.intro,"Tell me about "+titles.get(p.source));
    assert.ok(titles.has(p.source));
    for (const ids of [p.first,p.second,p.supplied]){
      assert.ok(ids.length<=3 && new Set(ids).size===ids.length && ids.every(id=>titles.has(id)));
    }
    const held=ids=>ids.length===1 && ids[0]===p.source;
    if (p.detail) {
      counts.details++;
      counts.retained+=Number(held(p.supplied));
      counts.matched_first+=Number(held(p.first));
      counts.matched_both+=Number(held(p.first) && held(p.second));
    } else {
      counts.controls++;
      counts.controls_retained+=Number(held(p.supplied));
    }
  }
  assert.deepEqual(result.counts,counts);
});
