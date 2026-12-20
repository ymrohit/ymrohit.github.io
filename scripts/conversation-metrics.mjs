// Score the recorded browser runs at build time. The question key and the
// unreleased worker's predictions never enter the homepage reader.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import study from "../public/work/profile-reasoner/trials.json" with { type:"json" };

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

export function scoreStudy({launch,indirect,evidence,checks}, data=study) {
  const {trials,workers} = data;
  const release = launch.versions.at(-1);
  if (workers.published.sha256 !== release.files["/profile-worker.js"] ||
      workers.published.sha256 !== digest("public/profile-worker.js") ||
      data.evidenceSha256 !== release.files["/v3/evidence.json"] ||
      data.evidenceSha256 !== digest("public/v3/evidence.json") ||
      data.indirect.promptsSha256 !== indirect.promptsSha256 ||
      data.indirect.promptsSha256 !== digest("tests/cases/indirect.txt"))
    throw Error("Replay the conversation study for this reader, evidence and test key");
  const records = new Map(evidence.map(r => [r.id,r]));
  if (trials.length !== 180 || new Set(trials.map(r => r.question)).size !== trials.length/3)
    throw Error("Incomplete conversation study");
  for (const [i,row] of trials.entries()) {
    const start = i-i%3;
    if (!row.openingAnswer || JSON.stringify(row.published.first)!==JSON.stringify(row.prototype.first) ||
        row.question !== trials[start].question || !records.has(row.record) ||
        new Set(trials.slice(start,start+3).map(r => r.record)).size !== 3 ||
        (i%3===2 ? row.target!==null : !row.target || !records.get(row.record).text.includes(row.target)))
      throw Error("Source or target changed at conversation "+(i+1));
    for (const key of ["published","prototype"]) {
      const {first,sources,choices,answer} = row[key];
      if (!answer || ![...first,...sources,...choices].every(id => records.has(id)))
        throw Error("Invalid reply at conversation "+(i+1));
    }
  }
  const published = outcome(trials,"published",workers.published);
  const prototype = outcome(trials,"prototype",workers.prototype);
  if (workers.prototype.routine.correct !== checks.exact ||
      workers.prototype.routine.same !== checks.total ||
      data.prototypeSharedTopics.length !== release.predictions.length ||
      data.indirect.prototype.length !== indirect.predictions.length)
    throw Error("Different development suites in conversation comparison");
  const shared = release.predictions.filter((r,i) =>
    JSON.stringify(r.expected) === JSON.stringify(data.prototypeSharedTopics[i]));
  const kept = r => only(r.first,r.source) && only(r.second,r.source);
  const details = indirect.predictions.flatMap((row,i) => {
    const next = data.indirect.prototype[i];
    if (row.source !== next.source) throw Error("Unpaired indirect question "+(i+1));
    return row.detail ? [{...row,before:kept(row),after:kept(next)}] : [];
  });
  if (details.length !== indirect.counts.details ||
      details.filter(r => r.before).length !== indirect.counts.matched_both)
    throw Error("Indirect totals changed");
  return {
    data, published, prototype, supported:published.hits.length, absent:trials.length/3,
    shared:shared.length, followups:shared.filter(r => r.turn>1).length,
    retained:details.filter(r => r.after).length,
    gains:details.filter(r => !r.before && r.after).length,
    losses:details.filter(r => r.before && !r.after),
    kept:published.hits.filter((hit,i) => hit && prototype.hits[i]).length,
  };
}
