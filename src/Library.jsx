import { useState } from "react";
import { ArrowUpRightIcon } from "@primer/octicons-react";

export function ReadingList({ rows, visit, active, learned }) {
  const [group,setGroup] = useState("All");
  const [query,setQuery] = useState("");
  const [open,expand] = useState(false);
  const items = rows.filter(row => (group==="All" || row.group===group) &&
    (row.title+" "+row.group).toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="folio" id="writing">
    <div className="section-title"><h2>Writing</h2><small>{learned ? "Ordered for this visit" : "Hugging Face"}</small></div>
    {open && <div className="filters">
      <select value={group} onChange={e=>setGroup(e.target.value)} aria-label="Filter reading">
        {["All","Articles","Halo","NeurIPS","ICML"].map(g=><option key={g}>{g}</option>)}
      </select>
      <input aria-label="Search writing" type="search" value={query} placeholder="Search titles" onChange={e=>setQuery(e.target.value)}/>
    </div>}
    <div className="catalog">{items.slice(0,open ? undefined : 4).map(row =>
      <a key={row.key} data-reading="source" data-observe={row.key} className={active===row.key ? "current" : ""}
        href={row.url} target="_blank" rel="noreferrer" onClick={() => visit(row.key)}>
        <small>{row.group}</small>{" "}<span>{row.title}</span><ArrowUpRightIcon size={16}/>
      </a>)}</div>
    {!items.length && <p>No matching articles. Try another title or filter.</p>}
    <button className="link" aria-expanded={open} onClick={() => {expand(!open); setQuery("");setGroup("All");}}>
      {open ? "Show fewer ↑" : "Browse all "+rows.length+" articles and reports ↓"}</button>
  </section>;
}
