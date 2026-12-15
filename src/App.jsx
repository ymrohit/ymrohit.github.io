import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  MailIcon,
  MarkGithubIcon,
  PaperAirplaneIcon,
  PlusIcon,
  XIcon,
} from "@primer/octicons-react";

import { byId, evidence, profile, selectedWork, suggestedPrompts } from "./data";

import { Experiments, Trace } from "./Experiments";
import { fresh, learn } from "./learning";
import { Library, LiveLearning, topics } from "./Library";
import { Benchmarks, Failures } from "./Benchmarks";

function InlineReceipt({ item, onClose }) {
  return (
    <div className="inline-receipt" aria-live="polite">
      <div className="receipt-heading"><strong>{item.title}</strong>
      <button className="receipt-close" type="button" onClick={onClose} aria-label={`Close ${item.title}`}>
        <XIcon size={18} />
      </button>
      </div>
      <p>{item.detail}</p>
      <a className="text-link" href={"/work/" + item.id + "/"}>Read the full study →</a>
      <div className="receipt-proof">
        <strong>{item.metric}</strong>
        <span>{item.secondaryMetric}</span>
        {item.sourceUrl ? (
          <a href={item.sourceUrl} target="_blank" rel="noreferrer">
            {item.linkLabel} <ArrowUpRightIcon size={14} />
          </a>
        ) : (
          <span className="local-proof">running on this page</span>
        )}
      </div>
      {item.relatedLinks?.length > 0 && (
        <nav className="receipt-links" aria-label={`${item.title} research artifacts`}>
          {item.relatedLinks.map((link) => (
            <a href={link.url} target="_blank" rel="noreferrer" key={link.url}>
              {link.label} <ArrowUpRightIcon size={12} />
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

function ProjectRow({ item, active, onOpen }) {
  return (
    <article
      className={`work-item ${active ? "is-open" : ""} ${item.relatedLinks?.length ? "has-related" : ""}`}
      data-evidence-id={item.id}
    >
      <button
        className="work-row"
        type="button"
        onClick={() => onOpen(item.id)}
        aria-expanded={active}
        aria-label={`Explore ${item.title}`}
        tabIndex={active ? -1 : 0}
      >
        <span className="work-topline">
          <small>{item.eyebrow}</small>
          <span>{item.metric}</span>
        </span>
        <strong>{item.title}</strong>
        <span className="work-summary">{item.summary}</span>
        <span className="work-action">
          Explore <PlusIcon size={16} />
        </span>
      </button>
      <div className="work-expansion" aria-hidden={!active}>
        {active && <InlineReceipt item={item} onClose={() => onOpen(item.id)} />}
      </div>
    </article>
  );
}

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
      <Trace result={result}/>
      <div className="answer-footer">
        <small className="answer-proof">
          {result.passes > 0 && `Live in this tab · ${result.passes} passes · ${result.latencyMs} ms`}
        </small>
        <button type="button" onClick={onClear}>Clear context</button>
      </div>
    </div>
  );
}

export function App() {
  const [reader, signal] = useReducer(learn, fresh);
  const [chart, setChart] = useState(location.hash === "#kernels" ? "KernelSmith" : "Halo");
  const [mode,setMode] = useState("challenge");
  const [openMenu, setOpenMenu] = useState(false);
  function chooseChart(name) {
    setChart(name);
    signal({tags: topics[name === "Halo" ? "halo" : "ouroboros-kernelsmith"]});
  }
  useEffect(() => {
    function align() {
      const hash = location.hash.slice(1);
      const isChart = hash === "halo" || hash === "kernels";
      if (isChart) setChart(hash === "halo" ? "Halo" : "KernelSmith");
      document.getElementById(isChart ? "benchmarks" : hash)?.scrollIntoView({behavior:"instant"});
    }
    align();
    window.addEventListener("hashchange", align);
    return () => window.removeEventListener("hashchange", align);
  }, []);
  const [routerState, setRouterState] = useState("idle");
  const [routerStatus, setRouterStatus] = useState("ready when you are");
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [activity, setActivity] = useState(null);
  const [commandResult, setCommandResult] = useState(null);
  const [priorIds, setPriorIds] = useState([]);
  const workerRef = useRef(null);
  const pendingRef = useRef(new Map());
  const requestIdRef = useRef(0);
  const inputRef = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }),
      { threshold: 0.01 },
    );
    document.querySelectorAll("[data-reveal]").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    activateRouter();
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const workItems = useMemo(
    () => selectedWork.map(byId).filter(Boolean),
    [],
  );

  function activateRouter() {
    if (routerState === "loading" || routerState === "ready") return;
    setRouterState("loading");
    setRouterStatus("Starting local inference");
    workerRef.current?.terminate();
    const worker = new Worker(new URL("/profile-worker.js?v=3.1", window.location.href), { type: "module" });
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
      } else if (message.type === "ready") {
        setRouterState("ready");
        setRouterStatus(`Ready · ${message.records} records`);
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
    worker.postMessage({ type: "load" });
  }

  function choosePrompt(prompt) {
    setPriorIds([]);
    setQuery(prompt);
    activateRouter();
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function request(data) {
    return new Promise((resolve, reject) => {
      const id = ++requestIdRef.current;
      pendingRef.current.set(id, { resolve, reject, type:data.type });
      workerRef.current.postMessage({ ...data, id });
    });
  }

  async function submitPrompt() {
    const prompt = query.trim();
    if (!prompt || activity) return;
    if (routerState !== "ready") {
      setCommandResult({
        answer: "The local model is still loading. Your question stays in this browser.",
        sources: [],
      });
      activateRouter();
      return;
    }

    setCommandResult(null);
    setActivity({ stage: "understanding", text: "understanding the question" });
    try {
      const decision = await request({type:"ask",question:prompt,priorIds});
      setCommandResult(decision);
      setQuery(current => current.trim() === prompt ? "" : current);
      setPriorIds(decision.sources.map(source => source.id));
      setRouterStatus(`Ready · ${decision.corpusSize} records`);
      setActivity(null);
    } catch {
      setRouterState("error");
      setRouterStatus("local runtime unavailable");
      setActivity(null);
      setCommandResult({
        answer: "The browser runtime stopped. No remote fallback was called, and the public evidence remains available below.",
        sources: [],
      });
    }
  }

  const commandBusy = Boolean(activity);
  return (
    <div className="site-shell">
      <a className="skip-link" href="#content">Skip to content</a>

      <header className="site-header">
        <a className="wordmark" href="#content" aria-label="Rohit Yelukati Mahendra, home">
          <span>Rohit Yelukati Mahendra</span>
          <small>Applied AI Engineer</small>
        </a>
        <nav id="primary" aria-label="Primary navigation" className={openMenu ? "menu-open" : ""} onClick={() => setOpenMenu(false)}>
          <a href="#lab">AI lab</a>
          <a href="#benchmarks">Benchmarks</a>
          <a href="#work">Work</a>
          <a href="#writing">Writing</a>
          <a href="#experience">Experience</a>
        </nav>
        <button className="menu" aria-expanded={openMenu} aria-controls="primary" onClick={() => setOpenMenu(!openMenu)}>{openMenu ? "Close" : "Menu"}</button>
        <a className="header-link" href={profile.githubUrl} target="_blank" rel="noreferrer" aria-label="GitHub">
          <MarkGithubIcon size={18} /> GitHub <ArrowUpRightIcon size={13} />
        </a>
      </header>

      <main id="content">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Applied AI engineer · Birmingham, UK</p>
            <h1>I train AI to write <span>faster GPU kernels.</span></h1>
            <p className="hero-intro">I lead digital transformation at a UK pharmaceutical manufacturer. I also train models to write code and test whether published research holds up.</p>
            <div className="local-router" id="reasoner">
              <div className="router-meta">
                <div>
                  <strong>Ask my AI about my work</strong>
                  <span className={`router-state ${routerState}`}><i /> {routerStatus}</span>
                </div>
                {routerState === "error" && <button type="button" onClick={activateRouter}>Retry</button>}
              </div>
            <form className="command-line" onSubmit={(event) => { event.preventDefault(); submitPrompt(); }}>
              <label htmlFor="profile-prompt">Ask a question about Rohit</label>
              <div>
                <input
                  ref={inputRef}
                  id="profile-prompt"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onFocus={activateRouter}
                  placeholder={priorIds.length ? "Ask a follow-up…" : "What did Rohit build?"} maxLength={400}
                  autoComplete="off" spellCheck={false} autoCorrect="off"
                />
                <button type="submit" aria-label="Ask the local profile" disabled={commandBusy || routerState !== "ready" || !query.trim()}>
                  <PaperAirplaneIcon size={21} />
                </button>
              </div>
            </form>

            <div className="prompt-starters" aria-label="Suggested questions">
              {suggestedPrompts.map((prompt,i) => (
                <button key={prompt} type="button" title={prompt} disabled={commandBusy} onClick={() => choosePrompt(prompt)}>
                  {["Why hire me?", "NeurIPS", "Halo results", "Contact"][i]}
                </button>
              ))}
            </div>
            <div className="router-links">
              <span>Runs in this tab · Check sources</span>
              <a href="#lab" onClick={() => setMode("challenge")}>Change a fact</a>
              <a href="#lab" onClick={() => setMode("match")}>Compare a job</a>
              <a href="#learning">Watch it learn</a>
            </div>
            {activity && (
              <div className="reasoner-activity" data-stage={activity.stage} aria-live="polite">
                <span className="activity-mark"><i /><i /><i /></span>
                <span>{activity.text}</span>
                <small>live in this tab</small>
              </div>
            )}

            {commandResult && <Answer result={commandResult} onClear={() => {
              setPriorIds([]);
              setCommandResult(null);
              setQuery("");
              inputRef.current?.focus();
            }} />}
            </div>
          </div>
          <aside className="identity-note" aria-label="About Rohit">
            <div className="portrait-stage">
              <img className="portrait" src="/assets/rohit-avatar.png" width="460" height="460" alt="Rohit Yelukati Mahendra on the coast" />
              <a className="hero-proof" href={evidence[0].sourceUrl} target="_blank" rel="noreferrer">
                <strong>#1</strong><span>PyTorch Docathon 2026<br/>47 points · 19 merged PRs</span><ArrowUpRightIcon size={14}/>
              </a>
            </div>
            <div className="identity-links">
              <a href={"mailto:"+profile.email}>Email me ↗</a>
              <a href={profile.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn ↗</a>
              <a href={profile.huggingFaceUrl} target="_blank" rel="noreferrer">Hugging Face ↗</a>
            </div>
          </aside>
        </section>

        <section className="scoreboard" id="proof" aria-label="Selected results">
          <a href="#benchmarks" onClick={() => chooseChart("KernelSmith")}><strong>69</strong><span>Triton kernels beat<br/>torch.compile max-autotune</span><ArrowRightIcon/></a>
          <a href="#benchmarks" onClick={() => chooseChart("Halo")}><strong>57.74%</strong><span>less peak GPU memory<br/>on Halo’s Inkling run</span><ArrowRightIcon/></a>
          <a href="#experience"><strong>5</strong><span>Slack agents in daily use<br/>at Xeal Pharma</span><ArrowRightIcon/></a>
          <a href="#writing"><strong>15</strong><span>ICML reproduction logs<br/>on Hugging Face</span><ArrowRightIcon/></a>
        </section>
        <Experiments key={mode} request={request} state={routerState} busy={commandBusy} mode={mode} setMode={setMode}/>
        <Benchmarks signal={signal} chart={chart} choose={chooseChart}/>
        <LiveLearning reader={reader} signal={signal}/>

        <section className="work-section" id="work" data-reveal>
          <div className="section-intro">
            <h2>Selected work.</h2>
            <p>Explore the experiments, the code and the checks behind each result.</p>
          </div>

          <div className="work-list">
            {workItems.map((item) => (
              <ProjectRow
                key={item.id}
                item={item}
                active={item.id === activeId}
                onOpen={(id) => {
                  if (id !== activeId) signal({tags:topics[id]});
                  setActiveId(current => current === id ? null : id);
                }}
              />
            ))}
          </div>
        </section>

        <Library reader={reader} signal={signal}/>
        <Failures/>
        <section id="experience" className="experience" data-reveal>
          <div className="section-intro">
            <p className="eyebrow">Highlights from my CV · December 2026</p>
            <h2>In production.</h2>
          </div>
          <div className="roles">
            <article>
              <small>2021 – present · Birmingham, UK</small>
              <h3>Xeal Pharma</h3>
              <p>I joined as a Python developer and became the sole Python and AI developer in 2023. I now lead digital transformation, from requirements with directors to rollout and mentoring.</p>
              <p>I built the Dax manufacturing platform, reduced page loads from 5–10 seconds to 1–2 seconds and shipped five Slack agents backed by a read-only MCP server. My work also covers PharmaOCR, local clinical tools and a statutory reporting pipeline with 97 tests.</p>
            </article>
            <article>
              <small>October – November 2026 · Contract</small>
              <h3>Anthology</h3>
              <p>I proposed and delivered GPU kernel and inference optimization work as a contract ML engineer.</p>
            </article>
            <article>
              <small>2020 – 2022 · Research and education</small>
              <h3>University of Hertfordshire</h3>
              <p>I built a cancer image annotation tool as a part-time researcher and earned an MSc in Artificial Intelligence and Robotics. My MSc project explored emotion recognition with EEG signals. I previously earned a BTech in Computer Science and Engineering at Vidya Jyothi Institute of Technology.</p>
            </article>
          </div>
        </section>

        <section className="thesis-section" data-reveal>
          <blockquote>Let’s build<span>something useful.</span></blockquote>
          <div>
            <p>I’m interested in applied AI, GPU optimisation and software that people rely on every day.</p>
            <a className="contact-link" href={`mailto:${profile.email}`}>
              <MailIcon size={18} /> Email Rohit <ArrowRightIcon size={16} />
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div><strong>Rohit Yelukati Mahendra</strong><span>Applied AI Engineer</span></div>
        <p>Questions and reading preferences stay in your tab.</p>
        <a href="https://github.com/ymrohit/ymrohit.github.io" target="_blank" rel="noreferrer">
          Source <ArrowUpRightIcon size={13} />
        </a>
      </footer>
    </div>
  );
}
