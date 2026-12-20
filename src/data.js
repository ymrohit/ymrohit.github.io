export const profile = {
  name: "Rohit Yelukati Mahendra",
  handle: "ymrohit",
  portrait: "/assets/rohit-yelukati-mahendra.jpg",
  tagline: "I build AI systems that prove their work.",
  descriptor: "PYTHON · AI SYSTEMS · OPEN SOURCE",
  summary:
    "I lead digital transformation at a UK pharmaceutical manufacturer. Outside work, I train models to write GPU kernels and test whether published research holds up.",
  email: "mahendrarohittigon@gmail.com",
  githubUrl: "https://github.com/ymrohit",
  linkedinUrl: "https://www.linkedin.com/in/ym-rohit",
  huggingFaceUrl: "https://huggingface.co/YMRohit",
  huggingFaceCollectionsUrl: "https://huggingface.co/YMRohit/collections",
  coffeeUrl: "https://buymeacoffee.com/ymrohit",
};

export const evidence = [
  {
    id: "docathon-2026",
    type: "achievement",
    title: "PyTorch Docathon 2026",
    eyebrow: "OFFICIAL GLOBAL LEADERBOARD",
    summary: "1st place worldwide with 47 points across 19 merged documentation PRs.",
    detail:
      "Rohit led the complete 2026 PyTorch Docathon leaderboard and was also the pytorch/pytorch repository leader with 31 points.",
    metric: "#1 WORLDWIDE",
    secondaryMetric: "47 PTS · 19 PRS",
    tags: ["python", "open-source", "documentation"],
    sourceUrl: "https://docs.pytorch.org/docs/docathons/docathon-leaderboard-2026.html",
    linkLabel: "Official leaderboard",
    icon: "trophy",
  },
  {
    id: "crucible-studio",
    type: "project",
    title: "Crucible Studio",
    eyebrow: "VERIFIER-FIRST CODE GENERATION",
    summary: "Generated code, verified by execution against blind adversarial tests.",
    detail:
      "On 40 coding problems over three seeds, blind testing and repair raised Gemma 4 31B pass@1 from 39.2% to 52.5%. Four of four applications passed separate Docker integration tests, up from zero of four.",
    metric: "+13.3 PTS PASS@1",
    secondaryMetric: "4/4 RUNNABLE",
    tags: ["verification", "python", "ai-systems"],
    sourceUrl: "https://github.com/ymrohit/crucible-studio",
    linkLabel: "Open repository",
    icon: "shield",
    execution: {
      mode: "replay",
      stages: ["generate", "execute", "blind tests", "receipt"],
    },
  },
  {
    id: "ouroboros-kernelsmith",
    chart: "operators",
    type: "project",
    title: "OUROBOROS KernelSmith",
    eyebrow: "VERIFIER-GUIDED GPU SYSTEMS",
    summary: "LLM-written Triton kernels, judged by a referee the model cannot edit.",
    detail:
      "Across five H200 stability runs, 69 Triton kernels beat torch.compile max-autotune. The model wrote 65. A MiniCPM5-1B replication on one RTX 4090 also beat the compiler across three seeds.",
    metric: "69 VERIFIED KERNELS",
    secondaryMetric: "STABILITY GATED",
    tags: ["verification", "gpu", "ai-systems"],
    sourceUrl: "https://github.com/ymrohit/ouroboros-kernelsmith",
    linkLabel: "Open repository",
    relatedLinks: [
      { label: "Live Space", url: "https://huggingface.co/spaces/build-small-hackathon/ouroboros-kernel-mint" },
      { label: "Models", url: "https://huggingface.co/YMRohit/models" },
      { label: "Verified corpus", url: "https://huggingface.co/datasets/YMRohit/ouroboros-kernel-corpus" },
      { label: "Kernel mint notes", url: "https://huggingface.co/blog/YMRohit/ouroboros-kernel-mint" },
      { label: "Method notes", url: "https://huggingface.co/blog/YMRohit/ouroboros" },
    ],
    icon: "cpu",
    execution: {
      mode: "replay",
      stages: ["candidate", "correctness", "stability", "promotion"],
    },
  },
  {
    id: "profile-reasoner",
    chart: "evaluation",
    evidenceUrl: "https://github.com/ymrohit/ymrohit.github.io",
    title: "Profile Reasoner v3",
    eyebrow: "ON THIS PAGE",
    summary: "I trained the reader on this page to follow a conversation. Compare eight releases and see how changing the previous topic changes the answer.",
    detail: "My previous model gave the same number for three different projects. I trained a reader to check which result you mean, entirely in your browser.",
    metric: "BROWSER · LOCAL",
    secondaryMetric: "NO API",
    sourceUrl: "https://github.com/ymrohit/ymrohit.github.io/tree/main/ml",
    linkLabel: "Training code",
  },
  {
    id: "halo",
    chart: "workloads",
    title: "Halo",
    eyebrow: "WHITE CIRCLE COMPETITION",
    summary: "I kept frozen Inkling weights packed during training. Peak GPU allocation fell 57.74% and all final adapters matched byte for byte.",
    detail: "On an H200, 200 Inkling updates used 57.74% less peak GPU memory. Warm throughput fell 3.05%. On eight H200s, separate Nemotron kernels increased offline GRPO training throughput by 10.20% per GPU.",
    metric: "8 ENTRIES",
    secondaryMetric: "7 OPTIMIZATIONS",
    sourceUrl: "https://huggingface.co/spaces/YMRohit/halo-competition-entries",
    linkLabel: "All experiments",
    relatedLinks: ["Inkling", "Nemotron", "Tokenizers", "Gemma photos", "GPT-OSS"].map((label, i) => ({
      label, url: "https://ymrohit-halo-competition-entries.static.hf.space/" + ["opt-inkling","opt-nemotron","tokenizers","ft-gemma","opt-gpt-oss"][i] + ".html",
    })),
  },
  {
    id: "neurips",
    chart: "reproductions",
    title: "NeurIPS 2026",
    eyebrow: "ML INTERN HACKATHON",
    summary: "Five agent-assisted reproduction studies, from a repeatable A100 result to a counterexample in reinforcement learning.",
    detail: "A fresh RaZeR run matched all 16 perplexities and token-window hashes. Exploring Starts found a counterexample to universal cycling. I submitted all five studies with open reports, code and an agent trace.",
    metric: "5 STUDIES",
    secondaryMetric: "SUBMITTED",
    sourceUrl: "https://huggingface.co/datasets/Neurips-2026-MLIntern-Repro/neurips26-repro-agent-trace",
    linkLabel: "Agent trace",
    relatedLinks: ["RaZeR", "Sharpness", "GP Bandits", "ORCA", "Exploring Starts"].map((label,i) => ({
      label, url: "https://huggingface.co/spaces/Neurips-2026-MLIntern-Repro/neurips26-repro-" + ["razer","sharpness","bandits","orca","exploring-starts"][i],
    })),
  },
  {
    id: "openscenesense",
    type: "project",
    title: "OpenSceneSense",
    eyebrow: "STRUCTURED MULTIMODAL INTELLIGENCE",
    summary: "Typed v1.2 video intelligence with budgeted scene selection and strict schema output.",
    detail:
      "OpenSceneSense v1.2 keeps frame selection and budget control local, then uses managed vision providers to return typed summaries, events, telemetry, and resumable stage results through a strict shared JSON Schema.",
    metric: "V1.2 · PYTHON",
    secondaryMetric: "MANAGED VISION",
    tags: ["multimodal", "python", "ai-systems"],
    sourceUrl: "https://github.com/ymrohit/openscenesense",
    packageUrl: "https://pypi.org/project/openscenesense/",
    relatedLinks: [{ label: "Frame selection code", url: "https://github.com/ymrohit/openscenesense/blob/v1.2.0.post1/openscenesense/frame_selectors.py" }],
    linkLabel: "Open repository",
    icon: "play",
    execution: {
      mode: "replay",
      stages: ["frames + audio", "structured contract", "application output"],
    },
  },
  {
    id: "openscenesense-ollama",
    type: "project",
    title: "OpenSceneSense Ollama",
    eyebrow: "PRIVATE LOCAL INFERENCE",
    summary: "Private Ollama video intelligence with the same typed v1.2 result contract.",
    detail:
      "The Ollama edition adds model preflight, native structured output, local telemetry, resumable caches, and optional Whisper audio. Its default video install does not require Torch.",
    metric: "V1.2 · LOCAL",
    secondaryMetric: "LOCAL VISION",
    tags: ["multimodal", "local-ai", "python"],
    sourceUrl: "https://github.com/ymrohit/openscenesense-ollama",
    packageUrl: "https://pypi.org/project/openscenesense-ollama/",
    linkLabel: "Open repository",
    icon: "terminal",
    execution: {
      mode: "replay",
      stages: ["local media", "ollama inference", "structured contract"],
    },
  },
];

export const selectedWork = [
  "profile-reasoner", "ouroboros-kernelsmith", "halo", "neurips",
  "crucible-studio", "openscenesense", "openscenesense-ollama", "docathon-2026",
];

export const suggestedPrompts = [
  "Why hire Rohit for applied AI?",
  "What did he do at NeurIPS 2026?",
  "What did he optimize in Halo?",
  "How can I contact him?",
];

export function byId(id) {
  return evidence.find((item) => item.id === id) || null;
}
