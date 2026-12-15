import { useEffect, useState } from "react";
import { ArrowUpRightIcon, MailIcon } from "@primer/octicons-react";
import { profile } from "./data";
import { award } from "./research";

const sections = [
  ["content","Overview"], ["work","Work"], ["writing","Writing"],
  ["experience","Experience"], ["education","Education"],
];

export function Identity({home}) {
  const [active,setActive] = useState("content");
  useEffect(()=>{
    let frame;
    function measure() {
      const ids = sections.filter(([id])=>document.getElementById(id)?.getBoundingClientRect().top<=Math.min(220,innerHeight*.32));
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
    <a className="person" href="#content" onClick={home}>
      <img width="460" height="460" src="/assets/rohit-avatar.png" alt=""/>
      <div><strong>Rohit Yelukati Mahendra</strong><small>Applied AI Engineer</small></div>
    </a>
    <nav aria-label="Main">
      {sections.map(([id,label])=><a key={id} href={"#"+id} onClick={id==="content"?home:undefined}
        aria-current={active===id?"location":undefined}>{label}</a>)}
    </nav>
    <div className="networks">
      <a href={"mailto:"+profile.email}><MailIcon size={16}/> Email me</a>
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
