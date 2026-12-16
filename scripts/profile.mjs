import { profile, byId } from "../src/data.js";
import { roles, education } from "../src/career.js";
import { projects, library } from "../src/research.js";

const escape = value => value.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const link = (url,text) => '<a href="'+escape(url)+'">'+escape(text)+'</a>';

// Use the same public-only HTML for native print and script-free browsing.
export function summary(records,{standalone=false}={}) {
  // The static CV must open an email client without Cloudflare's decode script.
  // Scope the exception to the contact already printed on the public PDF.
  const email=link("mailto:"+profile.email,profile.email);
  const contact=standalone ? "<!--email_off-->"+email+"<!--/email_off-->" : email;
  const tools = id=>escape(records.find(row=>row.id===id).visual.values.join(", "));
  const award = byId("docathon-2026");
  return [
    '<main id="content" class="paper">',
    '<header><div><h1>'+escape(profile.name)+'</h1><p>Applied AI Engineer · '+escape(roles[0].place)+'</p></div>',
    '<div class="paper-contact">'+link("https://ymrohit.com/","ymrohit.com")+contact+'</div></header>',
    '<div class="paper-award">'+link(award.sourceUrl,award.title+" · "+award.summary)+'</div>',
    '<div class="paper-skills"><p><b>AI and inference</b> · '+tools("training")+'</p><p><b>Software</b> · '+tools("stack")+'</p></div>',
    '<section id="experience"><h2>Experience</h2>',
    ...roles.map(role=>[
      '<article id="'+role.id+'"><div class="paper-row"><h3>'+escape(role.title)+'</h3><span>'+escape(role.dates)+'</span></div>',
      '<p class="paper-firm">'+[role.company,role.place,role.arrangement].filter(Boolean).map(escape).join(" · ")+'</p>',
      '<p>'+escape(role.lead)+'</p>',
      role.highlights?'<ul>'+role.highlights.map(([v,k])=>'<li><b>'+escape(v)+'</b> '+escape(k)+'</li>').join("")+'</ul>':'',
      '</article>'
    ].join("")),
    '</section><section id="work"><h2>Selected work</h2>',
    ...projects.map((project,i)=>'<div class="paper-project'+(i>3?' on-screen':'')+'" id="'+project.id+'">'+
      '<div>'+link("/work/"+project.id+"/",project.name)+'<small>'+escape(project.result)+'</small></div><p>'+escape(project.description)+'</p></div>'),
    '</section><section id="education"><h2>Education</h2>',
    ...education.map(item=>'<div class="paper-row"><p><b>'+escape(item.degree)+'</b> · '+escape(item.school)+'</p><span>'+escape(item.dates)+'</span></div>'),
    '</section>',
    '<section id="writing" class="on-screen"><h2>Writing</h2>',
    ...library.filter(row=>row.group==="Articles").map(row=>'<p>'+link(row.url,row.title+' ↗')+'</p>'),
    '</section><div class="paper-social">'+link(profile.githubUrl,"GitHub · "+profile.handle)+link(profile.huggingFaceUrl,"Hugging Face · YMRohit")+link(profile.linkedinUrl,"LinkedIn")+'</div>',
    '</main>',
  ].join("\n");
}

export function profileHtml(template,records) {
  const profileBody=summary(records);
  return template.replace('<div id="root"></div>',()=>'<noscript id="public-profile"><style>#root{display:none}</style>'+profileBody+'</noscript>\n<div id="root"></div>');
}

export function cvHtml(template,records) {
  const pdf="/rohit-yelukati-mahendra-cv.pdf";
  const toolbar='<nav aria-label="CV" class="cv-tools on-screen"><a href="/">← Portfolio</a>'+
    '<a href="'+pdf+'" download>Download PDF ↓</a></nav>';
  return template.replace(/<script[^>]*><\/script>/g, "")
    .replace(/<title>.*?<\/title>/,"<title>Rohit Yelukati Mahendra | Public CV</title>")
    .replace(/(property="og:title" content=")[^"]*/, "$1Rohit Yelukati Mahendra | CV")
    .replace(/(description" content=")[^"]*/g,"$1Applied AI Engineer based in Birmingham, UK. Experience, education, selected work and contact links.")
    .replace('href="https://ymrohit.com/"','href="https://ymrohit.com/cv/"')
    .replace('<div id="root"></div>',()=>toolbar+summary(records,{standalone:true}));
}
