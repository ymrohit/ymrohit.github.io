import React, { useEffect, useRef, useState } from "react";

const publicLink = "https://ymrohit.com/offline/";

// This is the browser's connectivity signal. Never probe a server or infer
// network state from a successful local answer.
export function useDisconnected(enabled) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => setOffline(navigator.onLine === false);
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [enabled]);
  return offline;
}

function ShareDemo() {
  const [result, setResult] = useState("");
  const field = useRef(null);
  useEffect(() => {
    if (result === "manual") {
      field.current.focus();
      field.current.select();
    }
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(""), 3200);
    return () => clearTimeout(timer);
  }, [result]);
  async function share() {
    if (result === "manual") return setResult("");
    if (navigator.share) {
      try {
        await navigator.share({ title: "Interview my CV offline | Rohit Yelukati Mahendra", url: publicLink });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(publicLink);
      setResult("copied");
    } catch {
      setResult("manual");
    }
  }
  return <div className="demo-share">
    <button type="button" className="share-demo" onClick={share}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 15V3m-5 5 5-5 5 5M5 12H3v9h18v-9h-2"/>
      </svg>
      <span aria-live="polite">{result === "manual" ? "Close link" : result === "copied" ? "Link copied" : "Share demo"}</span>
    </button>
    {result === "manual" && <input type="text" aria-label="Copy this public link" value={publicLink} ref={field} readOnly
      onFocus={event=>event.target.select()} onKeyDown={event=>{if (event.key==="Escape") {
        event.currentTarget.previousElementSibling.focus();
        setResult("");
      }}}/>}
  </div>;
}

export function DemoBar({ offline, state }) {
  const ready = state === "ready";
  const label = ready ? (offline ? "Browser offline" : "Ready to go offline")
    : (offline || state === "error") ? "Check connection" : "Stay online to load";
  return <div className="demo-bar">
    <span className="demo-status" data-ready={ready} data-offline={offline} role="status">
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
        <path d={offline ? "M8 5.5A17 17 0 0 1 22 8M2 8l1-.7M5 12a11 11 0 0 1 2-1.15M13 10a11 11 0 0 1 6 2M8.5 16a5.7 5.7 0 0 1 3.5-1M3 3l18 18" : "M2 8a17 17 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8.5 16a5.7 5.7 0 0 1 7 0"}/>
        <circle cx="12" cy="20" r="1.35" fill="currentColor" stroke="none"/>
      </svg>
      {label}
    </span>
    <ShareDemo/>
  </div>;
}

export function DemoIntro({offline, state}) {
  return <>
    <h1 className="opening-title">Interview my CV. <em>Even offline.</em></h1>
    <p className="lead">{state === "error" || (offline && state !== "ready")
      ? "Connect to the internet and retry the local AI. You can still read my work below."
      : offline ? "You’re offline. Ask about my work, then try a follow-up. Keep this tab open and reconnect to visit links."
      : "Once the local AI is ready, turn off your connection. Keep this tab open and ask about my work."}</p>
  </>;
}

// One point per published record, laid out along four circular arcs. The
// points only fill in when the actual reader reports its evidence is ready.
export function DemoProof({count, offline, ready}) {
  const radii = [56, 92, 128, 164];
  const dots = [];
  let offset = 0;
  for (const r of radii) {
    offset += r;
    const n = Math.round(count*offset/440) - dots.length;
    for (let i=0; i<n; i++) {
      const angle = (i-(n-1)/2)*1.94/Math.max(1,n-1);
      dots.push(<circle key={dots.length} cx={180+r*Math.sin(angle)} cy={185-r*Math.cos(angle)} r="3.6"/>);
    }
  }
  return <section className="demo-proof">
    <svg viewBox="0 0 360 210" aria-hidden="true" data-offline={offline}>
      {ready ? dots : radii.map(r=><path key={r} d={"M"+(180-r*.825)+" "+(185-r*.565)+"a"+r+" "+r+" 0 0 1 "+(r*1.65)+" 0"} fill="none" stroke="currentColor" strokeWidth="3" opacity=".27"/>)}
      <circle cx="180" cy="177" r="12"/>
      <path className="disconnect-line" d="M78 12L269 198" strokeLinecap="round"/>
      <path className="disconnect-line ink" d="M78 12L269 198" strokeLinecap="round"/>
    </svg>
    <h2>{ready ? count+" public records in this tab" : "A reader built into my CV"}</h2>
    <p>I trained small models to find evidence in my projects and CV. Your questions stay in this tab.</p>
  </section>;
}

// Keep an offline reader in memory if a visitor follows a study link. Internal
// anchors, browser shortcuts and actions which already open a new tab stay native.
export function OfflineLinks() {
  const [link, setLink] = useState("");
  useEffect(() => {
    function protect(event) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const a = event.target.closest?.("a[href]");
      if (!a || a.target || a.hasAttribute("download") || !/^https?:$/.test(a.protocol)) return;
      if (a.origin === location.origin && a.pathname === location.pathname && a.search === location.search && a.hash) return;
      event.preventDefault();
      setLink(a.href);
    }
    document.addEventListener("click", protect);
    return () => document.removeEventListener("click", protect);
  }, []);
  useEffect(() => {
    if (!link) return;
    const timer=setTimeout(()=>setLink(""),9000);
    return () => clearTimeout(timer);
  }, [link]);
  if (!link) return null;
  return <div className="offline-notice" role="status">
    <span>Reconnect to open this page.</span>
    <a href={link} target="_blank" rel="noreferrer" onClick={()=>setLink("")}>Try in a new tab ↗</a>
    <button type="button" aria-label="Dismiss link notice" onClick={()=>setLink("")}>×</button>
  </div>;
}
