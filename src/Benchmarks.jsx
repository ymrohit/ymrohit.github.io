import { useState } from "react";
import { ArrowUpRightIcon } from "@primer/octicons-react";
import { award, career, studies, halo, note, reports } from "./research";
import operators from "./kernels.json";

function External({href,children,onClick}) {
  return <a href={href} target="_blank" rel="noreferrer" onClick={onClick}>{children} <ArrowUpRightIcon size={13}/></a>;
}

export function KernelFeature() {
  const [index, inspect] = useState(0);
  const [name,mean,,author] = operators[index];
  return <div className="kernel-feature swap">
    <div className="feature-cap"><strong>KernelSmith</strong><small>H200 · 5 runs</small></div>
    <h2>{operators.length} <em>kernels</em></h2>
    <p>All beat <code>torch.compile</code> with max-autotune. My model wrote 65. Four came from the seed set.</p>
    <div className="feature-chart">
      <div className="chart-axis" aria-hidden="true"><span>2×</span><span>1.5×</span><span>1×</span></div>
      <div className="plot-field">
        <div className="kernel-chart" aria-hidden="true">{operators.map(([op,avg],i)=>
          <i key={op} style={{height:((avg-1)/1.1)*100+"%"}} className={i===index?"chosen":""}/>)}</div>
        <input type="range" aria-label="Explore kernel speedups" min={0} max={operators.length-1} value={index}
          aria-valuetext={name+" "+mean+" times baseline"} onChange={e=>inspect(+e.target.value)}
          onPointerMove={e=>{
            if (e.pointerType!=="mouse") return;
            const box=e.currentTarget.getBoundingClientRect();
            inspect(Math.max(0, Math.min(operators.length-1, Math.floor((e.clientX-box.left)/box.width*operators.length))));
          }}/>
      </div>
    </div>
    <div className="chart-readout"><div><code>{name}</code><small>{author==="LM"?"Model-written":"Seed kernel"}</small></div><strong>{mean.toFixed(3)}×</strong></div>
    <a className="study-link" href="/work/ouroboros-kernelsmith/">Read the study <ArrowUpRightIcon size={16}/></a>
  </div>;
}

function Bars({rows,unit}) {
  const max = Math.max(...rows.map(([,value])=>value));
  return <div className="bars">
    {rows.map(([label,value,display]) => <div key={label}><span>{label}</span>
      <div><i style={{width:value/max*100+"%"}}/></div><strong>{display||value.toFixed(2)}</strong></div>)}
    <small>{unit}</small>
  </div>;
}

function Halo({plot,onPlot,cited}) {
  const [,slug,base,after,unit,headline,detail,branch] = halo[plot];
  return <>
    <select value={plot} aria-label="Halo experiment" onChange={e=>onPlot(+e.target.value)}>
      {halo.map(([name],j)=><option value={j} key={name}>{name}</option>)}
    </select>
    <h3>{headline}</h3>
    <Bars rows={[[ "Stock",base ],["Optimised",after]]} unit={unit}/>
    {!cited && <p>{detail}</p>}
    <details><summary>Measurement and replay</summary><div className="links"><External href={note(slug)}>Measurement</External>
      <External href={"https://github.com/ymrohit/halo/blob/halo-"+branch+"/competition/SUBMISSION.md"}>{plot ? "Replay command" : "16-update replay"}</External></div></details>
  </>;
}

function Kernels({onOpen}) {
  const [n,set] = useState(0);
  const [name,mean,runs,author]=operators[n];
  function select(index) { set(index);onOpen(); }
  return <>
    <select value={n} aria-label="Kernel operator" onChange={e=>select(+e.target.value)}>
      {operators.map(([op],j)=><option value={j} key={op}>{op}</option>)}
    </select>
    <h3>{mean.toFixed(4)}× <em>on H200</em></h3>
    <div className="kernel-chart" aria-hidden="true" onClick={e=>{
      const box=e.currentTarget.getBoundingClientRect();
      select(Math.max(0,Math.min(operators.length-1,Math.floor((e.clientX-box.left)/box.width*operators.length))));
    }}>
      {operators.map(([op,avg],j)=><i key={op} title={op+" · "+avg+"×"} style={{height:(avg-1)*92+"%"}} className={n===j ? "chosen":""}/>)}
    </div>
    <small>1× baseline · torch.compile max-autotune</small>
    <p>65 model-written kernels and four seeds passed the five-run stability check. Across a separate shape test, the compiler won 51 of 440 comparisons.</p>
    <details><summary>Five runs · {author==="LM" ? "model-written" : "seed"}</summary>
      <p>{name} ran at {runs.map(v=>v.toFixed(4)+"×").join(", ")}. The mean minus one population standard deviation had to exceed 1×.</p>
    </details>
    <div className="links"><External href={reports+"rebench_stability_v2.json"}>All 345 measurements</External>
      <External href={reports+"rebench_shapes_v2_qwen3.6-27b.md"}>Shape tests</External></div>
  </>;
}

const visuals = {
  "profile-reasoner": <><h3>33 of 36</h3>
    <div className="dots" aria-label="33 exact source sets and 3 misses">{Array.from({length:36},(_,i)=><i key={i} className={i<33 ? "hit":""}/>)}</div>
    <small>Exact source selections · Earlier profile data</small>
    <p>The three planners reuse their transformer blocks four times. They picked the expected sources on 33 of 36 new questions. The previous version scored 32. Both missed a question about my master’s degree.</p>
    <External href="https://github.com/ymrohit/ymrohit.github.io/blob/main/ml/results.json">See the three misses</External></>,
  "crucible-studio": <><h3>+13.3 points</h3>
    <Bars rows={[["Initial",39.2,"39.2%"],["Repaired",52.5,"52.5%"]]} unit="Gemma 4 31B · pass@1 across three seeds"/>
    <p>Blind tests and repair improved results across 40 coding problems. In a separate test, four applications passed Docker integration checks, up from zero.</p></>,
  "experience": <><h3>5 Slack agents</h3>
    <p>Staff use them daily at Xeal Pharma. A read-only MCP server gives the agents access to company data.</p>
    <Bars rows={[["Before",10,"5–10 s"],["After",2,"1–2 s"]]} unit="Production page loads · upper end of each range"/>
    <p>I also built Dax, the Django platform behind manufacturing workflows.</p>
    <a href="#experience">See both roles at Xeal →</a></>,
  "neurips": <><h3>16 of 16</h3><small>RaZeR perplexities reproduced · A100</small>
    <p>The token-window hashes also matched. In a separate study I found a counterexample to a cycling claim in reinforcement learning.</p></>,
  "docathon-2026": <><h3>#1 worldwide</h3><p>47 points from 19 merged documentation pull requests. I led the PyTorch repository and tied for the ExecuTorch lead.</p></>,
  "studies": <><h3>15 logbooks</h3><p>{studies.description} {studies.detail}</p></>,
};

export function WorkProof({report,detail,cited,item,plot,onPlot,read,visit,skip,related,focusQuestion}) {
  const study = ![award,career,studies].includes(item);
  return <article className="proof swap" data-study={item.id}>
    <div className="proof-heading"><strong>{item.name}</strong>
      <small>{["halo","ouroboros-kernelsmith","crucible-studio","profile-reasoner","neurips"].includes(item.id) ? "Recorded results" : item.eyebrow || "From my work"}</small></div>
    {report ? <>
       <h3 className="report-name">{report.title}</h3>
       {detail && <p>{detail.text}</p>}
       <External href={report.url}>Read the report</External>
     </> : item.id==="halo" ? <Halo plot={plot} onPlot={onPlot} cited={cited}/> :
      item.id==="ouroboros-kernelsmith" ? <Kernels onOpen={()=>visit(item.key)}/> :
      visuals[item.id] || <><h3>{item.metric}</h3><p>{item.detail}</p></>}
    {item.id==="neurips" && <details><summary>All five submissions</summary><div className="links">{item.relatedLinks.map(link=><External key={link.url} href={link.url}>{link.label}</External>)}</div></details>}
    <div className="links primary-links">
      {study && <a href={"/work/"+item.id+"/"}>Full study →</a>}
      {item.sourceUrl && <External href={item.sourceUrl}>{item.linkLabel||"Open collection"}</External>}
    </div>
    {read && read.url!==report?.url && <div className="connection">
      <div><small>Related reading</small><button onClick={skip}>Another</button></div>
      <External href={read.url} onClick={()=>visit(read.key)}>{read.title}</External>
    </div>}
    {related && <button className="ask-next" onClick={()=>focusQuestion(related.text)}>Ask · {related.text} →</button>}
  </article>;
}
