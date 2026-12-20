import { pageMetadata } from "./page-metadata.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fresh, update, rank, closest, unit, prioritise, examplesFor } from "../src/learning.js";
import { cvHtml, summary } from "../scripts/profile.mjs";
import { byId, profile, selectedWork } from "../src/data.js";
import { caseHtml, interview } from "../scripts/studies.mjs";
import { escape } from "../scripts/study-figures.mjs";
import { panelShare } from "../src/layout.js";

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

test("the static CV keeps exactly one public mail link usable without a decoding script",async()=>{
  const records=JSON.parse(await readFile("public/v3/evidence.json","utf8"));
  const html=cvHtml(await readFile("index.html","utf8"),records);
  const mail='<a href="mailto:'+profile.email+'">'+profile.email+'</a>';
  assert.equal(html.split("<!--email_off-->").length,2);
  assert.ok(html.includes("<!--email_off-->"+mail+"<!--/email_off-->"));
  pageMetadata(html);
  assert.ok(!summary(records).includes("email_off"));
});

test("every study renders without JavaScript and has a unique canonical URL",async () => {
  const template = await readFile("index.html","utf8");
  for(const id of selectedWork){
    const page = caseHtml(id,template);
    assert.ok(page.includes("https://ymrohit.com/work/"+id+"/"));
    assert.ok(page.includes(byId(id).title));
    pageMetadata(page);
    if (id==="profile-reasoner") {
      let total=0, exact=0, unsupported=0, correct_declines=0;
      for (const name of ["session","visit","discussion","interview","field"]) {
        const path = "ml/"+name+"-results.json";
        assert.ok(page.includes("https://github.com/ymrohit/ymrohit.github.io/blob/main/"+path));
        const {current:{metrics,predictions}} = JSON.parse(await readFile(path,"utf8"));
        assert.ok(page.includes(metrics.total+" prompts"));
        assert.ok(page.includes(metrics.exact+" / "+metrics.total));
        for (const p of predictions) {
          const ids = Array.isArray(p.expected) ? p.expected : p.expected==="-" ? [] : p.expected.split(" ");
          const match = ids.length===p.predicted.length && ids.every(id=>p.predicted.includes(id));
          total++;
          exact+=Number(match);
          unsupported+=Number(!ids.length);
          correct_declines+=Number(!ids.length && match);
          if (!match) assert.ok(page.includes(escape(p.q)));
        }
      }
      assert.deepEqual(interview.checks,{exact,total,unsupported,correct_declines});
      assert.ok(page.includes(exact+" / "+total));
      assert.ok(page.includes("https://github.com/ymrohit/ymrohit.github.io/blob/main/ml/launch-results.json"));
      const [launch]=interview.history, current=interview.history.at(-1);
      assert.ok(page.includes("From "+launch.all.matched+" to "+current.all.matched+" matches"));
      const [overview,questions] = page.split('<section id="questions">');
      assert.equal(overview.split('class="turn-check"').length-1,total-exact);
      assert.equal(questions.split('class="turn-check"').length-1,current.all.total);
      assert.ok(!page.includes(">Previous<"));
    }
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

test("the last thing read changes priority only within the supplied evidence",()=>{
  const docs = [library[0],library[1],{key:"z"}];
  const first=update(fresh(),{ids:["y"],type:"open"},index);
  const second=update(first,{ids:["x"],type:"dwell"},index);
  assert.deepEqual(prioritise(docs,index,first),[library[1]]);
  assert.deepEqual(prioritise(docs,index,second),[library[0]]);
  assert.deepEqual(prioritise(docs,index,update(second,{type:"reset"})),[]);
  assert.equal(docs[0].key,"x");
});

test("related skills use whole terms in separate public records and follow the local ranking",()=>{
  const source={id:"base",visual:{kind:"terms",values:["SQL","Django","LoRA"]}};
  const docs=[
    {id:"x",text:"PostgreSQL on Docker and django",url:"a"},
    {id:"y",text:"SQL reports",url:"b"},
    {id:"z",text:"Django and LoRA.",url:"c"},
  ];
  const vectors={"record/base":index.xy,"record/x":index.xy,"record/y":index.x,"record/z":index.y};
  const visit=key=>update(fresh(),{type:"open",ids:[key]},vectors);
  const view=state=>examplesFor(source,docs,vectors,state);
  assert.deepEqual(view(visit("record/y")).map(x=>x.terms),[["SQL"],["Django","LoRA"]]);
  assert.deepEqual(view(visit("record/z")).map(x=>x.terms),[["Django","LoRA"],["SQL"]]);
  assert.deepEqual(examplesFor(source,docs.slice(0,2),vectors,fresh()),[]);
});

test("layout inference handles malformed measurements and only predicts within measured bounds",async()=>{
  const {mean,std,splits}=JSON.parse(await readFile("src/layout.json","utf8"));
  assert.equal(panelShare(null),null);
  assert.equal(panelShare([]),null);
  assert.equal(panelShare(mean.map(()=>NaN)),null);
  const shares=Array.from({length:64},(_,i)=>panelShare(mean.map((x,k)=>x+std[k]*Math.sin(k+i))));
  assert.ok(shares.every(share=>share>=Math.min(...splits) && share<=Math.max(...splits)));
  assert.ok(new Set(shares).size>1);
});
