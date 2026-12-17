import { useEffect, useState } from "react";
import { moved } from "./input";
import { initialReading, observe, passage, presentation } from "./reading";

// Only public reading surfaces participate. Never inspect a form field, query,
// URL, cursor path or browser history. Keep timing local to the active pause.
export function useFormat(enabled) {
  const [model,setModel]=useState(initialReading);
  const [version,reset]=useState(0);
  useEffect(()=>{
    if (!enabled) return;
    let active, started, settled, sustained, size, surface, frame, exploration, explored;
    const recent=new WeakMap();
    const visible=()=>!document.hidden && !document.querySelector("dialog[open]");
    function discard() {
      clearTimeout(settled);clearTimeout(sustained);cancelAnimationFrame(frame);
      clearTimeout(exploration);
      explored=null;active=null;
    }
    function finish() {
      if (!active) return;
      const elapsed=performance.now()-started;
      const words=size, kind=surface;
      if (active.isConnected && visible())
        setModel(old=>passage(old,elapsed,words,kind));
      clearTimeout(sustained);
      active=null;
    }
    function inspect() {
      if (!visible()) return discard();
      const line=Math.max(145,innerHeight*.45);
      const candidates=[...document.querySelectorAll("[data-passage]")].map(node=>{
        const rect=node.getBoundingClientRect();
        return {node,distance:Math.max(line-rect.bottom,rect.top-line,0),height:rect.height};
      }).filter(({distance,height})=>distance<28 && height>0);
      const node=candidates.sort((a,b)=>a.distance-b.distance || a.height-b.height)[0]?.node;
      if (node===active) return;
      finish();
      if (!node) return;
      active=node;
      surface=node.dataset.passage;
      size=node.innerText.trim().split(/\s+/).length;
      started=performance.now();
      sustained=setTimeout(finish,Math.max(5000,Math.min(13500,size*320)));
    }
    function scroll() {
      clearTimeout(settled);
      settled=setTimeout(()=>{frame=requestAnimationFrame(inspect);},125);
    }
    // Some charts reveal data on movement alone. An intentional pause over
    // one teaches us more than merely passing through; retain no coordinates.
    function chartMotion(e) {
      if (e.pointerType!=="mouse" || !moved(e)) return;
      const plot=e.target.closest('[data-reading="chart"]:is([role="slider"],input,.kernel-chart)');
      if (plot===explored) return;
      clearTimeout(exploration);
      explored=plot;
      if (!plot) return;
      exploration=setTimeout(()=>{
        if (visible() && plot.isConnected && plot.matches(":hover") && !recent.has(plot))
          setModel(old=>observe(old,"chart",.95,.68));
      },1150);
    }
    function gesture(e) {
      const el=e.target.closest("[data-reading]");
      if (!el || !visible()) return;
      if ((el.matches('select,input[type="range"]'))!==(e.type==="change")) return;
      const closing=el.tagName==="SUMMARY" ? el.parentElement.open :
        el.getAttribute("aria-expanded")==="true";
      const now=performance.now();
      if (now-(recent.get(el)??-Infinity)<900) return;
      recent.set(el,now);
      // Explicit choices are more informative than time. Closing an explanation
      // is only weak negative feedback. Do not count a pause and a click twice.
      if (active?.contains(el)) discard();
      const kind=el.dataset.reading;
      setModel(old=>observe(old,kind,closing?-.5:1,closing ? .45 : 1));
    }
    window.addEventListener("scroll",scroll,{passive:true});
    window.addEventListener("resize",discard);
    document.addEventListener("visibilitychange",discard);
    document.addEventListener("pointermove",chartMotion);
    document.addEventListener("click",gesture,true);
    // A capture listener that updates React state can restore a controlled
    // select's old value before its onChange reads the native choice. Observe
    // committed changes after the control has handled them at the React root.
    document.addEventListener("change",gesture);
    return ()=>{
      discard();
      window.removeEventListener("scroll",scroll);
      window.removeEventListener("resize",discard);
      document.removeEventListener("visibilitychange",discard);
      document.removeEventListener("pointermove",chartMotion);
      document.removeEventListener("click",gesture,true);
      document.removeEventListener("change",gesture);
    };
  },[enabled,version]);
  return {view:presentation(model), count:model.count,
    reset:()=>{setModel(initialReading());reset(n=>n+1);}};
}
