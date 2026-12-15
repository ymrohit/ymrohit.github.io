import { useState } from "react";
import { StabilityPlot, sameSample } from "./Operators";
import { profile } from "./data";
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
    <small>{unit}</small>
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
  return <a href={source.url} target={source.url.startsWith("https:")?"_blank":undefined}
    rel="noreferrer" {...props}>{children}<ArrowUpRightIcon size={14}/></a>;
}

function Illustration({source,visit}) {
  if (!source.examples?.length) return <Diagram visual={source.visual}/>;
  return <div className="applied-tools">
    <small>Related work</small>
    {source.examples.map(example=><Link key={example.key} source={example} onClick={()=>visit(example.key)}>
      <span>{example.terms.join(" · ")}</span>
      <strong>{example.title.replace(" · CV","")}</strong>
    </Link>)}
  </div>;
}

export function EvidenceSummary({sources,focus,onFocus,preview,role,title,visit}) {
  const selected = sources.find(s=>s.id===focus);
  const extra = selected?.excerpt && selected.text.slice(selected.excerpt.length).trim();
  const count = new Set(sources.map(s=>s.url)).size;
  return <article className={"proof summary-plot swap"+(role?" role-summary":"")} data-count={sources.length}>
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
      <div className="diagram"><Illustration source={source} visit={visit}/></div>
    </figure>)}
    {sources.length>1 && extra && <div className="continuation swap" key={selected.id}>
      <small>{selected.title.replace(" · CV","")}</small>
      <p>{extra}</p>
    </div>}
    {role && <div className="position-line"><strong>{role.title}</strong><small>{role.dates}</small>
      <a href={"#"+role.id}>View role and responsibilities →</a>
    </div>}
  </article>;
}

function Statement({source,grouped}) {
  const [full,setFull]=useState(false);
  // For an overview, make the rest of a long passage available in place.
  // Keep qualifications on trade-offs, scope and caveats with the claim.
  const text=source.sentence;
  const compact=grouped && source.excerpt && text.startsWith(source.excerpt) && source.excerpt.length<text.length;
  return <p>{compact && !full ? source.excerpt : text}
    {compact && <button type="button" className="read-more" onClick={()=>setFull(v=>!v)}
      aria-label={(full?"Less":"More")+" about "+source.title} aria-expanded={full}>{full?"Less":"More"}</button>}
  </p>;
}

export function Answer({result,onClear,focus,onFocus,inline,visit}) {
  const grouped = result.sources?.length > 1;
  return <div className="profile-answer" aria-live="polite">
    {result.sources?.length ? result.sources.map((source,i)=>(
      <section key={source.id} data-visual={source.visual?.kind} className={"claim"+(focus===source.id?" in-focus":"")} style={{"--order":i}}
        onMouseEnter={()=>onFocus(source.id)} onMouseLeave={()=>onFocus(null)}
        onFocus={()=>onFocus(source.id)} onBlur={()=>onFocus(null)}>
        {grouped && <h2><span className="ordinal">{ordinal(i)}</span>{source.facet || source.title}</h2>}
        <Statement source={source} grouped={grouped}/>
        {inline && source.visual && (source.visual.kind!=="terms" || source.examples?.length) && <div className="inline-diagram"><Illustration source={source} visit={visit}/></div>}
        <div className="answer-sources">
          {source.url.startsWith("mailto:") ?
            <><Link source={source}>Email Rohit</Link>
              <a href={profile.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <ArrowUpRightIcon size={14}/></a></>
            : <Link source={source}>{source.title}</Link>}
          {!grouped && source.mode==="generated" && source.sentence!==source.text &&
            <details><summary>Original record</summary><p>{source.text}</p></details>}
        </div>
      </section>
    )) : <p>{result.answer}</p>}
    <div className="answer-footer">
      <small>{result.sources?.length ? "Based on my public work and CV" : "Only public records are available"}</small>
      <button type="button" onClick={onClear}>Clear context</button>
    </div>
  </div>;
}
