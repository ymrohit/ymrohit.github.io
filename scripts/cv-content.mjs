// Edited public highlights. Titles, dates and organisations come from src/career.js.
// Keep operational volumes and private CV contact fields out of the build.
export const experience = {
  "xeal-ai": [
    "Technical lead for digital transformation since 2026, working directly with directors from requirements and architecture through to deployment and adoption.",
    "Shipped five AI agents used daily in Slack for operations briefs, purchase orders and reporting. Built a read-only MCP server and Claude plugin to query production data. Automated SQL reports and email data extraction.",
    "Cut production page loads from 5–10 seconds to 1–2 seconds. Added forecasting and automated dispatch across six couriers.",
    "Rebuilt the statutory NHS Specials return as a reconciled pipeline covered by 97 tests.",
    "Built PharmaOCR to split and index scanned prescriptions locally with YOLOv8 and custom OCR. Fine-tuned Gemma 3 270M to match product names to stock codes with 99% accuracy on that task.",
    "Developed on-premises tools for clinical history and referral review, plus a formulation assistant that proposes candidates from prior outcomes. Clinical decisions stay with staff.",
    "Built GMP software for testing, corrective and preventive actions, change control and batch release. Led quality system selection and evaluated pharmacy software against Annex 11 and GAMP 5.",
    "Led the company-wide rollout of Slack, Jira and Confluence, including training and integrations. Hired an Operations Analyst and now mentor them.",
  ],
  "xeal-python": [
    "Designed and built Dax, the Django platform running the production floor since 2022. Connected QR scans to manufacturing workflows, real-time costing, quote history, document reprints and productivity dashboards.",
    "Built a two-command deployment that takes under two minutes. Ran background jobs with Celery and Redis.",
    "Automated payslip matching and prepared email drafts for staff to review before sending.",
  ],
  anthology: [
    "Proposed and implemented inference and GPU kernel optimisations through GitHub review.",
  ],
  hertfordshire: [
    "Built a cancer annotation tool with CNN tumour detection, editable masks and JSON coordinate export.",
  ],
};

export const projects = [
  {
    links: [["ouroboros-kernelsmith","OUROBOROS KernelSmith"]],
    result: "69 kernels",
    body: "Trained Qwen3.6-27B with supervised fine-tuning and GRPO to write Triton kernels. An independent checker verified correctness and CUDA timings. In five H200 stability runs, 69 kernels beat torch.compile max-autotune. The model wrote 65 and four came from the seed set.",
  },
  {
    links: [["halo","Halo competition"]],
    result: "57.74% less peak GPU memory",
    body: "Packed Inkling’s frozen weights for 200 updates on an H200. Peak allocation fell from 53.63 to 22.66 GiB. All 240 adapter tensors matched byte for byte, with 3.05% lower warm throughput. In a separate Nemotron experiment on eight H200s, two Triton kernels raised throughput per GPU by 10.20%.",
  },
  {
    links: [["crucible-studio","Crucible Studio"]],
    result: "39.2% to 52.5% pass@1",
    body: "Raised Gemma 4 31B pass@1 by 13.3 percentage points on 40 coding problems across three seeds. Blind testing and repair also took four generated apps from 0/4 to 4/4 passing integration tests.",
  },
  {
    links: [["profile-reasoner","Profile Reasoner v3"]],
    result: "Browser inference",
    body: "Trained recurrent transformers for ymrohit.com to select sources from 108 public records and follow conversations. The models run locally with ONNX Runtime and WebAssembly, adapting to how visitors read.",
  },
  {
    links: [["openscenesense","OpenSceneSense"],["openscenesense-ollama","OpenSceneSense Ollama"]],
    result: "Python libraries",
    body: "Published managed and local video analysis packages on PyPI. Both select frames within a budget, support optional Whisper audio and return timestamped JSON. The Ollama edition can keep footage on one machine.",
  },
  {
    links: [["neurips","NeurIPS 2026 ML Intern hackathon"]],
    result: "Five reproductions",
    body: "Reran experiments on RaZeR, Sharpness, GP Bandits, ORCA and Exploring Starts. Found a counterexample in reinforcement learning and published the agent trace, code and reports.",
  },
];
