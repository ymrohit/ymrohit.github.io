import { useLayoutEffect, useRef, useState } from "react";
import { ArticleFigure } from "./ArticleFigure";
import { collections } from "./ReadingSamples";
import { ArrowUpRightIcon } from "@primer/octicons-react";
import { projects, halo, note, reports, companionMeasurements } from "./research";
import { Diagram, Comparison } from "./Evidence";
import operators from "./kernels.json";
import { InklingResult } from "./Inkling";
import { OperatorField, sameSample, KernelOrigin } from "./Operators";

function External({href,children,onClick}) {
  return <a data-reading="source" href={href} target="_blank" rel="noreferrer" onClick={onClick}>{children} <ArrowUpRightIcon size={13}/></a>;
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

function Experiment({plot,onPlot}) {
  return <select data-reading="chart" value={plot} aria-label="Halo experiment" onChange={e=>onPlot(+e.target.value)}>
    {halo.map(([name],j)=><option value={j} key={name}>{name}</option>)}
  </select>;
}
function Halo({plot,cited,view}) {
  const [,slug,base,after,unit,headline,detail,branch] = halo[plot];
  const companion = companionMeasurements[slug];
  return <>
    {plot===0 ? <InklingResult/> : <div key={slug} className="measure swap">
      <h3>{headline}</h3>
      <Comparison labels={["Stock","Tuned"]} values={[base.toFixed(2),after.toFixed(2)]} unit={unit}/>
      {companion && <Comparison labels={["Stock","Tuned"]} {...companion}/>}
    </div>}
    {!cited && plot!==0 && <p>{detail}</p>}
    <details key={view.mode} open={view.mode==="source" || undefined}><summary data-reading="replay">Measurement and replay</summary><div className="links"><External href={note(slug)}>Measurement</External>
      <External href={"https://github.com/ymrohit/halo/blob/halo-"+branch+"/competition/SUBMISSION.md"}>{plot ? "Replay command" : "16-update replay"}</External></div></details>
  </>;
}

function Kernels({onOpen,view}) {
  const [n,set] = useState(0);
  const [name,mean,runs,author]=operators[n];
  function select(index) { set(index);onOpen(); }
  return <>
    <select data-reading="chart" value={n} aria-label="Kernel operator" onChange={e=>select(+e.target.value)}>
      {operators.map(([op],j)=><option value={j} key={op}>{op}</option>)}
    </select>
    <h3>{mean.toFixed(4)}× <em>on H200</em></h3>
    <KernelOrigin index={n} onPick={select}/>
    <div className="kernel-chart" data-reading="chart" aria-hidden="true" onClick={e=>{
      const box=e.currentTarget.getBoundingClientRect();
      select(Math.max(0,Math.min(operators.length-1,Math.floor((e.clientX-box.left)/box.width*operators.length))));
    }}>
      {operators.map(([op,avg,,origin],j)=><i key={op} data-origin={origin} title={op+" · "+avg+"×"} style={{"--i":j,height:(avg-1)*92+"%"}} className={n===j ? "chosen":""}/>)}
    </div>
    <small>Each bar shows the gain over the PyTorch compiler at 1×. The number is the mean of five runs.</small>
    <p>All 69 beat the compiler at the tested size. When I varied the input size for the later 37, the compiler won 51 of 440 tests.</p>
    <details key={view.mode} open={view.mode==="method" || undefined}><summary data-reading="method">Five runs · {author==="LM" ? "model-written" : "seed"}</summary>
      <p>{name} ran at {runs.map(v=>v.toFixed(4)+"×").join(", ")}. The mean minus one population standard deviation had to beat torch.compile with max-autotune at 1×.</p>
    </details>
    <div className="links"><External href={reports+"rebench_stability_v2.json"}>All 345 measurements</External>
      <External href={reports+"rebench_shapes_v2_qwen3.6-27b.md"}>Shape tests</External></div>
  </>;
}

function Evaluation() {
  const {history,checks,indirect} = __INTERVIEW_METRICS__;
  const launch=history[0];
  const current=history.at(-1);
  const {matched,total}=current.all;
  return <div className="measure release-metrics">
    <h3><span className="sr-only">From </span>{launch.all.matched} <span aria-hidden="true">→</span>
      <span className="sr-only"> to </span> <strong>{matched}</strong>
      <small>Matches on the same {total} questions across {history.length} releases</small>
    </h3>
    <Comparison labels={history.map(version=>version.label)} values={history.map(v=>String(v.all.matched))}
      scale={total}/>
    <small>Exact topics or a correct decline. Follow-ups rose from {launch.followups.matched} to {current.followups.matched} out of {current.followups.total}.</small>
    <a href="/work/profile-reasoner/#questions">Inspect all {total} questions →</a>
    <div className="record-test">
      <a data-reading="source" href="/work/profile-reasoner/#checks">
        <b>{checks.exact} / {checks.total}</b> Source checks →
      </a>
      <small>Across five development tests, the model missed {checks.total-checks.exact} questions. It declined {checks.correct_declines} of {checks.unsupported} unsupported requests.</small>
    </div>
    <a className="followup-study" data-reading="method" href="/work/profile-reasoner/#follow-ups">
      <b>{indirect.matched_both} / {indirect.details}</b> Indirect follow-ups →
    </a>
    <small>I left the project name out. See which details the reader found and where it lost track.</small>
  </div>;
}

export function WorkProof({records,view,plate,sequence,report,finding,question,matched,cited,item,plot,onPlot,read,visit,skip,related,focusQuestion}) {
  const root=useRef(null);
  useLayoutEffect(()=>{
    if (root.current) root.current.scrollTop=0;
  },[plate,plot,finding?.id,report?.url]);
  const guide=collections[plate];
  if (guide) return <article ref={root} className="proof swap" data-view={view.mode} data-study={item.id}>
    <div className="proof-heading"><strong>{guide[0]}</strong><small>{guide[1]}</small></div>
    <ArticleFigure figure={plate} source={finding} records={records}/>
  </article>;
  const study = projects.includes(item);
  const detail = report?.url===finding?.url && finding;
  const recorded = item.chart==="operators" && sameSample(finding?.visual);
  const chart = !report && (!question || matched || recorded || item.chart==="evaluation") && item.chart;
  return <article className="proof swap" ref={root} data-study={item.id} data-view={view.mode}>
    <div className="proof-heading"><strong>{item.name}</strong>
      <small>{sequence ? "Chapter "+String(sequence[0]).padStart(2,"0")+" / "+String(sequence[1]).padStart(2,"0") :
        report ? "Published report" : chart || plate ? "Recorded results" : "Project evidence"}</small></div>
    {/* Keep keyboard focus when a detailed answer turns into a comparison. */}
    {(plate ? !sequence && item.chart==="workloads" : chart==="workloads") && <Experiment plot={plot} onPlot={onPlot}/>}
    {plate ? <ArticleFigure figure={plate} source={finding} records={records}/> :
      chart==="workloads" ? <Halo view={view} plot={plot} cited={cited}/> :
      chart==="evaluation" ? <Evaluation/> :
      chart==="operators" ? <Kernels view={view} onOpen={()=>visit(item.key)}/> :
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
    {!plate && item.relatedLinks?.length>0 && <details key={view.mode} open={view.mode==="source" || undefined}><summary data-reading="source">More sources</summary>
      <div className="links">{item.relatedLinks.map(link=><External key={link.url} href={link.url}>{link.label}</External>)}</div></details>}
    <div className="links primary-links" data-series={!!sequence}>
      {study && <a href={"/work/"+item.id+"/"}>Full study →</a>}
      {item.sourceUrl && <External href={item.sourceUrl}>{item.linkLabel||"Open collection"}</External>}
    </div>
    {!sequence && !plate && read && read.url!==report?.url && <div className="connection">
      <div><small>Related reading</small><button onClick={skip}>Another</button></div>
      <External href={read.url} onClick={()=>visit(read.key)}>{read.title}</External>
    </div>}
    {!sequence && related && !(question && finding?.visual?.figure) && <button className="ask-next" onClick={()=>focusQuestion(related.text)}>Ask · {related.text} →</button>}
  </article>;
}
