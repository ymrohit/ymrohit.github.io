import { useState } from "react";
import operators from "./kernels.json";
import { moved } from "./input";

const authored = operators.filter(([, , , author])=>author==="LM").length;
export function KernelOrigin({index,onPick}) {
  return <div className="origin-key" role="group" aria-label="Explore by author">
    {[["LM",authored,"AI-written"],["seed",operators.length-authored,"starting examples"]].map(([key,total,label])=>
      <button key={key} type="button" data-reading="chart" aria-pressed={operators[index][3]===key}
        onClick={()=>onPick(operators.findIndex(op=>op[3]===key))}>
        <span aria-hidden="true" data-origin={key}/>{total} {label}
      </button>)}
  </div>;
}

export function sameSample(visual) {
  return visual?.kind==="stability" && Number(visual.values[1])===operators.length &&
    Number(visual.values[0])===authored;
}

// This compact preview is part of the same project button on phones.
// Each mark uses distance from parity, on the same scale as the large plot.
const preview = operators.map(([,mean],i)=>`M${2*i+1} 30v${-Math.round(300*(mean-1)/1.1)/10}`).join("");
export function KernelPreview() {
  return <span className="kernel-preview">
    <svg aria-hidden="true" viewBox={`0 0 ${2*operators.length} 30`} preserveAspectRatio="none">
      <path d={preview} stroke="currentColor" strokeWidth="1.45" fill="none"/>
    </svg>
    <span><b>{operators[0][1].toFixed(3)}×</b> best 5-run mean</span>
  </span>;
}

// All views share the same 69 measured means. The selected bar follows the
// pointer while the native range input also supports touch and arrow keys.
export function OperatorField({index,inspect}) {
  const [name,mean,,author] = operators[index];
  return <div className="plot-field">
    <div className="kernel-chart" aria-hidden="true">{operators.map(([op,avg,,origin],i)=>
      <i data-origin={origin} key={op} style={{"--i":i,height:((avg-1)/1.1)*100+"%"}} className={i===index?"chosen":""}/>)}</div>
    <input type="range" data-reading="chart" aria-label="Explore kernel speedups" min={0} max={operators.length-1} value={index}
      aria-valuetext={name+" "+mean+" times baseline, "+(author==="LM"?"model-written":"seed kernel")}
      onChange={e=>inspect(+e.target.value)}
      onPointerMove={e=>{
        if (e.pointerType!=="mouse" || !moved(e)) return;
        const box=e.currentTarget.getBoundingClientRect();
        inspect(Math.max(0, Math.min(operators.length-1, Math.floor((e.clientX-box.left)/box.width*operators.length))));
      }}/>
  </div>;
}

export function StabilityPlot() {
  const [index,inspect]=useState(0);
  const [name,mean,,author]=operators[index];
  return <div className="stability">
    <OperatorField index={index} inspect={inspect}/>
    <div className="operator-readout">
      <code>{name}</code><b>{mean.toFixed(3)}×</b>
    </div>
    <small>{author==="LM"?"Model-written":"Seed kernel"} · 5-run mean vs torch.compile</small>
  </div>;
}
