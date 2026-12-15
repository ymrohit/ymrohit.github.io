import { useState } from "react";
import { ArrowUpRightIcon } from "@primer/octicons-react";

const examples = [
  { record: "inkling", title: "Halo · peak GPU memory saved (%)", original: "57.74", value: "83.21",
    question: "How much memory did the long Inkling run save?" },
  { record: "kernel", title: "KernelSmith · kernels faster than the compiler", original: "69", value: "143",
    question: "How many fast kernels did he produce?" },
  { record: "docathon", title: "PyTorch Docathon · points", original: "47", value: "83",
    question: "How many points did he score at PyTorch Docathon?" },
];

export function Trace({result}) {
  if (!result.trace?.length) return null;
  return <details className="trace">
    <summary>Inspect this answer</summary>
    <p>Three planners each run four passes over {result.corpusSize} records. Here’s the top record by average relevance score on each pass. Scores are raw model outputs. A separate decoder can select up to three records or stop.</p>
    {result.trace.map(({title,logit},i) => <div key={i}><code>0{i+1}</code><span>{title}</span><code>{logit.toFixed(2)}</code></div>)}
    <p>{result.sources.length ? result.sources.map(s => s.title + " (" + (s.mode === "source" ? "quoted" : "composed") + ")").join(" · ") : "The decoder stopped without selecting a record."}</p>
    <a href="/work/profile-reasoner/">Read the model study →</a>
  </details>;
}

function Challenge({ run, disabled, outcome }) {
  const [index, setIndex] = useState(0);
  const example = examples[index];
  const [value, setValue] = useState(example.value);
  const [remove, setRemove] = useState(false);
  const reset = (i) => { setIndex(i); setValue(examples[i].value); setRemove(false); run(null); };
  return <form className="experiment" onSubmit={event => {
    event.preventDefault();
    run({type:"challenge", ...example, replacement: remove ? null : value});
  }}>
    <p>Change a single number or remove the record. The model answers the same question twice, first with published evidence and then with your temporary copy.</p>
    <div className="form-grid">
      <label>Record<select value={index} onChange={e => reset(Number(e.target.value))}>
        {examples.map((row,i) => <option key={row.record} value={i}>{row.title}</option>)}
      </select></label>
      <label>Replace {example.original} with<input aria-label="Test value" value={value} inputMode={index ? "numeric":"decimal"} disabled={remove}
        pattern={index ? "[0-9]{1,5}" : "([0-9]{1,2}([.][0-9]{1,2})?|100)"} required maxLength={5}
        title={index ? "Enter up to five digits" : "Enter a percentage from 0 to 100 with up to two decimal places"}
        onChange={e => {setValue(e.target.value); run(null);}}/></label>
    </div>
    <label className="check"><input type="checkbox" checked={remove} onChange={e => { setRemove(e.target.checked); run(null); }}/>Remove this record instead</label>
    <p className="question">“{example.question}”</p>
    <div className="controls"><button className="solid" disabled={disabled || (!remove && value === example.original)}>Run both answers</button>
      <button type="button" className="subtle" onClick={() => reset(index)}>Reset experiment</button></div>
    {outcome && <div className="comparison" aria-live="polite">
      <div><small>Published evidence</small><p>{outcome.before}</p></div>
      <div><small>Simulation · {remove ? "record removed" : "edited copy"}</small><p>{outcome.after}</p>
        <small>{outcome.passes} passes · {outcome.records} records · {outcome.used ? "edited record selected" : "test record absent from answer"}</small></div>
    </div>}
  </form>;
}

// Lexical audit only. It never influences neural source selection.
const terms = text => [...new Set(text.toLowerCase().match(/[a-z0-9+#]{2,}/g) || [])];
const common = new Set("an as at be by do he if in is it of on or to we and the with for has are from have our his that was use using you who experience required must skills knowledge certification certified".split(" "));
function Requirement({row}) {
  const words = terms(row.question).filter(t => !common.has(t));
  const entries = row.sources.map(s => {
    const found = new Set(terms(s.text));
    return { ...s, shared: words.filter(t => found.has(t)), missing: words.filter(t => !found.has(t)) };
  });
  const overlap = entries.some(s => s.shared.length);
  return <article><strong>{row.question}</strong>
    <p>{row.tooLong ? "Too long for the model. Split into shorter lines." : !entries.length ? "No supporting record found." :
      !overlap ? "No direct wording found. The model returned related records only." : "Possible evidence · check each requirement against the text."}</p>
    {entries.map(s => <div key={s.id}>
      <p>{s.text}</p>
      <a href={s.url} target={s.url.startsWith("https:") ? "_blank" : undefined} rel="noreferrer">{s.title} <ArrowUpRightIcon size={12}/></a>
      <small>{s.shared.length ? "Words in common · " + s.shared.join(", ") : "No matching key words"}</small>
      {s.missing.length > 0 && <small>Missing from this record · {s.missing.join(", ")}</small>}
    </div>)}
  </article>;
}

function Match({run, disabled, outcome}) {
  const [text, setText] = useState("");
  const lines = text.split(/[\n•]+|(?<=[.!?])\s+(?=[A-Z])/).map(s => s.replace(/^[\s*-]+/,"").trim()).filter(Boolean);
  const update = value => { setText(value);run(null); };
  return <form className="experiment" onSubmit={e => { e.preventDefault(); run({type:"match",lines}); }}>
    <p>Paste up to 12 short requirements. The local model looks for public records for each one. It can miss relevant work or return a related but different skill. You decide what counts.</p>
    <label>Job description<textarea value={text} autoComplete="off" autoCorrect="off" spellCheck={false}
      onChange={e => update(e.target.value)} rows={5} placeholder={"Ship Python web applications\nOptimise GPU kernels\nMaintain Kubernetes clusters at scale"}/></label>
    <small>{lines.length} of 12 requirements · stays in this tab · excluded from suggestions</small>
    {lines.length > 12 && <p role="alert">Shorten the description to 12 requirements. No lines have been processed.</p>}
    <div className="controls"><button className="solid" disabled={disabled || !lines.length || lines.length>12}>Find evidence</button>
      <button type="button" className="subtle" onClick={() => update("")}>Clear description</button></div>
    <div aria-live="polite">{outcome?.rows?.map((row,i) => <Requirement key={i} row={row}/>)}</div>
  </form>;
}

export function Experiments({request, state, busy, mode, setMode}) {
  const [result,setResult] = useState(null);
  const [waiting,setWaiting] = useState(false);
  const [error,setError] = useState(false);
  const disabled = state !== "ready" || busy || waiting;
  async function run(data) {
    setResult(null);
    setError(false);
    if (!data) return;
    setWaiting(true);
    try { setResult(await request(data)); }
    catch { setError(true); }
    finally { setWaiting(false); }
  }
  const Panel = mode === "challenge" ? Challenge : Match;
  return <section className="chapter lab" id="lab">
    <div className="section-intro">
      <p className="eyebrow">Profile Reasoner v3 · Live in this tab</p>
      <h2>Put the model <br/>to the test.</h2>
      <p>I trained three small transformers to search my public work. Once the model loads, you can disconnect and try both experiments offline.</p>
      <a className="text-link" href="/work/profile-reasoner/">Architecture, test results and misses →</a>
    </div>
    <div className="lab-box">
      <div className="switches">{[["challenge","Change a fact"],["match","Compare a job"]].map(([key,label]) =>
        <button key={key} disabled={waiting} aria-pressed={key===mode} onClick={() => {setMode(key);run(null);}}>{label}</button>)}</div>
      <fieldset disabled={waiting}><Panel run={run} disabled={disabled} outcome={result}/></fieldset>
      <p role="status">{waiting ? "Running local inference…" : error || state === "error" ? "Local inference unavailable. Reload to retry." : state !== "ready" ? "Loading the model…" : ""}</p>
    </div>
  </section>;
}
