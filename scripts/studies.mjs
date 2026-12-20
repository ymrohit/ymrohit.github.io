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
  "ouroboros-kernelsmith": [
    "Can a model write faster GPU kernels?",
    "I trained Qwen3.6-27B with supervised fine-tuning and GRPO. A separate referee controls compilation, correctness checks and timing. Candidates have to beat torch.compile with max-autotune after accounting for run-to-run variation.",
    "On a separate grid for the 37 additional operators, 51 of 440 shape and dtype combinations lost. Of those, 46 had shape 16,384 × 2,048. Speed depends on the workload.",
    "Open the five-run report. For each operator, take the mean of raw_vs_maxauto and subtract the population standard deviation. Compare the result to 1×. Check authored_by to separate the 65 model outputs from four seed kernels. The repository includes the GPU harness.",
    "/#kernels", "Explore the 69 operators",
  ],
  halo: [
    "How much training memory can we save?",
    "Inkling’s frozen experts occupied training memory even though the optimiser never updated them. I kept the weights packed until computation and compared the result against stock Halo on the same H200 workload. I also tested distillation, offline GRPO and CPU tokenization for other models.",
    "Warm training slowed down on Inkling. GPT-OSS needed much less memory, but its 16-update job took 137.8 seconds instead of 53.8. A memory saving can make a job fit without making it faster.",
    "Follow the Inkling report’s full 1,024-token replay on one H200. Use the same seed and inputs, three pairs of 200-update runs and a clean output directory. Compare peak allocation and the final 240 tensors. The short 16-update test has a different baseline.",
    "/#halo", "Compare seven optimisations",
  ],
  neurips: [
    "Which research claims survived a rerun?",
    "I submitted five studies to the NeurIPS 2026 ML Intern reproduction hackathon. I used an agent to help run and document the experiments, recorded its trace and published the code and reports. The work spans RaZeR, Sharpness, GP Bandits, ORCA and Exploring Starts.",
    "ORCA’s prediction sets were wider than PCP’s at comparable coverage on three datasets. The RaZeR match concerns specific evaluation windows. These are hackathon reproductions, separate from conference publication.",
    "Open a report below to find the corresponding code and evaluation setup. For RaZeR, repeat the A100 evaluations for the 3B and 8B models. Check the token-window hashes as well as the reported perplexities.",
    "/#writing", "Browse the logbooks",
  ],
  "crucible-studio": [
    "Can blind tests improve generated code?",
    "I separated code generation from verification. Gemma generates a candidate, an independent runner executes it against hidden tests, and the model gets a chance to repair failures. I also ran separate integration tests on whole applications in Docker.",
    "The coding benchmark includes 40 problems. The four applications form a separate, smaller sample. Passing the tests only establishes the behaviour covered by those tests.",
    "Use the repository’s benchmark setup to compare the initial generation and repair runs across the same tasks and three seeds. Check the Docker integration results separately from problem-level pass@1.",
    "/#work", "Return to selected work",
  ],
  openscenesense: [
    "How do I give a video model a budget?",
    "I choose representative frames locally, track the input budget and send selected images to a managed vision provider. Each stage returns structured data through a shared schema so applications can resume interrupted work.",
    "Selected images leave the device. Sampling can miss brief events. A valid schema tells an application how to read the output but cannot establish whether a visual description is true.",
    "Use the Python package examples in the repository with a short, non-sensitive clip and a configured provider. Compare events to known timestamps, vary the frame budget and check the stage telemetry.",
    "/work/openscenesense-ollama/", "Compare the local edition",
  ],
  "openscenesense-ollama": [
    "Can video analysis stay on one machine?",
    "I kept the same v1.2 result schema as the managed edition and moved inference to Ollama. Preflight checks run before processing. Local caches let the pipeline pick up where it stopped.",
    "Model downloads need connectivity during setup. Runtime privacy depends on a local endpoint and on how the host handles media and caches. Accuracy and throughput depend on the chosen model and hardware.",
    "Install the package and a compatible local vision model using the repository instructions. Configure a loopback endpoint, disconnect and analyse a sample clip. Compare timestamps with the clip and inspect the structured output.",
    "/work/openscenesense/", "Compare the managed edition",
  ],
};

export function caseHtml(id, template) {
  const item = byId(id);
  const reasoner = id === "profile-reasoner";
  const [question, method, limits, replay, target, label] = studies[id] || [];
  const title = escape(item.title + " | Rohit Yelukati Mahendra");
  const links = [{label:item.linkLabel,url:item.sourceUrl},...(item.relatedLinks || [])];
  if (reasoner) links.push(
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
  const article = reasoner ? reasonerArticle({
    item, links, evidence, launch, launchText, releases, history, checks, suites,
    now, conversations, indirect, manifest, dialogue, coreCount,
  }) : [
    '<article><p class="eyebrow">'+escape(item.title)+'</p><h1>'+escape(question)+'</h1>',
    '<p class="study-result">'+escape(item.detail)+'</p>',
    '<h2>Method</h2><p>'+escape(method)+'</p>',
    studyFigures(item,evidence),
    '<h2>Limits</h2><p>'+escape(limits)+'</p>',
    '<h2>How to check it</h2><p>'+escape(replay)+'</p>',
    '<a class="text-link" href="'+target+'">'+label+' →</a>',
    '<h2>Sources</h2><div class="controls">',
    ...links.map(link => '<a class="text-link" href="'+escape(link.url)+'">'+escape(link.label)+' ↗</a>'),
    '</div>',
    '</article>',
  ].join("\n");
  const body = [
    '<main class="study'+(reasoner ? ' reasoner-study' : '')+'"><nav><a href="/">Rohit Yelukati Mahendra</a><a href="/#work">All work ↗</a></nav>',
    article,
    '</main>',
  ].join("\n");
  if (reasoner) {
    // Keep article styles out of every other page, including the main bundle.
    const css = readFileSync("src/reasoner-study.css","utf8");
    template = template.replace("</head>",()=>"<style>"+css+"</style></head>");
  }
  return template.replace(/<script[^>]*><\/script>/g, "")
    .replace(/<title>.*?<\/title>/, "<title>"+title+"</title>")
    .replace(/(property="og:title" content=")[^"]*/, "$1"+title)
    .replace(/(description" content=")[^"]*/g, "$1"+escape(item.summary))
    .replace('href="https://ymrohit.com/"', 'href="https://ymrohit.com/work/'+id+'/"')
    .replace('<div id="root"></div>',()=>body);
}

export function studiesPlugin() {
  return {
    name: "static-project-studies",
    transformIndexHtml(html, ctx) {
      return ctx.server ? profileHtml(html,evidence) : html;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (["/cv","/cv/"].includes(req.url.split("?")[0])) {
          const template = readFileSync("index.html","utf8").replace("</head>",'<link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/print.css"></head>');
          res.setHeader("Content-Type","text/html; charset=utf-8");
          return res.end(cvHtml(template,evidence));
        }
        const id = req.url.split("?")[0].match(/^\/work\/([^/]+)\/?$/)?.[1];
        if (!selectedWork.includes(id)) return next();
        const html = readFileSync("index.html", "utf8").replace("</head>",'<link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/portfolio.css"></head>');
        res.setHeader("Content-Type","text/html; charset=utf-8");
        res.end(caseHtml(id,html));
      });
    },
    writeBundle({dir}) {
      const template = readFileSync(dir+"/index.html","utf8");
      for (const id of selectedWork) {
        const path = dir+"/work/"+id;
        mkdirSync(path,{recursive:true});
        writeFileSync(path+"/index.html",caseHtml(id,template));
      }
      mkdirSync(dir+"/cv",{recursive:true});
      writeFileSync(dir+"/cv/index.html",cvHtml(template,evidence));
      writeFileSync(dir+"/index.html", profileHtml(template,evidence));
    }
  };
}
