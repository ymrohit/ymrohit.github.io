// Online logistic regression on public topic tags. Only live React state.
export const fresh = { enabled: true, weights: {}, seen: [], updates: 0 };
const dot = (w, tags) => tags.reduce((sum, tag) => sum + (w[tag] || 0), 0) / Math.sqrt(tags.length);

export function learn(state, action) {
  if (action.type === "toggle") return { ...fresh, enabled: !state.enabled };
  if (action.type === "reset") return { ...fresh, enabled: state.enabled };
  const { tags, url } = action;
  if (!state.enabled || !tags?.length) return state;
  const target = action.type === "dismiss" ? 0 : 1;
  const error = target - 1 / (1 + Math.exp(-dot(state.weights, tags)));
  const weights = Object.fromEntries(Object.entries(state.weights).map(([k, w]) => [k, w * 0.9]));
  for (const tag of tags) weights[tag] = (weights[tag] || 0) + 0.85 * error / Math.sqrt(tags.length);
  const seen = url ? [...state.seen.filter(x => x !== url).slice(-15), url] : state.seen;
  return { ...state, weights, seen, updates: state.updates + 1 };
}

export function recommend(state, library) {
  const available = library.filter(row => !state.seen.includes(row.url));
  return (available.length ? available : library).reduce((best, row) =>
    dot(state.weights, row.tags) > dot(state.weights, best.tags) ? row : best);
}
