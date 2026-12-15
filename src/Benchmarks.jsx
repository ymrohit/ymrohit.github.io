import { useState } from "react";
import { ArrowUpRightIcon } from "@primer/octicons-react";
import { projects, halo, note, reports, companionMeasurements } from "./research";
import { Diagram, Comparison } from "./Evidence";
import operators from "./kernels.json";
import { OperatorField, sameSample } from "./Operators";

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
      <OperatorField index={index} inspect={inspect}/>
    </div>
    <div className="chart-readout"><div><code>{name}</code><small>{author==="LM"?"Model-written":"Seed kernel"}</small></div><strong>{mean.toFixed(3)}×</strong></div>
    <a className="study-link" href="/work/ouroboros-kernelsmith/">Read the study <ArrowUpRightIcon size={16}/></a>
  </div>;
}

function Halo({plot,onPlot,cited}) {
  const [,slug,base,after,unit,headline,detail,branch] = halo[plot];
  const companion = companionMeasurements[slug];
  return <>
    <select value={plot} aria-label="Halo experiment" onChange={e=>onPlot(+e.target.value)}>
      {halo.map(([name],j)=><option value={j} key={name}>{name}</option>)}
    </select>
    <div key={slug} className="measure swap">
      <h3>{headline}</h3>
      <Comparison labels={["Stock","Tuned"]} values={[base.toFixed(2),after.toFixed(2)]} unit={unit}/>
      {companion && <Comparison labels={["Stock","Tuned"]} {...companion}/>}
    </div>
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
      {operators.map(([op,avg],j)=><i key={op} title={op+" · "+avg+"×"} style={{"--i":j,height:(avg-1)*92+"%"}} className={n===j ? "chosen":""}/>)}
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

function Evaluation() {
  const {before, now, reportUrl} = __INTERVIEW_METRICS__;
  return <div className="measure release-metrics">
    <h3><strong>{now.exact}</strong> / {now.total}<small>Questions handled as expected</small></h3>
    <Comparison labels={["Previous","Current"]} values={[String(before.supported_exact),String(now.supported_exact)]}
      unit={"Exact source matches · "+now.supported+" answerable questions"} scale={now.supported}/>
    <Comparison labels={["Previous","Current"]} values={[String(before.correct_declines),String(now.correct_declines)]}
      unit={"Correct declines · "+now.unsupported+" unsupported questions"} scale={now.unsupported}/>
    <small>I checked both versions in Chrome against one reference per question. Both the models and the public records changed.</small>
    <External href={reportUrl}>See every prediction</External>
  </div>;
}

export function WorkProof({report,finding,question,matched,cited,item,plot,onPlot,read,visit,skip,related,focusQuestion}) {
  const study = projects.includes(item);
  const detail = report?.url===finding?.url && finding;
  const recorded = item.chart==="operators" && sameSample(finding?.visual);
  const chart = !report && (!question || matched || recorded || item.chart==="evaluation") && item.chart;
  return <article className="proof swap" data-study={item.id}>
    <div className="proof-heading"><strong>{item.name}</strong>
      <small>{report ? "Published report" : chart ? "Recorded results" : "Project evidence"}</small></div>
    {chart==="workloads" ? <Halo plot={plot} onPlot={onPlot} cited={cited}/> :
      chart==="evaluation" ? <Evaluation/> :
      chart==="operators" ? <Kernels onOpen={()=>visit(item.key)}/> :
      report ? <>
        <h3 className="report-name">{report.title}</h3>
        {detail?.visual && <div className="finding"><Diagram visual={detail.visual}/></div>}
        {!question && detail && <p>{detail.text}</p>}
        <External href={report.url}>Read the report</External>
      </> : finding ? <div className="finding swap" key={finding.id}>
        <h3 className="report-name">{finding.facet || finding.title}</h3>
        <Diagram visual={finding.visual}/>
        {!question && <p>{finding.text}</p>}
        {finding.url!==item.sourceUrl && <External href={finding.url}>See the source</External>}
      </div> : <><h3>{item.metric || item.name}</h3><p>{item.detail}</p></>}
    {item.relatedLinks?.length>0 && <details><summary>More sources</summary>
      <div className="links">{item.relatedLinks.map(link=><External key={link.url} href={link.url}>{link.label}</External>)}</div></details>}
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
