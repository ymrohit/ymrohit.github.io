import { createHash } from "node:crypto";
import { questions } from "./benchmark.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { byId, selectedWork } from "../src/data.js";
import { escape, studyFigures } from "./study-figures.mjs";
import { profileHtml, cvHtml } from "./profile.mjs";

// Pass aggregates to the interactive page. Render the long comparison only on
// the separate case study. Full transcripts and model hashes stay in Git.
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
export const interview = {now,reportUrl,history,launchUrl,conversations};

const studies = {
  "profile-reasoner": [
    "Can a portfolio follow a conversation?",
    `Ask for my strengths, choose the second result and ask why it matters. A small reader can answer clear questions and some follow-ups while the full model loads. The full reader uses MiniLM and two groups of attention models to compare your question with ${evidence.length} public records and up to ${dialogue.window} earlier exchanges. For a closer reading, ${manifest.planners.length} planners reuse a transformer block four times over ${coreCount} core records. The site cites up to three sources or says when it lacks evidence. I wrote the plain-language explanations and linked each to the version of the source I used.`,
    `I used the ${now.total} exact-source questions during development. The model missed two references to earlier results. It chose Slack agents instead of the Docathon when I asked for the last item in a list, and it returned both items when I asked for the first of a pair. These tests measure source selection. A well-chosen source can still produce an unhelpful explanation.`,
    "Let the model load, disconnect the network and ask about Halo. Follow up about warm throughput. Then go back to your first answer and try a different question. Clear context discards the conversation. External evidence links need a connection.",
    "/#reasoner", "Ask about my work",
    "A logistic model learns which subjects you explore. A second model uses recursive least squares to estimate whether you prefer short answers, detailed methods, source links or charts. Opening a reference carries more weight than a pause. Choosing a simpler explanation can bring it forward on a related topic. The page can reorder examples or give a chart more room on the next answer. The cited set stays fixed. Questions and preferences stay in this tab. Adaptive view lets you turn off or clear preferences. Reloading clears both.",
  ],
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
  const [question, method, limits, replay, target, label, extra] = studies[id];
  const title = escape(item.title + " | Rohit Yelukati Mahendra");
  const links = [{label:item.linkLabel,url:item.sourceUrl},...(item.relatedLinks || [])];
  if (id === "profile-reasoner") links.push(
    {label:"Launch comparison · all six releases",url:launchUrl},
    {label:"Topic scoring key",url:launchUrl.replace("ml/"+launchName,"tests/launch-topics.json")},
    {label:"Current test · all 144 predictions",url:reportUrl},
    {label:"Earlier 128 questions",url:reportUrl.replace(reportName,"visit-results.json")},
    {label:"Earlier 101 questions",url:reportUrl.replace(reportName,"discussion-results.json")},
    {label:"Interview results",url:reportUrl.replace(reportName,"field-results.json")}
  );
  const body = [
    '<main class="study"><nav><a href="/">Rohit Yelukati Mahendra</a><a href="/#work">All work ↗</a></nav>',
    '<article><p class="eyebrow">'+escape(item.title)+'</p><h1>'+escape(question)+'</h1>',
    '<p class="study-result">'+escape(item.detail)+'</p>',
    '<h2>Method</h2><p>'+escape(method)+'</p>',
    studyFigures(item,evidence,interview),
    id==="profile-reasoner" ? [
      '<h2>Where the model improved</h2>',
      '<p>In one conversation the visitor wanted to move from a managed video service to a version that runs on a laptop. The launch model switched to this website. The current one picked OpenSceneSense Ollama and stayed on it for a follow-up about audio.</p>',
      '<p>It also regressed. When asked what the dashboards in Dax helped with, the original model selected Dax. Today’s model declined. The two most recent releases tied overall on the shared test.</p>',
      '<h2>How I counted a match</h2>',
      '<p>I fixed the questions and topic labels before running the six versions. I counted a topic once if several sources covered it. Extra topics counted as a miss. I tested each release with its own public records, so the comparison reflects changes to both the model and the evidence.</p>',
      '<p>Two records fell outside the original key. Grouping the launch router with this website and the independent code checker with KernelSmith would change the scores to 26 and 47. The gain stays at 21. The chart uses the original key.</p>'
    ].join("") : "",
    extra ? '<h2>Learning during a visit</h2><p>'+escape(extra)+'</p>':'',
    '<h2>Limits</h2><p>'+escape(limits)+'</p>',
    '<h2>How to check it</h2><p>'+escape(replay)+'</p>',
    '<a class="text-link" href="'+target+'">'+label+' →</a>',
    '<h2>Sources</h2><div class="controls">',
    ...links.map(link => '<a class="text-link" href="'+escape(link.url)+'">'+escape(link.label)+' ↗</a>'),
    '</div>',
    id==="profile-reasoner" ? questions(launchText,releases) : "",
    '</article></main>',
  ].join("\n");
  return template.replace(/<script[^>]*><\/script>/g, "")
    .replace(/<title>.*?<\/title>/, "<title>"+title+"</title>")
    .replace(/(property="og:title" content=")[^"]*/, "$1"+title)
    .replace(/(description" content=")[^"]*/g, "$1"+escape(item.summary))
    .replace('href="https://ymrohit.com/"', 'href="https://ymrohit.com/work/'+id+'/"')
    .replace('<div id="root"></div>',body);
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
        const id = req.url.match(/^\/work\/([^/]+)\/?$/)?.[1];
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
