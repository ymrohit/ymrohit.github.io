import { profileHead } from "./discovery.mjs";
import { profile, byId } from "../src/data.js";
import { roles, education } from "../src/career.js";
import { cvPdf } from "../src/cv-link.js";
import { projects, experience } from "./cv-content.mjs";

const escape = value => value.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const link = (url,text) => '<a href="'+escape(url)+'">'+escape(text)+'</a>';

// Print and script-free browsing use the same two sections and public links.
export function summary(records,{standalone=false, web=standalone}={}) {
  const email=link("mailto:"+profile.email,profile.email);
  // Exempt just the published CV address from script-dependent link rewriting.
  const contact=standalone ? "<!--email_off-->"+email+"<!--/email_off-->" : email;
  const record=id=>records.find(row=>row.id===id);
  const source=(id,label)=>link(record(id).url,label);
  const tools=id=>escape(record(id).visual.values.join(", "));
  const award=byId("docathon-2026");
  const place=web ? link("/work/"+award.id+"/","1st worldwide") : "1st worldwide";
  const projectLinks=links=>links.map(([id,label])=>
    '<span id="'+id+'">'+link("/work/"+id+"/",label)+'</span>').join(" &amp; ");
  const foot=page=>'<div class="paper-foot"><span>'+escape(profile.name)+' · ymrohit.com</span><span>'+page+' / 2</span></div>';
  return [
    '<main id="content" class="paper">',
    '<div class="cv-page">',
    '<header><div><h1>'+escape(profile.name)+'</h1><p>Applied AI Engineer · '+escape(roles[0].place)+'</p></div>',
    '<div class="paper-contact">'+link("https://ymrohit.com/","ymrohit.com")+contact+'</div></header>',
    '<div class="paper-social">'+link(profile.githubUrl,"GitHub · "+profile.handle)+link(profile.huggingFaceUrl,"Hugging Face · YMRohit")+link(profile.linkedinUrl,"LinkedIn")+'</div>',
    '<p class="paper-intro">Sole developer at a UK pharmaceutical manufacturer since 2021. I build AI tools for operations, quality and dispensary teams. In my open-source work, I train and test models that write GPU code.</p>',
    '<p class="paper-award">'+link(award.sourceUrl,award.title)+' · <b>'+place+'</b> with 47 points from 19 merged documentation pull requests.</p>',
    '<section id="experience"><h2>Experience</h2>',
    ...roles.map(role=>[
      '<article id="'+role.id+'"><div class="paper-row"><h3>'+escape(role.title)+'</h3><span>'+escape(role.dates)+'</span></div>',
      '<p class="paper-firm">'+[role.company,role.place,role.arrangement].filter(Boolean).map(escape).join(" · ")+'</p>',
      '<ul>'+experience[role.id].map(line=>'<li>'+escape(line)+'</li>').join("")+'</ul>',
      '</article>'
    ].join("")),
    '</section>',
    '<section class="paper-skills"><h2>Technical skills</h2>',
    '<p><b>AI and inference</b> · '+tools("training")+', MCP, SFT, WebGPU, YOLOv8, OCR, Whisper</p>',
    '<p><b>Software</b> · '+tools("stack")+', Git</p>',
    '<p><b>Testing and quality</b> · pytest, Hypothesis, Playwright, LLM evaluation, GxP, Annex 11, GAMP 5</p></section>',
    foot(1),'</div>',
    '<div class="cv-page">',
    '<div class="paper-running"><b>'+escape(profile.name)+'</b><span>Applied AI Engineer · ymrohit.com</span></div>',
    '<section id="work"><h2>Selected engineering and research</h2>',
    ...projects.map(({links,result,body})=>'<div class="paper-project">'+
      '<div class="paper-row"><h3>'+projectLinks(links)+'</h3><span>'+escape(result)+'</span></div><p>'+escape(body)+'</p></div>'),
    '</section>',
    '<section id="writing"><h2>Experiments and writing</h2>',
    '<p><b>Hugging Face Build Small Hackathon</b> · Ran Kernel Mint with MiniCPM5-1B on one RTX 4090 across three seeds. Wrote '+source("loop","The Method Behind OUROBOROS")+' and '+source("small","The Referee Is the Product")+'.</p>',
    '<p><b>ICML 2026</b> · Published '+source("icml","15 agent-assisted reproduction logbooks")+' with logs and outcomes for each claim. A '+source("selfdistill","self-distillation experiment")+' passed five predefined checks for one claim.</p>',
    '<p><b>Evaluation</b> · Built SentinelEval for LLM tests and KairoScan for structured web assessments.</p>',
    '</section>',
    '<section id="recognition"><h2>Open source and recognition</h2>',
    '<ul><li>Added '+source("api","ExecuTorch API references")+' and '+source("exec","mobile vision guidance")+', and updated the official '+source("tutorial","PyTorch Neural Networks tutorial")+'. Led the PyTorch repository leaderboard and tied for the ExecuTorch lead in the Docathon.</li>',
    '<li>Contributed Flux image generation through '+source("autogpt","two merged AutoGPT pull requests")+' using Replicate. Published '+source("packages","UKPostCodeIO on PyPI")+' for UK postcode lookups.</li>',
    '<li>T-Hub Young Innovator (2017) · Pet Me at IEEE IACC (2018) · MTA Database Fundamentals (2018)</li></ul>',
    '</section>',
    '<section id="education"><h2>Education</h2>',
    ...education.map(item=>'<div class="paper-degree"><div class="paper-row"><h3>'+escape(item.degree)+'</h3><span>'+escape(item.dates)+'</span></div><p>'+escape(item.school)+'</p>'+
      (item.project?'<p>DREAMER EEG project · Random forests reached 92% valence, 97.5% arousal and 90% dominance accuracy.</p>':'')+'</div>'),
    '</section>',foot(2),'</div></main>',
  ].join("\n");
}

function cvToolbar(standalone) {
  return '<nav aria-label="CV" class="cv-tools on-screen">'+
    (standalone ? '<a href="/">← Portfolio</a>' : '<span>Public CV</span>')+
    '<a href="'+cvPdf+'" download>Download PDF ↓</a></nav>';
}

export function profileHtml(template,records,offlineDemo=false) {
  const intro=offlineDemo ? '<p class="demo-fallback">Interview my CV offline. Enable JavaScript to load the reader, then disconnect and keep this tab open. You can read the full CV below without JavaScript.</p>' : "";
  const profileBody=intro+cvToolbar(false)+summary(records,{web:true});
  return profileHead(template,false,offlineDemo).replace('<div id="root"></div>',()=>'<noscript id="public-profile"><style>#root{display:none}</style>'+profileBody+'</noscript>\n<div id="root"></div>');
}

export function cvHtml(template,records) {
  const toolbar=cvToolbar(true);
  return profileHead(template, true).replace(/<script[^>]*><\/script>/g, "")
    .replace('<div id="root"></div>',()=>toolbar+summary(records,{standalone:true}));
}
