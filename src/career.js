// Each role has its own date range, including the two overlapping appointments.
export const roles = [
  {
    id: "xeal-ai", company: "Xeal Pharma", place: "Birmingham, UK", dates: "April 2023 – present",
    title: "Python / AI Developer", arrangement: "Sole developer",
    highlights:[["5","Slack agents in daily use"], ["5–10 s → 1–2 s","Production page loads"], ["97","NHS reporting tests"]],
    lead: "Since 2026 I’ve been technical lead for the company’s digital transformation. I work directly with directors, from the first requirements through architecture, rollout and adoption.",
    work: [
      ["AI in daily operations", "I built a read-only MCP server and Claude plugin to connect Slack agents to our production platform. They prepare operations briefs, process purchase orders and answer questions about production. I also automated SQL reporting and data extraction from email."],
      ["Manufacturing software", "I sped up the production platform, added order-volume forecasting and automated dispatch across six couriers."],
      ["Dispensary tools", "I built PharmaOCR with YOLOv8 and custom OCR to separate scanned prescriptions and make them searchable locally. I fine-tuned Gemma 3 270M to match product names to stock codes, reaching 99% accuracy on that task."],
      ["Clinical support", "I built an on-premises assistant for history, eligibility and referral reviews, and a formulation tool that suggests candidates from prior outcomes. Clinical decisions remain with staff."],
      ["Quality and compliance", "I rebuilt the NHS Specials return as a reconciled pipeline with 97 tests. My testing tools include pytest, Hypothesis and Playwright. I built GMP software for testing, corrective and preventive actions, change control and batch release. I also led selection and negotiation for a quality management system and assessed pharmacy record systems against Annex 11 and GAMP 5."],
      ["Team and rollout", "I led the company-wide rollout of Slack, Jira and Confluence, including training, permissions and integrations. I hired and mentor an Operations Analyst."],
    ],
  },
  {
    id:"xeal-python", company:"Xeal Pharma", place:"Birmingham, UK", dates:"2021 – April 2023",
    title:"Python Developer",
    lead:"I designed and built Dax, the Django platform that has run the production floor since 2022. QR scans move orders through manufacturing. I used Celery and Redis for background work and NGINX and Gunicorn to serve the application.",
    work:[
      ["Production workflows", "I built real-time pricing with past-quote lookup, label and document reprints, dashboards and productivity reports."],
      ["Deployment and automation", "I set up a two-command deployment that takes under two minutes. I also built a tool that matches payslips to employees and prepares email drafts for review."],
    ],
  },
  {
    id:"anthology", company:"Anthology", place:"Remote", dates:"October – November 2026",
    title:"ML Engineer: Inference Optimization and GPU Kernels", arrangement:"Contract",
    lead:"I proposed GPU kernel and inference optimisations for the Inference Optimization project, implemented the approved changes and delivered them through GitHub review.",
  },
  {
    id:"hertfordshire", company:"University of Hertfordshire", place:"Hatfield, UK", dates:"2022",
    title:"Casual Researcher", arrangement:"Part time",
    lead:"I built a cancer image annotation tool for medical imaging research. A convolutional network detected tumours and generated binary masks. Researchers could correct them by hand and export the coordinates as JSON.",
  },
];

export const careerCatalog = roles.flatMap(role=>(role.work||[]).map(([topic,summary])=>({
  key:role.id+"/"+topic, text:topic+". "+summary,
})));

export const education = [
  {dates:"2020 – 2022", degree:"MSc Artificial Intelligence and Robotics",
    school:"University of Hertfordshire",
    project:"I used random forests to classify emotion in real time from DREAMER EEG signals."},
  {dates:"2015 – 2019", degree:"BTech Computer Science and Engineering",
    school:"Vidya Jyothi Institute of Technology"},
];
