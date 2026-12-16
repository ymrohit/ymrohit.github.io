// Small, regularised preference model. Each column is a property of how the
// same public evidence can be presented, independent of the project or reader.
// Columns: length, method detail, proximity to the original, data exploration.
const surfaces = {
  brief:   [-1,-.31,-.1,0],
  method:  [.75,1,.13,.18],
  source:  [.12,.17,1,0],
  chart:   [.16,.44,.12,1],
  prose:   [1,.31,0,-.15],
  replay:  [.5,.78,.95,.1],
  readout: [-.32,.05,.05,.82]
};
const choices = ["brief","method","source","chart"];
const inner = (a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
export function initialReading() {
  return {weights:[0,0,0,0], count:0,
    covariance:[0,1,2,3].map(i=>[0,1,2,3].map(j=>i===j ? .43 : 0))};
}

// Recursive least squares with a slowly refreshed prior. We retain only the
// sufficient statistics. A contradictory observation can undo earlier ones.
export function observe(state, surface, reward, confidence = 1) {
  const x=surfaces[surface];
  if (!Object.hasOwn(surfaces,surface) || !Number.isFinite(reward) || !Number.isFinite(confidence) || !(confidence>0)) return state;
  const prior=state.covariance.map((row,i)=>row.map((v,j)=>.96*v+(i===j ? .0172 : 0)));
  const px=prior.map(row=>inner(row,x));
  const gain=px.map(v=>v/(1/confidence+inner(x,px)));
  const error=Math.min(1,Math.max(-1,reward))-inner(state.weights,x);
  return {
    weights:state.weights.map((v,i)=>.965*v+gain[i]*error),
    covariance:prior.map((row,i)=>row.map((v,j)=>v-gain[i]*px[j])),
    count:state.count+1
  };
}

export function predict(state, surface) {
  return inner(state.weights,surfaces[surface]);
}

// The original layout is the default when little distinguishes the options.
// Keep the full scores available to rank individual pieces of a study.
export function presentation(state) {
  const scores=Object.fromEntries(choices.map(name=>[name,predict(state,name)]));
  const best=choices.reduce((a,b)=>scores[a]>scores[b]?a:b);
  const mode=scores[best]>.18 ? best : "balanced";
  return {mode,scores};
}
export const standard=presentation(initialReading());

// Timing is inherently ambiguous. Use it as weak evidence, scaled against
// the amount of reading in a passage. Ignore rapid scroll-throughs.
export function passage(state, duration, words, surface) {
  if (duration<450 || !Number.isFinite(words) || words<8 || !Number.isFinite(duration) || duration>45000) return state;
  const expected=Math.max(2600,Math.min(10000,words*195));
  const pace=Math.min(1,Math.log2(duration/expected)/1.35);
  if (pace<-.5) return observe(state,"brief",Math.min(1,-pace*.73),.32);
  if (pace>.05) return observe(state,surface,Math.min(1,pace*1.55),.65);
  return state;
}
