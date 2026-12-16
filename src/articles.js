import { byId } from "./data.js";
import { reports, note } from "./research.js";

const ink = "https://ymrohit-halo-competition-entries.static.hf.space/evidence/opt-inkling/inkling_memory/";
const method = "https://huggingface.co/blog/YMRohit/ouroboros";
const mint = method+"-kernel-mint";
const inkling = note("inkling");
export const originalGrid=reports+"rebench_shapes_qwen3.6-27b.json";
export const secondGrid=reports+"rebench_shapes_v2_qwen3.6-27b.json";
export const stabilitySource=reports+"rebench_stability_v2.json";
export const ablations=reports+"ablations_minicpm_multiseed.md";
export const longRun=ink+"scale/result.json.html";
export const decoder=ink+"ada-release-result.json.html";
export const tiling=ink+"ab-result.json.html";
export const shortRun=ink+"tile128-finalist.json.html";
export {method, mint};

// Each chapter introduces an actual experiment. The worker returns a verified
// figure reference with the matching evidence, never a question or topic key.
const submissions=byId("neurips");
const [razer,sharp,bandit,orca,starts]=submissions.relatedLinks.map(row=>row.url);
export const stories={
  neurips:[
    ["reproductions","Five attempts to reproduce a result",
      "For the NeurIPS 2026 ML Intern hackathon I reran published experiments with an agent. I wanted to know which claims held under the stated conditions.",
      "I submitted five studies with code, results and a record of the work the agent performed. These are hackathon submissions. The papers I tested belong to their authors.",submissions.sourceUrl,"Agent trace"],
    ["quantisation","RaZeR · Can four bits preserve accuracy?",
      "I tested two model sizes on two corpora. On all four combinations, RaZeR had lower perplexity than the other two four-bit methods.",
      "I used the same token windows for each format. On a fresh A100 the 16 window hashes and all 16 perplexities matched the first run.",razer,"Perplexity report"],
    ["curves","Sharpness · A change of one percent",
      "At the critical learning rate the weights hardly moved. A 1% increase sent the loss up at step 1,279. At 2% the peak arrived much sooner, at step 663.",
      "I compared the full 2,000-step trajectories on local and cloud CPUs. Both peaks occurred at the same steps on both machines.",sharp,"Loss curves"],
    ["regrets","GP Bandits · Which method loses less?",
      "A bandit must choose between options without knowing their rewards in advance. Both Thompson sampling methods gave up less reward on average than PE-GP-UCB in all three settings.",
      "I reused the same underlying function and noise for each method. Each comparison spanned 500 seeds. All six differences exceeded three paired standard errors.",bandit,"Bandit study"],
    ["widths","ORCA · The ordering reversed",
      "At comparable coverage, narrower prediction sets are more informative. In my rerun, ORCA’s sets were wider than PCP’s on all three datasets.",
      "I used 30 independent forest fits per dataset and the cited forest implementation. The result applies to this protocol. Other choices of sampler or solver need their own comparison.",orca,"Coverage and length"],
    ["cycle","Exploring Starts · One counterexample",
      "Even if every run you try goes through the same six policies, that doesn’t prove it has to happen. I found four legal starts that can trap the process in just two policies.",
      "With one prior observation and the specified tie choices, this path has probability 4 in 25. A second implementation checked the counterexample with exact rational arithmetic.",starts,"Counterexample and replay"],
  ],
  halo:[
    ["memory","How much space came back?",
      "On a single H200, peak allocation fell from 53.63 to 22.66 GiB. That freed 30.97 GiB during a 200-update training run.",
      "I filled every input to 1,024 attended tokens and included loading in the peak. The shorter 16-update trial used a different workload.",longRun,"The paired runs"],
    ["packed","Why keep frozen weights expanded?",
      "I was training the attention adapters. The frozen experts still occupied memory in BF16, even when the model wasn’t using them.",
      "I left the original NVFP4 and MXFP8 weights packed. I decoded one projection when it was needed and kept the original scaling and rounding order.",inkling,"The packed approach"],
    ["tiles","The last 128 columns",
      "Each down projection is 1,152 columns wide. Four 256-column tiles left a gap. Halo fell back to a slower path on all 24 projections.",
      "Nine 128-column tiles fit exactly. To isolate this change, I timed two versions that both kept the weights packed.",tiling,"Tile comparison"],
    ["parity","Would it learn the same thing?",
      "I repeated the training in three pairs at the same seed. The inputs, losses, gradient norms and all 240 final adapter tensors matched within each pair.",
      "I checked the final trained weights byte for byte. This establishes equality on this replay. It leaves other seeds and workloads open.",longRun,"Correctness checks"],
    ["timing","The price of decoding",
      "Once training was warm, the packed model processed 3.05% fewer tokens per second. The whole process still finished 1.51% sooner.",
      "These are medians of the three paired changes. End-to-end timing includes work outside the training loop, so the two measures can move in different directions.",longRun,"Timing records"],
    ["decoder","What fits on a desktop GPU?",
      "The long training run used an H200. On a physical RTX 4090 I verified the decoder across 24 layers. Full training on that card remains untested.",
      "I sampled four rows per projection. All 110,592 BF16 values matched the stock converter. Peak allocated memory alone cannot tell us what will fit.",decoder,"RTX 4090 check"],
  ],
  "ouroboros-kernelsmith":[
    ["stability","Can generated code beat the compiler?",
      "I tested 69 kernels five times each on an H200. The model wrote 65 of them. Four came from the seed set.",
      "For a kernel to count, its mean speedup minus one population standard deviation had to stay above the compiler. Seven separate single-run probes are excluded.",stabilitySource,"All 345 measurements"],
    ["learning","Turn a verified win into a lesson",
      "The model proposes several ways to fuse a GPU operation. A separate program checks the answers and measures speed. The model then learns from a verified winner.",
      "I started with supervised training on checked kernels, then used the referee’s feedback during training. This gives the model an objective it can practise against.",method,"The training method"],
    ["judge","Who checks the judge?",
      "I included programs that appeared fast for the wrong reasons. The referee had to reject them while still accepting correct solutions.",
      "The tests cover unexpected dimensions, numerical extremes and reused inputs. The model can propose code, but it can’t edit the judge.",mint,"Testing the referee"],
    ["seeds","How small could the model be?",
      "On one RTX 4090, I ran four variants of a one-billion-parameter model across three seeds. Every run beat the compiler on geometric mean speed.",
      "The spread across seeds made the ranking uncertain. Even without weight updates, generating multiple candidates and checking them worked well on familiar operations.",ablations,"Small-model comparison"],
    ["overflow","Where learning helped",
      "Softplus fusions need to handle large values without overflowing. After learning from verified winners, the second pass produced valid code in eight out of eight cases.",
      "Validity and speed have different tests. This result counts correct programs. It doesn’t promise that every program beats the compiler.",method,"The unfamiliar pattern"],
    ["shapeGrid","Where the compiler still wins",
      "The five-run check uses one shape. Across a separate grid for the later 37 operators, the compiler won 51 of 440 tests. Most losses clustered at one shape.",
      "I recompiled the baseline for each shape and precision. The first 32 operators have their own 376-cell report. Both sweeps show the difficulty of short rows.",secondGrid,"The second shape grid"],
  ]
};
export const workloads=["memory","teacher","nemotron","mistral","qwen","muse","gemma"];
const haloFigures=new Set([...workloads,"preProcessing","experiments","short","packed","tiles","parity","timing","decoder","sharing","matrix","spike","batches","firstStep","qwenNoise","gemmaNoise"]);
const kernelFigures=new Set([...stories["ouroboros-kernelsmith"].map(([id])=>id),"firstGrid","probes","limits"]);
const reproductionFigures=new Set(stories.neurips.map(([id])=>id));
export const owner=figure=>reproductionFigures.has(figure) ? "neurips" : haloFigures.has(figure) ? "halo" :
  kernelFigures.has(figure) ? "ouroboros-kernelsmith" : figure==="readingIndex" ? "writing" : null;

// These are public anchors only. Questions and reading history never enter a URL.
export function chapterPath(project,figure) {
  const slug=figure.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
  return (project==="ouroboros-kernelsmith" ? "kernels" : project)+"/"+slug;
}

export function chapterFor(figure) {
  const project=owner(figure);
  const story=stories[project]?.find(([id])=>id===figure);
  return story ? {path:chapterPath(project,figure),title:story[1]} : null;
}

export function chapterAt(path) {
  for (const [project,rows] of Object.entries(stories)) {
    const row=rows.find(([figure])=>chapterPath(project,figure)===path);
    if (row) return {project,figure:row[0],path};
  }
  return null;
}

export function chaptersFor(item,records) {
  if (!item || !stories[item.id]) return [];
  const figures=new Set(records.map(d=>d.visual?.figure));
  return stories[item.id].filter(([id])=>figures.has(id));
}

// A feature can describe an entire study. Let each of its verified sections
// represent that feature in the same semantic space as every other record.
// The learned ranker still scores the section rather than the parent title.
export function openingCandidates(records) {
  const overview=new Map();
  for (const record of records) {
    if (!record.feature) continue;
    const figure=record.visual?.figure;
    const project=owner(figure);
    if (project && stories[project]?.[0][0]===figure) overview.set(project,record);
  }
  return records.flatMap(passage=>{
    const record=passage.feature ? passage : overview.get(owner(passage.visual?.figure));
    return record ? [{key:"record/"+passage.id,record}] : [];
  });
}
