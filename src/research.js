import { byId } from "./data.js";
import readings from "./readings.json" with { type: "json" };

export const reports = "https://github.com/ymrohit/ouroboros-kernelsmith/blob/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/";
export const note = name => "https://ymrohit-halo-competition-entries.static.hf.space/opt-" + name + ".html";
export const companionMeasurements = {
  "gpt-oss": {values:["53.8","137.8"],unit:"Elapsed seconds · 16 updates"},
  "mistral": {values:["37.70","29.50"],unit:"Elapsed seconds · full process"},
};
const speed = "million tokens/s · 16 CPUs";
export const halo = [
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

export const misses = [
  ["GPT-OSS saved memory but took longer", "Sharing weights cut peak allocation by 45.2%. The 16-update job went from 53.8 to 137.8 seconds. When I knew the batches in advance, caching teacher outputs was faster.", note("gpt-oss")],
  ["Gemma’s first timing was inconclusive", "A 41.12% raw gain came with 79.88% timing noise. I repeated the test on a fresh host with interleaved cold launches. The repeat measured 37.20%.", note("gemma")],
  ["Muse Glimmer fell inside the noise", "A tokenizer change that helped Muse Spark Open had no clear benefit on Glimmer. I limited the speedup claim to Spark.", note("meta")],
  ["KernelSmith lost 51 of 440 shape tests", "Across the 37 additional kernels, 46 losses occurred at 16,384 × 2,048. The five-run result only covers the headline shape. Check your own dimensions before choosing a kernel.", reports+"rebench_shapes_v2_qwen3.6-27b.md"],
  ["ORCA returned wider prediction sets", "In my NeurIPS hackathon reproduction, ORCA returned wider sets than PCP at comparable coverage on all three datasets. This comparison is specific to those datasets.", byId("neurips").relatedLinks[3].url],
  ["Where the conversation breaks down", "When I asked about my performance in a competition, the model found the PyTorch Docathon but also returned KernelSmith and my Slack assistants. I counted the two extra sources as a miss. Naming the project or opening a numbered result makes the next question clearer.", "https://github.com/ymrohit/ymrohit.github.io/blob/main/ml/discussion-results.json"],
];

// Labels and copy are the page content. All semantic comparisons use encoder output.
export const projects = [
  ["ouroboros-kernelsmith", "KernelSmith", "69 kernels", "I trained a model to write Triton GPU kernels and tested them against torch.compile on an H200."],
  ["halo", "Halo", "57.74% less memory", "On one H200 I cut Inkling-2-Mini’s peak GPU memory from 53.63 to 22.66 GiB. Warm throughput fell 3.05%. The job finished 1.51% sooner."],
  ["profile-reasoner", "This website", "In your browser", "I trained small transformers to answer questions and cite my work in this tab. See what happens when I leave out the project name."],
  ["neurips", "NeurIPS 2026", "5 studies", "I reran published experiments for the ML Intern hackathon and found a counterexample in reinforcement learning."],
  ["crucible-studio", "Crucible Studio", "+13.3 points", "I tested generated code against problems the model couldn’t see, then let it repair its mistakes."],
  ["openscenesense-ollama", "OpenSceneSense Local", "Ollama", "I built a local video analysis pipeline for footage that needs to stay on one machine."],
  ["openscenesense", "OpenSceneSense", "Python", "I built a video analysis toolkit that selects frames within a budget and returns structured events."],
].map(([id,name,result,description]) => ({ ...byId(id), key:"work/"+id, name, result, description }));

export const career = {
  id:"experience", key:"work/experience", name:"Xeal Pharma", title:"Production software at Xeal Pharma",
  description:"Birmingham, UK. Python development, automated manufacturing, Django, Slack agents, read-only MCP access, pharmaceutical OCR, NHS reporting and leadership.",
  detail:"I built a Django platform for manufacturing, sped up internal pages and shipped five Slack agents at Xeal Pharma.",
};
export const award = {...byId("docathon-2026"),key:"work/docathon", name:"PyTorch Docathon",description:byId("docathon-2026").summary};
export const studies = {
  id:"studies",key:"work/studies",name:"ICML 2026",title:"ICML reproduction logbooks",
  description:"I published 15 agent-assisted reproductions of ICML research papers, each with the claim, logs and checks.",
  detail:"The logbooks cover optimisation, distillation, memory-efficient training and reinforcement learning.",
  sourceUrl:"https://huggingface.co/YMRohit/collections",
};
export const features = [...projects, career, award, studies];

const articles = [...readings, ...byId("neurips").relatedLinks.map(({label,url}) => ({
  title: label + " · ML Intern hackathon report", group: "NeurIPS", study: "neurips", url,
}))].map(row => ({...row, key:"read/"+row.url}));
export const library = [...new Set([
  ...articles.filter(row => row.group === "Articles"),
  articles.find(row => row.url.endsWith("/opt-inkling.html")),
  articles.find(row => row.url.endsWith("-razer")),
  articles.find(row => row.group === "ICML"), ...articles,
])].filter(Boolean);

export const prompts = [
  "What are your biggest achievements?",
  "What are your strengths?",
  "What measurable business impact has Rohit had?",
  "Walk me through his employment history.",
  "What are your technical skills?",
  "How did you save GPU memory on Inkling?",
  "How many fast kernels did he produce?",
  "What did he do at NeurIPS 2026?",
  "What has he shipped at Xeal Pharma?",
  "What did Rohit achieve in the PyTorch Docathon?",
  "What is the difference between OpenSceneSense and OpenSceneSense Ollama?",
  "How does Profile Reasoner work?",
  "What was the cost of saving memory on GPT-OSS?",
  "What did the ORCA experiment find?",
  "How did Crucible improve pass@1?",
  "How did Mistral tokenization change?",
  "How did you improve training speed for Nemotron?",
  "How did the RaZeR replication go?",
  "Why should I hire Rohit for an applied AI role? Give me two examples.",
  "What counterexample did you find in Exploring Starts?",
  "What happened in the GP Bandits study?",
  "What did you show with Sharpness?",
  "What happened above the critical learning rate?",
  "What was the tiling issue with Inkling?",
  "How did you verify that all 240 adapter tensors matched?",
  "Was training faster after packing the weights?",
  "Where did KernelSmith lose?",
  "Which Kernel Mint training variant worked best?",
  "Can I run Inkling training on a 4090?",
  "Has Rohit mentored anyone?",
  "How many earlier answers can this page remember?",
  "How does the page learn my reading style?",
  "Are these accepted NeurIPS papers?",
  "How did Rohit automate dispatch?",
].map(text => ({key:"example/"+text,text}));

export const measurements = halo.map(([name,slug,base,after,unit,headline,detail],i) =>
  ({key:"plot/"+slug,i, owner:"halo",anchors:[headline.split(" ")[0],...(companionMeasurements[slug]?.values || [])],
    pair:[base.toFixed(2),after.toFixed(2)],text:"Halo "+name+". "+headline+". "+unit+". "+detail, url:note(slug)}));

// Index passages from the actual linked reports as well as project summaries.
// A close match to one measurement can surface its parent study.
export const passages = [
  ...features.map(row=>({key:row.key,owner:row.id})),
  ...measurements.map(row=>({key:row.key,owner:row.owner})),
  ...library.map(row=>({key:row.key,owner:row.study})),
];
export const catalog = [
  ...features.map(row => ({key:row.key, url:row.sourceUrl,text:row.title+". "+row.description+" "+row.detail})),
  ...measurements, ...prompts,
  ...library.map(({key,group,title,url}) => ({key, text:group+" "+title, url})),
];
