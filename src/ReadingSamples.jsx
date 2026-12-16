import { halo, library, note } from "./research";
import { rank } from "./learning";
import { chapterFor, method, mint } from "./articles";
import operators from "./kernels.json";
import { arms, inkling } from "./measurements.json";

// Three experiments at different scales. Each miniature is drawn from the
// same measurements as its full-size study. Its text carries the main result.
const trials=Object.values(arms).flat();
const means=operators.map(([,speed])=>speed);
function Miniature({caption,description,children}) {
  return <div className="article-miniature" role="img" aria-label={description} title={description}>
    {children}
    <div className="mini-caption">{caption}</div>
  </div>;
}

function range(values) {
  return Math.min(...values).toFixed(2)+"–"+Math.max(...values).toFixed(2)+"×";
}

function Operators() {
  const best=Math.max(...means), value=range(means);
  return <Miniature caption={value} description={"Five-run mean speed relative to torch.compile, "+value+". Bars start at 1×."}>
    <div className="index-operators">
      {operators.map(([key,v])=><i key={key} style={{height:(v-1)/(best-1)*100+"%"}}/>)}
    </div>
  </Miniature>;
}

function Seeds() {
  const high=Math.max(...trials), value=range(trials);
  return <Miniature caption={value} description={"Geometric mean speed relative to torch.compile across 12 runs, "+value+". Bars start at 1×."}>
    <div className="index-trials">
      {Object.entries(arms).map(([name,group])=><div key={name}>{group.map((speed,i)=>
        <i key={i} style={{height:(speed-1)/(high-1)*100+"%"}}/>)}</div>)}
    </div>
  </Miniature>;
}

function Allocation() {
  const value=Math.abs(inkling.changes[0])+"%";
  return <Miniature caption={"−"+value} description={value+" less peak allocation. Bars start at zero."}>
    <div className="index-allocation">
      {inkling.memory.map(value=><i key={value} style={{width:value/inkling.memory[0]*100+"%"}}/>)}
    </div>
  </Miniature>;
}

const readings=[
  [method,"OUROBOROS","Can a model learn from a faster kernel?",
    operators.length+" kernels beat torch.compile on average over five H200 runs. The model wrote "+operators.filter(r=>r[3]==="LM").length+".","learning","See the loop",Operators],
  [mint,"Kernel Mint","Which training method won?",
    "Four training variants, three seeds each. The results were too close to rank.","seeds","Compare runs",Seeds],
  [note("inkling"),"Halo · Inkling","Why unpack frozen weights?",
    "Peak allocation dropped from "+inkling.memory.join(" to ")+" GiB. Warm throughput fell "+Math.abs(inkling.changes[1])+"%.","memory","Trace memory",Allocation],
].map(([url,name,heading,finding,figure,label,Preview])=>({
  ...library.find(entry=>entry.url===url),name,heading,finding,figure,path:chapterFor(figure).path,label,Preview
}));

// Pass the order of the displayed studies back to the conversation model.
// “The third one” refers to the item on screen, including after personalisation.
export function readingList(records,vectors,reader) {
  const rows=rank(readings,vectors,reader);
  return rows.map(({key,figure,url})=>({
    key, id:records.find(d=>d.url===url && d.visual?.figure===figure)?.id,
  }));
}

function Papers({source}) {
  const ordered=source?.readingOrder?.map(({key})=>readings.find(item=>item.key===key)).filter(Boolean);
  return <div className="reading-samples">
    {(ordered?.length===readings.length?ordered:readings).map(({name,heading,finding,url,path,label,Preview,title,key},i)=>
      <div key={url} className="reading-sample" data-passage="method" data-interest={key}>
        <small><span aria-hidden="true">0{i+1} · </span>{name}</small>
        <h3>{heading}</h3>
        <div className="sample-findings"><p>{finding}</p><Preview/></div>
        <div className="sample-links">
          <a data-reading="method" href={"#"+path}>{label} ↓</a>
          <a data-reading="source" target="_blank" rel="noreferrer" title={title} href={url}
            aria-label={"Read "+title}>Read original ↗</a>
        </div>
      </div>)}
  </div>;
}

// Values in each group share units and a zero baseline. Different groups
// have separate scales. The machine and workload stay next to the numbers.
const series=[...new Set(halo.map(r=>r[4]))].map((unit,i)=>({
  label:["","Training · ","Tokenization · "][i],rows:halo.filter(r=>r[4]===unit),
}));
function Metric({rows,label}) {
  const max=Math.max(...rows.flatMap(r=>r.slice(2,4)));
  return <div className="workload-metric">
    <strong>{label}{rows[0][4]}</strong>
    {rows.map(([name,slug,before,after])=>
      <a key={slug} data-reading="source" data-interest={"read/"+note(slug)} href={note(slug)} target="_blank" rel="noreferrer"
        className="workload-link" title={"Open "+name+" measurements"}>
        <span>{name}&nbsp;↗</span>
        <span className="workload-pair" aria-hidden="true">
          <i style={{width:before/max*100+"%"}}/><i style={{width:after/max*100+"%"}}/>
        </span>
        <span>{before.toFixed(2)} <span aria-hidden="true">→</span><span className="sr-only"> to </span> <b>{after.toFixed(2)}</b></span>
      </a>)}
  </div>;
}

function Workloads({tokenizers=false}) {
  const shown=tokenizers ? series.slice(-1) : series;
  return <div className="workload-table">
    <div className="workload-key"><span>Stock</span><span>Optimised</span></div>
    {shown.map(({label,rows})=><Metric key={rows[0][4]} label={label} rows={rows}/>)}
    {tokenizers ? <>
      <p>The four workloads produced the same token IDs as before. Reading and writing the files still took time.</p>
      <small>On Mistral Small 4, the full process took 29.50 seconds, down from 37.70.</small>
      <a data-reading="source" href={note("mistral")} target="_blank" rel="noreferrer" className="data-link">Full timing breakdown ↗</a>
    </> : <>
      <small>Bars start at zero. Each group has its own scale. In the two memory tests, fitting into less space cost some speed.</small>
      <a data-reading="method" href={"#"+chapterFor("memory").path} className="data-link">Follow the Inkling experiment ↓</a>
    </>}
  </div>;
}

export const collections={
  readingIndex: ["Selected writing","Articles & report", Papers],
  experiments: ["Halo","Seven efficiency tests", Workloads],
  preProcessing: ["Raw tokenization","Four workloads", ()=> <Workloads tokenizers/>],
};
