import { useState } from "react";
import { ArrowUpRightIcon } from "@primer/octicons-react";
import { byId } from "./data";
import readings from "./readings.json";
import { recommend } from "./learning";

export const topics = {
  "profile-reasoner": ["local AI", "evaluation"], "crucible-studio": ["evaluation", "code generation"],
  "ouroboros-kernelsmith": ["GPU kernels", "code generation"], halo: ["efficiency", "training"],
  neurips: ["reproduction", "evaluation"], openscenesense: ["vision", "evaluation"],
  "openscenesense-ollama": ["vision", "local AI"],
};
const themes = {
  Articles: topics["ouroboros-kernelsmith"], NeurIPS: topics.neurips,
  Halo: topics.halo, ICML: ["reproduction", "training"],
};
const extraTags = {
  "ft-gemma": ["vision", "evaluation"], "opt-inkling": ["efficiency", "GPU kernels"],
  "opt-nemotron": ["GPU kernels", "training"], "opt-gpt-oss": ["training", "local AI"],
  "tokenizers": ["efficiency"], "ouroboros-kernel-mint": ["code generation", "evaluation", "local AI"],
};
const library = [...readings, ...byId("neurips").relatedLinks.map(({label,url}) => ({
  title: label + " · ML Intern hackathon report", group: "NeurIPS", url,
}))].map(row => ({ ...row, tags: extraTags[row.url.split("/").pop().replace(".html","")] || themes[row.group] }));
const groups = ["All", "Articles", "Halo", "NeurIPS", "ICML"];
const featured = [
  ...library.filter(row => row.group === "Articles"),
  library.find(row => row.url.endsWith("/opt-inkling.html")),
  library.find(row => row.url.endsWith("-razer")),
  library.find(row => row.group === "ICML"),
].filter(Boolean);
const catalog = [...featured, ...library.filter(row => !featured.includes(row))];

function NextRead({ reader, signal }) {
  const next = recommend(reader, catalog);
  const ranked = Object.entries(reader.weights).sort((a,b) => b[1] - a[1]);
  return <aside className="next-read" aria-label="Reading suggestion">
    <div>
      <small className="eyebrow">{reader.updates ? "Suggested for this visit" : "Start reading"} · {next.group}</small>
      <a className="next-title" href={next.url} onClick={() => signal(next)} target="_blank" rel="noreferrer">{next.title} <ArrowUpRightIcon size={16}/></a>
    </div>
    <div className="adapt">
      {reader.enabled && <button className="subtle" onClick={() => signal({...next, type:"dismiss"})}>Suggest another</button>}
      <details>
        <summary>Adaptive reading {reader.enabled ? "on" : "off"}</summary>
        <div>
          <p>A tiny model learns from topic buttons, project opens, benchmark selections, reading filters and article choices. Skipping a suggestion lowers its topics’ weights. Only suggested reading changes.</p>
          <p>All weights disappear on reload. Questions and job descriptions stay separate.</p>
          {ranked.length > 0 && <><strong>Topic weights after {reader.updates} {reader.updates === 1 ? "action" : "actions"}</strong>
            <ul>{ranked.map(([name,value]) => <li key={name}>{name} <code>{value.toFixed(2)}</code></li>)}</ul>
            <p>This article covers {next.tags.join(" and ")}. The model ranks unread articles by their combined topic weights, adjusted for the number of topics.</p></>}
          <div className="controls">
            <button className="solid" onClick={() => signal({type:"toggle"})}>Turn {reader.enabled ? "off" : "on"}</button>
            <button className="subtle" onClick={() => signal({type:"reset"})}>Reset suggestions</button>
          </div>
        </div>
      </details>
    </div>
  </aside>;
}

const interests = [...new Set(catalog.flatMap(row => row.tags))];

export function LiveLearning({reader, signal}) {
  return <section className="chapter learner" id="learning">
    <div className="lab">
      <div className="section-intro">
        <p className="eyebrow">Live · Online learning</p>
        <h2>Teach this page.</h2>
        <p>Choose topics or skip a suggestion. Watch a small model update the suggested article as you explore my work. Each bar shows a topic’s learned weight, starting at zero.</p>
        <p>It learns only during this visit. My answers, your questions and job descriptions stay separate.</p>
        <div className="controls">
          <button className="solid" onClick={() => signal({type:"toggle"})}>{reader.enabled ? "Turn learning off" : "Enable learning"}</button>
          <button className="subtle" onClick={() => signal({type:"reset"})}>Reset weights</button>
        </div>
      </div>
      <div className="weights">
        <small>{reader.enabled ? reader.updates + (reader.updates === 1 ? " local update" : " local updates") : "Learning off · weights cleared"}</small>
        {interests.map(tag => {
          const weight = reader.weights[tag] || 0;
          return <button key={tag} onClick={() => signal({tags:[tag]})} disabled={!reader.enabled} aria-label={"More about "+tag}>
            <span>+ {tag}</span>
            <span className="track"><i style={{width:Math.min(50,Math.abs(weight)*25)+"%", [weight<0 ? "right" : "left"]:"50%"}}/></span>
            <code>{weight.toFixed(2)}</code>
          </button>;
        })}
        <small>Scale −2 to +2 · Logistic regression</small>
      </div>
    </div>
    <NextRead reader={reader} signal={signal}/>
  </section>;
}

export function Library({ reader, signal }) {
  const [group, setGroup] = useState("All");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(6);
  const items = catalog.filter(row => (group === "All" || row.group === group) &&
    (row.title + " " + row.tags.join(" ") + " " + row.group).toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="chapter" id="writing">
    <div className="section-intro">
      <p className="eyebrow">Writing on Hugging Face</p><h2>Research notes.</h2>
      <p>Two articles, nine Halo write-ups, fifteen ICML reproduction logbooks and six NeurIPS studies. I submitted five of the six to the ML Intern hackathon.</p>
    </div>
    <NextRead reader={reader} signal={signal}/>
    <div className="filters">
      <div className="switches">{groups.map(g => <button key={g} aria-pressed={group === g}
        onClick={() => { setGroup(g); setLimit(6); signal({tags:themes[g]}); }}>{g}</button>)}</div>
      <input aria-label="Search writing" type="search" value={query} placeholder="Search by topic or title"
        onChange={e => {setQuery(e.target.value);setLimit(6);}}/>
    </div>
    <div className="catalog">{items.slice(0,limit).map(row => <a key={row.url} href={row.url} target="_blank" rel="noreferrer" onClick={() => signal(row)}>
      <small>{row.group}</small><span>{row.title}</span><ArrowUpRightIcon size={16}/>
    </a>)}</div>
    {items.length === 0 && <p>No titles found. Try another topic or select All.</p>}
    {items.length > limit && <button className="subtle more" onClick={() => setLimit(items.length)}>Show all {items.length} results ↓</button>}
  </section>;
}
