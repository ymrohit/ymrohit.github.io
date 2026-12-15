import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  MailIcon,
  MarkGithubIcon,
  PaperAirplaneIcon,
  PlusIcon,
  XIcon,
} from "@primer/octicons-react";

import { byId, evidence, profile, selectedWork, suggestedPrompts } from "./data";

const achievementBadges = [
  { src: "./assets/achievement-pair.png", label: "GitHub Pair Extraordinaire" },
  { src: "./assets/achievement-quickdraw.png", label: "GitHub Quickdraw" },
  { src: "./assets/achievement-starstruck.png", label: "GitHub Starstruck" },
  { src: "./assets/achievement-yolo.png", label: "GitHub YOLO" },
];

function InlineReceipt({ item, onClose }) {
  return (
    <div className="inline-receipt" aria-live="polite">
      <div className="receipt-heading"><strong>{item.title}</strong>
      <button className="receipt-close" type="button" onClick={onClose} aria-label={`Close ${item.title}`}>
        <XIcon size={18} />
      </button>
      </div>
      <p>{item.detail}</p>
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
      { threshold: 0.12 },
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
    const worker = new Worker(new URL("./profile-worker.js?v=3", window.location.href), { type: "module" });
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
        if (message.id) setActivity({ stage: message.stage, text: message.text });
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

  function askProfile(text, priorIds) {
    return new Promise((resolve, reject) => {
      const id = ++requestIdRef.current;
      pendingRef.current.set(id, { resolve, reject });
      workerRef.current.postMessage({ type: "ask", id, question: text, priorIds });
    });
  }

  async function submitPrompt() {
    const prompt = query.trim();
    if (!prompt) return;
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
      const decision = await askProfile(prompt, priorIds);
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
        <nav aria-label="Primary navigation">
          <a href="#proof">Proof</a>
          <a href="#reasoner">Ask</a>
          <a href="#work">Work</a>
          <a href="#experience">Experience</a>
        </nav>
        <a className="header-link" href={profile.githubUrl} target="_blank" rel="noreferrer">
          <MarkGithubIcon size={18} /> GitHub <ArrowUpRightIcon size={13} />
        </a>
      </header>

      <main id="content">
        <section className="hero" data-reveal>
          <div className="hero-copy">
            <p className="eyebrow">Applied AI, built in public</p>
            <h1>I build AI systems <span>that earn trust.</span></h1>
            <p className="hero-intro">{profile.summary}</p>
            <div className="hero-actions">
              <a className="primary-link" href="#reasoner">
                Ask the profile <ArrowDownIcon size={16} />
              </a>
              <a href="#proof">See the proof <ArrowRightIcon size={15} /></a>
            </div>
          </div>

          <aside className="identity-note" aria-label="About Rohit">
            <div className="portrait-stage">
              <span className="portrait-orbit" aria-hidden="true" />
              <img className="portrait" src="./assets/rohit-avatar.png" alt="Rohit Yelukati Mahendra" />
              <div className="badge-orbit" aria-label="GitHub achievements">
                {achievementBadges.map((badge) => (
                  <img
                    key={badge.label}
                    src={badge.src}
                    alt={badge.label}
                  />
                ))}
              </div>
              <a className="hero-proof" href={evidence[0].sourceUrl} target="_blank" rel="noreferrer">
                <strong>#1</strong>
                <span>PyTorch Docathon<br />worldwide</span>
                <ArrowUpRightIcon size={14} />
              </a>
            </div>
            <div className="identity-copy">
              <div>
                <strong>Rohit Yelukati Mahendra</strong>
                <span>United Kingdom</span>
              </div>
              <p>Over five years in production software, from shop-floor automation to AI agents used daily.</p>
              <div className="identity-links">
                <a href={`mailto:${profile.email}`}>Email</a>
                <a href={profile.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn</a>
                <a href={profile.huggingFaceUrl} target="_blank" rel="noreferrer">Hugging Face</a>
                <a href={profile.coffeeUrl} target="_blank" rel="noreferrer">Coffee</a>
              </div>
            </div>
          </aside>
        </section>

        <section className="achievement-band" id="proof" data-reveal>
          <a className="achievement-main" href={evidence[0].sourceUrl} target="_blank" rel="noreferrer">
            <div className="achievement-rank">
              <span>#1</span>
              <small>worldwide</small>
            </div>
            <div className="achievement-copy">
              <small>Official global leaderboard</small>
              <h2>PyTorch Docathon 2026</h2>
              <p>Documentation work that landed upstream across PyTorch, ExecuTorch, and Tutorials.</p>
            </div>
            <dl>
              <div><dt>47</dt><dd>points</dd></div>
              <div><dt>19</dt><dd>merged PRs</dd></div>
            </dl>
            <ArrowUpRightIcon className="achievement-arrow" size={20} />
          </a>
          <div className="proof-facts" aria-label="Public profile facts">
            <div><strong>5+</strong><span>years at Xeal Pharma</span></div>
            <a className="proof-fact-link" href={byId("halo").sourceUrl} target="_blank" rel="noreferrer"><strong>8</strong><span>Halo competition entries</span><ArrowUpRightIcon size={14} /></a>
            <a
              className="proof-fact-link"
              href={profile.huggingFaceCollectionsUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Explore Rohit's 15 ICML reproduction logbooks on Hugging Face"
            >
              <strong>15</strong>
              <span>ICML reproduction logbooks</span>
              <ArrowUpRightIcon size={14} />
            </a>
            <a className="proof-fact-link" href={byId("neurips").sourceUrl} target="_blank" rel="noreferrer"><strong>5</strong><span>NeurIPS hackathon entries</span><ArrowUpRightIcon size={14} /></a>
          </div>
        </section>

        <section className="reasoner-section" id="reasoner" data-reveal>
          <div className="section-intro">
            <h2>Ask the work.<span>Get the receipts.</span></h2>
            <p>Ask about my work or compare two projects. This experimental model can miss context. Check the source under each claim.</p>
          </div>

          <div className="local-router">
            <div className="router-meta">
              <div>
                <span className={`router-state ${routerState}`}><i /> {routerStatus}</span>
                <p className="runtime-disclosure">
                  <strong>Profile Reasoner v3</strong>
                  <span>runs entirely in this tab</span>
                  <a href="https://github.com/ymrohit/ymrohit.github.io#profile-reasoner-v3" target="_blank" rel="noreferrer">How it works <ArrowUpRightIcon size={11} /></a>
                </p>
              </div>
              {routerState !== "ready" && (
                <button type="button" onClick={activateRouter} disabled={routerState === "loading"}>
                  {routerState === "loading" ? "loading" : "load local AI"}
                </button>
              )}
            </div>

            <div className="prompt-starters" aria-label="Suggested questions">
              {suggestedPrompts.map((prompt) => (
                <button key={prompt} type="button" disabled={commandBusy} onClick={() => choosePrompt(prompt)}>{prompt}</button>
              ))}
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
                  placeholder={priorIds.length ? "Ask a follow-up…" : "What has Rohit built?"} maxLength={400}
                  autoComplete="off"
                />
                <button type="submit" aria-label="Ask the local profile" disabled={commandBusy || routerState !== "ready" || !query.trim()}>
                  <PaperAirplaneIcon size={21} />
                </button>
              </div>
            </form>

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
        </section>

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
                onOpen={(id) => setActiveId((current) => current === id ? null : id)}
              />
            ))}
          </div>
        </section>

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
          <blockquote>Models can propose.<span>Systems must decide.</span></blockquote>
          <div>
            <p>That principle connects the verifiers, local inference, typed contracts, and open-source work across this portfolio.</p>
            <a className="contact-link" href={`mailto:${profile.email}`}>
              <MailIcon size={18} /> Email Rohit <ArrowRightIcon size={16} />
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div><strong>Rohit Yelukati Mahendra</strong><span>Applied AI Engineer</span></div>
        <p>Private by construction. No analytics, cookies, or prompt transmission.</p>
        <a href="https://github.com/ymrohit/ymrohit.github.io" target="_blank" rel="noreferrer">
          Source <ArrowUpRightIcon size={13} />
        </a>
      </footer>
    </div>
  );
}
