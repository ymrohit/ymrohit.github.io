import { useEffect, useRef } from "react";
import { moved } from "./input";

// Observe intentional pauses on public content. No polling, cursor paths or
// timestamps are retained. A quick scroll previews work without training.
export function useAttention({enabled, automatic}, onPreview, onRead) {
  const actions = useRef();
  actions.current = {onPreview,onRead};
  useEffect(() => {
    if (!enabled) return;
    let hover, dwell, settle, frame, active, pointerRow;
    const observed="[data-observe],[data-interest]";
    // Hovering the introduction returns to the answer or overview. Use the
    // same settling delay as a row so crossing it won't remove a dropdown.
    const interactive=observed+",[data-overview]";
    const stop = () => {
      clearTimeout(dwell);
      clearTimeout(hover);
      clearTimeout(settle);
      cancelAnimationFrame(frame);
      hover = null;
      pointerRow = null;
    };
    function show(el,origin) {
      clearTimeout(hover);
      clearTimeout(dwell);
      if (document.hidden || document.querySelector("dialog[open]")) return;
      hover = null;
      active = el;
      // Inside an answer a preview would replace the very chart someone is
      // inspecting. Use the signal for later recommendations only.
      const key = el?.dataset.interest || el?.dataset.observe;
      if (!el?.dataset.interest) actions.current.onPreview(key || null,origin);
      // Direct interaction works before the local index is ready. Automatic
      // reading and adaptation require the index and the visitor's preference.
      if (!key || !automatic) return;
      dwell = setTimeout(() => {
        if (document.hidden || !el.isConnected || el !== active || document.querySelector("dialog[open]")) return;
        const box = el.getBoundingClientRect();
        if (box.bottom > 90 && box.top < innerHeight-30) actions.current.onRead(key,el.dataset.chapter);
      }, 1900);
    }
    function scroll() {
      stop();
      if (!automatic) return;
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
          show(near?.el,"scroll");
        });
      },140);
    }
    function enter(e) {
      const row = e.target.closest(interactive);
      if (e.type==="pointermove") {
        if (!moved(e)) return;
        // Crossing another row on the way to the chart isn't a new choice.
        // Wait for movement to settle without postponing a read in progress.
        if (row===pointerRow && !hover) return;
      }
      if (!row) return;
      stop();
      pointerRow=row;
      const keyboard=e.type==="focusin";
      hover = setTimeout(() => show(row,keyboard?"focus":"pointer"),keyboard ? 0 : 180);
    }
    function leave(e) {
      const row = e.target.closest(interactive);
      if (row && !row.contains(e.relatedTarget)) {
        pointerRow = null;
        clearTimeout(hover);
        hover = null;
        if (active === row) clearTimeout(dwell);
      }
    }
    function open(event) {
      if (!automatic || document.hidden || document.querySelector("dialog[open]")) return;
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
  },[enabled,automatic]);
}
