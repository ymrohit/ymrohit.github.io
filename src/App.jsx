import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { geometry } from "./geometry";
import { panelShare } from "./layout";
import { ArrowRightIcon, ArrowUpRightIcon, XIcon } from "@primer/octicons-react";
import { profile } from "./data";
import { Experience } from "./Experience";
import { roles, careerCatalog } from "./career";
import { Identity, Award } from "./Identity";
import { WorkProof, KernelFeature } from "./Benchmarks";
import { catalog, features, projects, prompts, passages, library, measurements, misses } from "./research";
import { fresh, rank, closest, update, prioritise, examplesFor } from "./learning";
import { ReadingList } from "./Library";
import { useAttention } from "./attention";

import { Answer, EvidenceSummary } from "./Evidence";

export function App() {
  const [routerState, setRouterState] = useState("idle");
  const [routerStatus, setRouterStatus] = useState("Local AI · starting");
  const [loadingPercent,setLoadingPercent] = useState(null);
  const [query, setQuery] = useState("");
  const [queued,setQueued] = useState(null);
  const [vectors, index] = useState(null);
  const [records, setRecords] = useState([]);
  const [activity, setActivity] = useState(null);
  const [commandResult, setCommandResult] = useState(null);
  const [priorIds, setPriorIds] = useState([]);
  const workerRef = useRef(null);
  const pendingRef = useRef(new Map());
  const requestIdRef = useRef(0);
  const inputRef = useRef(null);

  useEffect(() => {
    activateRouter();
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  function stopRouter() {
    workerRef.current?.terminate();
    workerRef.current=null;
    for (const item of pendingRef.current.values()) item.reject(new Error("Worker stopped"));
    pendingRef.current.clear();
    setRouterState("error");
    setRouterStatus("Local AI unavailable");
    setLoadingPercent(null);
    setActivity(null);
    setDraft(null);
  }

  // Renew the startup timeout while real bytes or loading stages arrive.
  // Inference has a separate limit once all files are available.
  useEffect(()=>{
    const starting=routerState==="loading";
    if (!starting && !(routerState==="ready" && activity)) return;
    const timer=setTimeout(stopRouter,starting?90000:30000);
    return ()=>clearTimeout(timer);
  },[routerState,activity,routerStatus,loadingPercent]);

  function activateRouter() {
    if (routerState === "loading" || routerState === "ready") return;
    setRouterState("loading");
    setRouterStatus("Starting local inference");
    setLoadingPercent(null);
    workerRef.current?.terminate();
    let worker;
    try {
      worker = new Worker(new URL("/profile-worker.js?v=3.7", window.location.href), { type: "module" });
    } catch {
      stopRouter();
      return;
    }
    workerRef.current = worker;
    worker.addEventListener("error", event => {
      event.preventDefault();
      if (workerRef.current===worker) stopRouter();
    });
    worker.addEventListener("message", (event) => {
      if (workerRef.current!==worker) return;
      const message = event.data || {};
      if (message.type === "progress") {
        if (message.stage === "loading") {
          setRouterStatus(message.text || "Loading local AI");
          setLoadingPercent(message.percent ?? null);
        }
        if (message.id && pendingRef.current.get(message.id)?.type === "ask") setActivity({ stage: message.stage, text: message.text });
      } else if (message.type === "index") {
        index(message.vectors);
        setRecords(message.records);
      } else if (message.type === "index-error") {
        index(false);
      } else if (message.type === "ready") {
        setRouterState("ready");
        setRouterStatus("Ready");
        setLoadingPercent(null);
      } else if (message.type === "answered") {
        const pending = pendingRef.current.get(message.id);
        if (pending) {
          pendingRef.current.delete(message.id);
          pending.resolve(message);
        }
      } else if (message.type === "error") {
        const pending = pendingRef.current.get(message.id);
        if (pending) {
          pendingRef.current.delete(message.id);
          pending.reject(new Error(message.error));
          if (pending.type !== "ask") return;
        }
        stopRouter();
      }
    });
    try { worker.postMessage({ type: "load", catalog:[...catalog,...careerCatalog], fingerprints:__PUBLIC_BINARIES__ }); }
    catch { stopRouter(); }
  }

  function request(data) {
    return new Promise((resolve, reject) => {
      const id = ++requestIdRef.current;
      pendingRef.current.set(id, { resolve, reject, type:data.type });
      try { workerRef.current.postMessage({ ...data, id }); }
      catch { stopRouter(); }
    });
  }

  const [reader, setReader] = useState(fresh);
  useEffect(()=>{
    const keyboard=()=>document.documentElement.dataset.input="keys";
    const pointer=()=>delete document.documentElement.dataset.input;
    document.addEventListener("keydown",keyboard);
    document.addEventListener("pointerdown",pointer);
    document.addEventListener("pointermove",pointer);
    document.addEventListener("wheel",pointer,{passive:true});
    return ()=>{
      document.removeEventListener("keydown",keyboard);
      document.removeEventListener("pointerdown",pointer);
      document.removeEventListener("pointermove",pointer);
      document.removeEventListener("wheel",pointer);
    };
  },[]);
  const [usedExamples, markExamples] = useState([]);
  const [spotlight,feature] = useState(null);
  const [reading,setReading] = useState(library);
  const [work,setWork] = useState(projects);
  const [careerOrder,setCareerOrder] = useState([]);
  const [careerKey,followRole] = useState(null);
  const [active,preview] = useState(null);
  const [pinned,pin] = useState(null);
  const [plot,choosePlot] = useState(null);
  const [expanded,expand] = useState(null);
  const [panel,setPanel] = useState("");
  const [lastQuestion,remember] = useState("");
  const dialog = useRef(null);
  const [small,resize] = useState(false);
  const [draft, setDraft] = useState(null);
  const [focus,highlight] = useState(null);
  const currentSource = draft?.primary || commandResult?.primary;
  const answerKeys = currentSource ? ["record/"+currentSource] : [];
  const connected = Boolean(reader.enabled && vectors);
  useEffect(()=>{
    let cancelled = false;
    if (activity) return;
    if (!connected || panel || queued || routerState!=="ready" || query.trim().length<4) {
      setDraft(null);
      return;
    }
    const timer = setTimeout(async()=>{
      try {
        const result = await request({type:"preview",question:query.trim(),priorIds});
        if (!cancelled) setDraft(result.primary ? result : null);
      } catch { if (!cancelled) setDraft(null); }
    },350);
    return ()=>{ cancelled=true; clearTimeout(timer); };
  },[connected,panel,query,activity,routerState,priorIds,queued]);
  const current = pinned || active;
  const context = current ? [current] : answerKeys;
  const automatic = connected && context.length ? closest(passages,vectors,context,.43) : null;
  const manual = features.find(f=>f.key===current);
  const sources = current ? [] : draft ?
    draft.supporting.map(id=>records.find(d=>d.id===id)).filter(Boolean) : (commandResult?.sources || []);
  const citation = sources[0];
  // A linked measurement has to be about the cited record. Several benchmark
  // runs can share a report, so a URL alone does not identify a specific run.
  const linked = citation?.visual && measurements.find(m=>m.url===citation.url &&
    m.anchors.every(value=>citation.text.includes(value)) &&
    (citation.visual.kind!=="compare" || m.pair.every((value,i)=>citation.visual.values[i]===value)));
  const measured = current && measurements.find(m=>m.url===library.find(row=>row.key===current)?.url);
  const match = linked || measured;
  const report = library.find(row=>row.key===current) ||
    (automatic?.url && (!citation || automatic.url===citation.url) ? automatic : null);
  const relatedStudy = citation && features.find(row=>row.sourceUrl===citation.url || row.evidenceUrl===citation.url);
  const matchingReport = citation && library.find(row=>row.url===citation.url);
  const item = manual || features.find(row=>row.id===match?.owner) || relatedStudy ||
    features.find(row=>row.id===(matchingReport?.study || report?.study || automatic?.owner));
  const options = item && measurements.filter(m=>m.owner===item.id);
  const suggestedPlot = connected && options?.length && reader.weights ? rank(options,vectors,reader)[0] : null;
  const chart = plot ?? match?.i ?? suggestedPlot?.i ?? 0;
  const detail = report && records.find(row=>row.url===report.url);
  const cited = !draft && citation?.url===measurements[chart].url;
  const suggestionKeys = plot!==null && options?.length ? [measurements[plot].key] :
    !context.length && spotlight && !commandResult ? [spotlight.key] : context;
  const citedUrls = new Set(sources.map(s=>s.url));
  const eligible = library.filter(row=>row.key!==current && !reader.seen.includes(row.key) && !citedUrls.has(row.url));
  const ranked = rank(eligible, vectors,reader,suggestionKeys);
  const proposed = ranked[0];
  const article = item && connected && proposed && closest([proposed],vectors,[...suggestionKeys,item.key],.36);
  const samples = rank(prompts.filter(r=>r.text!==lastQuestion && !usedExamples.includes(r.key)),vectors,reader,suggestionKeys);
  function tryExample(text) {
    if (reader.enabled) markExamples(prev=>[...prev.slice(-8),"example/"+text]);
    ask(text);
  }
  const example = !draft && connected && item && samples.length && closest([samples[0]],vectors,[item.key,...suggestionKeys],.32);
  const prompt = samples[0] || prompts[0];

  function interact(action) {
    const next = update(reader,action,vectors);
    if (next===reader) return;
    setReader(next);
    const section = document.getElementById("writing")?.getBoundingClientRect();
    const onPage = section && section.top<innerHeight && section.bottom>0;
    const clear = action.type==="reset" || action.type==="toggle";
    const leadBox = document.querySelector("#reasoner .lead")?.getBoundingClientRect();
    const above = leadBox && leadBox.bottom < (innerWidth<=1220 ? 90 : 0);
    // Pick a new lead story while it is out of view, never under the pointer.
    // The content stays editorial. The visitor model decides what is relevant.
    if (clear) feature(null);
    else if (above && next.latest && !commandResult) {
      const candidates = records.filter(r=>r.feature).map(record=>({record,key:"record/"+record.id}));
      const [lead] = prioritise(candidates,vectors,next,.36);
      if (lead) {
        const peers = records.filter(row=>row.url===lead.record.url && row!==lead.record && row.visual)
          .map(record=>({record,key:"record/"+record.id}));
        const related = rank(peers,vectors,next,[lead.key]).slice(0,2);
        feature({...lead,peers:related.map(p=>p.record)});
      }
    }
    const career = document.getElementById("experience")?.getBoundingClientRect();
    // Keep dates fixed. Only prioritise relevant accomplishments before the section is in view.
    if (clear) {setCareerOrder([]);followRole(null);}
    else if (career?.top >= innerHeight && next.latest) {
      // Leave unrelated examples in editorial order, including those in other roles.
      const related = prioritise(careerCatalog,vectors,next,.4);
      if (related.length) setCareerOrder(related.map(row=>row.key));
    }
    // Freeze the reading order while it is under someone's eyes.
    if (!onPage || clear)
      setReading(rank(library,vectors,next));
    if (clear || action.type==="answer" || action.ids?.some(id=>id.startsWith("read/"))) {
      if (clear || action.type==="answer" || document.getElementById("work").getBoundingClientRect().bottom<=90) {
        const ranked = rank(projects,vectors,next);
        const selected = clear ? null : closest(passages,vectors,action.primary ? [action.primary] : action.ids||[],.43);
        const first = ranked.find(row=>row.id===selected?.owner);
        setWork(first ? [first,...ranked.filter(row=>row!==first)] : ranked);
      }
    }
    if (clear) {
      preview(null);pin(null);choosePlot(null);expand(null);markExamples([]);
    }
  }
  const visit = key=>interact({type:"open", ids:[key]});
  function show(key) {
    if (key!==current) choosePlot(null);
    preview(key);
    pin(null);
  }
  useAttention(connected && !panel, key=>{
    if (document.activeElement?.closest(".proof") && document.activeElement.matches("select:focus-visible")) return;
    if (small && expanded) return;
    if (key && scrollY<30 && (draft || commandResult) && document.activeElement===inputRef.current) return;
    const roleKey = careerCatalog.find(row=>row.key===key)?.key;
    followRole(roleKey || null);
    show(roleKey ? null : key);
  },key=>{
    if (small && expanded && expanded!==key) return;
    interact({type:"dwell",ids:[key]});
  });

  useLayoutEffect(()=>{
    // Preserve text entered in the static form before React took over.
    if (inputRef.current?.value) setQuery(inputRef.current.value);
    const screen = matchMedia("(max-width: 850px)");
    const change = ()=>resize(screen.matches);
    change();
    screen.addEventListener("change",change);
    return ()=>screen.removeEventListener("change",change);
  },[]);
  useEffect(()=>{
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  },[panel]);
  useEffect(()=>{
    function align() {
      let target = location.hash.slice(1);
      if (target==="lab") target="reasoner";
      if (target==="learning") return setPanel("preferences");
      if (target==="limits") return setPanel("limits");
      const prior = {halo:"halo",kernels:"ouroboros-kernelsmith",benchmarks:"halo"}[target];
      if (typeof prior==="string") {
        const key = "work/"+prior;
        pin(key); expand(key);
        target = prior;
      }
      document.getElementById(target)?.scrollIntoView({behavior:"instant",block:typeof prior==="string" ? "center" : "start"});
    }
    align();
    window.addEventListener("hashchange",align);
    return ()=>window.removeEventListener("hashchange",align);
  },[]);
  async function ask(text,history=[]) {
    const question=text.trim();
    if (!question || activity || routerState==="error") return;
    if (routerState!=="ready") {
      setQuery(question);
      setQueued({question,history});
      return;
    }
    if (small) inputRef.current?.blur();
    let failed=false;
    setActivity({text:"Reading your question"});
    try {
      const result = await request({type:"ask", question, priorIds:history});
      // For multi-source answers use this visit to order the same supported
      // set once. A reader's behaviour cannot add claims or move them mid-read.
      if (connected && reader.weights && result.sources.length>1) {
        const rows = result.sources.map(source=>({key:"record/"+source.id,source}));
        const relevant = prioritise(rows,vectors,reader,.32);
        result.sources = [...relevant, ...rows.filter(row=>!relevant.includes(row))].map(r=>r.source);
        result.primary = result.sources[0].id;
      }
      // Freeze examples with the submitted answer. Later reading can inform
      // the next answer, without moving links beneath this one.
      result.sources=result.sources.map(source=>({
        ...source, examples:examplesFor(source,records,vectors,reader)
      }));
      const ids = result.sources.map(s=>s.id);
      setPriorIds(ids);
      setCommandResult(result);
      if (ids.length && reader.enabled) interact({type:"answer",primary:"record/"+result.primary,ids:ids.map(id=>"record/"+id)});
    } catch {
      failed=true;
      setPriorIds([]);
      setCommandResult({answer:"The local model stopped. Retry below or browse my work and experience.",sources:[]});
    } finally {
      // Commit the new question, answer and graphics together. Keep the
      // previous panel in place until the worker has actually replied.
      setActivity(null);setDraft(null);highlight(null);remember(question);
      setQuery(failed ? question : "");expand(null);pin(null);preview(null);choosePlot(null);followRole(null);
      document.getElementById("content").scrollIntoView({behavior:"instant"});
    }
  }
  // Let someone send their first question while the local assets arrive.
  // Editing the field cancels the pending submission.
  useEffect(()=>{
    if (!queued || routerState!=="ready") return;
    setQueued(null);
    ask(queued.question,queued.history);
  },[queued,routerState]);
  function clear(focusInput=true) {
    if (activity) return;
    setCommandResult(null);setPriorIds([]);remember("");setQuery("");highlight(null);setDraft(null);expand(null);
    show(null);setQueued(null);
    if (focusInput) inputRef.current?.focus();
  }
  function openProject(key) {
    if (expanded===key) {
      expand(null);pin(null);preview(null);choosePlot(null);
    } else {
      expand(key);pin(key);choosePlot(null);visit(key);
    }
  }
  const ready = routerState==="ready";
  const position = citation && roles.find(role=>citation.url==="#"+role.id);
  const reportEvidence = matchingReport || report;
  const hasStudy = !!(linked || projects.includes(relatedStudy) || reportEvidence?.url && reportEvidence.url===citation?.url);
  // Only records from a project's published sources can be shown as its
  // findings. Rank within those sources using the learned visit representation.
  const urls = item && new Set([item.sourceUrl,item.evidenceUrl,
    ...(item.relatedLinks || []).map(link=>link.url),...library.filter(row=>row.study===item.id).map(row=>row.url)]);
  const candidates = item ? records.filter(record=>urls.has(record.url) && record.visual).map(record=>({key:"record/"+record.id,record})) : [];
  const findings = rank(candidates,vectors,reader,context).map(row=>row.record);
  const finding = citation || detail || findings[0];
  const summary = sources.length>1 || (citation && !hasStudy);
  const showSources = Boolean(summary);
  const proof = showSources ? <EvidenceSummary key={sources.map(s=>s.id).join(",")}
    sources={sources} visit={visit} preview={!!draft} focus={focus} onFocus={highlight} role={sources.length===1 && position}/>
    : item && !summary && <WorkProof key={item.key} report={plot===null && !match ? reportEvidence : null} finding={finding} question={!!citation} matched={!!linked} cited={cited} item={item} plot={chart} onPlot={i=>{
      pin(item.key); choosePlot(i);visit(measurements[i].key);
    }} visit={visit} read={article} skip={()=>interact({type:"skip",ids:[article.key]})}
      related={ready && !activity && example} focusQuestion={tryExample}/>;
  const answered = Boolean(commandResult);
  // A role can only illustrate its own public CV records. Choose the closest
  // supporting fact from the same semantic index as the rest of this page.
  const roleEvidence = !small && connected && careerKey && closest(records
    .filter(r=>r.visual && r.url==="#"+careerKey.split("/")[0])
    .map(record=>({key:"record/"+record.id,record})),vectors,[careerKey],.4)?.record;
  // Update on a committed answer or a resized window. A draft, hover or
  // change to the reading model must not move text under the pointer.
  const spread = useRef(null);
  useLayoutEffect(()=>{
    if (!commandResult?.sources?.length || small) return;
    const node=spread.current;
    const fit=()=>{
      if (node.querySelector('[data-exploring="true"]')) return;
      const fraction=panelShare(geometry(node));
      if (fraction===null) return;
      node.style.setProperty("--copy-share",(1-fraction)+"fr");
      node.style.setProperty("--panel-share",fraction+"fr");
    };
    fit();
    window.addEventListener("resize",fit);
    return ()=>{
      window.removeEventListener("resize",fit);
      node.style.removeProperty("--copy-share");
      node.style.removeProperty("--panel-share");
    };
  },[commandResult,small]);
  const featured = connected && spotlight?.record;
  const story = featured?.feature;
  const featureProof = !featured || features.find(f=>f.sourceUrl===featured.url)?.chart==="operators" ?
    <KernelFeature/> : <EvidenceSummary sources={[featured,...spotlight.peers]} title="Featured work"
      role={roles.find(role=>featured.url==="#"+role.id)} onFocus={highlight} focus={focus}/>;
  const controls = <button className="adapt-link" id="learning" onClick={()=>setPanel("preferences")}>
    {reader.enabled ? (vectors===false ? "Static view" : "Adaptive view") : "Adaptation off"} <span aria-hidden="true">↗</span>
  </button>;

  return <>
    <a className="skip-link" href="#content">Skip to content</a>
    <div className="portfolio">
    <Identity home={()=>{show(null);expand(null);if (commandResult || queued) clear(false);}}/>
    <div className="reading-space">
    <main id="content">
      <div className="spread" ref={spread}>
        <div className="copy">
          <section className={"hero"+(answered?" answered":"")} id="reasoner" onPointerEnter={()=>{if (!small && current) show(null);}}>
            <div className="eyebrow">Birmingham, UK <span/> Production AI &amp; GPU systems</div>
            {answered ? <div className="question-row"><h1 className="question-title" data-long={lastQuestion.length>90}>{lastQuestion}</h1>
              {commandResult && <button type="button" onClick={clear} aria-label="Return to overview" title="Return to overview"><XIcon size={21}/></button>}
            </div> : <>
              {story ? <>
                <h1 className="feature-headline" data-feature={featured.id}>{story.opening} <em>{story.emphasis}</em></h1>
                <p className="lead">{story.intro} <a className="story-link" href={featured.url} target={featured.url.startsWith("https:") ? "_blank" : undefined} rel="noreferrer">Source ↗</a></p>
              </> : <>
                <h1>I train AI to write <em>faster GPU kernels.</em></h1>
                <p className="lead">I lead digital transformation at <a href="#experience">Xeal Pharma</a>. I built the software that runs the production floor and five AI agents staff use every day.</p>
              </>}
            </>}
            <div className="local-router">
              <form className="command-line" aria-busy={!!activity} onSubmit={e=>{e.preventDefault();ask(query,priorIds);}}>
                <input id="profile-prompt" ref={inputRef} value={query} readOnly={!!activity} maxLength={400} autoComplete="off" autoCorrect="off" spellCheck={false}
                  aria-label="Ask about Rohit’s work" onChange={e=>{
                    setQueued(null);
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) setDraft(null);
                    preview(null);pin(null);choosePlot(null);expand(null);
                  }}
                  placeholder={priorIds.length ? "Ask a follow-up…" : "Ask about my work…"}/>
                <button aria-label="Ask the local profile" disabled={routerState==="error" || !!queued || !!activity || !query.trim()}><ArrowRightIcon size={21}/></button>
              </form>
              {queued && <p className="queued" role="status">{routerState==="error"
                ? "The local AI couldn’t start. Retry to answer, or edit to cancel."
                : "I’ll answer when the local model is ready. Edit to cancel."}</p>}
              {commandResult && <Answer result={commandResult} onClear={clear} visit={visit} inline={small} focus={focus} onFocus={highlight}/>}
              {draft && citation && <p className="preview-note">Related work · {sources.length>1 ? sources.map(s=>s.title.replace(" · CV","")).join(" / ") : citation.title.replace(" · CV","")}</p>}
              {!answered && !query && <div className="prompt-starters"><button key={prompt.key} disabled={routerState==="error"} onClick={()=>tryExample(prompt.text)}>{prompt.text} <ArrowUpRightIcon size={13}/></button></div>}
              <div className="meta">
                {loadingPercent!==null ?
                  <span className="router-state loading" role="progressbar" aria-label="Loading local AI files"
                    aria-valuenow={loadingPercent}><i/>Loading local AI · {loadingPercent}%</span>
                  : <span className={"router-state "+routerState} role="status"><i/>{activity ? activity.text+"…" : ready?"Local AI · runs in this tab":routerStatus}</span>}
                {routerState==="error" ? <button onClick={activateRouter}>Retry</button> : controls}
              </div>
            </div>
            {!answered && <Award/>}
          </section>

          <section className="folio" id="work">
            <div className="section-title"><h2>Selected work</h2><button className="link" onClick={()=>setPanel("limits")}>What fell short ↗</button></div>
            <div className="work-list">{work.map(row=>{
              const open=expanded===row.key;
              return <article key={row.id} className={"work-item"+(row===item?" current":"")} data-observe={row.key} data-evidence-id={row.id} id={row.id}>
                <button type="button" className="work-row" onClick={()=>openProject(row.key)} aria-expanded={open}>
                  <span><strong>{row.name}</strong><small>{row.result}</small><span className="read-arrow">{open?"−":"↗"}</span></span>
                  <span className="description">{row.description}</span>
                </button>
                {small && !open && <div className="mobile-recommend">
                  {current===row.key && reader.recent[0]===row.key && connected && (article ?
                    <a href={article.url} target="_blank" rel="noreferrer" onClick={()=>visit(article.key)}>Read · {article.title} ↗</a>
                    : example ? <button onClick={()=>tryExample(example.text)}>Ask · {example.text} →</button> : null)}
                </div>}
                {open && (small ? proof : <div className="inline-receipt">
                  <a href={"/work/"+row.id+"/"}>Read the full study →</a>
                  <a href={row.sourceUrl} target="_blank" rel="noreferrer">{row.linkLabel} ↗</a>
                </div>)}
              </article>;
            })}</div>
          </section>
          <ReadingList rows={reading} active={current} visit={visit} learned={reading!==library}/>
        </div>
        {!small && <aside className="margin" aria-label="Supporting evidence" data-exploring={!!(current || draft)}>
          {proof || (!answered ? featureProof : !activity && (commandResult?.sources?.length ? <Award/> : <div className="reach-out swap"><h2>Ask me directly</h2><p>For details outside the public record, you can reach me by email or on LinkedIn.</p>
            <div className="links"><a href={"mailto:"+profile.email}>Email me ↗</a><a href={profile.linkedinUrl}>LinkedIn ↗</a></div>
          </div>))}
        </aside>}
      </div>
      <Experience order={careerOrder} active={roleEvidence && careerKey} evidence={roleEvidence}/>
    </main>
    <footer>
      <div className="links">
        <a href={profile.githubUrl}>GitHub ↗</a><a href={profile.huggingFaceUrl}>Hugging Face ↗</a>
        <a href={profile.linkedinUrl}>LinkedIn ↗</a><a href={"mailto:"+profile.email}>Email ↗</a>
      </div>
      <div className="links">
        <button type="button" onClick={()=>window.print()}>Print profile</button>
        <a href="https://github.com/ymrohit/ymrohit.github.io">Source ↗</a>
      </div>
    </footer>
    </div>
    </div>
    <dialog ref={dialog} aria-labelledby="panel-name" onClose={()=>{
      setPanel("");
      if (["#learning","#limits"].includes(location.hash)) history.replaceState(null,"",location.pathname);
    }} onClick={e=>{if(e.target===e.currentTarget) setPanel("");}}>
      <div className="sheet">
        <div className="section-title">
          <h2 id="panel-name">{{preferences:"Adaptive view",limits:"What fell short"}[panel]}</h2>
          <button className="close" aria-label="Close" onClick={()=>setPanel("")}><XIcon size={23}/></button>
        </div>
        {panel==="preferences" && <div id="preferences">
          <p>Open a project or pause on an article and you may see related work first. The opening story, examples within a role and order of sources can change. Job titles, dates and facts stay fixed.</p>
          <p>Typing previews evidence. The page learns from the public records you explore and the sources in your answers. It never trains on your words.</p>
          <p>Questions and preferences stay in this tab. Reset, turn off or reload to clear preferences. Your browser can keep the public model files for faster return visits.</p>
          <small>{vectors===false ? "Page matching unavailable" : reader.count+" local "+(reader.count===1?"update":"updates")+" this visit"}</small>
          <div className="controls">
            <button className="solid" onClick={()=>interact({type:"toggle"})}>{reader.enabled?"Turn off":"Turn on"}</button>
            <button className="link" onClick={()=>interact({type:"reset"})}>Reset this visit</button>
          </div>
          <div className="links"><a href="/work/profile-reasoner/">How the models work →</a></div>
        </div>}
        {panel==="limits" && <div className="failures" id="limits">{misses.map(([title,detail,url])=>
          <details key={title}><summary>{title}</summary><p>{detail}</p><a href={url} target="_blank" rel="noreferrer">Read the evidence ↗</a></details>)}</div>}
      </div>
    </dialog>
  </>;
}
