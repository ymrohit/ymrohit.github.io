import { useEffect, useState } from "react";
import { ArrowRightIcon, PlayIcon, StopIcon } from "@primer/octicons-react";

// The static version is available on first paint. If the worker receives a
// revised corpus, respect removed records and any invalidated notes.
const opening=__OPENING_RECORDS__;
export function highlights(records) {
  return records.length ? opening.map(row=>records.find(r=>r.id===row.id)).filter(r=>r?.plain) : opening;
}

function outcome([low,high],time) {
  return time<low ? "Waiting" : time<high ? "May be ready" : "Ready";
}

export function WaitComparison({source, compact=false}) {
  const [time, setTime] = useState(2);
  const [playing,play] = useState(false);
  const [open,setOpen] = useState(false);
  const [reduce,reduceMotion] = useState(false);
  const visual=source?.visual;
  const intervals=visual?.values.map(s=>s.split("–").map(Number));
  const end=intervals?.[0][1];
  useEffect(()=>{
    const pref=matchMedia("(prefers-reduced-motion: reduce)");
    const read=()=>{
      reduceMotion(pref.matches);
      if (pref.matches) play(false);
    };
    read();
    pref.addEventListener("change",read);
    return ()=>pref.removeEventListener("change",read);
  },[]);
  useEffect(()=>{
    if (!playing) return;
    const start=performance.now();
    let frame;
    const tick=now=>{
      const elapsed=Math.min(end,Math.max(0,(now-start)/1000));
      setTime(elapsed);
      if (elapsed>=end) play(false);
      else frame=requestAnimationFrame(tick);
    };
    const cancel=()=>play(false);
    frame=requestAnimationFrame(tick);
    document.addEventListener("visibilitychange",cancel);
    return ()=>{
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange",cancel);
    };
  },[playing,end]);
  if (!source?.plain || visual?.kind!=="compare" || !end || intervals.length!==2) return null;
  const [old,now]=visual.values;
  const tickTime=playing ? Math.floor(time*10)/10 : time;
  const display=tickTime.toFixed(1).replace(/\.0$/,"");
  const chart=<div className="time-comparison">
    <div className="wait-scale" style={{"--cursor":time/end}}>
      {intervals.map(([start,finish],i)=><div className="wait-row" key={i}>
        <div><b>{i===0?"Before":"After"}</b><span>{visual.values[i]} seconds</span></div>
        <div className="wait-track" aria-hidden="true">
          <i style={{"--lo":start/end,"--hi":finish/end}}/>
          <span/>
        </div>
      </div>)}
      <input aria-label="Explore page wait time" aria-valuetext={display+" seconds. Before, "+outcome(intervals[0],time)+". After, "+outcome(intervals[1],time)}
        type="range" min="0" max={end} step="0.1" data-reading="chart" value={tickTime}
        onPointerDown={()=>play(false)} onKeyDown={()=>play(false)}
        onChange={e=>{play(false);setTime(Number(e.target.value));}}/>
      <div className="wait-ticks" aria-hidden="true">{[0,.2,.4,.6,.8,1].map(f=><span key={f}>{f*end}s</span>)}</div>
    </div>
    <div className="wait-summary">
      <strong>At {display}s</strong>
      <span>Before · {outcome(intervals[0],time)}</span>
      <span>After · {outcome(intervals[1],time)}</span>
    </div>
    <div className="wait-links">
      {!reduce && <button type="button" data-reading="chart" onClick={()=>{if(!playing)setTime(0);play(!playing);}}>
        {playing?<StopIcon size={16}/>:<PlayIcon size={16}/>}{playing?"Stop":"Replay "+end+" seconds"}
      </button>}
      <a href={source.url} data-reading="source">View role <ArrowRightIcon size={15}/></a>
    </div>
  </div>;
  if (compact) return <div className="short-wait">
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <span>Production page loads</span><b>{old}s → {now}s</b><span aria-hidden="true">{open?"−":"+"}</span>
    </button>
    {open && chart}
  </div>;
  return <article className="wait-feature proof">
    <div className="feature-cap"><strong>Production page loads</strong><small>Xeal Pharma</small></div>
    <h2>{now}<span> seconds</span></h2>
    <p>I cut the wait for a page to open on the production floor from {old} seconds to {now}.</p>
    {chart}
  </article>;
}
