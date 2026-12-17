import { useEffect } from "react";

// WebKit can report zero movementX and movementY on a real mouse move. It
// also dispatches pointermove when a layout change moves a row under a still
// cursor. Compare only the last position. Neither positions nor event history
// enter the reading model. Weak references expire with the native event.
const motion = new WeakSet();
export function moved(event) {
  return motion.has(event.nativeEvent || event);
}

export function useInputMode() {
  useEffect(()=>{
    let x, y;
    const keyboard=()=>{ document.documentElement.dataset.input="keys"; };
    const pointer=event=>{
      if (event.type==="pointermove") {
        if (event.pointerType==="touch" || (x===event.clientX && y===event.clientY)) return;
        x=event.clientX;
        y=event.clientY;
        motion.add(event);
      }
      delete document.documentElement.dataset.input;
    };
    document.addEventListener("keydown",keyboard);
    document.addEventListener("pointerdown",pointer,true);
    document.addEventListener("pointermove",pointer,true);
    document.addEventListener("wheel",pointer,{passive:true});
    return ()=>{
      document.removeEventListener("keydown",keyboard);
      document.removeEventListener("pointerdown",pointer,true);
      document.removeEventListener("pointermove",pointer,true);
      document.removeEventListener("wheel",pointer);
    };
  },[]);
}
