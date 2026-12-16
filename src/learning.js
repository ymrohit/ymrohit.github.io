// All vectors come from the page's MiniLM session. Learning only sees public IDs.
export function unit(values) {
  const length = Math.hypot(...values) || 1;
  return Float32Array.from(values, value => value / length);
}
function dot(a,b) {
  let value = 0;
  for (let i=0; i<a.length; i++) value += a[i] * b[i];
  return value;
}
function combine(rows) {
  if (!rows.length) return null;
  return unit(rows[0].map((_,i) => rows.reduce((sum,v) => sum+v[i],0)));
}

export const fresh = () => ({enabled:true, weights:null, recent:[], seen:[], latest:null, count:0});

export function update(state, action, index) {
  if (action.type === "toggle") return {...fresh(),enabled:!state.enabled};
  if (action.type === "reset") return {...fresh(),enabled:state.enabled};
  if (!state.enabled || !index) return state;
  const ids = [...new Set(action.ids)].filter(id => index[id]);
  if (!ids.length) return state;
  const key = ids.join("|");
  if (state.recent[0] === key && action.type === "dwell") return state;
  const vector = combine(ids.map(id => index[id]));
  const before = state.weights || new Float32Array(vector.length);
  const target = action.type === "skip" ? 0 : 1;
  const error = target - 1 / (1 + Math.exp(-dot(before, vector)));
  // A pause carries less information than opening a source or asking a question.
  const rate = action.type === "dwell" ? .36 : 1.25;
  const weights = before.map((w,i) => .86 * w + rate * error * vector[i]);
  return {
    enabled:true, weights, count:state.count+1, latest:target ? vector : null,
    recent:[key,...state.recent.slice(0,3)],
    seen:[...new Set([...ids,...state.seen])].slice(0,32)
  };
}

// Current context supplies a strong signal. The online ranker contributes
// a longer-lived estimate of interest, including negative feedback.
export function rank(rows, index, state, context=[], omitSeen=false) {
  if (!index || !state.enabled) return rows;
  const current = combine(context.map(id => index[id]).filter(Boolean)) || state.latest;
  if (!state.weights && !current) return rows;
  const score = row => {
    const value = index[row.key];
    if (!value) return -Infinity;
    return (current ? dot(current,value) : 0) + (state.weights ? .45 * dot(state.weights,value) : 0);
  };
  const unseen = omitSeen ? rows.filter(row => !state.seen.includes(row.key)) : rows;
  return (unseen.length ? unseen : rows).map(row => ({row, value:score(row)}))
    .sort((a,b) => b.value-a.value).map(r => r.row);
}

export function closest(rows, index, keys, minimum=.26) {
  if (!index) return null;
  const v = combine(keys.map(k => index[k]).filter(Boolean));
  if (!v) return null;
  let best = null;
  for (const row of rows) {
    if (!index[row.key]) continue;
    const score = dot(v,index[row.key]);
    if (score>minimum) { minimum=score; best=row; }
  }
  return best;
}

// Reorder only the items related to recent reading. Callers retain
// the planner's order for everything outside this subset.
export function prioritise(rows,index,state,minimum=.34) {
  if (!index || !state.enabled || !state.latest) return [];
  const related = rows.filter(row=>index[row.key] && dot(state.latest,index[row.key])>=minimum);
  return rank(related,index,state);
}

// Qualify a related link only if its source independently names the same
// term. Compare published evidence to published evidence, never to the query.
// Preserve case for library names and word boundaries for e.g. SQL/PostgreSQL.
function namesTerm(text,term) {
  const word=char=>/[\p{Letter}\p{Number}_]/u.test(char || "");
  if (!term) return false;
  for (let i=text.indexOf(term); i>=0; i=text.indexOf(term,i+1)) {
    if (!word(text[i-1]) && !word(text[i+term.length])) return true;
  }
  return false;
}

export function examplesFor(source, records, index, state) {
  const {visual}=source;
  if (!index || visual?.kind!=="terms") return [];
  const eligible=records.filter(row=>row.id!==source.id).map(record=>({
    key:"record/"+record.id, title:record.title, url:record.url,
    terms:visual.values.filter(term=>namesTerm(record.text,term))
  })).filter(row=>row.terms.length);
  const ordered=rank(eligible,index,state.enabled ? state : fresh(),["record/"+source.id]);
  // Show both a first-party CV entry and an independently accessible
  // work sample when possible. Preserve learned order inside each group.
  const inPage=row=>row.url.startsWith("#");
  const [first,...others]=ordered;
  if (!first) return [];
  const different=row=>inPage(row)!==inPage(first);
  const candidates=[first,...others.filter(different),...others.filter(row=>!different(row))];
  const seen=new Set();
  const links=[];
  for (const row of candidates) {
    const terms=row.terms.filter(term=>!seen.has(term));
    if (!terms.length || links.some(link=>link.url===row.url)) continue;
    links.push({...row,terms});
    terms.forEach(term=>seen.add(term));
    if (links.length===2) return links;
  }
  return [];
}

// A format preference can reveal one related passage from the very same
// cited source. It cannot change the plan, add another URL or enter history.
export function companion(source,records,index,reader,view) {
  const key="record/"+source.id;
  if (!reader.enabled || !source.visual || !index?.[key]) return null;
  const {method,brief,chart}=view.scores;
  const score=row=>{
    const rowKey="record/"+row.id;
    if (!row.visual || !index[rowKey] || row.id===source.id || row.url!==source.url ||
        row.visual.figure && row.visual.figure===source.visual.figure ||
        reader.seen.includes(rowKey)) return -Infinity;
    const closeness=dot(index[key],index[rowKey]);
    if (closeness<.38) return -Infinity;
    const affinity=reader.weights ? dot(reader.weights,index[rowKey]) : 0;
    const measured=["ratio","fraction","compare","series","stability","range","count"].includes(row.visual.kind);
    const benefit=method+(measured?chart*.64:0)-Math.max(0,brief);
    return benefit*(.6+.4*closeness+.14*Math.tanh(affinity));
  };
  const [best]=records.map(row=>({row,score:score(row)})).sort((a,b)=>b.score-a.score);
  return best?.score>.2 ? best.row : null;
}

// Several records can describe a single experiment. Preserve the rank order
// while keeping repeated measurements out of the overview. Never deduplicate
// the citations supplied for an answer.
export function distinctIllustrations(records) {
  const seen=new Set();
  return records.filter(row=>{
    const v=row.visual;
    if (!v) return false;
    const key=JSON.stringify([v.kind,v.labels,v.values]);
    if (seen.has(key) || v.figure && seen.has(v.figure)) return false;
    seen.add(key);
    if (v.figure) seen.add(v.figure);
    return true;
  });
}
