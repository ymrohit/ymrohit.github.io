import { useState } from "react";
import { StabilityPlot, sameSample } from "./Operators";
import { CvLink } from "./Identity";
import { profile } from "./data";
import { chapterFor } from "./articles";
import { halo } from "./research";
import { inkling } from "./measurements.json";
import { ArrowUpRightIcon, ArrowRightIcon } from "@primer/octicons-react";

// Values are copied from the source. This renderer knows about quantities and
// units, never what subject a question is about or which sources to pick.
const numerals = ["zero","one","two","three","four","five","six","seven","eight","nine","ten"];
const numeric = value => {
  const index = numerals.indexOf(value.toLowerCase());
  return index >= 0 ? index : parseFloat(value.replaceAll(",",""));
};
const display = value => numerals.includes(value.toLowerCase()) ? numeric(value) : value;
const ordinal = i => String(i + 1).padStart(2, "0");

function Tally({ total, filled = total }) {
  if (!Number.isInteger(total) || total > 120 || total < 1 || filled < 0 || filled > total) return null;
  return <div className="tally" aria-hidden="true" style={{"--marks": Math.min(total, 36, Math.ceil(total / Math.ceil(total / 36)))}}>
    {Array.from({length:total},(_,i)=><i key={i} className={i<filled?"on":""} style={{"--i":i}}/>)}
  </div>;
}

export function Comparison({labels,values,unit,scale=0}) {
  const rows = values.map((value,i)=>{
    const range = value.split("–").map(numeric);
    return {label:labels[i],value, min:range[0],max:range.at(-1)};
  });
  const percent = values.every(value=>value.endsWith("%"));
  const top = Math.max(...rows.map(r=>r.max),scale,percent ? 100 : 0.01);
  if (!Number.isFinite(top)) return null;
  return <div className="comparison-plot">
    {unit && <small>{unit}</small>}
    {rows.map(({label,value,min,max},i)=><div className="graph-line" key={label}>
      <span>{label}</span>
      <div aria-hidden="true"><i style={{"--length":max/top,"--start":(max ? min/max*100 : 0)+"%","--i":i}}/></div>
      <b>{display(value)}</b>
    </div>)}
  </div>;
}

export function Diagram({visual}) {
  if (!visual) return null;
  const {kind,labels,values:v,title} = visual;
  const label=labels[0];
  const first=numeric(v[0]);
  switch (kind) {
    case "compare":
      return <Comparison labels={["Before","After"]} values={v} unit={label}/>;
    case "series":
      return <Comparison labels={labels} values={v} unit={title}/>;
    case "sequence":
      return <div className="steps">{labels.map((text,i)=><span key={text}>{i>0 && <ArrowRightIcon size={15}/>}{text}</span>)}</div>;
    case "timeline":
      return <ol className="chronicle">{v.map((date,i)=><li key={date}><b>{date}</b> {labels[i]}</li>)}</ol>;
    case "terms":
      return <><small>{label}</small><div className="tool-list">{v.map(t=><span key={t}>{t}</span>)}</div></>;
    case "honour":
      return <div className="honour-results">{v.map((value,i)=><div key={labels[i]}><b>{i===0 && value==="first"?"#1":value}</b>
        <small>{labels[i]}</small></div>)}</div>;
    case "stability":
    case "ratio":
      return <><div className="evidence-stat"><b>{display(v[0])}<em>/{display(v[1])}</em></b><span>{label}</span></div>
        {sameSample(visual) ? <StabilityPlot/> : <Tally filled={first} total={numeric(v[1])}/>}</>;
    case "count":
      return <><div className="evidence-stat"><b>{display(v[0])}</b><span>{label}</span></div><Tally total={first}/></>;
    case "fraction":
    case "range":
      return <><div className="evidence-stat"><b>{v.join("–")}</b><span>{label}</span></div>
        <div className="extent" aria-hidden="true"><i style={{"--length":numeric(v.at(-1))/100, "--start":(v.length===2?first/numeric(v[1])*100:100)+"%"}}/></div></>;
    default:
      return <div className="evidence-name"><b>{kind==="duration"?"Under ":""}{v[0]}</b><small>{label}</small></div>;
  }
}

function Link({source,children, ...props}) {
  return <a data-reading="source" href={source.url} target={source.url.startsWith("https:")?"_blank":undefined}
    rel="noreferrer" {...props}>{children}<ArrowUpRightIcon size={14}/></a>;
}

// Compare like units on a shared zero-based scale. Separate workloads
// retain their own update counts and source links.
const peaks={
  memory:{values:inkling.memory,unit:"Peak GiB · 200 updates"},
  short:{values:inkling.short,unit:"Peak GiB · 16 updates"},
  teacher:{values:halo[1].slice(2,4),unit:"Peak GiB · 16 updates"},
};
function commonScale(sources) {
  if (sources.length<2) return null;
  const rows=sources.map(s=>peaks[s.visual?.figure]);
  if (rows.every(Boolean))
    return {rows,scale:Math.max(...rows.flatMap(r=>r.values))};
  if (sources.every(s=>s.visual?.kind==="compare" && s.visual.labels[0]===sources[0].visual.labels[0])) {
    const rows=sources.map(s=>({values:s.visual.values,unit:s.visual.labels[0]}));
    return {rows,scale:Math.max(...rows.flatMap(r=>r.values.map(x=>numeric(x.split("–").at(-1)))))};
  }
  return null;
}
function Illustration({source,visit,shared,index}) {
  if (shared) {
    const {unit,values}=shared.rows[index];
    return <Comparison labels={["Stock","Tuned"]} values={values.map(v=>typeof v==="number"?v.toFixed(2):v)} unit={unit} scale={shared.scale}/>;
  }
  if (!source.examples?.length) return <Diagram visual={source.visual}/>;
  return <div className="applied-tools">
    <small>Related work</small>
    {source.examples.map(example=><Link key={example.key} source={example} onClick={()=>visit(example.key)}>
      <span>{example.terms.join(" · ")}</span>
      <strong>{example.title.replace(" · CV","")}</strong>
    </Link>)}
  </div>;
}

export function EvidenceSummary({sources,focus,onFocus,preview,role,title,visit,view}) {
  const shared=commonScale(sources);
  const selected = sources.find(s=>s.id===focus);
  const extra = selected?.excerpt && selected.text.slice(selected.excerpt.length).trim();
  const count = new Set(sources.map(s=>s.url)).size;
  return <article className={"proof summary-plot swap"+(role?" role-summary":"")} data-view={view?.mode} data-count={sources.length}>
    <div className="proof-heading"><strong>{title || (preview?"Related evidence":sources.length>1?"At a glance":"Supporting evidence")}</strong>
      <small>{count>1 && count===sources.length ? count+" sources" : role?.company || (sources.length>1 ? sources.length+" examples" : sources[0].url.startsWith("#")?"CV":"Public record")}</small>
    </div>
    {sources.map((source,i)=><figure className={focus===source.id?"in-focus":""} key={source.id}
      onMouseEnter={()=>onFocus(source.id)} onMouseLeave={()=>onFocus(null)}
      onFocus={()=>onFocus(source.id)} onBlur={()=>onFocus(null)} style={{"--order":i}}>
      <figcaption>{role ? <strong>{source.title.replace(" · CV","")}</strong> : <Link source={source}>
        {sources.length>1 && <span className="ordinal">{ordinal(i)}</span>}
        <strong>{source.title.replace(" · CV","")}</strong>
      </Link>}</figcaption>
      <div className="diagram"><Illustration source={source} visit={visit} shared={shared} index={i}/></div>
    </figure>)}
    {shared && <small className="scale-note">Same scale across separate experiments. Each bar starts at zero.</small>}
    {sources.length>1 && extra && <div className="continuation swap" key={selected.id}>
      <small>{selected.title.replace(" · CV","")}</small>
      <p>{extra}</p>
    </div>}
    {role && <div className="position-line"><strong>{role.title}</strong><small>{role.dates}</small>
      <a href={"#"+role.id}>View role and responsibilities →</a>
    </div>}
  </article>;
}

function Statement({source,grouped,mode}) {
  const [full,setFull]=useState(mode==="method");
  // For an overview, make the rest of a long passage available in place.
  // Keep qualifications on trade-offs, scope and caveats with the claim.
  const text=source.sentence;
  const compact=(grouped || mode==="brief") && source.excerpt && text.startsWith(source.excerpt) && source.excerpt.length<text.length;
  return <p>{compact && !full ? source.excerpt : text}
    {compact && <button type="button" className="read-more" data-reading="method" onClick={()=>setFull(v=>!v)}
      aria-label={(full?"Less":"More")+" about "+source.title} aria-expanded={full}>{full?"Less":"More"}</button>}
  </p>;
}

// A simpler reading keeps the same reference. Use only the parts of its
// visual that can be read directly, without the benchmark controls or code.
export function PlainEvidence({source}) {
  const {visual,plain}=source;
  const count=Number(visual?.values?.[1]);
  const model=Number(visual?.values?.[0]);
  const section=source.mode==="why" ? "example" : "why";
  return <article className="proof plain-proof swap">
    <div className="proof-heading"><strong>{source.title.replace(" · CV","")}</strong></div>
    {sameSample(visual) ? <figure className="simple-count">
      <div><b>{model}</b> of the {count} faster programs came from the AI.</div>
      <Tally total={count} filled={model}/>
      <figcaption>The other {count-model} were starting examples.</figcaption>
    </figure> : ["count","honour","ratio","compare","timeline","fraction"].includes(visual?.kind) &&
      <div className="diagram"><Diagram visual={visual}/></div>}
    <h3>{section==="why" ? "Why it matters" : "An example"}</h3>
    <p>{plain[section]}</p>
    <div className="links"><Link source={source}>{source.url.startsWith("#") ? "View CV entry" : "Check the source"}</Link></div>
  </article>;
}

function NextStep({result,onEdit,onPrevious,onResults,canRevisit,priorTitle,onResolve}) {
  const {action,suggestion}=result;
  if (result.clarify?.length>1) return <div className="next-step choose-source" role="group" aria-label="Choose an earlier result">
    <p>{result.answer}</p>
    {result.clarify.map((record,i)=><button type="button" key={record.id} onClick={()=>onResolve(record.id)}>
      <span className="mark">{ordinal(i)}</span><span>{record.title}</span><ArrowRightIcon size={18}/>
    </button>)}
  </div>;
  const guide={
    start:onResults ? "Start with three results from my day job, open-source work and AI research." : "Start with my work or open my CV.",
    cv:"My CV covers four roles, engineering projects, research, open-source contributions and both degrees.",
    experience:"My work history is below, with each job title, dates and what I delivered.",
    back:onPrevious ? "You can return to your last answer." : "There’s no earlier answer in this visit.",
    reset:"Use Clear context to remove recent questions and answers from this tab."
  };
  return <div className="next-step">
    <p>{priorTitle ? <>I couldn’t verify that detail in <strong>{priorTitle}</strong>. Try another question or name a different project.</> :
      canRevisit ? "I couldn’t match that follow-up confidently. Try including the project or role by name." : guide[action] || result.answer}</p>
    {suggestion && !guide[action] && <button className="try-spelling" onClick={()=>onEdit(suggestion)}>
      Edit this wording <span>{suggestion}</span></button>}
    {!canRevisit && <div className="links">
      {onPrevious && action==="back" && <button onClick={onPrevious}>Previous answer</button>}
      {action==="experience" && <a href="#experience">View my work history <ArrowRightIcon size={15}/></a>}
      {!onResults && action==="start" && <a href="#work">Selected work <ArrowRightIcon size={15}/></a>}
      {onResults && action!=="cv" && action!=="experience" && action!=="reset" &&
        <button type="button" onClick={onResults}>See three results <ArrowRightIcon size={15}/></button>}
      {action!=="reset" && <CvLink/>}
      {action==="cv" && <a href="/cv/">Read the HTML version <ArrowRightIcon size={15}/></a>}
      {!guide[action] && <a href={"mailto:"+profile.email}>Ask Rohit <ArrowUpRightIcon size={14}/></a>}
    </div>}
  </div>;
}

const labels={plain:"In plain English",why:"Why it matters",example:"An example"};
export function Answer({result,onClear,focus,onFocus,inline,visit,view,figure,onOpen,onEdit,onDepth,onResults,onPrevious,canRevisit,priorTitle,onResolve}) {
  const [shown,show]=useState({});
  const grouped = result.sources?.length > 1;
  const shared=inline && commonScale(result.sources || []);
  return <div className="profile-answer" data-view={view.mode} aria-live="polite">
    {result.action==="start" && result.sources?.length>0 &&
      <p className="tour-intro">Start with these three results. Open one to see the evidence, or ask a follow-up.</p>}
    {result.sources?.length ? result.sources.map((source,i)=>{
      const chapter=chapterFor(source.visual?.figure);
      const reading=labels[source.mode];
      const simple=source.mode==="plain";
      const plot=inline && !reading && source.visual && (figure || source.visual.kind!=="terms" || !!source.examples?.length) &&
        <div className="inline-diagram" aria-live="off">{figure || <Illustration source={source} visit={visit} shared={shared} index={i}/>}</div>;
      const fold=!!plot && grouped && !shared && view.mode!=="chart";
      const expanded=!!shown[source.id];
      return <section key={result.id+"-"+source.id} data-passage="prose" data-visual={source.visual?.kind} className={"claim"+(focus===source.id?" in-focus":"")} style={{"--order":i}}
        onMouseEnter={()=>onFocus(source.id)} onMouseLeave={()=>onFocus(null)}
        onFocus={()=>onFocus(source.id)} onBlur={()=>onFocus(null)}>
        {grouped ? <h2><button className="open-result" onClick={()=>onOpen(source)}>
          <span className="ordinal">{ordinal(i)}</span>{source.facet || source.title}<ArrowRightIcon size={16}/>
        </button></h2> : result.resolved ?
          <h2 className="source-topic">{source.title.replace(/ · CV$/,"")}</h2> :
          <h2 className="sr-only">{source.facet || source.title}</h2>}
        {reading && <small className="simpler-label">{reading}</small>}
        {(result.action==="proof" || result.inherited==="proof") && <small className="simpler-label">
          {source.url.startsWith("#") ? "From my CV · self-reported" : "From the published source"}</small>}
        <Statement key={view.mode} mode={view.mode} source={source} grouped={grouped}/>
        {!grouped && source.plain && <details className="simpler" onToggle={event=>{
          if (event.target.open) onDepth([source.id],simple ? "method" : "plain");
        }}>
          <summary>{simple ? "See the original wording" : "In plain English"}</summary>
          <p>{simple ? source.text : source.plain.text}</p>
        </details>}
        {!grouped && source.plain && ["why","example"].includes(result.inherited) &&
          <div className="companion"><b>{labels[result.inherited]}</b><p>{source.plain[result.inherited]}</p></div>}
        {!fold && plot}
        {!reading && !result.inherited && source.companion && <div className="companion" data-passage="method">
          <b>{source.companion.facet || source.companion.title}</b>
          {view.mode==="chart" && <div className="diagram"><Diagram visual={source.companion.visual}/></div>}
          <p>{source.companion.text}</p>
        </div>}
        <div className="answer-links">
          <div className="answer-sources">
          {source.url.startsWith("mailto:") ?
            <><Link source={source}>Email Rohit</Link>
              <a href={profile.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <ArrowUpRightIcon size={14}/></a></>
            : <Link source={source} onClick={()=>onDepth([source.id],"proof")}>{source.title}</Link>}
          {!grouped && source.mode==="generated" && source.sentence!==source.text &&
            <details><summary data-reading="source">Original record</summary><p>{source.text}</p></details>}
          </div>
          {fold && <button type="button" className="show-figure" data-reading="chart"
            aria-expanded={expanded} aria-controls={"figure-"+i}
            onClick={()=>show(old=>({...old,[source.id]:!expanded}))}>
            {expanded?"Hide figure":"View figure"} <span aria-hidden="true">{expanded?"−":"+"}</span>
            <span className="sr-only"> for {source.facet || source.title}</span>
          </button>}
          {chapter && <span className="read-chapter"><a data-reading="method" href={"#"+chapter.path}
            aria-label={"Explore the study. "+chapter.title}>{grouped ? "See study" : "Explore the study"} ↓</a></span>}
        </div>
        {fold && <div id={"figure-"+i} hidden={!expanded}>{plot}</div>}
      </section>;
    }) : <NextStep result={result} priorTitle={priorTitle} onResolve={onResolve} canRevisit={canRevisit} onEdit={onEdit} onPrevious={onPrevious} onResults={onResults}/>}
    <div className="answer-footer">
      {result.clarify?.length ? <button type="button" onClick={()=>onEdit(result.question)}>Edit question</button> :
      canRevisit ? <>
        <button type="button" onClick={()=>onEdit(result.question)}>Edit question</button>
        <a href={"mailto:"+profile.email}>Ask Rohit <ArrowUpRightIcon size={14}/></a>
      </> : result.sources?.length || result.action==="experience" ? <small>Based on my public work and CV</small> :
        <a href="#experience">View career history ↓</a>}
      <button type="button" onClick={onClear}>Clear context</button>
    </div>
  </div>;
}
