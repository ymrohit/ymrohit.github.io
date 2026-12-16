import { useState } from "react";
import { Comparison } from "./Evidence";
import measurements from "./measurements.json";
import { longRun, tiling, decoder, shortRun } from "./articles";

const {inkling}=measurements;
const two=values=>values.map(n=>n.toFixed(2));

export function Record({href,children}) {
  return <a href={href} target="_blank" rel="noreferrer" className="data-link" data-reading="source">{children} ↗</a>;
}

const readings=[
  ["Memory","memory","Peak allocation · GiB","less memory"],
  ["Training rate","speed","Training tokens per second","lower rate"],
  ["Total time","time","Entire process · seconds","less time"],
];

export function InklingResult() {
  const [selection,select]=useState(0);
  const [,key,unit,direction]=readings[selection];
  const freed=(inkling.memory[0]-inkling.memory[1]).toFixed(2);
  return <div className="inkling-result">
    <div className="figure-switch" role="group" aria-label="Compare the same Inkling runs">
      {readings.map(([name],i)=><button key={name} type="button" data-reading="chart"
        aria-pressed={selection===i} onClick={()=>select(i)}>{name}</button>)}
    </div>
    <div className="measure" role="status" aria-atomic="true">
      <h3>{Math.abs(inkling.changes[selection])}% <em>{direction}</em></h3>
      <Comparison labels={["Original","Packed"]} values={two(inkling[key])} unit={unit}/>
    </div>
    <p>Keeping the fixed weights compressed freed {freed} GiB. The final trained weights matched byte for byte.</p>
    <div className="trade-note">
      <div><b>{Math.abs(inkling.changes[1])}% fewer</b><span>tokens per second after warm-up</span></div>
      <div><b>{Math.abs(inkling.changes[2])}% sooner</b><span>to finish the entire job, including setup</span></div>
    </div>
    <small>Three pairs of 200 updates on one H200. Each percentage is the median of the paired changes.</small>
    <Record href={longRun}>Check the three pairs</Record>
  </div>;
}

function Memory({short}) {
  if (!short) return <InklingResult/>;
  const values=inkling.short;
  return <>
    <h3>{(values[0]-values[1]).toFixed(2)} <em>GiB freed</em></h3>
    <Comparison labels={["Stock","Packed"]} values={two(values)} unit="Peak allocation · 16 updates · H200"/>
    <small>Three pairs of runs. Measured from loading through training.</small>
    <Record href={shortRun}>Run records</Record>
  </>;
}

function Packed() {
  return <>
    <h3>Decode <em>on demand</em></h3>
    <div className="storage-schematic">
      <div className="storage-caption"><b>Stock</b><span>All experts stay expanded</span></div>
      <div className="expert-banks expanded-banks" aria-hidden="true">
        {[0,1,2,3,4].map(i=><span key={i}>BF16</span>)}
      </div>
      <div className="storage-caption"><b>Packed</b><span>Decode one projection</span></div>
      <div className="expert-banks frozen-banks" aria-hidden="true">
        {[0,1,2,3,4].map(i=><span key={i}><i/></span>)}
      </div>
      <div className="one-projection" aria-hidden="true"><i/><span>BF16</span><i/></div>
      <div className="storage-caption"><span>NVFP4 / MXFP8</span><span>Attention adapters</span></div>
    </div>
    <small>The frozen experts stay packed. Only the adapters are trained. Block sizes are schematic.</small>
    <Memory short={false}/>
  </>;
}

function Tiling() {
  return <>
    <h3>1,152 <em>columns</em></h3>
    <div className="tile-key"><b>256 per tile</b><span>128 left over</span></div>
    <div className="tile-path wide-tiles" aria-hidden="true">
      {[0,1,2,3,4].map(i=><i key={i} style={{"--i":i}}/>)}
    </div>
    <div className="tile-key"><b>128 per tile</b><span>9 fit exactly</span></div>
    <div className="tile-path" aria-hidden="true">
      {Array.from({length:9},(_,i)=><i key={i} style={{"--i":i}}/>)}
    </div>
    <p>The final partial tile sent the old decoder down a slower path. Changing the width kept all 24 down projections on the fused path.</p>
    <Comparison values={two(inkling.tileSpeed)} labels={["Original","128 wide"]} unit="Warm attended tokens/s · both packed"/>
    <small>Two pairs on H200. The comparison isolates tile width.</small>
    <Record href={tiling}>Packed implementations</Record>
  </>;
}

function Timing() {
  const [n,set]=useState(0);
  const {speed,time}=n?inkling.pairs[n-1]:inkling;
  return <>
    <h3>Speed <em>vs. duration</em></h3>
    <div className="figure-switch" role="group" aria-label="Timing comparison">
      {["Medians","Pair 1","Pair 2","Pair 3"].map((label,i)=><button key={i} type="button"
        aria-pressed={i===n} onClick={()=>set(i)} data-reading="chart">{label}</button>)}
    </div>
    <div key={n} aria-live="polite" className="timings">
      <Comparison labels={["Stock","Packed"]} values={two(speed)} unit="Warm attended tokens/s · higher is faster"/>
      <Comparison labels={["Stock","Packed"]} values={two(time)} unit="Full process in seconds · lower is faster"/>
    </div>
    <p>Median paired change across all runs</p>
    <div className="timing-caption">
      <span><b>−{Math.abs(inkling.changes[1])}%</b> Throughput</span>
      <span><b>−{Math.abs(inkling.changes[2])}%</b> Elapsed time</span>
    </div>
    <Record href={longRun}>Timing data</Record>
  </>;
}

function Match() {
  return <>
    <h3>240 <em>of 240</em></h3>
    <p>Final adapter tensors matched byte for byte in every pair.</p>
    <div className="tensor-checks" aria-hidden="true">
      {Array.from({length:240},(_,i)=><i key={i} style={{"--i":Math.floor(i/20)+i%20}}/>)}
    </div>
    <div className="hash-rows">
      <div><span>SHA-256</span><b>Stock</b><b>Packed</b></div>
      {inkling.pairs.map(({digest},i)=><div key={i}>
        <span>Pair {i+1}</span>{["stock","packed"].map(key=><code key={key} title={digest}>{digest.slice(0,8)}…</code>)}
      </div>)}
    </div>
    <small>Adapter file hashes, abbreviated. Same seed and input order in each replay.</small>
    <Record href={longRun}>Full checksums and controls</Record>
  </>;
}

function Decoder() {
  const formats=[...new Set(inkling.decoder)];
  return <>
    <h3>0 <em>mismatches</em></h3>
    <p>110,592 sampled values on an RTX 4090</p>
    <div className="layer-checks" aria-hidden="true">
      {inkling.decoder.map((kind,i)=><i key={i} style={{"--i":i}} className={kind}>{i+1}</i>)}
    </div>
    <div className="format-key">{formats.map(f=><span key={f}><i className={f}/>
      {inkling.decoder.filter(k=>k===f).length} {f.toUpperCase()}</span>)}</div>
    <p>24 layers × 4 rows × 1,152 columns. Each decoded value matched the BF16 reference.</p>
    <small>Decoder check only. All long training runs used an H200.</small>
    <Record href={decoder}>The 24 layer checks</Record>
  </>;
}

export const inklingCharts={memory:Memory,short:()=> <Memory short/>,packed:Packed,
  parity:Match,decoder:Decoder,timing:Timing,tiles:Tiling};
