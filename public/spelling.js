// Offer a spelling suggestion only. Never submit or change an answer here.
export function spellingGuide(frequency, words) {
  const protectedWords = new Set([...words,...Object.keys(frequency)]);
  const alphabet = 'abcdefghijklmnopqrstuvwxyz';
  const nearby = {};
  for (const row of ['qwertyuiop','asdfghjkl','zxcvbnm']) {
    for (let i=0; i<row.length; i++) nearby[row[i]]=(row[i-1]||'')+(row[i+1]||'');
  }
  function one(raw) {
    const word = raw.toLowerCase();
    if (protectedWords.has(word) || raw.length<4 || raw.length>21 || !/^[a-z]+$/i.test(word)) return raw;
    if (/[A-Z]/.test(raw.slice(1))) return raw;
    const plausible = new Map();
    const check = (w,type) => {
      if (!Object.hasOwn(frequency,w) || frequency[w]<4) return;
      const n=frequency[w];
      const score=Math.max(plausible.get(w)||0,type*(1+Math.log(n)));
      plausible.set(w,score);
    };
    for (let i=0;i<word.length;i++) {
      const left=word.slice(0,i), right=word.slice(i+1);
      if(right) check(left+right[0]+word[i]+right.slice(1),3);
      if(word.length<4) continue;
      check(left+right,left.at(-1)===word[i]||right[0]===word[i]?2:1);
      for (const x of nearby[word[i]]) check(left+x+right,1);
    }
    if(word.length>=4) for(let i=0;i<=word.length;i++) {
      for(const x of alphabet) check(word.slice(0,i)+x+word.slice(i),1);
    }
    const [best,next]=[...plausible].sort((a,b)=>b[1]-a[1]);
    if (!best || (next && best[1]<2.5*next[1])) return raw;
    if (raw[0]===raw[0].toUpperCase()) return best[0][0].toUpperCase()+best[0].slice(1);
    return best[0];
  }
  return text=>/[<>={}()[\]@/_\x60]|\bhttps?\b/i.test(text) ? text : text.replace(/\b[A-Za-z]+\b/g,one);
}
