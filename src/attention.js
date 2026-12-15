import { useEffect, useRef } from "react";

// Observe intentional pauses on public content. No polling, cursor paths or
// timestamps are retained. A quick scroll previews work without training.
export function useAttention(enabled, onPreview, onRead) {
  const actions = useRef();
  actions.current = {onPreview,onRead};
  useEffect(() => {
    if (!enabled) return;
    let hover, dwell, settle, frame, active, pointerRow;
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
      const key = el?.dataset.observe;
      actions.current.onPreview(key || null);
      if (!key) return;
      dwell = setTimeout(() => {
        if (document.hidden || !el.isConnected || el !== active || document.querySelector("dialog[open]")) return;
        const box = el.getBoundingClientRect();
        if (box.bottom > 90 && box.top < innerHeight-30) actions.current.onRead(key);
      }, 1900);
    }
    function scroll() {
      stop();
      settle = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          const line = innerHeight * .43;
          const rows = [...document.querySelectorAll("[data-observe]")];
          const near = rows.map(el => ({el,box:el.getBoundingClientRect()}))
            .filter(({box}) => box.top <= line+52 && box.bottom > 90)
            .sort((a,b) => Math.abs((a.box.top+a.box.bottom)/2-line) - Math.abs((b.box.top+b.box.bottom)/2-line))[0];
          show(near?.el);
        });
      },140);
    }
    function enter(e) {
      const row = e.target.closest("[data-observe]");
      if (e.type==="pointermove") {
        if (e.pointerType==="touch" || (!e.movementX && !e.movementY) || row===pointerRow) return;
        pointerRow = row;
      }
      if (!row) return;
      stop();
      hover = setTimeout(() => show(row), e.type === "focusin" ? 0 : 220);
    }
    function leave(e) {
      const row = e.target.closest("[data-observe]");
      if (row && !row.contains(e.relatedTarget)) {
        pointerRow = null;
        clearTimeout(hover);
        if (active === row) clearTimeout(dwell);
      }
    }
    if (window.scrollY>0) scroll();
    window.addEventListener("scroll",scroll,{passive:true});
    document.addEventListener("pointermove",enter);
    document.addEventListener("pointerout",leave);
    document.addEventListener("focusin",enter);
    document.addEventListener("visibilitychange",stop);
    return () => {
      stop();
      window.removeEventListener("scroll",scroll);
      document.removeEventListener("pointermove",enter);
      document.removeEventListener("pointerout",leave);
      document.removeEventListener("focusin",enter);
      document.removeEventListener("visibilitychange",stop);
    };
  },[enabled]);
}
