import { useState } from "react";
import data from "./measurements.json";
import { Record } from "./Inkling";
import { ShapeMap } from "./ShapeMap";
import { method, mint, ablations } from "./articles";

function Learning() {
  const stages=[
    ["Propose","Sample several programs for the same operation."],
    ["Check","Compile and compare each result with PyTorch."],
    ["Time","Benchmark correct programs on the GPU."],
    ["Learn","Train on a verified winner and repeat."],
  ];
  return <>
    <h3>The referee <em>teaches</em></h3>
    <div className="cycle">
      <ol>{stages.map(([title,copy],i)=><li key={title} style={{"--i":i}}>
        <span aria-hidden="true">{i+1}</span>
        <div><b>{title}</b><p>{copy}</p></div>
      </li>)}</ol>
      <svg className="feedback-path" viewBox="0 0 36 180" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 1 176 H 15 Q 29 176 29 162 V 18 Q 29 4 15 4 H 3" pathLength="1"/>
        <path d="M 8 1 L 2 4 L 8 7" pathLength="1"/>
      </svg>
    </div>
    <small>The model writes the program. A separate evaluator decides whether it earns a reward.</small>
    <Record href={method}>How the loop works</Record>
  </>;
}

function Judge() {
  return <>
    <h3>30 <em>test cases</em></h3>
    <p>A working referee needs to reject fast, wrong answers. Three deliberately faulty programs put it to the test.</p>
    <div className="control-list">
      {[
        ["Only one shape works","Also check unfamiliar dimensions."],
        ["It reuses an old answer","Change the input and check the output again."],
        ["It changes its input","Check that the original data is intact."],
      ].map(([title,text],i)=><div key={title} style={{"--i":i}}>
        <div><b>{title}</b><small>{text}</small></div><span>Rejected</span>
      </div>)}
    </div>
    <small>The full suite passed on an RTX 4090 and an H200.</small>
    <Record href={mint}>Testing the referee</Record>
  </>;
}

const armNames=["Full loop","No feedback","Distillation only","No learning"];
function Seeds() {
  const [seed,setSeed]=useState(0);
  return <>
    <h3>12 <em>of 12</em></h3>
    <p>Every run beat the compiler on average. The variants were too close to call a winner.</p>
    <div className="seed-plot">
      <div className="point-axis"><span>1×</span><span>1.08×</span><span>1.16×</span></div>
      {Object.entries(data.arms).map(([key,runs],i)=><div className="arm" key={key}>
        <div className="arm-heading"><span>{armNames[i]}</span><b>{runs[seed].toFixed(3)}×</b></div>
        <div className="seed-track" aria-hidden="true">
          <i style={{left:(Math.min(...runs)-1)*625+"%",width:(Math.max(...runs)-Math.min(...runs))*625+"%"}}/>
          {runs.map((v,j)=><span key={j} data-active={seed===j} style={{left:(v-1)*625+"%","--i":i}}/>)}
        </div>
      </div>)}
    </div>
    <div className="figure-switch" role="group" aria-label="Select training seed">
      {[0,1,2].map(i=><button type="button" key={i} data-reading="chart" aria-pressed={i===seed} onClick={()=>setSeed(i)}>Seed {i}</button>)}
    </div>
    <small>MiniCPM5-1B · one RTX 4090. Dots show the geometric mean across six operations for each seed.</small>
    <Record href={ablations}>The full ablation</Record>
  </>;
}

function Overflow() {
  return <>
    <h3>8 <em>of 8 valid</em></h3>
    <div className="valid-eight" aria-hidden="true">{Array.from({length:8},(_,i)=>
      <i key={i} style={{"--i":i}}>✓</i>)}</div>
    <p>Softplus fusions on the second pass. Training on verified winners helped the model handle inputs large enough to cause numerical overflow.</p>
    <small>This counts valid programs. Measuring speed is a separate step.</small>
    <Record href={method}>Learning a new pattern</Record>
  </>;
}

function Scope() {
  return <>
    <h3>One <em>baseline</em></h3>
    <p>Fusing memory-bound operations can reduce trips to GPU memory.</p>
    <div className="comparison-scope"><b>Measured against</b><span>torch.compile max-autotune</span>
      <b>Outside this comparison</b><span>cuBLAS · FlashAttention · vendor libraries</span></div>
    <Record href={method}>Scope of the experiment</Record>
  </>;
}
function Probes() {
  return <>
    <h3>69 <em>repeated</em></h3>
    <div className="probe-points" aria-hidden="true">{Array.from({length:76},(_,i)=>
      <i key={i} data-repeat={i<69} style={{"--i":Math.floor(i/4)}}/>)}</div>
    <div className="shape-legend"><span>69 repeated</span><span>7 single trials</span></div>
    <p>The five-run set excludes one-off tests on operations the model had never trained on.</p>
    <Record href={mint}>How the 76 break down</Record>
  </>;
}

export const kernelCharts={learning:Learning,judge:Judge,seeds:Seeds,overflow:Overflow,limits:Scope,
  shapeGrid:ShapeMap,firstGrid:()=> <ShapeMap first/>,probes:Probes};
