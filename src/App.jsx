import {DemoBar, DemoIntro, DemoProof, OfflineLinks, useDisconnected} from "./Offline.jsx";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { geometry } from "./geometry";
import { panelShare } from "./layout";
import { ArrowLeftIcon, ArrowRightIcon, ArrowUpRightIcon, XIcon } from "@primer/octicons-react";
import { byId, profile, selectedWork } from "./data";
import { Experience, CareerLinks } from "./Experience";
import { roles, careerCatalog } from "./career";
import { Identity, Award } from "./Identity";
import { WaitComparison, highlights } from "./Opening";
import { useVisitHistory } from "./visitHistory";
import { rememberDepth, preferredDepth } from "./depth";
import { WorkProof, KernelFeature } from "./Benchmarks";
import { catalog, features, projects, prompts, passages, library, measurements, misses } from "./research";
import { fresh, rank, closest, update, prioritise, examplesFor, companion, distinctIllustrations } from "./learning";
import { ReadingList } from "./Library";
import { useAttention } from "./attention";
import { useInputMode } from "./input";
import { useFormat } from "./format";
import { standard } from "./reading";
import { ArticleFigure, hasChart } from "./ArticleFigure";
import { collections, readingList } from "./ReadingSamples";
import { chapterAt, chapterFor, chaptersFor, openingCandidates, owner, workloads } from "./articles";
import { Chapters, inlineQuery, studyTop } from "./Chapters";
import { KernelPreview } from "./Operators";

import { Answer, EvidenceSummary, PlainEvidence } from "./Evidence";

// Context after a missed match belongs to the previous exchange. It must
// stay outside the current reply, its citations and the next history entry.
function PreviousEvidence({source,records}) {
  const figure=source.visual?.figure;
  if (!chapterFor(figure)) {
    const local=source.url.startsWith("#");
    return <section className="previous-evidence" aria-label="From your previous answer">
      <small>From your previous answer</small>
      <h2>{source.title}</h2>
      <p>{source.text}</p>
      <div className="links">
        <a href={source.url} data-reading="source" target={local ? undefined : "_blank"} rel="noreferrer">
          {local ? "View CV entry" : "Check the source"} <ArrowUpRightIcon size={14}/>
        </a>
      </div>
    </section>;
  }
  const study=projects.find(item=>item.id===owner(figure));
  const available=chaptersFor(study,records);
  if (!available.length) return null;
  return <nav className="previous-study" aria-label={"Continue reading "+study.name}>
    <div className="proof-heading"><strong>{study.name}</strong><small>From your previous answer</small></div>
    <div className="study-index">
      {available.map(([id,title])=><a key={id} href={"#"+chapterFor(id).path} data-reading="method">
        <span>{title}</span><ArrowRightIcon size={16}/>
      </a>)}
    </div>
  </nav>;
}

// If someone left the question to read, preserve that section's viewport
// position across both layout changes (removing the queue and adding the answer).
function readingPosition() {
  if (document.getElementById("profile-prompt").getBoundingClientRect().bottom>0) return null;
  const marker=Math.max(150,innerHeight*.28);
  const node=Array.from(document.querySelectorAll("#work,#writing,#experience,#education"))
    .filter(section=>section.getBoundingClientRect().top<=marker).at(-1);
  return node && {node,top:node.getBoundingClientRect().top};
}

export function App({offlineDemo=false}) {
  const offline=useDisconnected(offlineDemo);
  const [routerState, setRouterState] = useState("idle");
  const [routerStatus, setRouterStatus] = useState("Local AI · starting");
  const [loadingPercent,setLoadingPercent] = useState(null);
  const [query, setQuery] = useState("");
  const [queued,setQueued] = useState(null);
  const [quickReady,setQuickReady] = useState(false);
  const [inputIssue,setInputIssue] = useState("");
  const [away,notifyAnswer] = useState(false);
  const intent=useRef(0);
  const activeQuestion=useRef("");
  const preferencesVersion=useRef(0);
  const deliver=useRef(null);
  const depth=useRef([]);
  const warning=query.length>400 ? "That’s "+query.length+" characters. Keep this question to 400 or split it into parts." : inputIssue;
  const [vectors, index] = useState(null);
  const [records, setRecords] = useState([]);
  const [activity, setActivity] = useState(null);
  const [slow, setSlow] = useState(false);
  const working=!!activity;
  useEffect(()=>{
    if (!working) { setSlow(false);return; }
    const timer=setTimeout(()=>setSlow(true),900);
    return ()=>clearTimeout(timer);
  },[working]);
  // Only the most recent eight exchanges are retained. Moving back then
  // asking a new question discards the abandoned branch in both contexts.
  const [{turns,cursor},setDiscussion] = useState({turns:[],cursor:-1});
  const [failure,setFailure] = useState(null);
  const navigation=useVisitHistory(turns,cursor,restore);
  const opening=useMemo(()=>highlights(records),[records]);
  const commandResult = failure || turns[cursor];
  const lastQuestion = commandResult?.question || "";
  const previous = useMemo(()=>{
    const history = turns.slice(0,cursor+1).map(({id,sources,question,clarify,unverified,resolved,taskId})=>{
      const entries=sources.length===1 && sources[0].readingOrder;
      const shown=entries?.length && entries.every(row=>row.id) ? entries : sources;
      return {id,question,sources:shown.map(s=>s.id),pending:clarify?.map(r=>r.id),unverified,resolved,taskId};
    });
    return {history,priorIds:history.at(-1)?.sources || []};
  },[turns,cursor]);
  const workerRef = useRef(null);
  const pendingRef = useRef(new Map());
  const requestIdRef = useRef(0);
  const inputRef = useRef(null);
  const alignAnswer=useRef(false);
  const anchorProject=useRef(null);
  const [destination,navigate]=useState(null);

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
    setQuickReady(false);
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
      worker = new Worker(new URL(__WORKER_URL__, window.location.href), { type: "module" });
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
        if (activeQuestion.current && message.id && pendingRef.current.get(message.id)?.type === "ask") setActivity({ stage: message.stage, text: message.text });
      } else if (message.type==="quick-ready") {
        setQuickReady(true);
      } else if (message.type==="evidence") {
        setRecords(message.records);
        // A visitor can open the prerendered results before the current
        // evidence arrives. Never leave withdrawn text in an earlier turn.
        if (message.current===false) {
          const current=new Map(message.records.map(r=>[r.id,r]));
          setDiscussion(old=>old.turns.length ? {...old,turns:old.turns.map(turn=>{
            const changed=turn.sources.some(source=>{
              const fresh=current.get(source.id);
              return !fresh || source.text!==fresh.text || source.title!==fresh.title ||
                source.url!==fresh.url || source.plain?.digest!==fresh.plain?.digest;
            });
            return changed ? {id:turn.id,question:turn.question,view:turn.view,sources:[],
              answer:"This entry changed while the page was loading. Ask again to see the latest evidence."} : turn;
          })} : old);
        }
      } else if (message.type === "index") {
        index(message.vectors);
        if (message.records) setRecords(message.records);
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
        if (message.id!=null && !pending) return; // A cancelled request.
        if (pending) {
          pendingRef.current.delete(message.id);
          pending.reject(new Error(message.error));
          if (pending.type !== "ask") return;
        }
        stopRouter();
      }
    });
    try { worker.postMessage({ type: "load", catalog:[...catalog,...careerCatalog], fingerprints:__PUBLIC_BINARIES__,revision:__EVIDENCE_KEY__ }); }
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
  useInputMode();
  const [usedExamples, markExamples] = useState([]);
  const [spotlight,feature] = useState(null);
  const [reading,setReading] = useState(library);
  const [work,setWork] = useState(projects);
  const [careerOrder,setCareerOrder] = useState([]);
  const [careerKey,followRole] = useState(null);
  const [active,preview] = useState(null);
  const [pinned,pin] = useState(null);
  const [selection,choosePlot] = useState(null);
  const [expanded,expand] = useState(null);
  const [chapter,selectChapter]=useState(null);
  const [seriesView, setSeriesView]=useState(standard);
  const chapters=useMemo(()=>chaptersFor(projects.find(row=>row.key===expanded),records),[expanded,records]);
  const [panel,setPanel] = useState("");
  const dialog = useRef(null);
  const [small,resize] = useState(false);
  const [draft, setDraft] = useState(null);
  const [focus,highlight] = useState(null);
  const currentSource = draft?.primary || commandResult?.primary;
  const answerKeys = currentSource ? ["record/"+currentSource] : [];
  const connected = Boolean(reader.enabled && vectors);
  const format = useFormat(connected && !panel);
  const [projectView, setProjectView] = useState(standard);
  const [workView, setWorkView] = useState(standard);
  const answerView = connected && commandResult?.view || standard;
  const lastSources=turns[cursor-1]?.sources;
  const earlier=lastSources?.length===1 && records.find(r=>r.id===lastSources[0].id && r.url===lastSources[0].url && r.text===lastSources[0].text);
  const pendingChoice=commandResult?.clarify;
  // A pending choice and a missing detail are separate states. Neither
  // can supply a new citation before the visitor has received an answer.
  const pendingRecords=pendingChoice?.map(x=>records.find(r=>r.id===x.id)).filter(Boolean);
  const subject=commandResult?.unverified && records.find(r=>r.id===commandResult.unverified);
  const canRevisit=!pendingChoice && earlier && (!subject || earlier.id===subject.id) && !earlier.url.startsWith("mailto:") && !failure &&
    !commandResult?.sources?.length && (!commandResult?.action || commandResult.action==="define");
  const previousStudy=canRevisit && !activity && !draft && <PreviousEvidence source={earlier} records={records}/>;
  useEffect(()=>{
    let cancelled = false;
    if (activity) return;
    if (!connected || panel || queued || warning || routerState!=="ready" || query.trim().length<4) {
      setDraft(null);
      return;
    }
    const timer = setTimeout(async()=>{
      try {
        const result = await request({type:"preview",question:query.trim(),...previous});
        if (!cancelled) setDraft(result.primary ? result : null);
      } catch { if (!cancelled) setDraft(null); }
    },350);
    return ()=>{ cancelled=true; clearTimeout(timer); };
  },[connected,panel,query,activity,routerState,previous,queued,warning]);
  // On phones the figure lives inside the expanded article. A desktop
  // hover can never supply the content of a different inline article.
  const current = (small && expanded) || pinned || active;
  const context = current ? [current] : answerKeys;
  const automatic = connected && context.length ? closest(passages,vectors,context,.43) : null;
  const manual = features.find(f=>f.key===current);
  // A temporary preview must neither apply a different study's experiment
  // nor expand six hidden chapters above the reader on the way out.
  const selectedStudy=selection===null ? null : measurements[selection].owner;
  const plot = selectedStudy===manual?.id ? selection : null;
  const sources = current ? [] : draft ?
    draft.supporting.map(id=>records.find(d=>d.id===id)).filter(Boolean) : (commandResult?.sources || []);
  const citation = sources[0];
  // A linked measurement has to be about the cited record. Several benchmark
  // runs can share a report, so a URL alone does not identify a specific run.
  const linked = citation?.visual && measurements.find(m=>m.url===citation.url &&
    m.anchors.every(value=>citation.text.includes(value)) &&
    (citation.visual.kind!=="compare" || m.pair.every((value,i)=>citation.visual.values[i]===value)));
  const measured = current && measurements.find(m=>m.url===library.find(row=>row.key===current)?.url);
  // An article can have both a chart of the result and a separate
  // explanation of its method. Preserve access to the workload selector.
  const companionPlot=citation?.visual?.figure && measurements.find(m=>m.url===citation.url);
  const match = linked || measured || companionPlot;
  const report = library.find(row=>row.key===current) ||
    (automatic?.url && (!citation || automatic.url===citation.url) ? automatic : null);
  const graphic = citation?.visual?.figure;
  const graphicStudy = features.find(row=>row.id===owner(graphic));
  const relatedStudy = citation && features.find(row=>row.sourceUrl===citation.url || row.evidenceUrl===citation.url);
  const matchingReport = citation && library.find(row=>row.url===citation.url);
  const item = manual || graphicStudy || features.find(row=>row.id===match?.owner) || relatedStudy ||
    features.find(row=>row.id===(matchingReport?.study || report?.study || automatic?.owner));
  const options = item && measurements.filter(m=>m.owner===item.id);
  const suggestedPlot = connected && options?.length && reader.weights ? rank(options,vectors,reader)[0] : null;
  const chart = plot ?? match?.i ?? (expanded===current && chapters.length ? 0 : suggestedPlot?.i) ?? 0;
  const details = report ? records.filter(row=>row.url===report.url) : [];
  const detail = details.find(row=>hasChart(row.visual?.figure) && !collections[row.visual.figure]) || details[0];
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
  const prompt = !usedExamples.length && !reader.count ? prompts[1] : samples[0] || prompts[0];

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
    if (clear) {
      preferencesVersion.current++;
      depth.current=[];
      feature(null);format.reset();setProjectView(standard);setWorkView(standard);setSeriesView(standard);
      setDiscussion(old=>({...old,turns:old.turns.map(t=>({...t,view:standard,inherited:null,sources:t.sources.map(s=>({...(s.original || s),companion:null}))}))}));
    }
    else if (above && next.latest && !commandResult) {
      const candidates=openingCandidates(records);
      const [lead] = prioritise(candidates,vectors,next,.36);
      if (lead) {
        const peers = records.filter(row=>row.url===lead.record.url && row!==lead.record && row.visual)
          .map(record=>({record,key:"record/"+record.id}));
        const related=rank(peers,vectors,next,[lead.key]).map(p=>p.record);
        const illustrations=distinctIllustrations([lead.record,...related]).slice(0,3);
        // A feature may cover a whole study. Among its published figures,
        // bring back the experiment the visitor spent time on, even when
        // its report has a different URL from the project overview.
        const original=lead.record.visual?.figure;
        const project=owner(original) || projects.find(p=>p.sourceUrl===lead.record.url)?.id;
        const study=projects.find(p=>p.id===project);
        const [opening]=chaptersFor(study,records);
        const general=!original || original===opening?.[0];
        const viewed=study && general ? records
          .filter(r=>r.visual?.figure && owner(r.visual.figure)===project && next.seen.includes("record/"+r.id))
          .map(record=>({key:"record/"+record.id,record})) : [];
        const figure=rank(viewed,vectors,next)[0]?.record.visual.figure || original;
        feature({...lead,illustrations,figure,study});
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
      if (clear || (action.type==="answer" && !action.reading) || document.getElementById("work").getBoundingClientRect().bottom<=90) {
        const ranked = rank(projects,vectors,next);
        const selected = clear ? null : closest(passages,vectors,action.primary ? [action.primary] : action.ids||[],.43);
        const first = ranked.find(row=>row.id===selected?.owner);
        setWorkView(clear ? standard : format.view);
        setWork(first ? [first,...ranked.filter(row=>row!==first)] : ranked);
      }
    }
    if (clear) {
      preview(null);pin(null);choosePlot(null);expand(null);markExamples([]);
    }
  }
  const visit = key=>interact({type:"open", ids:[key]});
  function show(key) {
    if (key!==current) {
      if (!expanded) choosePlot(null);
      setProjectView(format.view);
    }
    preview(key);
    pin(null);
  }
  useAttention({enabled:reader.enabled && !panel, automatic:connected}, (key,origin)=>{
    // Native selects can stay :focus-visible after a mouse click. Protect
    // keyboard navigation, but let an intentional pointer move take over.
    const control=document.activeElement;
    if (control?.closest(".proof")) {
      if (document.documentElement.dataset.input==="keys") return;
      if (control.matches("select") && CSS.supports("selector(select:open)") && control.matches(":open")) return;
    }
    if (origin==="scroll" && !small && document.querySelector(".margin .proof:hover")) {
      // Updating the feature above the viewport can cause a small browser
      // scroll adjustment. Don't swap the panel under an active pointer.
      const row=(document.querySelector(".catalog .current") || document.querySelector(".work-item.current"))?.getBoundingClientRect();
      if (row && row.top<innerHeight && row.bottom>0) return;
    }
    if (expanded) {
      const row=document.querySelector('.work-row[aria-expanded="true"]');
      const button=row?.getBoundingClientRect();
      const area=row?.parentElement.getBoundingClientRect();
      // A newly opened study can be much taller than the viewport. Check
      // the row the visitor chose, not the length of the article below it.
      const edge=innerWidth<=1220 ? document.querySelector(".identity-nav")?.getBoundingClientRect().bottom || 0 : 0;
      const visible=button && button.top>=edge-1 && button.bottom<=innerHeight+1;
      const reading=area && area.top<=innerHeight*.46 && area.bottom>innerHeight*.36;
      if (small || key===expanded || (origin==="scroll" && (visible || reading))) {
        if (current!==expanded) { pin(expanded);setProjectView(seriesView); }
        return;
      }
    }
    if (key && scrollY<30 && (draft || commandResult) && document.activeElement===inputRef.current) return;
    const roleKey = careerCatalog.find(row=>row.key===key)?.key;
    followRole(roleKey || null);
    show(roleKey ? null : key);
  },(key,chapter,type="dwell")=>{
    // Keep a phone study open while learning from later sections as well.
    // A long pause can be more specific than the project. Learn from the
    // verified records behind this figure, with no query or topic mapping.
    const ids=chapter && records.filter(r=>r.visual?.figure===chapter).map(r=>"record/"+r.id);
    interact({type,ids:ids?.length ? ids : [key]});
  });

  useLayoutEffect(()=>{
    // Preserve text entered in the static form before React took over.
    if (inputRef.current?.value) setQuery(inputRef.current.value);
    inputRef.current?.closest("[data-initial]")?.dispatchEvent(new Event("profile:ready"));
    const screen = matchMedia(inlineQuery);
    const change = ()=>resize(screen.matches);
    change();
    screen.addEventListener("change",change);
    return ()=>screen.removeEventListener("change",change);
  },[]);
  useLayoutEffect(()=>{
    if (small && expanded && pinned!==expanded) pin(expanded);
  },[small,expanded,pinned]);
  useEffect(()=>{
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  },[panel]);
  function dismissPanel() {
    // A native close event is asynchronous. Handle the user's gesture here
    // so a late close can't erase a newer browser history destination.
    setPanel("");
    if (["#learning","#limits"].includes(location.hash))
      history.replaceState(history.state,"",location.pathname+location.search);
  }
  useEffect(()=>{
    function align() {
      let target = location.hash.slice(1);
      const chapter=chapterAt(target);
      navigate(null);
      if (target==="lab") target="reasoner";
      if (target==="learning") return setPanel("preferences");
      if (target==="limits") return setPanel("limits");
      setPanel("");
      // Direct project fragments should open their own evidence even when the
      // reader has not loaded yet. Keep the two older link aliases working.
      const prior = chapter?.project || projects.find(row=>row.id===target)?.id ||
        {kernels:"ouroboros-kernelsmith",benchmarks:"halo"}[target];
      if (typeof prior==="string") {
        const key = "work/"+prior;
        pin(key); expand(key);selectChapter(chapter?.figure || null);choosePlot(null);
        navigate(chapter || {project:prior,path:target});
        return;
      }
      if (target) document.getElementById(target)?.scrollIntoView({behavior:"instant",block:"start"});
    }
    // A previously visited chapter can be closed. Activating the same
    // fragment again must reopen it even though the URL has not changed.
    function reopen(event) {
      const link=event.target.closest("a");
      if (event.defaultPrevented || !link || !link.closest(".read-chapter,.study-index") ||
          event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          link.hash!==location.hash) return;
      event.preventDefault();
      align();
    }
    align();
    document.addEventListener("click",reopen);
    window.addEventListener("hashchange",align);
    return ()=>{
      document.removeEventListener("click",reopen);
      window.removeEventListener("hashchange",align);
    };
  },[]);
  // A direct study link can arrive before the signed records are ready.
  // Position it once, after the inline/side-by-side layout has settled.
  useLayoutEffect(()=>{
    if (!destination) return;
    const cancel=()=>navigate(null);
    const events=["wheel","pointerdown","keydown"];
    for(const key of events) window.addEventListener(key,cancel,{once:true,passive:true});
    let frame;
    if (!destination.figure || chapters.some(([id])=>id===destination.figure)) {
      frame=requestAnimationFrame(()=>{
        const project=document.getElementById(destination.project);
        const first=small && destination.figure && destination.figure===chapters[0]?.[0];
        // On phones the opening graphic sits above the first paragraph.
        const el=!destination.figure ? project : first ? project?.querySelector(".proof") :
          document.getElementById(destination.path);
        if (!el || location.hash!=="#"+destination.path) return cancel();
        const rect=el.getBoundingClientRect();
        const top=studyTop(el,small,destination.figure);
        window.scrollBy({top:rect.top-top,behavior:"instant"});
        if (document.documentElement.dataset.input==="keys") {
          const focus=el.querySelector(".chapter-link, .work-row, select, input, a, button");
          focus?.focus({preventScroll:true});
        }
        selectChapter(destination.figure || null);
        pin("work/"+destination.project);
        cancel();
      });
    }
    return ()=>{
      cancelAnimationFrame(frame);
      for(const key of events) window.removeEventListener(key,cancel);
    };
  },[destination,chapters,small]);
  function remember(ids,mode) {
    if (reader.enabled && !document.hidden) depth.current=rememberDepth(depth.current,ids,mode);
  }
  function tour() {
    // Editorial navigation is available even when the worker is blocked.
    // No question is needed, and no list is ever a model ranking feature.
    if (opening.length!==3) return null;
    const sources=opening.map((record,index)=>({
      ...record,mode:"source",excerpt:undefined,
      sentence:(index===2 && record.plain?.example) || record.excerpt || record.text
    }));
    return {primary:sources[0].id,sources};
  }
  function showResults() {
    const results=tour();
    if (results) ask("Three results",false,{action:"highlights",...results});
  }
  function openRecord(source) {
    const record=records.find(row=>row.id===source.id) || source;
    ask(record.facet || record.title,false,{
      action:"open",primary:record.id,sources:[{...record,mode:"source",sentence:record.text}]
    });
  }
  // Use the latest committed view and conversation, not the settings from
  // when a slow request started. A reset also retires its learning signal.
  useLayoutEffect(()=>{
    deliver.current=deliverAnswer;
  });
  function deliverAnswer(result,question,reading,learn) {
    if (result.action==="start" && !result.sources.length) Object.assign(result,tour());
    // Keep the order of explicit references, including "the second one".
    if (connected && reader.weights && !result.action && !result.ordered && result.sources.length>1) {
      const rows=result.sources.map(source=>({key:"record/"+source.id,source}));
      const relevant=prioritise(rows,vectors,reader,.32);
      result.sources=[...relevant,...rows.filter(row=>!relevant.includes(row))].map(r=>r.source);
      result.primary=result.sources[0].id;
    }
    const single=result.sources.length===1;
    const ids=result.sources.map(s=>s.id);
    const choice=result.action==="define" ? "plain" : result.action;
    const complete=single && !choice && (result.resolved===ids[0] ||
      (previous.priorIds.length===1 && previous.priorIds[0]===ids[0]));
    const inherited=connected && !choice && single && !complete ? preferredDepth(depth.current,ids[0],vectors) : null;
    const mode=choice || inherited;
    const style=mode==="proof" ? "source" : mode==="method" ? "method" : null;
    const view=style ? {...format.view,mode:style} : format.view;
    if (learn && ids.length && choice) remember(ids,choice);
    // Preserve the exact response alongside every adapted reading so
    // resetting preferences can restore the original without inference.
    result.sources=result.sources.map(record=>{
      const source=complete ? {...record,mode:"source",sentence:record.text,excerpt:undefined}
        : inherited==="plain" && record.plain ?
        {...record,original:record,mode:"plain",sentence:record.plain.text,excerpt:undefined} : record;
      return {...source,
        examples:examplesFor(source,records,vectors,reader),
        readingOrder:single && source.visual?.figure==="readingIndex" ? readingList(records,vectors,reader) : null,
        companion:single ? companion(source,records,vectors,reader,view) : null
      };
    });
    const entry={...result,question,view,inherited};
    const branch=[...turns.slice(0,cursor+1),entry].slice(-8);
    setFailure(null);
    setDiscussion({turns:branch,cursor:branch.length-1});
    navigation.append(entry.id,!!reading);
    if (learn && ids.length && reader.enabled) interact({type:"answer",reading:!!reading,primary:"record/"+result.primary,ids:ids.map(id=>"record/"+id)});
  }
  async function ask(text,fromQueue=false,prepared=null,choice=null) {
    const question=text.trim();
    if (!question || activeQuestion.current || (!prepared && (routerState==="error" || text.length>400 || (inputIssue && text===query)))) return;
    if (choice && (!pendingChoice?.some(r=>r.id===choice) || routerState!=="ready")) return;
    if (!choice && !prepared && pendingChoice && routerState==="ready") {
      const selected=pendingChoice.find((_,i)=>question===String(i+1) || question===String(i+1).padStart(2,"0"));
      if (selected) return ask(lastQuestion,false,null,selected.id);
    }
    if (!prepared && commandResult?.sources?.length>1) {
      const selected=commandResult.sources.find((_,i)=>question===String(i+1) || question===String(i+1).padStart(2,"0"));
      if (selected) return openRecord(selected);
    }
    const token=++intent.current;
    const version=fromQueue ? queued.version : preferencesVersion.current;
    setInputIssue("");
    if (!prepared && routerState!=="ready") {
      setQuery(question);
      setQueued({question,token,version});
      if (small) inputRef.current?.blur();
      return;
    }
    activeQuestion.current=question;
    if (!fromQueue && small) inputRef.current?.blur();
    const initialY=window.scrollY;
    if (!prepared) setActivity({text:"Reading your question"});
    let failed=false,invalid=false,reading;
    try {
      // Retry the original question against the same visible conversation.
      // Never make a visitor's selection a free-standing evidence record.
      const earlier=choice && previous.history.slice(0,-1);
      const context=choice ? {history:earlier,priorIds:earlier.at(-1)?.sources || [],choice} : previous;
      const result=prepared || await request({type:"ask",question,...context});
      if (token!==intent.current) return;
      result.id ??= ++requestIdRef.current;
      if (result.inputIssue) {
        invalid=true;
        setInputIssue(result.inputIssue);
        return;
      }
      reading=(fromQueue || initialY!==window.scrollY) && readingPosition();
      deliver.current(result,result.replyTo || question,reading,version===preferencesVersion.current);
    } catch {
      if (token!==intent.current) return;
      failed=true;
      reading=fromQueue && readingPosition();
      setFailure({question,answer:"The local AI stopped. Retry below or browse my work and experience.",sources:[]});
    } finally {
      if (token===intent.current) {
        activeQuestion.current="";
        setActivity(null);setQueued(null);setDraft(null);highlight(null);
        if (!invalid) {
          setQuery(failed ? question : "");
          if (!reading) {
            expand(null);pin(null);preview(null);choosePlot(null);followRole(null);
          }
          alignAnswer.current=reading || true;
          notifyAnswer(!!reading);
        } else {
          alignAnswer.current=fromQueue && readingPosition();
        }
      }
    }
  }
  // Wait for the new copy and its companion to be committed before moving.
  // This also clears any scroll caused by the phone's on-screen keyboard.
  useLayoutEffect(()=>{
    const target=alignAnswer.current;
    alignAnswer.current=false;
    if (target===true) window.scrollTo({top:0,behavior:"instant"});
    else if (target?.node?.isConnected) {
      const delta=target.node.getBoundingClientRect().top-target.top;
      if (Math.abs(delta)>.5) window.scrollBy({top:delta,behavior:"instant"});
    }
  },[commandResult,queued]);
  useLayoutEffect(()=>{
    const start=anchorProject.current;
    anchorProject.current=null;
    if (!expanded || start===null) return;
    const node=document.querySelector('.work-row[aria-expanded="true"]');
    if (!node) return;
    const header=document.querySelector(".identity-nav");
    const edge=innerWidth<=1220 ? header.getBoundingClientRect().bottom+18 : 38;
    // An inline chart needs the space below its heading. Keep the heading
    // in place on desktop, where the evidence sits in a separate column.
    const next=small ? edge-10 : Math.max(edge,Math.min(start,innerHeight-node.offsetHeight-100));
    const currentTop=node.getBoundingClientRect().top;
    const delta=currentTop-next;
    const follow=small && delta>90 && Math.abs(currentTop-start)<6 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (Math.abs(delta)>2) window.scrollBy({top:delta,behavior:follow?"smooth":"instant"});
  },[expanded,small]);

  // A confident first answer can arrive while the larger models load.
  // Superseding a question invalidates its ticket, even across a retry.
  useEffect(()=>{
    if (!queued || queued.token!==intent.current || activeQuestion.current) return;
    if (routerState==="ready") {
      ask(queued.question,true);
      return;
    }
    if (!quickReady || routerState==="error") return;
    let cancelled=false;
    request({type:"quick",question:queued.question,...previous}).then(result=>{
      if (!cancelled && !result.deferred && queued.token===intent.current)
        ask(queued.question,true,result);
    }).catch(()=>{}); // Full inference or the retry control remains available.
    return ()=>{cancelled=true;};
  },[queued,routerState,quickReady,previous]);
  useEffect(()=>{
    if (!away) return;
    const check=()=>{if (inputRef.current?.getBoundingClientRect().bottom>0) notifyAnswer(false);};
    window.addEventListener("scroll",check,{passive:true});
    return ()=>window.removeEventListener("scroll",check);
  },[away]);
  function returnToAnswer() {
    navigation.reveal();
    notifyAnswer(false);
    show(null);
    window.scrollTo({top:0,behavior:"instant"});
    document.querySelector(".question-title")?.focus({preventScroll:true});
  }
  function editQuestion(text) {
    if (activeQuestion.current) return;
    intent.current++;
    setQueued(null);setInputIssue("");setQuery(text);setDraft(null);
    inputRef.current?.focus();
  }
  function abandonRequest() {
    intent.current++;
    activeQuestion.current="";
    for (const [id,pending] of pendingRef.current) {
      if (pending.type!=="ask") continue;
      pendingRef.current.delete(id);
      pending.reject(new Error("Question cancelled"));
    }
    setActivity(null);
    setQueued(null);
  }
  function cancelQuestion(event) {
    // The submit control returns in the same event. A cancel click must
    // neither reuse its DOM node nor submit the form as a default action.
    event?.preventDefault();
    const text=activeQuestion.current || queued?.question || query;
    abandonRequest();
    setInputIssue("");setQuery(text);setDraft(null);
    inputRef.current?.focus({preventScroll:true});
  }
  function restore(position,anchored=false) {
    if (position!==-1 && !turns[position]) return;
    // An answer can arrive between two entries with the same fragment.
    // In that case no hashchange will reopen the chapter after a history move.
    const place=anchored && readingPosition();
    const reading=place && place.node.contains(document.getElementById(location.hash.slice(1))) && place;
    abandonRequest();
    // Back from a fragment can point at the same answer object. There is
    // then no new answer layout effect to return the viewport to the top.
    if (!anchored) window.scrollTo({top:0,behavior:"instant"});
    alignAnswer.current=reading || !anchored;
    notifyAnswer(!!reading && position>=0);setQuery("");setInputIssue("");
    setFailure(null);setDiscussion({turns,cursor:position});
    setDraft(null);highlight(null);
    if (!reading) {
      show(null);expand(null);choosePlot(null);followRole(null);
    }
  }
  function clear(focusInput=true) {
    navigation.forget();
    restore(-1);
    workerRef.current?.postMessage({type:"forget"});
    setDiscussion({turns:[],cursor:-1});
    if (focusInput) inputRef.current?.focus({preventScroll:true});
  }
  function openProject(key,node) {
    if (expanded===key) {
      expand(null);pin(null);preview(null);choosePlot(null);
    } else {
      anchorProject.current=node.getBoundingClientRect().top;
      setSeriesView(format.view);setProjectView(format.view);selectChapter(null);expand(key);pin(key);choosePlot(null);visit(key);
    }
  }
  const ready = routerState==="ready";
  const position = citation && roles.find(role=>citation.url==="#"+role.id);
  const reportEvidence = matchingReport || report;
  const hasStudy = !!(graphicStudy || linked || projects.includes(relatedStudy) || reportEvidence?.url && reportEvidence.url===citation?.url);
  // Only records from a project's published sources can be shown as its
  // findings. Rank within those sources using the learned visit representation.
  const urls = item && new Set([item.sourceUrl,item.evidenceUrl,
    ...(item.relatedLinks || []).map(link=>link.url),...library.filter(row=>row.study===item.id).map(row=>row.url)]);
  const candidates = item ? records.filter(record=>urls.has(record.url) && record.visual).map(record=>({key:"record/"+record.id,record})) : [];
  const findings = rank(candidates,vectors,reader,context).map(row=>row.record);
  const finding = citation || detail || findings[0];
  const summary = sources.length>1 || (citation && !hasStudy);
  const showSources = Boolean(summary);
  const inSeries = Boolean(expanded && current===expanded && chapters.length && (item?.chart!=="workloads" || chart===0));
  const proofView = inSeries ? seriesView : current ? projectView : answerView;
  const step = inSeries ? Math.max(0,chapters.findIndex(([id])=>id===chapter)) : 0;
  const candidateGraphic = graphic || detail?.visual?.figure;
  // The opening Halo and KernelSmith charts already have interactive views.
  // The first available paragraph can change when its source is revised.
  const activeFigure = inSeries && chapters[small?0:step][0];
  const seriesGraphic = activeFigure && activeFigure!=="memory" && activeFigure!=="stability" ? activeFigure : null;
  const plate = seriesGraphic || (candidateGraphic && hasChart(candidateGraphic) && !(match && workloads[chart]===candidateGraphic)
    ? candidateGraphic : item?.chart==="reproductions" && !citation && !report && records.some(d=>d.visual?.figure===item.chart) ? item.chart : null);
  const mobileFigure=commandResult?.sources?.length===1 &&
    (answerView.mode!=="brief" || commandResult.sources[0].readingOrder) && commandResult.sources[0].visual?.figure;
  const plainReading=sources.length===1 && citation.plain && ["plain","why","example"].includes(citation.mode);
  const proof = !small && plainReading ? <PlainEvidence key={citation.id+":"+citation.mode} source={citation}/> : showSources ? <EvidenceSummary key={sources.map(s=>s.id).join(",")}
    view={proofView} sources={sources} visit={visit} preview={!!draft} focus={focus} onFocus={highlight} role={sources.length===1 && position}/>
    : item && !summary && <WorkProof key={item.key} records={records} view={proofView} plate={plate}
      sequence={inSeries ? [small ? 1 : step+1,chapters.length] : null} report={plot===null && !match ? reportEvidence : null} finding={finding} question={!!citation} matched={!!linked} cited={cited} item={item} plot={chart} onPlot={i=>{
      pin(item.key);
      if (expanded===item.key) selectChapter(null);
      choosePlot(i);
      visit(measurements[i].key);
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
      const base=panelShare(geometry(node));
      if (base===null) return;
      const emphasis=commandResult.view?.scores.chart || 0;
      const fraction=Math.min(.53,base+Math.max(0,emphasis)*.06);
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
  const illustration=featured && spotlight.figure;
  const leadChapter=chapterFor(illustration);
  const resume=leadChapter && <span className="read-chapter">
    <a href={"#"+leadChapter.path} data-reading="method">{leadChapter.title} ↓</a>
  </span>;
  const starter=offlineDemo ? {key:"demo",text:"How much memory did Halo save?"} : prompt;
  const wait=opening.find(row=>row.id==="speed");
  const award=opening.some(row=>row.id==="docathon") && <Award/>;
  const featureProof = offlineDemo ? <DemoProof count={records.length} ready={ready} offline={offline}/> :
    !featured && wait?.plain ? <WaitComparison source={wait}/> :
    !featured ? (opening.some(row=>row.visual?.figure==="stability") && <KernelFeature/>) :
    illustration==="stability" ? <KernelFeature/> :
    illustration && hasChart(illustration) && spotlight.study ? <article className="proof feature-proof swap" key={illustration}>
      <div className="proof-heading"><strong>{spotlight.study.name}</strong><small>Recorded results</small></div>
      <ArticleFigure figure={illustration} source={featured} records={records}/>
      {resume && <div className="links">{resume}</div>}
    </article> : <EvidenceSummary sources={spotlight.illustrations} title="Featured work"
      role={roles.find(role=>featured.url==="#"+role.id)} onFocus={highlight} focus={focus}/>;
  const controls = <button className="adapt-link" id="learning" onClick={()=>setPanel("preferences")}>
    {reader.enabled ? (vectors===false ? "Static view" : "Adaptive view") : "Adaptation off"} <span aria-hidden="true">↗</span>
  </button>;

  return <>
    <a className="skip-link" href="#content">Skip to content</a>
    {offlineDemo && offline && <OfflineLinks/>}
    <div className="portfolio">
    <Identity home={()=>{show(null);expand(null);if (commandResult || queued || activeQuestion.current) clear(false);}}/>
    <div className="reading-space">
    <main id="content">
      <div className="spread" ref={spread}>
        <div className="copy">
          <section className={"hero"+(answered?" answered":"")} id="reasoner" data-overview>
            {offlineDemo && <DemoBar offline={offline} state={routerState}/>}
            {cursor>=0 && turns.length>1 && !failure ? <nav className="discussion" aria-label="Recent answers">
              <button type="button" aria-label="Previous answer" title={turns[cursor-1]?.question}
                disabled={!cursor || !!activity} onClick={()=>navigation.move(cursor-1)}><ArrowLeftIcon size={16}/>
                <span>{turns[cursor-1]?.question || "First answer"}</span></button>
              <span aria-live="polite">{cursor+1} / {turns.length}</span>
              <button type="button" aria-label="Next answer" title={turns[cursor+1]?.question}
                disabled={cursor+1===turns.length || !!activity} onClick={()=>navigation.move(cursor+1)}><ArrowRightIcon size={16}/></button>
            </nav> : !offlineDemo && <div className="eyebrow">Birmingham, UK <span/> Production AI &amp; GPU systems</div>}
            {answered ? <div className="question-row"><h1 tabIndex={-1} className="question-title" data-long={lastQuestion.length>90}>{commandResult.heading || lastQuestion}</h1>
              {commandResult && <button type="button" onClick={clear} aria-label="Return to overview" title="Return to overview"><XIcon size={21}/></button>}
            </div> : <>
              {offlineDemo ? <DemoIntro offline={offline} state={routerState}/> : story ? <>
                <h1 className="feature-headline" data-feature={featured.id}>{story.opening} <em>{story.emphasis}</em></h1>
                <p className="lead">{story.intro} <a className="story-link" href={featured.url} target={featured.url.startsWith("https:") ? "_blank" : undefined} rel="noreferrer">Source ↗</a></p>
                {small && resume && <div className="resume-study">{resume}</div>}
              </> : <>
                <h1 className="opening-title">I build AI tools <em>people use every day.</em></h1>
                <p className="lead">At <a href="#xeal-ai">Xeal Pharma</a>, staff use five AI assistants I built to help with orders and reporting. I also train AI to write faster code and check that it works.</p>
              </>}
            </>}
            <div className="local-router">
              <form className="command-line" aria-busy={working} onSubmit={e=>{e.preventDefault();ask(query);}}
                onKeyDown={e=>{
                  if (e.key==="Escape" && (working || queued) && !e.nativeEvent.isComposing) {
                    e.preventDefault();cancelQuestion();
                  }
                }}>
                <input id="profile-prompt" ref={inputRef} value={query} readOnly={!!activity} aria-describedby={warning?"question-issue":undefined} aria-invalid={!!warning} enterKeyHint="send" autoComplete="off" autoCorrect="off" spellCheck={false}
                  aria-label="Ask about Rohit’s work" onChange={e=>{
                    intent.current++;
                    setInputIssue("");setQueued(null);
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) setDraft(null);
                    preview(null);pin(null);choosePlot(null);expand(null);
                  }}
                  placeholder={previous.history.length ? "Ask a follow-up…" : "Ask about my work…"}/>
                {working && slow && !queued ?
                  <button key="cancel" type="button" aria-label="Cancel question" title="Cancel question" onClick={cancelQuestion}><XIcon size={20}/></button> :
                  <button key="submit" type="submit" aria-label="Ask the local profile" disabled={routerState==="error" || !!queued || !!activity || !query.trim() || !!warning}><ArrowRightIcon size={21}/></button>}
              </form>
              {warning && <p id="question-issue" role="alert">{warning}</p>}
              {queued && <div className="queued" role="status">
                <span>{routerState==="error" ? "The local AI couldn’t start. Retry below, or edit to cancel." :
                  working ? "Reading your question in this tab." :
                  "Your question is saved in this tab. Keep reading while the AI loads."}</span>
                <button type="button" onClick={cancelQuestion}>Cancel</button>
              </div>}
              {commandResult && <Answer key={commandResult.id} result={commandResult} view={answerView} canRevisit={canRevisit}
                onResolve={key=>ask(lastQuestion,false,null,key)}
                priorTitle={subject?.title.replace(/ · CV$/,"")}
                onOpen={openRecord} onEdit={editQuestion} onDepth={remember} onResults={opening.length===3 ? showResults : null}
                onPrevious={cursor>0 ? ()=>navigation.move(cursor-1) : null}
                figure={mobileFigure && hasChart(mobileFigure) && <ArticleFigure figure={mobileFigure} records={records} source={commandResult.sources[0]}/>} onClear={clear} visit={visit} inline={small} focus={focus} onFocus={highlight}/>}
              {small && previousStudy}
              {draft && citation && <p className="preview-note">Related work · {sources.length>1 ? sources.map(s=>s.title.replace(" · CV","")).join(" / ") : citation.title.replace(" · CV","")}</p>}
              {!answered && !query && <div className="quick-actions">
                {!offlineDemo && opening.length===3 && <button className="results-link" onClick={showResults}>See three results <ArrowRightIcon size={15}/></button>}
                {routerState!=="error" && <div className="prompt-starters"><button key={starter.key} onClick={()=>tryExample(starter.text)}>{starter.text} <ArrowUpRightIcon size={13}/></button></div>}
              </div>}
              <div className="meta">
                {loadingPercent!==null ?
                  <span className="router-state loading" role="progressbar" aria-label="Loading local AI files"
                    aria-valuenow={loadingPercent}><i/>{quickReady ? "Local AI · loading more" : "Loading local AI"} · {loadingPercent}%</span>
                  : <span className={"router-state "+routerState} role="status"><i/>{activity ? activity.text+"…" : ready?"Local AI · runs in this tab":routerStatus}</span>}
                {routerState==="error" ? <button onClick={activateRouter}>Retry</button> : controls}
              </div>
            </div>
            {!answered && award}
            {!offlineDemo && !answered && !story && <WaitComparison compact source={wait}/>}
          </section>

          <section className="folio" id="work">
            <div className="section-title"><h2>Selected work</h2><button className="link" onClick={()=>setPanel("limits")}>What fell short ↗</button></div>
            <div className="work-list" data-view={workView.mode}>{work.map(row=>{
              const open=expanded===row.key;
              return <article key={row.id} className={"work-item"+(row===item?" current":"")} data-observe={row.key} data-evidence-id={row.id} id={row.id}>
                <button type="button" className="work-row" data-passage="prose" onClick={e=>openProject(row.key,e.currentTarget)} aria-expanded={open}>
                  <span><strong>{row.name}</strong>{" "}<small>{row.result}</small>{" "}<span className="read-arrow" aria-hidden="true">{open?"−":"↗"}</span></span>{" "}
                  {row.chart==="operators" && !open && <KernelPreview/>}
                  <span className="description">{row.description}</span>
                </button>
                {!open && workView.mode==="source" && <div className="inline-receipt direct-reading">
                  <a data-reading="source" href={row.sourceUrl} target="_blank" rel="noreferrer">{row.linkLabel} ↗</a>
                  <a data-reading="method" href={"/work/"+row.id+"/"}>Full study →</a>
                </div>}
                {small && !open && <div className="mobile-recommend">
                  {current===row.key && reader.recent[0]===row.key && connected && (article ?
                    <a href={article.url} target="_blank" rel="noreferrer" onClick={()=>visit(article.key)}>Read · {article.title} ↗</a>
                    : example ? <button onClick={()=>tryExample(example.text)}>Ask · {example.text} →</button> : null)}
                </div>}
                {open && small && proof}
                {open && chapters.length>0 && (selectedStudy!==row.id || selection===0) &&
                  <Chapters project={row.key} rows={chapters} inline={small} view={seriesView}
                    current={chapters[step]?.[0]} onSelect={id=>{
                      if (current!==expanded) pin(expanded);
                      selectChapter(id);
                    }}/>}
                {open && (!small || inSeries) && <div className="inline-receipt">
                  <a href={"/work/"+row.id+"/"}>Read the full study →</a>
                  <a href={row.sourceUrl} data-reading="source" target="_blank" rel="noreferrer">{row.linkLabel} ↗</a>
                </div>}
              </article>;
            })}</div>
          </section>
          <ReadingList rows={reading} active={current} visit={visit} learned={reading!==library}/>
        </div>
        {!small && <aside className="margin" aria-label="Supporting evidence" data-exploring={!!(current || draft)}>
          {proof || (!answered ? featureProof : !activity && (commandResult?.sources?.length ? award :
            ["cv","experience"].includes(commandResult?.action) ? <CareerLinks/> :
            commandResult?.action==="start" ? <WaitComparison source={wait}/> :
            pendingRecords?.length>1 ? <div className="earlier-results swap">
              <h2>Earlier answers</h2>
              {pendingRecords.map((record,i)=><section key={record.id}>
                <small>{String(i+1).padStart(2,"0")} · {record.title.replace(/ · CV$/,"")}</small>
                <p>{record.text}</p>
              </section>)}
            </div> : previousStudy || <div className="reach-out swap"><h2>Ask me directly</h2><p>For details outside the public record, you can reach me by email or on LinkedIn.</p>
            <div className="links"><a href={"mailto:"+profile.email}>Email me ↗</a><a href={profile.linkedinUrl}>LinkedIn ↗</a></div>
          </div>))}
        </aside>}
      </div>
      {away && answered && <button type="button" className="answer-notice" onClick={returnToAnswer}>Read your answer ↑</button>}
      <Experience hasAnswer={answered} order={careerOrder} active={roleEvidence && careerKey} evidence={roleEvidence}/>
    </main>
    <footer>
      <nav className="study-directory" aria-labelledby="study-directory-title">
        <h2 id="study-directory-title">Case studies</h2>
        <div>
          {selectedWork.map(id=>
            <a key={id} href={"/work/"+id+"/"}>{byId(id).title}{id==="neurips" && " hackathon"}{id==="halo" && " on Inkling-2-Mini"} <span aria-hidden="true">→</span></a>)}
        </div>
      </nav>
      <div className="links">
        <a href={profile.githubUrl}>GitHub ↗</a><a href={profile.huggingFaceUrl}>Hugging Face ↗</a>
        <a href={profile.linkedinUrl}>LinkedIn ↗</a><a href={"mailto:"+profile.email}>Email ↗</a>
      </div>
      <div className="links">
        {offlineDemo ? <a href="/">Full portfolio</a> : <a href="/offline/">Interview my CV offline</a>}
        <a href="/cv/">HTML CV</a>
        <button type="button" onClick={()=>window.print()}>Print profile</button>
        <a href="https://github.com/ymrohit/ymrohit.github.io">Source ↗</a>
      </div>
    </footer>
    </div>
    </div>
    <dialog ref={dialog} aria-labelledby="panel-name"
      onCancel={event=>{event.preventDefault();dismissPanel();}}
      onClick={event=>{if (event.target===event.currentTarget) dismissPanel();}}>
      <div className="sheet">
        <div className="section-title">
          <h2 id="panel-name">{{preferences:"Adaptive view",limits:"What fell short"}[panel]}</h2>
          <button className="close" aria-label="Close" onClick={dismissPanel}><XIcon size={23}/></button>
        </div>
        {panel==="preferences" && <div id="preferences">
          <p>Pause on a project and related work can move up the page. Skimming, opening details, exploring charts and following sources can also change how the next answer looks.</p>
          <p>Questions stay in this tab. The model can refer to eight earlier exchanges. Clear context removes them. Typing previews evidence without training the page on your words.</p>
          <p>Asking for simpler language or more detail can change the next related answer. Preferences stay in memory. Reset, turn off or reload to clear them. Your browser can cache public model files.</p>
          {connected && format.view.mode!=="balanced" && <p className="view-note">
            {{brief:"Shorter summaries put the results first.",method:"More of the method appears alongside the results.",
              source:"Original sources appear closer to the results.",chart:"Interactive figures take priority when measurements are available."}[format.view.mode]}
          </p>}
          <small>{vectors===false ? "Page matching unavailable" : (reader.count+format.count)+" local "+(reader.count+format.count===1?"update":"updates")+" this visit"}</small>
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
