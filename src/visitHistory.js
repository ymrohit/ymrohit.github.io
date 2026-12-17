import { useEffect, useRef } from "react";

// The browser only gets opaque numbers. All question text, citations and
// navigation data belong to this mount and expire on clear or reload.
export function useVisitHistory(turns, cursor, restore) {
  const latest=useRef(null);
  latest.current={turns,cursor,restore};
  const visit=useRef(null);
  const serial=useRef(0);
  const position=useRef(0);
  const forward=useRef(new Map());

  useEffect(()=>{
    const token=Array.from(crypto.getRandomValues(new Uint32Array(3))).join("-");
    visit.current=token;
    const initial=history.scrollRestoration;
    history.scrollRestoration="manual";
    if (history.state?.folio) history.replaceState(null,"",location.href);
    function pop({state}) {
      // Anchor navigation belongs to the study reader.
      if (state?.folio!==token) {
        if (!location.hash) latest.current.restore(-1);
        return;
      }
      const {turns,restore}=latest.current;
      const target=turns.findIndex(turn=>turn.id===state.turn);
      const backward=state.step<position.current;
      position.current=state.step;
      if (state.turn!=null && target<0) {
        // An evicted, cleared or superseded answer must never reappear.
        // Skip old slots on the way out, without adding a new history entry.
        if (backward) history.back();
        else restore(-1);
        return;
      }
      restore(target,!!location.hash);
    }
    window.addEventListener("popstate",pop);
    return ()=>{
      window.removeEventListener("popstate",pop);
      history.scrollRestoration=initial;
    };
  },[]);

  function append(id,preserveLocation=false) {
    if (!visit.current) return;
    try {
      const folio=visit.current;
      const parent=turns[cursor]?.id ?? null;
      if (history.state?.folio!==folio) {
        history.replaceState({folio,turn:parent,step:position.current},"",location.href);
      }
      const step=++serial.current;
      forward.current.set(position.current,id);
      history.pushState({folio,turn:id,step,parent},"",preserveLocation ? location.href : location.pathname+location.search);
      position.current=step;
    } catch { /* Native history can be unavailable in an embedded view. */ }
  }
  // A delayed reply keeps the reader's fragment until they visit the
  // answer. Back should then return to the section they were reading.
  function reveal() {
    const here=turns[cursor];
    if (!here || !location.hash) return;
    const state=history.state;
    if (state?.folio!==visit.current || state.turn!==here.id) {
      append(here.id);
      return;
    }
    try {
      history.replaceState({...state,detached:true},"",location.pathname+location.search);
    } catch { /* Reading an answer also works without history access. */ }
  }
  function move(index) {
    const here=turns[cursor],target=turns[index];
    if (!target) return;
    const state=history.state;
    if (state?.folio===visit.current && state.turn===here?.id && !location.hash &&
        !state.detached && ((index===cursor+1 && forward.current.get(state.step)===target.id) ||
        (index===cursor-1 && state.parent===target.id))) {
      history.go(index-cursor);
    } else {
      latest.current.restore(index);
      try {
        history.replaceState({folio:visit.current,turn:target.id,step:position.current,detached:true},"",location.pathname+location.search);
      } catch { /* The inline controls still work. */ }
    }
  }
  function forget() {
    forward.current.clear();
    try {
      if (history.state?.folio===visit.current || location.hash) {
        history.replaceState({folio:visit.current,step:++serial.current,turn:null},"",location.pathname+location.search);
        position.current=serial.current;
      }
    } catch { /* Clearing the in-memory discussion takes precedence. */ }
  }
  return {append,reveal,move,forget};
}
