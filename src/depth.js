// A local kernel regressor over cited records. Explicit reading choices
// outweigh passive format signals, but only close neighbours inherit them.
const formats=["plain","method","proof","example","why"];
export function rememberDepth(memory,ids,mode) {
  if (!formats.includes(mode)) return memory;
  const fresh=Array.from(new Set(ids),id=>({id,mode}));
  return [...fresh,...memory.filter(item=>!ids.includes(item.id))].slice(0,12);
}

export function preferredDepth(memory,id,index) {
  if (!memory.length || !index) return null;
  const v=index["record/"+id];
  if (!v) return null;
  const scores=Object.fromEntries(formats.map(name=>[name,0]));
  memory.forEach((item,i)=>{
    const other=index["record/"+item.id];
    if (!other) return;
    const similarity=v.reduce((sum,x,j)=>sum+x*other[j],0);
    // Squared positive part of a centred cosine kernel. Decay allows the
    // reader to reverse a choice during this visit without a manual reset.
    const weight=Math.max(0,(similarity-.38)/.62)**2 * .69**i;
    scores[item.mode]+=weight;
  });
  const [top,next]=[...formats].sort((a,b)=>scores[b]-scores[a]);
  return scores[top]>.115 && scores[top]-scores[next]>.085 ? top : null;
}
