import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon, ArrowUpRightIcon, XIcon } from "@primer/octicons-react";
import { profile } from "./data";
import { Experience, RoleSummary, roles, careerCatalog } from "./Experience";
import { Identity, Award } from "./Identity";
import { WorkProof, KernelFeature } from "./Benchmarks";
import { catalog, features, projects, prompts, passages, library, measurements, misses } from "./research";
import { fresh, rank, closest, update } from "./learning";
import { ReadingList } from "./Library";
import { useAttention } from "./attention";

function Answer({ result, onClear }) {
  return (
    <div className="profile-answer" aria-live="polite">
      {result.sources?.length ? result.sources.map(source => (
        <div key={source.id} className="claim">
          <p>{source.sentence}</p>
          <div className="answer-sources">
            <a href={source.url} target={source.url.startsWith("https:") ? "_blank" : undefined} rel="noreferrer">
              {source.title} <ArrowUpRightIcon size={12} />
            </a>
            {source.mode === "generated" && source.sentence !== source.text && (
              <details>
                <summary>Original record</summary>
                <p>{source.text}</p>
              </details>
            )}
          </div>
        </div>
      )) : <p>{result.answer}</p>}
      <div className="answer-footer">
        <small className="answer-proof">
          Based on my public work and CV
        </small>
        <button type="button" onClick={onClear}>Clear context</button>
      </div>
    </div>
  );
}

export function App() {
  const [routerState, setRouterState] = useState("idle");
  const [routerStatus, setRouterStatus] = useState("Starting");
  const [query, setQuery] = useState("");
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

  function activateRouter() {
    if (routerState === "loading" || routerState === "ready") return;
    setRouterState("loading");
    setRouterStatus("Starting local inference");
    workerRef.current?.terminate();
    const worker = new Worker(new URL("/profile-worker.js?v=3.4", window.location.href), { type: "module" });
    workerRef.current = worker;
    worker.addEventListener("error", () => {
      setRouterState("error");
      setRouterStatus("Local model unavailable");
      for (const item of pendingRef.current.values()) item.reject(new Error("Worker stopped"));
      pendingRef.current.clear();
      setActivity(null);
    });
    worker.addEventListener("message", (event) => {
      const message = event.data || {};
      if (message.type === "progress") {
        if (message.stage === "loading") setRouterStatus(message.text || "loading local AI");
        if (message.id && pendingRef.current.get(message.id)?.type === "ask") setActivity({ stage: message.stage, text: message.text });
      } else if (message.type === "index") {
        index(message.vectors);
        setRecords(message.records);
      } else if (message.type === "index-error") {
        index(false);
      } else if (message.type === "ready") {
        setRouterState("ready");
        setRouterStatus("Ready");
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
        setRouterState("error");
        setActivity(null);
        setRouterStatus("local runtime unavailable");
      }
    });
    worker.postMessage({ type: "load", catalog:[...catalog,...careerCatalog] });
  }

  function request(data) {
    return new Promise((resolve, reject) => {
      const id = ++requestIdRef.current;
      pendingRef.current.set(id, { resolve, reject, type:data.type });
      workerRef.current.postMessage({ ...data, id });
    });
  }

  const [reader, setReader] = useState(fresh);
  const [usedExamples, markExamples] = useState([]);
  const [reading,setReading] = useState(library);
  const [work,setWork] = useState(projects);
  const [careerOrder,setCareerOrder] = useState([]);
  const [active,preview] = useState(null);
  const [pinned,pin] = useState(null);
  const [plot,choosePlot] = useState(null);
  const [expanded,expand] = useState(null);
  const [panel,setPanel] = useState("");
  const [lastQuestion,remember] = useState("");
  const dialog = useRef(null);
  const [small,resize] = useState(() => matchMedia("(max-width: 850px)").matches);
  const [draft, setDraft] = useState(null);
  const currentSource = draft || commandResult?.primary;
  const answerKeys = currentSource ? ["record/"+currentSource] : [];
  const connected = Boolean(reader.enabled && vectors);
  useEffect(()=>{
    let cancelled = false;
    if (!connected || panel || activity || routerState!=="ready" || query.trim().length<4) {
      setDraft(null);
      return;
    }
    const timer = setTimeout(async()=>{
      try {
        const result = await request({type:"preview",question:query.trim(),priorIds});
        if (!cancelled) setDraft(result.primary || null);
      } catch { if (!cancelled) setDraft(null); }
    },350);
    return ()=>{ cancelled=true; clearTimeout(timer); };
  },[connected,panel,query,activity,routerState,priorIds]);
  const current = pinned || active;
  const context = current ? [current] : answerKeys;
  const automatic = connected && context.length ? closest(passages,vectors,context,.43) : null;
  const manual = features.find(f=>f.key===current);
  const item = manual || features.find(f=>f.id===automatic?.owner);
  const match = connected ? closest(measurements,vectors,context,.51) : null;
  const chart = plot ?? match?.i ?? 0;
  const report = automatic?.url ? automatic : null;
  const detail = report && records.find(row=>row.url===report.url);
  const cited = !draft && !current && commandResult?.sources.some(source=>source.url===measurements[chart].url);
  const suggestionKeys = plot!==null && item?.id==="halo" ? [measurements[plot].key] : context;
  const eligible = library.filter(row=>row.key!==current && !reader.seen.includes(row.key));
  const ranked = rank(eligible, vectors,reader,suggestionKeys);
  const proposed = ranked[0];
  const article = item && connected && proposed && closest([proposed],vectors,[...suggestionKeys,item.key],.36);
  const samples = rank(prompts.filter(r=>r.text!==lastQuestion && !usedExamples.includes(r.key)),vectors,reader,suggestionKeys);
  function tryExample(text) {
    if (reader.enabled) markExamples(prev=>[...prev.slice(-8),"example/"+text]);
    ask(text);
  }
  const example = !draft && connected && item && closest([samples[0]],vectors,[item.key,...suggestionKeys],.32);
  const prompt = samples[0];

  function interact(action) {
    const next = update(reader,action,vectors);
    if (next===reader) return;
    setReader(next);
    const section = document.getElementById("writing")?.getBoundingClientRect();
    const onPage = section && section.top<innerHeight && section.bottom>0;
    const clear = action.type==="reset" || action.type==="toggle";
    const career = document.getElementById("experience")?.getBoundingClientRect();
    // Keep dates fixed. Only prioritise relevant accomplishments before the section is in view.
    if (clear) setCareerOrder([]);
    else if (career?.top >= innerHeight && next.latest) {
      // Leave unrelated examples in editorial order, including those in other roles.
      const related = careerCatalog.filter(row=>closest([row],vectors,action.ids,.4));
      if (related.length) setCareerOrder(rank(related,vectors,next).map(row=>row.key));
    }
    // Freeze the reading order while it is under someone's eyes.
    if (!onPage || clear || action.type==="answer")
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
    if (small && (expanded || commandResult)) return;
    show(careerCatalog.some(row=>row.key===key) ? null : key);
  },key=>{
    if (small && (commandResult || (expanded && expanded!==key))) return;
    interact({type:"dwell",ids:[key]});
  });

  useEffect(()=>{
    const screen = matchMedia("(max-width: 850px)");
    const change = ()=>resize(screen.matches);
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
    if (!question || activity || routerState!=="ready") return;
    setDraft(null);
    remember(question);
    setActivity({text:"Reading your question"});
    setCommandResult(null);
    setQuery("");
    expand(null);pin(null);preview(null);choosePlot(null);
    document.getElementById("content").scrollIntoView({behavior:"instant"});
    try {
      const result = await request({type:"ask", question, priorIds:history});
      const ids = result.sources.map(s=>s.id);
      setPriorIds(ids);
      setCommandResult(result);
      if (ids.length && reader.enabled) interact({type:"answer",primary:"record/"+result.primary,ids:ids.map(id=>"record/"+id)});
    } catch {
      setCommandResult({answer:"The local model stopped. Try reloading, or browse the studies below.",sources:[]});
    } finally {setActivity(null);}
  }
  function clear() {
    setCommandResult(null);setPriorIds([]);remember("");setQuery("");
    show(null);inputRef.current?.focus();
  }
  function openProject(key) {
    if (expanded===key) {
      expand(null);pin(null);preview(null);choosePlot(null);
    } else {
      expand(key);pin(key);choosePlot(null);visit(key);
    }
  }
  const ready = routerState==="ready";
  const citation = currentSource && records.find(row=>row.id===currentSource);
  const position = connected && !current && roles.find(row=>citation?.url==="#"+row.id);
  const proof = position ? <RoleSummary role={position}/> : item && <WorkProof key={item.key} report={plot===null && !match ? report : null} detail={detail} cited={cited} item={item} plot={chart} onPlot={i=>{
    pin(item.key); choosePlot(i);visit(measurements[i].key);
  }} visit={visit} read={article} skip={()=>interact({type:"skip",ids:[article.key]})}
    related={ready && !activity && example} focusQuestion={tryExample}/>;
  const answered = Boolean(commandResult || activity);
  const controls = <button className="adapt-link" id="learning" onClick={()=>setPanel("preferences")}>
    {reader.enabled ? (vectors===false ? "Static view" : "Adaptive view") : "Adaptation off"} <span aria-hidden="true">↗</span>
  </button>;

  return <>
    <a className="skip-link" href="#content">Skip to content</a>
    <div className="portfolio">
    <Identity home={()=>{show(null);expand(null);}}/>
    <div className="reading-space">
    <main id="content">
      <div className="spread">
        <div className="copy">
          <section className={"hero"+(answered?" answered":"")} id="reasoner">
            <div className="eyebrow">Birmingham, UK <span/> Production AI &amp; GPU systems</div>
            {answered ? <h1 className="question-title">{lastQuestion}</h1> : <>
              <h1>I train AI to write <em>faster GPU kernels.</em></h1>
              <p className="lead">I lead digital transformation at <a href="#experience">Xeal Pharma</a>. I built the software that runs the production floor and five AI agents staff use every day.</p>
            </>}
            <div className="local-router">
              <form className="command-line" onSubmit={e=>{e.preventDefault();ask(query,priorIds);}}>
                <input id="profile-prompt" ref={inputRef} value={query} maxLength={400} autoComplete="off" autoCorrect="off" spellCheck={false}
                  aria-label="Ask about Rohit’s work" onChange={e=>{
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) setDraft(null);
                    preview(null);pin(null);choosePlot(null);expand(null);
                  }}
                  placeholder={priorIds.length ? "Ask a follow-up…" : "Ask about my work…"}/>
                <button aria-label="Ask the local profile" disabled={!ready || !!activity || !query.trim()}><ArrowRightIcon size={21}/></button>
              </form>
              {activity && <p role="status">{activity.text}…</p>}
              {commandResult && <Answer result={commandResult} onClear={clear}/>}
              {draft && !current && (position || item) && <p className="preview-note">Related work · {position?.company || item.name}{!position && match ? " / "+match.text.split(". ")[0] : ""}</p>}
              {!answered && !query && <div className="prompt-starters"><button key={prompt.key} disabled={!ready} onClick={()=>tryExample(prompt.text)}>{prompt.text} <ArrowUpRightIcon size={13}/></button></div>}
              <div className="meta">
                <span className={"router-state "+routerState}><i/>{ready?"Local AI · runs in this tab":routerStatus}</span>
                {routerState==="error" ? <button onClick={activateRouter}>Retry</button> : controls}
              </div>
            </div>
            {!answered && <Award/>}
            {small && commandResult && !current && proof}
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
        {!small && <aside className="margin" aria-label="Supporting evidence">
          {proof || (!answered ? <KernelFeature/> : <Award/>)}
        </aside>}
      </div>
      <Experience order={careerOrder}/>
    </main>
    <footer>
      <div className="links">
        <a href={profile.githubUrl}>GitHub ↗</a><a href={profile.huggingFaceUrl}>Hugging Face ↗</a>
        <a href={profile.linkedinUrl}>LinkedIn ↗</a><a href={"mailto:"+profile.email}>Email ↗</a>
      </div>
      <a href="https://github.com/ymrohit/ymrohit.github.io">Source ↗</a>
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
          <p>As you read, your browser uses the projects you open, articles you visit and public records cited in answers to suggest related work. A longer pause on an item also counts as a signal.</p>
          <p>As you type, the local model previews related work. Drafts never update its weights. As you explore, the page can prioritise relevant projects, articles and examples within each role. Job titles and dates stay fixed. It can guess wrong. The model never trains on your text or changes my evidence.</p>
          <p>Preferences stay in this tab. Reset, turn off or reload to erase the learned preferences.</p>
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
