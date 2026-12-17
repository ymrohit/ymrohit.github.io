import { useEffect, useLayoutEffect, useRef } from "react";
import { chapterPath, owner } from "./articles";
import { ArticleFigure } from "./ArticleFigure";

export const inlineQuery="(max-width: 850px)";

export function studyTop(node,inline,chapter) {
  if (inline) return document.querySelector(".identity-nav").getBoundingClientRect().bottom+12;
  const marker=Math.max(innerHeight*.43,185);
  return Math.max(70,marker-(chapter ? Math.min(105,node.getBoundingClientRect().height/2) : 132));
}

// Keep natural page scrolling. Only the adjacent graphic changes as the current
// paragraph passes the reading line. Narrow layouts put the figures in the text.
export function Chapters({project,rows,current,onSelect,inline,view}) {
  const list=useRef(null);
  const change=useRef(onSelect);
  const focusing=useRef(false);
  const reading=useRef(null);
  function focus(id) {
    // A browser may scroll to reveal a keyboard target as it receives focus.
    // Ignore that scroll only, then let reading resume with the next movement.
    focusing.current=true;
    reading.current=document.getElementById(chapterPath(owner(id),id));
    onSelect(id);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{ focusing.current=false; }));
  }
  change.current=onSelect;
  // Inline charts can add several screens before a passage. Keep the same
  // passage in view when crossing the breakpoint, even after a deep link.
  useLayoutEffect(()=>{
    const node=reading.current;
    if (!node?.isConnected) return;
    const target=inline && node===list.current.firstElementChild ?
      node.closest(".work-item").querySelector(".proof") || node : node;
    const delta=target.getBoundingClientRect().top-studyTop(target,inline,true);
    if (Math.abs(delta)>1) window.scrollBy({top:delta,behavior:"instant"});
    if (!inline) change.current(node.dataset.chapter);
  },[inline]);
  useEffect(()=>{
    if (!rows.length) return;
    let frame;
    const scroll=()=>{
      cancelAnimationFrame(frame);
      if (focusing.current) return;
      frame=requestAnimationFrame(()=>{
        const section=list.current;
        if (focusing.current || !section || document.hidden || document.querySelector("dialog[open]")) return;
        if (matchMedia(inlineQuery).matches!==inline) return;
        reading.current=null;
        const box=section.getBoundingClientRect();
        const marker=Math.max(185,innerHeight*.43);
        if (box.top>marker+100 || box.bottom<marker-70) return;
        const target=[...section.children].find(li=>li.getBoundingClientRect().bottom>marker) || section.lastElementChild;
        reading.current=target;
        if (!inline) change.current(target.dataset.chapter);
      });
    };
    window.addEventListener("scroll",scroll,{passive:true});
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll",scroll);
    };
  },[inline,rows]);
  return <ol className="chapters" data-view={view.mode} ref={list}>
    {rows.map(([id,title,body,more,url,label],i)=>
      <li id={chapterPath(owner(id),id)} data-chapter={id} data-observe={project} key={id} data-passage="method" className={current===id && !inline?"reading-now":""}>
        <h3><a className="chapter-link"
            href={"#"+chapterPath(owner(id),id)} aria-current={!inline && id===current?"location":undefined}
            data-reading="chart" onClick={e=>{
              if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button!==0) return;
              // Keep a paragraph that is already being read in place.
              e.preventDefault();
              if(location.hash!==e.currentTarget.hash) history.pushState(null,"",e.currentTarget.hash);
              onSelect(id);
            }} onFocus={()=>focus(id)}>
            <span aria-hidden="true">{String(i+1).padStart(2,"0")}</span>{title}
          </a>
        </h3>
        {view.mode!=="brief" && <p>{body}</p>}
        {inline && i>0 && <ArticleFigure figure={id}/>}
        <details key={view.mode} open={view.mode==="method" || undefined}>
          <summary data-reading="method">{view.mode==="brief"?"Details":label}</summary>
          <p>{view.mode==="brief"?body+" ":""}{more}</p>
          {view.mode!=="source" && <a href={url} target="_blank" rel="noreferrer" data-reading="source">Open source ↗</a>}
        </details>
        {view.mode==="source" && <a href={url} target="_blank" rel="noreferrer" data-reading="source">{label} ↗</a>}
      </li>)}
  </ol>;
}
