import { useEffect, useRef } from "react";

// Observe intentional pauses on public content. No polling, cursor paths or
// timestamps are retained. A quick scroll previews work without training.
export function useAttention(enabled, onPreview, onRead) {
  const actions = useRef();
  actions.current = {onPreview,onRead};
  useEffect(() => {
    if (!enabled) return;
    let hover, dwell, settle, frame, active, pointerRow;
    const observed="[data-observe],[data-interest]";
    const stop = () => {
      clearTimeout(dwell);
      clearTimeout(hover);
      clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
    function show(el) {
      clearTimeout(hover);
      clearTimeout(dwell);
      if (document.hidden || document.querySelector("dialog[open]")) return;
      active = el;
      // Inside an answer a preview would replace the very chart someone is
      // inspecting. Use the signal for later recommendations only.
      const key = el?.dataset.interest || el?.dataset.observe;
      if (!el?.dataset.interest) actions.current.onPreview(key || null);
      if (!key) return;
      dwell = setTimeout(() => {
        if (document.hidden || !el.isConnected || el !== active || document.querySelector("dialog[open]")) return;
        const box = el.getBoundingClientRect();
        if (box.bottom > 90 && box.top < innerHeight-30) actions.current.onRead(key,el.dataset.chapter);
      }, 1900);
    }
    function scroll() {
      stop();
      settle = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          const line = innerHeight / 2;
          // A sticky graphic stays visible while the work column scrolls.
          // Only direct interaction can indicate interest in that graphic.
          const rows = [...document.querySelectorAll(observed)].filter(el=>!el.closest("aside"));
          const near = rows.map(el => ({el,box:el.getBoundingClientRect()}))
            .filter(({box}) => box.top <= line+52 && box.bottom > 90)
            .sort((a,b) => {
              // Prefer a specific passage over its enclosing project.
              const under=row=>row.el.dataset.chapter && row.box.top<=line && row.box.bottom>line;
              if (!!under(a)!==!!under(b)) return under(a) ? -1 : 1;
              return Math.abs((a.box.top+a.box.bottom)/2-line) - Math.abs((b.box.top+b.box.bottom)/2-line);
            })[0];
          show(near?.el);
        });
      },140);
    }
    function enter(e) {
      const row = e.target.closest(observed);
      if (e.type==="pointermove") {
        if (e.pointerType==="touch" || (!e.movementX && !e.movementY) || row===pointerRow) return;
        pointerRow = row;
      }
      if (!row) return;
      stop();
      hover = setTimeout(() => show(row), e.type === "focusin" ? 0 : 220);
    }
    function leave(e) {
      const row = e.target.closest(observed);
      if (row && !row.contains(e.relatedTarget)) {
        pointerRow = null;
        clearTimeout(hover);
        if (active === row) clearTimeout(dwell);
      }
    }
    function open(event) {
      if (document.hidden || document.querySelector("dialog[open]")) return;
      const link=event.target.closest('a[data-reading="source"]');
      const key=link?.closest("[data-interest]")?.dataset.interest;
      if (!key) return;
      stop();
      actions.current.onRead(key,null,"open");
    }
    if (window.scrollY>0) scroll();
    window.addEventListener("scroll",scroll,{passive:true});
    document.addEventListener("pointermove",enter);
    document.addEventListener("pointerout",leave);
    document.addEventListener("focusin",enter);
    document.addEventListener("click",open,true);
    document.addEventListener("visibilitychange",stop);
    return () => {
      stop();
      window.removeEventListener("scroll",scroll);
      document.removeEventListener("pointermove",enter);
      document.removeEventListener("pointerout",leave);
      document.removeEventListener("focusin",enter);
      document.removeEventListener("click",open,true);
      document.removeEventListener("visibilitychange",stop);
    };
  },[enabled]);
}
