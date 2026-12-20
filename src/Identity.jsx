import { useEffect, useState } from "react";
import { ArrowUpRightIcon, MailIcon, FileIcon } from "@primer/octicons-react";
import { profile } from "./data";
import { award } from "./research";
import { cvPdf } from "./cv-link";

const sections = [
  ["content","Overview"], ["work","Work"], ["writing","Writing"],
  ["experience","Experience"], ["education","Education"],
];

export function CvLink() {
  return <a className="public-cv" type="application/pdf" href={cvPdf} target="_blank" rel="noreferrer">
    <FileIcon size={16}/><span>View CV</span>
  </a>;
}

export function Identity({home}) {
  const [active,setActive] = useState("content");
  useEffect(()=>{
    let frame;
    function measure() {
      // In landscape a sticky header can cover more than a third of the
      // viewport. An anchor stops at the page's scroll padding.
      const inset=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const marker=Math.max(inset+2,Math.min(220,innerHeight*.32));
      const ids = sections.filter(([id])=>document.getElementById(id)?.getBoundingClientRect().top<=marker);
      const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight-3;
      setActive(bottom ? "education" : ids.at(-1)?.[0] || "content");
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(measure);
    }
    sync();
    window.addEventListener("scroll",sync,{passive:true});
    window.addEventListener("resize",sync);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll",sync);
      window.removeEventListener("resize",sync);
    };
  },[]);
  return <header className="identity-nav">
    <a className="person" href="#content" onClick={home} aria-label={profile.name+" · Applied AI Engineer"}>
      <img width="460" height="460" src={profile.portrait} alt={profile.name}/>
      <div><strong>{profile.name}</strong><small>Applied AI Engineer</small></div>
    </a>
    <nav aria-label="Main">
      {sections.map(([id,label])=><a key={id} href={"#"+id} onClick={id==="content"?home:undefined}
        aria-current={active===id?"location":undefined}>{label}</a>)}
    </nav>
    <div className="networks">
      <CvLink/>
      <a className="email-action" aria-label="Email me" href={"mailto:"+profile.email}><MailIcon size={16}/><span>Email me</span></a>
      <a href={profile.githubUrl}>GitHub <ArrowUpRightIcon size={13}/></a>
      <a href={profile.huggingFaceUrl}>Hugging Face <ArrowUpRightIcon size={13}/></a>
      <a href={profile.linkedinUrl}>LinkedIn <ArrowUpRightIcon size={13}/></a>
    </div>
  </header>;
}

export function Award() {
  return <a className="honour" href={award.sourceUrl} target="_blank" rel="noreferrer">
    <b>#1</b><span>PyTorch Docathon 2026<small>Worldwide · 47 points · 19 merged PRs</small></span>
    <ArrowUpRightIcon size={17}/>
  </a>;
}
