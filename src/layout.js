import weights from "./layout.json" with { type: "json" };

// Predict a distribution over column shares from geometry alone. Use the
// mean so the layout can resize smoothly between the measured alternatives.
export function panelShare(values) {
  const {mean,std,layers,splits}=weights;
  if (!values || values.length!==mean.length || !values.every(Number.isFinite)) return null;
  let state=values.map((value,j)=>(value-mean[j])/std[j]);
  for (const [index,[matrix,bias]] of layers.entries()) {
    state=matrix.map((row,i)=>{
      const value=row.reduce((sum,n,j)=>sum+n*state[j],bias[i]);
      return index===layers.length-1 ? value : Math.tanh(value);
    });
  }
  const top=Math.max(...state);
  const exp=state.map(n=>Math.exp(n-top));
  return exp.reduce((sum,p,i)=>sum+p*splits[i],0)/exp.reduce((sum,p)=>sum+p,0);
}
