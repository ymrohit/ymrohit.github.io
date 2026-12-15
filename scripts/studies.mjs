import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { byId, selectedWork } from "../src/data.js";
import { profileHtml } from "./profile.mjs";

// Only aggregate results reach the interactive page. The full per-question
// evaluation, model hashes and predictions stay in the public source tree.
const reportName = "field-results.json";
const report = JSON.parse(readFileSync("ml/" + reportName, "utf8"));
const manifest = JSON.parse(readFileSync("ml/interview-models.json", "utf8"));
const evidence = JSON.parse(readFileSync("public/v3/evidence.json", "utf8"));
const {previous: {metrics: before}, current: {metrics: now}} = report;
const reportUrl = "https://github.com/ymrohit/ymrohit.github.io/blob/main/ml/" + reportName;
export const interview = {before, now, reportUrl};

const studies = {
  "profile-reasoner": [
    "Can a portfolio answer questions offline?",
    `I trained ${manifest.planners.length} small planners in PyTorch. A shared MiniLM encoder turns each question into vectors. Each planner reuses one transformer block four times to compare the question and the last answer with ${evidence.length} public records. Their combined scores select up to three records, or none. A GRU can assemble verified phrases from a record. If its output fails a check, the page quotes the record.`,
    `I compared two versions of this site in Chrome on ${now.total} questions I set aside from training. The new version matched my complete set of expected sources ${now.exact} times, up from ${before.exact}. Of ${now.supported} answerable questions, it matched ${now.supported_exact} exactly and declined ${now.declined_supported}. It declined ${now.correct_declines} of ${now.unsupported} questions without public evidence. I changed both the models and the records. This measures source selection against one reference per question. It says little about the quality of the writing or the value of recurrence alone.`,
    "Once the local model is ready, disconnect the network and ask about a project. The answer and charts work offline. External sources need a connection. The project includes my interview questions, both sets of predictions and the code to repeat the comparison.",
    "/#reasoner", "Ask about my work",
    "A separate logistic regression model learns from the projects you open, articles you pause on and sources you explore. It can change the opening story, the order of projects and the examples within a role. If you ask a question, it can put a relevant source first. The answer model decides which records qualify. A small layout model trained on browser measurements sizes the two columns using text lengths, viewport dimensions and chart elements. Turn off Adaptive view, reset it or reload to clear your preferences. Questions stay in this tab.",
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

const escape = value => value.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");

export function caseHtml(id, template) {
  const item = byId(id);
  const [question, method, limits, replay, target, label, extra] = studies[id];
  const title = escape(item.title + " | Rohit Yelukati Mahendra");
  const links = [{label:item.linkLabel,url:item.sourceUrl},...(item.relatedLinks || [])];
  if (id === "profile-reasoner") links.push({label:"All interview predictions",url:reportUrl});
  const body = [
    '<main class="study"><nav><a href="/">Rohit Yelukati Mahendra</a><a href="/#work">All work ↗</a></nav>',
    '<article><p class="eyebrow">'+escape(item.title)+'</p><h1>'+escape(question)+'</h1>',
    '<p class="study-result">'+escape(item.detail)+'</p>',
    '<h2>Method</h2><p>'+escape(method)+'</p>',
    extra ? '<h2>Learning during a visit</h2><p>'+escape(extra)+'</p>':'',
    '<h2>Limits</h2><p>'+escape(limits)+'</p>',
    '<h2>How to check it</h2><p>'+escape(replay)+'</p>',
    '<a class="text-link" href="'+target+'">'+label+' →</a>',
    '<h2>Sources</h2><div class="controls">',
    ...links.map(link => '<a class="text-link" href="'+escape(link.url)+'">'+escape(link.label)+' ↗</a>'),
    '</div></article></main>',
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
      writeFileSync(dir+"/index.html", profileHtml(template,evidence));
    }
  };
}
