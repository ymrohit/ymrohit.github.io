import { useState } from "react";
import { ArrowUpRightIcon } from "@primer/octicons-react";
import operators from "./kernels.json";
import { byId } from "./data";
import { topics } from "./Library";

const reports = "https://github.com/ymrohit/ouroboros-kernelsmith/blob/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/";
const note = name => "https://ymrohit-halo-competition-entries.static.hf.space/opt-" + name + ".html";
const speed = "million tokens/s · 16 CPUs";
const halo = [
  ["Inkling Mini", "inkling", 53.63, 22.66, "GiB peak allocation · 1 H200", "57.74% less memory",
    "I kept frozen weights packed through 200 updates. All 240 trained tensors matched byte for byte in three paired runs. Warm throughput fell 3.05%.", "inkling-mini-fused-down"],
  ["GPT-OSS", "gpt-oss", 81.77, 44.82, "GiB peak allocation · 1 H200", "45.2% less memory",
    "I shared the teacher’s weights across 16 distillation updates. The whole job took 137.8 seconds, up from 53.8. This trade makes sense when memory is the constraint.", "gpt-oss-shared-teacher"],
  ["Nemotron Lightning", "nemotron", 5, 5.51, "rated completions/s/GPU · 8 H200s", "10.20% more throughput",
    "Two Triton kernels reduced repeated matrix copies during offline GRPO training. I saw a gradient spike in two runs. A fresh seed kept the speed gain without the spike.", "nemotron-offline-grpo"],
  ["Mistral Small 4", "mistral", 4.77, 7.45, speed, "56.26% faster tokenization",
    "I batched documents before calling the Rust tokenizer. The whole process went from 37.70 to 29.50 seconds. Other stages still take time.", "mistral-tokenization"],
  ["Qwen3-4B", "hf", 3.88, 5.66, speed, "45.85% faster tokenization",
    "The first comparison was too noisy. For the repeat I fixed six launches per version and a 10% noise limit in advance.", "hf-qwen-tokenization"],
  ["Muse Spark Open", "meta", 4.22, 6.48, speed, "53.30% faster tokenization",
    "The same patch also ran on Muse Glimmer. Its apparent gain was smaller than the timing noise there.", "meta-tokenization"],
  ["Gemma", "gemma", 3.58, 4.91, speed, "37.20% faster tokenization",
    "The comparison produced the same 103,527,061 token IDs. The first trial was inconclusive, so I repeated it with interleaved launches on a fresh host.", "gemma-tokenization"],
];

function External({href,children}) {
  return <a className="text-link" href={href} target="_blank" rel="noreferrer">{children} <ArrowUpRightIcon size={14}/></a>;
}

function Halo({signal}) {
  const [i, set] = useState(0);
  const [,slug,base,after,unit,headline,detail,branch] = halo[i];
  return <div className="bench-body">
    <div>
      <label>Halo experiment<select value={i} onChange={e => {set(+e.target.value); signal({tags:topics.halo});}}>
        {halo.map(([name],j) => <option value={j} key={name}>{name}</option>)}
      </select></label>
      <div className="bars">
        <small>{unit}</small>
        {[base,after].map((v,j) => <div key={v}><span>{j ? "Optimised" : "Stock"}</span>
          <i style={{width: v / Math.max(base,after)*100+"%"}}/><strong>{v.toFixed(2)}</strong></div>)}
      </div>
    </div>
    <div aria-live="polite"><h3>{headline}</h3><p>{detail}</p>
      <div className="controls"><External href={note(slug)}>Methods and measurements</External>
        <External href={"https://github.com/ymrohit/halo/blob/halo-"+branch+"/competition/SUBMISSION.md"}>{i ? "Replay command" : "16-update replay"}</External></div>
    </div>
  </div>;
}

function Kernels({signal}) {
  const [n, set] = useState(0);
  const [name, mean, runs, author] = operators[n];
  const select = index => {set(index); signal({tags:topics["ouroboros-kernelsmith"]});};
  return <div className="bench-body">
    <div><label>Operator · {n+1} of {operators.length}
      <select value={n} onChange={e => select(+e.target.value)}>
        {operators.map(([op],j) => <option value={j} key={op}>{op}</option>)}
      </select></label>
      <div className="kernel-chart" aria-hidden="true" onClick={e => {
        const box = e.currentTarget.getBoundingClientRect();
        select(Math.min(operators.length-1, Math.floor((e.clientX-box.left)/box.width*operators.length)));
      }}>
        {operators.map(([op,avg],j) => <i key={op} title={op+" · "+avg+"×"} style={{height:(avg-1)*92+"%"}} className={n===j ? "chosen":""}/>)}
      </div>
      <small>1× baseline · 69 operators sorted by mean speedup</small>
    </div>
    <div aria-live="polite">
      <small>{author === "LM" ? "Model-written" : "Seed kernel"} · {name}</small>
      <h3>{mean.toFixed(4)}× on H200</h3>
      <div className="trials">{runs.map((v,i) => <div key={i}><small>Run {i+1}</small>{v.toFixed(4)}×</div>)}</div>
      <p>65 model-written kernels and four seeds beat torch.compile with max-autotune. For each operator, the mean speedup minus one population standard deviation had to exceed 1×.</p>
      <External href={reports+"rebench_stability_v2.json"}>All 345 measurements</External>
    </div>
  </div>;
}

export function Benchmarks({signal, chart, choose}) {
  return <section className="chapter" id="benchmarks">
    <div className="section-intro">
      <p className="eyebrow">Recorded experiments · GPU and CPU</p>
      <h2>Speed and memory.</h2>
      <p>Explore the measurements from my training runs and kernel tests. The charts use published data. No GPU benchmark runs on your device.</p>
    </div>
    <div className="bench">
      <div className="switches">{["Halo","KernelSmith"].map(name => <button key={name} aria-pressed={chart === name} onClick={() => choose(name)}>{name}</button>)}</div>
      {chart === "Halo" ? <Halo signal={signal}/> : <Kernels signal={signal}/>}
    </div>
  </section>;
}

const misses = [
  ["GPT-OSS saved memory but took longer", "Sharing weights cut peak allocation by 45.2%. The 16-update job went from 53.8 to 137.8 seconds. When I knew the batches in advance, caching teacher outputs was faster.", note("gpt-oss")],
  ["Gemma’s first timing was inconclusive", "A 41.12% raw gain came with 79.88% timing noise. I repeated the test on a fresh host with interleaved cold launches. The repeat measured 37.20%.", note("gemma")],
  ["Muse Glimmer fell inside the noise", "A tokenizer change that helped Muse Spark Open had no clear benefit on Glimmer. I limited the speedup claim to Spark.", note("meta")],
  ["KernelSmith lost 51 of 440 shape tests", "Across the 37 additional kernels, 46 losses occurred at 16,384 × 2,048. The five-run result only covers the headline shape. Check your own dimensions before choosing a kernel.", reports+"rebench_shapes_v2_qwen3.6-27b.md"],
  ["ORCA returned wider prediction sets", "In my NeurIPS hackathon reproduction, ORCA returned wider sets than PCP at comparable coverage on all three datasets. This comparison is specific to those datasets.", byId("neurips").relatedLinks[3].url],
  ["The browser model confused two credentials", "The model found my Microsoft database credential when asked about Azure Solutions Architect. That credential doesn’t establish Azure certification. I publish every prediction, including this miss.", "https://github.com/ymrohit/ymrohit.github.io/blob/main/ml/results.json"],
];

export function Failures() {
  return <section className="chapter lab" id="limits">
    <div className="section-intro"><p className="eyebrow">Limitations</p><h2>Where it <br/>fell short.</h2></div>
    <div className="failures">{misses.map(([title,detail,url]) => <details key={title}>
      <summary>{title}</summary><p>{detail}</p><External href={url}>Read the evidence</External>
    </details>)}</div>
  </section>;
}
