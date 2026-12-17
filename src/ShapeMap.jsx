import { useState } from "react";
import { moved } from "./input";
import { ArrowLeftIcon, ArrowRightIcon } from "@primer/octicons-react";
import { grids, count, move } from "./shapes";
import { originalGrid, secondGrid } from "./articles";

function describe(p) {
  return [p.name,count(p.m)+" by "+count(p.n),p.type,p.value+" times compiler speed",
    p.value<1?"compiler faster":"kernel faster"].join(", ");
}

// Rows are dimensions and precision. Each mark is a single reported speed
// ratio, never an interpolation. The entire field occupies one tab stop.
function Grid({data,index,select}) {
  const {points,major,minor,rotary}=data;
  const active=points[index];
  function choose(e) {
    if (e.type==="pointermove" && e.pointerType!=="touch" && !moved(e)) return;
    // Touch captures the initial target during a slide. Recheck what is
    // under the finger without taking vertical scrolling away from the page.
    const node=e.pointerType==="touch" ? document.elementFromPoint(e.clientX,e.clientY) : e.target;
    const item=node?.closest("[data-cell]");
    if (item && e.currentTarget.contains(item)) select(Number(item.dataset.cell));
  }
  function handle(e) {
    const target=move(data,index,e.key);
    if (target===null) return;
    e.preventDefault();
    select(target);
  }
  const row=cell=><i key={cell.index} data-cell={cell.index} data-loss={cell.value<1}
    className={index===cell.index?"selected":""}
    style={{"--shade":Math.min(.94,.48+Math.abs(cell.value-1)*.64)}}/>;
  return <div className="shape-grid" role="slider" aria-label="Inspect kernel speed by shape and precision"
      tabIndex={0} aria-valuenow={index+1} aria-valuemin="1" aria-valuemax={points.length}
      aria-valuetext={describe(active)} data-reading="chart"
      onKeyDown={handle} onClick={choose} onPointerMove={choose}>
    {major.map(({rows,key,losses})=><div key={key} aria-hidden="true" className="shape-line">
      <span>{key}</span><div>{rows.map((cells,i)=><div key={i}>{cells.map(row)}</div>)}</div>
      <b className={losses?"lost":""}>{losses}</b>
    </div>)}
    <div className="shape-line rotary" aria-hidden="true">
      <span>Rotary</span><div>{rotary.map((cells,i)=><div key={i}>{cells.map(row)}</div>)}</div>
      <b className="lost">{minor.reduce((s,r)=>s+r.losses,0)}</b>
    </div>
  </div>;
}

export function ShapeMap({first=false}) {
  const [part,setPart]=useState(first?0:1);
  const data=grids[part];
  const [index,select]=useState(data.defaultPoint);
  const current=data.points[index];
  const {key,losses}=data.major.reduce((a,b)=>a.losses>b.losses?a:b);
  return <div className="heatmap">
    <div className="figure-switch" role="group" aria-label="Shape test report">
      {["First 32 kernels","Next 37 kernels"].map((label,i)=>
        <button type="button" key={i} data-reading="chart" aria-pressed={part===i} onClick={()=>{
          setPart(i);select(grids[i].defaultPoint);
        }}>{label}</button>)}
    </div>
    <h3>{data.losses} <em>of {data.points.length}</em></h3>
    <p>Compiler wins. {losses} of them came at {key}.</p>
    <div className="shape-header"><span>Shape</span><span>FP16 above BF16</span><span>Losses</span></div>
    <Grid key={part} data={data} index={index} select={select}/>
    <div className="shape-legend"><span>Kernel wins</span><span>Compiler wins</span></div>
    <div className="shape-readout" aria-hidden="true">
      <div><code>{current.name}</code><small>{count(current.m)} × {count(current.n)} · {current.type.toUpperCase()}</small></div>
      <strong className={current.value<1?"lost":""}>{current.value.toFixed(4)}×</strong>
    </div>
    <div className="cell-navigation" data-reading="chart">
      <button type="button" aria-label="Previous measurement" disabled={index===0} onClick={()=>select(index-1)}><ArrowLeftIcon/></button>
      <span aria-live="polite">{index+1} / {data.points.length}<span className="sr-only"> · {describe(current)}</span></span>
      <button type="button" aria-label="Next measurement" disabled={index===data.points.length-1} onClick={()=>select(index+1)}><ArrowRightIcon/></button>
    </div>
    <small>Speed relative to torch.compile max-autotune. Explore a mark by touch, pointer or arrow keys.</small>
    <a className="data-link" href={part?secondGrid:originalGrid} target="_blank" rel="noreferrer" data-reading="source">All {data.points.length} measurements ↗</a>
  </div>;
}
