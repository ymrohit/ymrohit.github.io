import { collections } from "./ReadingSamples";
import { reproductionCharts } from "./Reproductions";
import { kernelCharts } from "./KernelStudy";
import { inklingCharts, Record } from "./Inkling";
import { Diagram, Comparison } from "./Evidence";
import { workloads, stories } from "./articles";
import { halo, note, companionMeasurements } from "./research";

// The first two comparisons below show separate, matched experiments on
// separate hosts. No run timings are inferred from a headline percentage.
const repeats={
  gemmaNoise:{name:"Gemma",slug:"gemma",trials:[[41.12,79.88],[37.20,3.24]],time:["46.05","37.90"]},
  qwenNoise:{name:"Qwen3-4B",slug:"hf",trials:[[28.81,76.11],[45.85,2.86]],time:["42.25","33.60"]},
};
function Noise({trial}) {
  const {name,slug,trials,time}=trial;
  return <>
    <h3>{name} <em>retested</em></h3>
    <p>The first gain was smaller than the timing noise. A repeat on a fresh host used six launches per version.</p>
    {trials.map(([gain,margin],i)=><Comparison key={i} labels={["Gain","Noise"]}
      values={[gain.toFixed(2)+"%",margin.toFixed(2)+"%"]} unit={i?"Planned repeat":"First comparison"}/>)}
    <small>Full process on the repeat · {time[0]} → {time[1]} seconds.</small>
    <Record href={note(slug)}>Why I repeated it</Record>
  </>;
}
function Workload({index}) {
  const [name,slug,a,b,unit,headline]=halo[index];
  const companion=companionMeasurements[slug];
  return <>
    <h3>{headline}</h3>
    <Comparison labels={["Stock","Tuned"]} values={[a.toFixed(2),b.toFixed(2)]} unit={unit}/>
    {companion && <Comparison labels={["Stock","Tuned"]} {...companion}/>}
    <Record href={note(slug)}>{name} measurement</Record>
  </>;
}

const charts={
  ...kernelCharts,...inklingCharts,...reproductionCharts,
  qwenNoise:()=> <Noise trial={repeats.qwenNoise}/>,
  gemmaNoise:()=> <Noise trial={repeats.gemmaNoise}/>,
  firstStep:()=> <>
    <h3>6.36 <em>seconds sooner</em></h3>
    <Comparison labels={["Stock","Batched"]} values={["59.32","52.96"]} unit="Raw text to first update · seconds"/>
    <small>This run used Ministral 3B. The tokenizer-only comparison used Mistral Small 4.</small>
    <Record href={note("mistral")}>Timing the first step</Record>
  </>,
  batches:()=> <>
    <h3>One call <em>per batch</em></h3>
    <div className="batching-view" aria-hidden="true">
      {[1,2].map(k=><div key={k}><div>{Array.from({length:6},(_,i)=><i key={i}/>)}</div>
        <span>↓</span><b>{k===1?"One call per document":"One grouped call"}</b></div>)}
    </div>
    <p>I passed groups of documents to the tokenizer and wrote straight to Arrow. The Mistral runs produced the same 104,641,091 IDs.</p>
    <small>Illustrative batch. A character cap limited memory use for long inputs.</small>
    <div className="measure"><Workload index={3}/></div>
  </>,
  sharing:()=> <>
    <h3>One copy <em>when identical</em></h3>
    <div className="sharing-view"><b>Frozen student base</b><span aria-hidden="true">↓</span>
      <div><span>Shared tensors</span><span>Patch differences</span></div>
      <span aria-hidden="true">↓</span><b>Teacher with its own output head</b>
    </div>
    <p>Both 20B models fit on one H200. Reconstructing layers cost time.</p>
    <Comparison labels={["Stock","Shared"]} values={["53.8","137.8"]} unit="Seconds · 16 updates"/>
    <Record href={note("gpt-oss")}>The teacher patch</Record>
  </>,
  matrix:()=> <>
    <h3>23 <em>Mamba layers</em></h3>
    <div className="sharing-view"><b>One shared matrix</b><span aria-hidden="true">↓</span>
      <div><span>Forward pass</span><span>Backward pass</span></div></div>
    <p>The two Triton kernels apply the decay for each head without copying the shared matrix for every head.</p>
    <Record href={note("nemotron")}>The scan implementation</Record>
  </>,
  spike:()=> <>
    <h3>Update <em>82</em></h3>
    <p>Two tuned runs had an unusually large gradient at the same update. The spike didn’t recur on a new seed.</p>
    <Comparison labels={["Run 1","Run 2","Run 3"]} values={["5.512","5.523","5.513"]} unit="Tuned throughput · rated completions/s/GPU"/>
    <small>Throughput alone would have missed the instability.</small>
    <Record href={note("nemotron")}>Training records</Record>
  </>,
};

export function hasChart(key) {
  return Object.hasOwn(charts,key) || Object.hasOwn(collections,key) || workloads.includes(key);
}

export function ArticleFigure({figure,source,records}) {
  const Content=charts[figure] || collections[figure]?.[2];
  const index=workloads.indexOf(figure);
  const caption=Object.values(stories).flat().find(([id])=>id===figure)?.[1];
  return <div key={figure} className="article-figure swap" data-figure={figure} aria-label={caption}
      role={caption?"group":undefined}>
      {Content ? <Content records={records} source={source}/> : index>=0 ? <Workload index={index}/> : source ? <Diagram visual={source.visual}/> : null}
  </div>;
}
