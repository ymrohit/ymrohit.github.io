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
