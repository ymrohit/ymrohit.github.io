// Score the recorded browser runs at build time. The question key and the
// recorded replies never enter the homepage reader.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import study from "../public/work/profile-reasoner/trials.json" with { type:"json" };

import archive from "../ml/conversation-20261218.json" with { type:"json" };
import previousIndirect from "../ml/indirect-735d5b8.json" with { type:"json" };
import groundingRun from "../ml/grounding-results.json" with { type:"json" };
import branches from "../ml/branch-results.json" with { type:"json" };
import variants from "../ml/opening-results.json" with { type:"json" };

const digest = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const only = (ids, id) => ids.length === 1 && ids[0] === id;

export function passed(row, version) {
  const {first, sources, action, answer, choices} = row[version];
  if (!only(first,row.record) || action) return false;
  return row.target === null
    ? !sources.length && !choices.length
    : only(sources,row.record) && answer.includes(row.target);
}

function outcome(rows, version, worker) {
  const supported = rows.filter(r => r.target !== null);
  const absent = rows.filter(r => r.target === null);
  const hits = supported.map(r => passed(r,version));
  const opened = supported.filter(r => only(r[version].first,r.record));
  const ms = [...worker.warmMs].sort((a,b) => a-b);
  if (ms.length !== rows.length || !ms.every(n => Number.isFinite(n) && n >= 0))
    throw Error("Missing follow-up times");
  function percentile(p) {
    const index = p * (ms.length-1);
    const i = Math.floor(index);
    return Number((ms[i] + (index-i)*(ms[i+1]-ms[i])).toFixed(2));
  }
  return {
    hits, matched:hits.filter(Boolean).length,
    flagged:absent.filter(r => r[version].sources.length).length,
    trios:absent.filter((_,i) => rows.slice(i*3,i*3+3).every(r => passed(r,version))).length,
    missedOpening:supported.length-opened.length,
    noSource:opened.filter(r => !r[version].sources.length).length,
    other:opened.filter(r => r[version].sources.length && !passed(r,version)).length,
    median:percentile(.5), p95:percentile(.95),
  };
}


const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);

function otherOpenings(rows) {
  const all = rows.flatMap((r,i)=>r.target===null ? [] : [i]);
  return Object.fromEntries(["title","decoy","unpunctuated"].map(mode=>{
    const runs = variants[mode];
    if (!same(runs.map(r=>r.index),all)) throw Error("Incomplete opening comparison");
    const matched = runs.filter(({index,previous,first,sources,action,found})=>{
      const other = rows[index+(index%3===0 ? 1 : -1)];
      const {record} = rows[index];
      return (mode!=="decoy" || only(previous,other.record)) &&
        only(first,record) && only(sources,record) && !action && found;
    });
    return [mode,matched.length];
  }));
}

export function scoreStudy({launch,indirect,evidence,checks}, data=study) {
  const {trials,workers} = data;
  const release = launch.versions.at(-1);
  const earlier = launch.versions.at(-2);
  const worker = "/profile-worker.js", reader = "/v3/reader.bin";
  if (workers.previous.sha256!==earlier.files[worker] ||
      workers.previous.sha256!==archive.workers.published.sha256 ||
      workers.current.sha256!==release.files[worker] ||
      workers.current.readerSha256!==release.files[reader] ||
      data.evidenceSha256!==archive.evidenceSha256 ||
      data.evidenceSha256!==release.files["/v3/evidence.json"] ||
      data.comparisonSha256!==digest("ml/conversation-20261218.json") ||
      variants.archiveSha256!==data.comparisonSha256 ||
      previousIndirect.files[worker]!==workers.previous.sha256 ||
      previousIndirect.promptsSha256!==indirect.promptsSha256 ||
      indirect.promptsSha256!==archive.indirect.promptsSha256 ||
      indirect.promptsSha256!==digest("tests/cases/indirect.txt") ||
      groundingRun.worker!==workers.current.sha256 ||
      groundingRun.reader!==workers.current.readerSha256 ||
      groundingRun.evidence!==data.evidenceSha256 ||
      branches.casesSha256!==digest("tests/cases/thread-branches.json"))
    throw Error("Replay the conversation study for this reader, evidence and test key");
  for (const [path,hash] of Object.entries(release.files)) {
    if (digest("public"+path)!==hash ||
        [indirect,branches,variants].some(r=>r.files[path]!==hash))
      throw Error("Conversation results do not match "+path);
  }
  const records = new Map(evidence.map(r => [r.id,r]));
  if (trials.length!==archive.trials.length || trials.length!==180 ||
      new Set(trials.map(r => r.question)).size!==trials.length/3)
    throw Error("Incomplete conversation study");
  for (const [i,row] of trials.entries()) {
    const frozen=archive.trials[i];
    if (["opening","openingAnswer","record","question","target"].some(k=>row[k]!==frozen[k]) ||
        !same(row.previous,frozen.published) || !same(row.previous.first,row.current.first) ||
        !records.has(row.record) || (i%3===2 ? row.target!==null :
          !row.target || !records.get(row.record).text.includes(row.target)))
      throw Error("Source or target changed at conversation "+(i+1));
    for (const key of ["previous","current"]) {
      const {first,sources,choices,answer} = row[key];
      if (!answer || ![...first,...sources,...choices].every(id => records.has(id)))
        throw Error("Invalid reply at conversation "+(i+1));
    }
  }
  const previous = outcome(trials,"previous",workers.previous);
  const current = outcome(trials,"current",workers.current);
  const prototype = outcome(archive.trials,"prototype",archive.workers.prototype);
  if (archive.workers.prototype.routine.correct!==checks.exact ||
      archive.workers.prototype.routine.same!==checks.total ||
      archive.prototypeSharedTopics.length!==release.predictions.length ||
      archive.indirect.prototype.length!==indirect.predictions.length)
    throw Error("Different development suites in conversation comparison");
  const kept = r => only(r.first,r.source) && only(r.second,r.source);
  const details = indirect.predictions.flatMap((r,i)=>{
    const was=previousIndirect.predictions[i], study=archive.indirect.prototype[i];
    if (!same([r.question,r.detail,r.source],[was.question,was.detail,was.source]) ||
        r.source!==study.source) throw Error("Unpaired indirect question "+(i+1));
    return r.detail ? [{...r,before:kept(was),prototype:kept(study),after:kept(r)}] : [];
  });
  const initial=details.filter(r=>r.before).length, retained=details.filter(r=>r.after).length;
  if (details.length!==indirect.counts.details || initial!==previousIndirect.counts.matched_both ||
      retained!==indirect.counts.matched_both) throw Error("Indirect totals changed");
  for (const [k,n] of Object.entries(branches.counts)) {
    if ((k==="n" ? branches.rows.length : branches.rows.filter(r=>r[k]?.hit).length)!==n)
      throw Error("Branch totals changed");
  }
  return {
    data, archive, previous, current, prototype, supported:current.hits.length, absent:trials.length/3,
    branches:branches.counts, openings:otherOpenings(trials),
    grounding:{
      changedValues:{n:groundingRun.changed.length,
        both:groundingRun.changed.filter(x=>x.before && x.after).length,
        stale:groundingRun.changed.filter(x=>x.stale).length},
      removeSentence:{n:groundingRun.removed.length,
        anyCitation:groundingRun.removed.filter(x=>x.sources.length).length},
    },
    shared:release.metrics.all.matched, followups:release.metrics.followups.matched,
    initial, retained, intermediate:details.filter(r=>r.prototype).length,
    gains:details.filter(r=>!r.before && r.after).length,
    losses:details.filter(r=>r.before && !r.after),
    kept:previous.hits.filter((hit,i)=>hit && current.hits[i]).length,
  };
}
