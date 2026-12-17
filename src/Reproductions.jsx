import { useState } from "react";
import { moved } from "./input";
import { ArrowRightIcon } from "@primer/octicons-react";
import { Record } from "./Inkling";
import { Comparison } from "./Evidence";
import { stories, chapterPath } from "./articles";
import results from "./reproductions.json";

function TableSource({slug,file="report.json",children}) {
  const url="https://huggingface.co/spaces/Neurips-2026-MLIntern-Repro/neurips26-repro-"+
    slug+"/blob/"+results.revisions[slug]+"/results/"+file;
  return <Record href={url}>{children}</Record>;
}

function Reproductions({records=[]}) {
  const [overview,...studies]=stories.neurips;
  const available=new Set(records.map(record=>record.visual?.figure));
  return <>
    <h3>5 <em>studies</em></h3>
    <p>NeurIPS 2026 · ML Intern reproduction hackathon</p>
    <div className="study-index">
      {studies.filter(([id])=>available.has(id)).map(([id,title])=><a key={id} href={"#"+chapterPath("neurips",id)}>
        <span>{title.split(" · ")[0]}</span><ArrowRightIcon size={16}/>
      </a>)}
    </div>
    {available.has("curves") && <a className="peak-preview" href={"#"+chapterPath("neurips","curves")} data-reading="chart">
      <strong>When did training become unstable? <ArrowRightIcon size={15}/></strong>
      {results.peaks.map((step,i)=><span key={step}>
        <span>+{i+1}%</span><i aria-hidden="true" style={{"--end":step/2000}}/><b>Step {stepText(step)}</b>
      </span>)}
      <small>At 2% above the reference learning rate, the error peaked {stepText(results.peaks[0]-results.peaks[1])} steps earlier than at 1% above it. Both machines reproduced the timing.</small>
    </a>}
    <Record href={overview[4]}>Published agent trace</Record>
  </>;
}

function Selector({label,items,value,choose}) {
  return <select className="data-choice" aria-label={label} value={value} data-reading="chart"
    onChange={e=>choose(e.target.value)}>
    {Object.keys(items).map(k=><option key={k}>{k}</option>)}
  </select>;
}

function Quantisation() {
  const [setup,choose]=useState("3B WikiText-2");
  return <>
    <h3>16 <em>of 16 matched</em></h3>
    <p>RaZeR · All 16 perplexities matched on a fresh A100. The paper rounds results to two decimals.</p>
    <Selector label="Model and corpus" items={results.quant} value={setup} choose={choose}/>
    <table className="replication-table" key={setup}>
      <thead><tr><th scope="col">Format</th><th scope="col">Paper</th><th scope="col">My run</th></tr></thead>
      <tbody>{results.quant[setup].map(([name,paper,measured])=>
        <tr key={name}><th scope="row">{name}</th><td>{paper.toFixed(2)}</td><td>{measured.toFixed(5)}</td></tr>)}</tbody>
    </table>
    <small>Lower perplexity is better. RaZeR was the best of the three four-bit formats. The original baseline still scored lower.</small>
    <TableSource slug="razer">All four comparisons</TableSource>
  </>;
}

const lossY=value=>152-140*value/.0014;
const lossX=step=>step/2000*352;
const lossRows=Object.entries(results.curves).map(([multiplier,values],i)=>{
  const peak=results.peaks[i-1];
  // The range control reads every original step. Keep both peaks when
  // reducing the line to its useful horizontal resolution.
  const line=values.flatMap((y,n)=>n%4===0 || n===peak ?
    [(n===0?"M":"L")+lossX(n).toFixed(2)+" "+lossY(y).toFixed(3)] : []).join("");
  return {multiplier,values,line,peak};
});
const stepText=n=>n.toLocaleString("en-GB");
const lossText=n=>Number(n.toPrecision(4)).toExponential(3);

function Curves() {
  const [step,inspect]=useState(results.peaks[0]);
  const description=lossRows.map(({multiplier,values})=>multiplier+" times critical, loss "+lossText(values[step])).join(". ");
  return <>
    <h3>Step <em>{stepText(step)}</em></h3>
    <p>Sharpness · A higher learning rate means bigger updates. The spike in error arrived {stepText(results.peaks[0]-results.peaks[1])} steps earlier at +2% than at +1%.</p>
    <div className="loss-chart">
      <svg viewBox="0 0 352 165" aria-hidden="true">
        {[0,.0005,.001].map(y=><g key={y}>
          <path className="guide" d={"M0 "+lossY(y)+"h352"}/>
          <text x="2" y={lossY(y)-5}>{y}</text>
        </g>)}
        {lossRows.map(({line,multiplier,values,peak},i)=>
          <g key={multiplier} className={"rate-"+i}>
            <path className="trajectory" pathLength="1" d={line}/>
            {peak && <circle className="peak" r={4} cx={lossX(peak)} cy={lossY(values[peak])}/>}
          </g>)}
        <path className="locator" d={"M"+lossX(step)+" 0V154"}/>
        {lossRows.map(({multiplier,values},i)=>
          <circle className={"rate-"+i} key={multiplier} cx={lossX(step)} cy={lossY(values[step])} r={3.6}/>)}
      </svg>
      <input type="range" min="0" max="2000" step="1" value={step} onChange={e=>inspect(+e.target.value)}
        data-reading="chart" aria-label="Explore training step" aria-valuetext={"Step "+step+". "+description}
        onPointerMove={e=>{
          if (e.pointerType!=="mouse" || !moved(e)) return;
          const box=e.currentTarget.getBoundingClientRect();
          inspect(Math.max(0,Math.min(2000,Math.round(2000*(e.clientX-box.left)/box.width))));
        }}/>
    </div>
    <div className="loss-axis" aria-hidden="true"><span>0</span><span>1,000</span><span>2,000</span></div>
    <div className="loss-readout">
      {lossRows.map(({multiplier,values,peak},i)=>
        <div key={multiplier} className={"rate-"+i}><span>{multiplier}×</span>
          <b>{lossText(values[step])}</b>
          {peak ? <button type="button" data-reading="chart" aria-pressed={step===peak}
            onClick={()=>inspect(peak)}>Peak {stepText(peak)}</button> : <span>Stable</span>}
        </div>)}
    </div>
    <small>Each line shows normalised loss over 2,000 steps. Both CPUs reproduced the same peak steps. Choose a peak to inspect the readings.</small>
    <TableSource slug="sharpness" file="curves.csv">All 6,003 readings</TableSource>
  </>;
}

function Regrets() {
  const [setting,choose]=useState("Kernel");
  const rows=results.regrets[setting];
  return <>
    <h3>500 <em>seeds</em></h3>
    <p>GP Bandits · Cumulative regret after 500 choices. Lower is better.</p>
    <Selector label="Bandit setting" items={results.regrets} value={setting} choose={choose}/>
    <div className="trial-series" key={setting}>
      {rows.map(([name,mean,error],i)=><div key={name}>
        <div><b>{name}</b><span>{mean.toFixed(3)} ± {error.toFixed(3)}</span></div>
        <div className="trial-bar" aria-hidden="true"><i style={{"--i":i,width:mean/4+"%"}}/></div>
      </div>)}
    </div>
    <small>Mean ± one standard error. All settings use the same 0–400 scale. The first two methods use Thompson sampling.</small>
    <TableSource slug="bandits">Compare all settings</TableSource>
  </>;
}

function Widths() {
  const [dataset,choose]=useState("Blog");
  return <>
    <h3>ORCA <em>vs. PCP</em></h3>
    <p>Mean prediction set length across 30 independent forest fits per dataset.</p>
    <Selector label="Prediction dataset" items={results.widths} value={dataset} choose={choose}/>
    <div className="trial-series" key={dataset}>
      {results.widths[dataset].map(([name,length,error,coverage],i)=><div key={name}>
        <div><b>{name}</b><span>{length.toFixed(2)} ± {error.toFixed(2)}</span></div>
        <div className="trial-bar" aria-hidden="true"><i style={{"--i":i,width:length/12*100+"%"}}/></div>
        <small>{(100*coverage).toFixed(2)}% coverage</small>
      </div>)}
    </div>
    <small>Mean ± one standard error on a 0–12 scale. ORCA gave wider sets in all three tests at similar coverage.</small>
    <TableSource slug="orca">Length and coverage results</TableSource>
  </>;
}

function Cycle() {
  return <>
    <h3>Two <em>policies</em></h3>
    <p>Exploring Starts · Four legal starts can lead into a closed pair of policies.</p>
    <ol className="policy-path" aria-label="Sequence of policies">
      {results.history.map((policy,i)=><li key={policy} style={{"--i":i}}>
        {i>0 && <ArrowRightIcon size={13}/>}<span>{policy}</span>
      </li>)}
    </ol>
    <small>With one prior observation and the specified tie choices, this path has probability 4 in 25. Only 100 and 101 remain reachable.</small>
    <Comparison labels={["1 prior","8 priors"]} values={Object.values(results.laps).map(String)}
      unit="Runs completing a six-policy lap · out of 24" scale={24}/>
    <small>The run counts describe the simulations. The counterexample explains why a lap cannot be guaranteed.</small>
    <TableSource slug="exploring-starts" file="witness.json">Replay the four starts</TableSource>
  </>;
}

export const reproductionCharts={
  reproductions:Reproductions,quantisation:Quantisation,curves:Curves,regrets:Regrets,widths:Widths,cycle:Cycle
};
