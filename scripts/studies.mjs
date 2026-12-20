import { docathon, docathonArticle } from "./docathon.mjs";
import { crawlFiles, studyHead } from "./discovery.mjs";
import { createHash } from "node:crypto";
import { reasonerArticle } from "./reasoner-study.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { byId, selectedWork } from "../src/data.js";
import { escape, studyFigures } from "./study-figures.mjs";
import { profileHtml, cvHtml } from "./profile.mjs";

// Pass aggregates to the interactive page. Render the long comparison only on
// the separate case study. Recorded comparisons never enter the inference worker.
const reportName = "session-results.json";
const report = JSON.parse(readFileSync("ml/" + reportName, "utf8"));
const manifest = JSON.parse(readFileSync("ml/interview-models.json", "utf8"));
const dialogue = JSON.parse(readFileSync("ml/dialogue-models.json", "utf8"));
const evidence = JSON.parse(readFileSync("public/v3/evidence.json", "utf8"));
const coreCount = evidence.filter(row=>!row.extension).length;
const conversations = new Set(report.current.predictions.map(p=>p.group)).size;
const {current: {metrics: now}} = report;
const reportUrl = "https://github.com/ymrohit/ymrohit.github.io/blob/main/ml/" + reportName;
const launchName = "launch-results.json";
const launch = JSON.parse(readFileSync("ml/" + launchName, "utf8"));
const launchUrl = reportUrl.replace(reportName,launchName);
const releases = launch.versions.map(v=>({...v, label:v.label==="Conversation history" ? "Dialogue" : v.label}));
const history = releases.map(({label,metrics}) => ({
  label,
  all:metrics.all, followups:metrics.followups, unsupported:metrics.unsupported,
}));
const launchText = readFileSync(launch.questions,"utf8");
if (createHash("sha256").update(launchText).digest("hex")!==launch.questionsSha256)
  throw Error("Rerun the launch comparison for the current question set");
// Keep historical measurements bound to the files used for the current worker.
for (const [path,digest] of Object.entries(report.current.files)) {
  if (launch.versions.at(-1).files[path]!==digest) throw Error("Replay both benchmarks before updating "+path);
}
const suites = [
  ["session", conversations+" conversations"], ["visit","Visitor tasks"],
  ["discussion","Dialogue tasks"], ["interview","Recruiter questions"], ["field","Interview questions"],
].map(([name,label])=>{
  const file = name+"-results.json";
  const {current} = name==="session" ? report : JSON.parse(readFileSync("ml/"+file,"utf8"));
  const worker = current.files["/profile-worker.js"] ?? current.files.worker.sha256;
  if (worker!==report.current.files["/profile-worker.js"]) throw Error("Stale results in "+file);
  const {total,exact,correct_declines,unsupported} = current.metrics;
  const misses = current.predictions.flatMap((row,i)=>{
    if (row.exact ?? row.correct) return [];
    const expected = Array.isArray(row.expected) ? row.expected : row.expected==="-" ? [] : row.expected.split(" ");
    const prior = row.turn>1 ? current.predictions[i-1].q : "";
    return [{question:row.q,prior,expected,selected:row.predicted}];
  });
  if (current.predictions.length!==total || total-misses.length!==exact) throw Error("Counts disagree in "+file);
  return {label,total,exact,correct_declines,unsupported,misses,url:reportUrl.replace(reportName,file)};
});
const checks = Object.fromEntries(["exact","total","unsupported","correct_declines"].map(key=>
  [key,suites.reduce((sum,suite)=>sum+suite[key],0)]));
const indirectFile = "indirect-results.json";
const indirect = JSON.parse(readFileSync("ml/"+indirectFile,"utf8"));
const indirectUrl = reportUrl.replace(reportName,indirectFile);
if (indirect.files["/profile-worker.js"]!==report.current.files["/profile-worker.js"])
  throw Error("Repeat the indirect follow-up test for this worker");
export const interview = {history,checks,indirect:indirect.counts};

const studies = {
  "docathon-2026": docathon,
  "profile-reasoner": {
    headline: "Can a portfolio follow a conversation?",
    title: byId("profile-reasoner").title + " in the browser",
    description: "I trained a browser AI to follow questions about my work. Across "+history.length+
      " releases, matches rose from "+history[0].all.matched+" to "+history.at(-1).all.matched+
      " on the same "+history[0].all.total+" questions. Explore the results and misses.",
  },
  "ouroboros-kernelsmith": {
    headline: "Can a model write faster GPU kernels?",
    title: "OUROBOROS KernelSmith and Triton",
    description: "Across five H200 stability runs, 69 Triton kernels beat torch.compile max-autotune. The model wrote 65. See where the compiler still won.",
    method: "I trained Qwen3.6-27B with supervised fine-tuning and GRPO. A separate referee controls compilation, correctness checks and timing. Candidates have to beat torch.compile with max-autotune after accounting for run-to-run variation.",
    limits: "On a separate grid for the 37 additional operators, 51 of 440 shape and dtype combinations lost. Of those, 46 had shape 16,384 × 2,048. Speed depends on the workload.",
    replay: "Open the five-run report. For each operator, take the mean of raw_vs_maxauto and subtract the population standard deviation. Compare the result to 1×. Check authored_by to separate the 65 model outputs from four seed kernels. The repository includes the GPU harness.",
    target: "/#kernels",
    label: "Explore the 69 operators",
  },
  "halo": {
    headline: "How much GPU memory did Halo save on Inkling?",
    title: "Halo and Inkling-2-Mini GPU memory",
    description: "Rohit Yelukati Mahendra cut peak GPU memory by 57.74% on Inkling-2-Mini with Halo. Warm throughput fell 3.05%. The full job finished 1.51% sooner.",
    result: "I kept Inkling-2-Mini’s frozen weights packed for 200 updates on one H200. Peak GPU memory fell from 53.63 to 22.66 GiB, a 57.74% reduction. Warm throughput fell 3.05%. The full job finished 1.51% sooner.",
    method: "Inkling’s frozen experts occupied training memory even though the optimiser never updated them. I kept the weights packed until computation and compared the result against stock Halo on the same H200 workload. In a separate test on eight H200s, my Nemotron kernels increased offline GRPO throughput by 10.20% per GPU.",
    limits: "Warm training slowed down on Inkling. GPT-OSS needed much less memory, but its 16-update job took 137.8 seconds instead of 53.8. A memory saving can make a job fit without making it faster.",
    replay: "Follow the Inkling report’s full 1,024-token replay on one H200. Use the same seed and inputs, three pairs of 200-update runs and a clean output directory. Compare peak allocation and the final 240 tensors. The short 16-update test has a different baseline.",
    target: "/#halo",
    label: "Compare seven optimisations",
  },
  "neurips": {
    headline: "Which research claims survived a rerun?",
    title: "NeurIPS 2026 ML Intern hackathon",
    description: "Five reproduction studies for the NeurIPS 2026 ML Intern hackathon, including a RaZeR rerun and a counterexample for Exploring Starts.",
    method: "I submitted five studies to the NeurIPS 2026 ML Intern reproduction hackathon. I used an agent to help run and document the experiments, recorded its trace and published the code and reports. The work spans RaZeR, Sharpness, GP Bandits, ORCA and Exploring Starts.",
    limits: "ORCA’s prediction sets were wider than PCP’s at comparable coverage on three datasets. The RaZeR match concerns specific evaluation windows. These are hackathon reproductions, separate from conference publication.",
    replay: "Open a report below to find the corresponding code and evaluation setup. For RaZeR, repeat the A100 evaluations for the 3B and 8B models. Check the token-window hashes as well as the reported perplexities.",
    target: "/#writing",
    label: "Browse the logbooks",
  },
  "crucible-studio": {
    headline: "Can blind tests improve generated code?",
    title: "Crucible Studio and code verification",
    description: "Blind tests and repair raised Gemma 4 31B pass@1 from 39.2% to 52.5% across 40 coding problems. Four apps also passed separate Docker tests.",
    method: "I separated code generation from verification. Gemma generates a candidate, an independent runner executes it against hidden tests, and the model gets a chance to repair failures. I also ran separate integration tests on whole applications in Docker.",
    limits: "The coding benchmark includes 40 problems. The four applications form a separate, smaller sample. Passing the tests only establishes the behaviour covered by those tests.",
    replay: "Use the repository’s benchmark setup to compare the initial generation and repair runs across the same tasks and three seeds. Check the Docker integration results separately from problem-level pass@1.",
    target: "/#work",
    label: "Return to selected work",
  },
  "openscenesense": {
    headline: "How do I give a video model a budget?",
    title: "OpenSceneSense for video analysis",
    description: "Rohit Yelukati Mahendra created OpenSceneSense, a Python library for video analysis. See how it selects frames within a budget and returns timestamped events.",
    result: "I created OpenSceneSense to turn video into timestamped events. The Python library selects frames on your machine, sends those frames to a vision model and returns summaries and events as structured JSON.",
    method: "With the settings in my quick start, four frames per minute gives a three-minute video a target of 12 frames. A ten-minute video reaches the cap of 32. The dynamic selector keeps the opening and closing frames, favours strong scene changes and fills the largest gaps.",
    limits: "Selected images leave the device. Sampling can miss brief events. A valid schema tells an application how to read the output but cannot establish whether a visual description is true.",
    replay: "Use the Python package examples in the repository with a short, non-sensitive clip and a configured provider. Compare events to known timestamps, vary the frame budget and check the stage telemetry.",
    target: "/work/openscenesense-ollama/",
    label: "Compare the local edition",
  },
  "openscenesense-ollama": {
    headline: "Can video analysis stay on one machine?",
    title: "OpenSceneSense Ollama for local video",
    description: "OpenSceneSense Ollama runs video analysis on a local machine. Compare the shared JSON output, model setup and offline workflow with the managed edition.",
    method: "I kept the same v1.2 result schema as the managed edition and moved inference to Ollama. Preflight checks run before processing. Local caches let the pipeline pick up where it stopped.",
    limits: "Model downloads need connectivity during setup. Runtime privacy depends on a local endpoint and on how the host handles media and caches. Accuracy and throughput depend on the chosen model and hardware.",
    replay: "Install the package and a compatible local vision model using the repository instructions. Configure a loopback endpoint, disconnect and analyse a sample clip. Compare timestamps with the clip and inspect the structured output.",
    target: "/work/openscenesense/",
    label: "Compare the managed edition",
  },
};

export function caseHtml(id, template) {
  const item = byId(id);
  const reasoner = id === "profile-reasoner";
  const recognition = id === "docathon-2026";
  const study = studies[id];
  const {headline, method, limits, replay, target, label} = study;
  const links = [{label:item.linkLabel,url:item.sourceUrl},...(item.relatedLinks || [])];
  if (recognition) links.push(...docathon.sources);
  if (item.packageUrl) links.push({label:"Python package on PyPI", url:item.packageUrl});
  if (reasoner) links.push(
    {label:"Website repository",url:item.evidenceUrl},
    {label:"Launch comparison · "+history.length+" releases",url:launchUrl},
    {label:"Topic scoring key",url:launchUrl.replace("ml/"+launchName,"tests/launch-topics.json")},
    ...suites.map(({label,total,url})=>({label:label+" · "+total+" prompts",url})),
    {label:"Indirect follow-ups and controls",url:indirectUrl},
    {label:"Previous indirect results",url:reportUrl.replace(reportName,"indirect-735d5b8.json")},
    {label:"Original prototype study",url:reportUrl.replace(reportName,"conversation-20261218.json")},
    {label:"Alternate openings",url:reportUrl.replace(reportName,"opening-results.json")},
    {label:"Evidence changes and deletions",url:reportUrl.replace(reportName,"grounding-results.json")},
    {label:"Two-topic conversations",url:reportUrl.replace(reportName,"branch-results.json")},
    {label:"Replay the recorded replies",url:launchUrl.replace("ml/"+launchName,"tests/reader_replay.py")},
    {label:"How I checked references to lists",url:launchUrl.replace("ml/"+launchName,"tests/references.py")}
  );
  const article = recognition ? docathonArticle(item) : reasoner ? reasonerArticle({
    item, links, evidence, launch, launchText, releases, history, checks, suites,
    now, conversations, indirect, manifest, dialogue, coreCount,
  }) : [
    '<article id="article"><p class="eyebrow">'+escape(item.title)+'</p><h1>'+escape(headline)+'</h1>',
    '<p class="study-result" id="result">'+escape(study.result ?? item.detail)+'</p>',
    '<h2 id="method">Method</h2><p>'+escape(method)+'</p>',
    studyFigures(item,evidence),
    '<h2 id="limits">Limits</h2><p>'+escape(limits)+'</p>',
    '<h2 id="verification">How to check it</h2><p>'+escape(replay)+'</p>',
    '<a class="text-link" href="'+target+'">'+label+' →</a>',
    '<h2 id="sources">Sources</h2><div class="controls">',
    ...links.map(link => '<a class="text-link" href="'+escape(link.url)+'">'+escape(link.label)+' ↗</a>'),
    '</div>',
    '</article>',
  ].join("\n");
  const body = [
    '<main class="study'+(reasoner ? ' reasoner-study' : '')+'"><nav><a rel="author" href="/">Rohit Yelukati Mahendra</a><a href="/#work">All work ↗</a></nav>',
    article,
    '</main>',
  ].join("\n");
  if (reasoner) {
    // Keep article styles out of every other page, including the main bundle.
    const css = readFileSync("src/reasoner-study.css","utf8");
    template = template.replace("</head>",()=>"<style>"+css+"</style></head>");
  }
  return studyHead(template, { item, ...study, links })
    .replace(/<script[^>]*><\/script>/g, "")
    .replace('<div id="root"></div>',()=>body);
}

export function studiesPlugin() {
  return {
    name: "static-project-studies",
    transformIndexHtml(html, ctx) {
      return ctx.server ? profileHtml(html,evidence,/^\/offline\/?$/.test(ctx.path.split("?")[0])) : html;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url.split("?")[0];
        const file = path.slice(1);
        if (Object.hasOwn(crawlFiles, file)) {
          const type = file.endsWith(".xml") ? "application/xml" : "text/plain";
          res.setHeader("Content-Type", type+"; charset=utf-8");
          return res.end(crawlFiles[file]);
        }
        if (["/cv","/cv/"].includes(path)) {
          const template = readFileSync("index.html","utf8").replace("</head>",'<link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/print.css"></head>');
          res.setHeader("Content-Type","text/html; charset=utf-8");
          return res.end(cvHtml(template,evidence));
        }
        const id = path.match(/^\/work\/([^/]+)\/?$/)?.[1];
        if (!selectedWork.includes(id)) return next();
        const html = readFileSync("index.html", "utf8").replace("</head>",'<link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/portfolio.css"></head>');
        res.setHeader("Content-Type","text/html; charset=utf-8");
        res.end(caseHtml(id,html));
      });
    },
    writeBundle({dir}) {
      const template = readFileSync(dir+"/index.html","utf8");
      for (const [name,contents] of Object.entries(crawlFiles))
        writeFileSync(dir+"/"+name,contents);
      for (const id of selectedWork) {
        const path = dir+"/work/"+id;
        mkdirSync(path,{recursive:true});
        writeFileSync(path+"/index.html",caseHtml(id,template));
      }
      mkdirSync(dir+"/cv",{recursive:true});
      writeFileSync(dir+"/cv/index.html",cvHtml(template,evidence));
      mkdirSync(dir+"/offline",{recursive:true});
      writeFileSync(dir+"/offline/index.html",profileHtml(template,evidence,true));
      writeFileSync(dir+"/index.html", profileHtml(template,evidence));
    }
  };
}
