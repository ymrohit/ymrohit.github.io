// Native inference can finish while the larger WASM model is in flight.
// Neither the feature vocabulary nor a score encodes a source position.
function unpack(buffer) {
  const length = new DataView(buffer).getUint32(0,true);
  const {terms,models,actions,robust,definition,boundary,reference} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
  const list=typeof terms==="string" ? terms.split(" ") : terms;
  const vocab = new Map(list.map((term,i)=>[term,i+1]));
  let offset = 4 + length;
  const members = models.map(params=>{
    const layers = {};
    for (const [key,shape,scale] of params) {
      const count = shape.reduce((a,b)=>a*b);
      if (key==="table.weight") {
        const [rows,width] = shape;
        const codes = new Uint8Array(buffer,offset,rows);
        const packed = new Uint8Array(buffer,offset+rows,count/2);
        const table = new Float32Array(count);
        for (let i=0;i<count;i+=2) {
          const step = scale*codes[Math.floor(i/width)];
          table[i] = step*((packed[i/2]&15)-8);
          table[i+1] = step*((packed[i/2]>>4)-8);
        }
        layers[key]=table;
        offset += rows+count/2;
      } else {
        layers[key] = Float32Array.from(new Int8Array(buffer,offset,count),value=>value*scale);
        offset += count;
      }
    }
    return layers;
  });
  let task=null;
  if (definition) {
    const weights=new Uint8Array(buffer,offset,vocab.size+1);
    task={weights,scale:definition[0],bias:definition[1],gain:definition[2],offset:definition[3]};
    offset+=weights.length;
  }
  const split=boundary && clauseReader(boundary,boundary.layers.map(([shape,scale])=>{
    const length=shape.reduce((a,b)=>a*b);
    const layer=Float32Array.from(new Int8Array(buffer,offset,length),v=>v*scale);
    offset+=length;
    return layer;
  }));
  if (reference) {
    const {n,scale,labels,bias}=reference;
    const ids=new DataView(buffer,offset,2*n);
    offset+=2*n;
    const width=labels.length, weights=new Int8Array(buffer,offset,n*width);
    offset+=n*width;
    const index=new Map(Array.from({length:n},(_,i)=>[ids.getUint16(2*i,true),i*width]));
    task.reference=(counts,norm)=>{
      const logits=bias.slice();
      for (const [id,value] of counts) {
        const i=index.get(id);
        if (i===undefined) continue;
        for(let j=0;j<width;j++) logits[j]+=value/norm*weights[i+j]*scale[j];
      }
      // The zero logit represents a new topic or an uncertain reference.
      const best=Math.max(0,...logits);
      if (!best) return;
      const confidence=1/logits.reduce((sum,x)=>sum+Math.exp(x-best),Math.exp(-best));
      return {action:labels[logits.indexOf(best)],confidence};
    };
  }
  if (offset !== buffer.byteLength) throw Error("Invalid first reader");
  return {vocab,members,actions,robust,task,split};
}

const words = text => text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu,"").match(/[a-z0-9]+/g) || [];

const normalise = vector => {
  const norm = Math.hypot(...vector) || 1;
  return vector.map(x=>x/norm);
};
const dot = (a,b,start=0) => {
  let sum = 0;
  for (let i=0;i<a.length;i++) sum += a[i]*b[start+i];
  return sum;
};
const gelu = x => .5*x*(1+Math.tanh(.7978845608*(x+.044715*x*x*x)));

// Token tags are inferred by two temporal convolutions over nine tokens.
// Return offsets into the original input. Never edit or normalise its text.
function clauseReader(config,layers) {
  const words=new Map(config.terms.split(" ").map((w,i)=>[w,i+2]));
  const [embed,a,b,c,d,e,f]=layers;
  function conv(rows,weights,bias) {
    const dim=rows[0].length;
    return rows.map((_,i)=>bias.map((v,j)=>{
      for (let pos=0;pos<5;pos++) {
        const row=rows[i+pos-2];
        if (!row) continue;
        for (let k=0;k<dim;k++) v+=weights[(j*dim+k)*5+pos]*row[k];
      }
      return Math.max(0,v);
    }));
  }
  return q=>{
    const tokens=[...q.matchAll(/[a-z0-9]+|[^\sa-z0-9]/gi)];
    if (tokens.length<5 || tokens.length>35) return;
    const rows=tokens.map(([w])=>{
      const start=10*(words.get(w.toLowerCase())??1);
      return embed.subarray(start,start+10);
    });
    const logits=conv(conv(rows,a,b),c,d).map(r=>dot(r,e)+f[0]);
    const tags=logits.flatMap((x,i)=>x>0 ? [i] : []);
    // A four-to-one boundary proposal is still subject to independent
    // evidence checks for both fragments in the worker.
    if (!tags.length || Math.max(...logits)<Math.log(4)) return;
    const lo=tags[0],hi=tags.at(-1)+1;
    if (lo<2 || hi>tokens.length-2 || hi-lo!==tags.length) return;
    return [q.slice(0,tokens[lo].index).trim(),q.slice(tokens[hi].index).trim()];
  };
}

function member(layers,vocab,records,robust,task) {
  const width = layers["source.bias"].length;
  const table = layers["table.weight"];
  function dense(name,input) {
    const weight = layers[name+".weight"];
    return layers[name+".bias"].map((bias,i)=>bias+dot(input,weight,i*input.length));
  }
  function encode(text) {
    const tokens = words(text);
    const counts = new Map();
    let missing = 0;
    function add(term,value) {
      const id = vocab.get(term);
      if (id) counts.set(id,(counts.get(id)||0)+value);
      return !!id;
    }
    for (const word of tokens) {
      const whole=add("="+word,robust ? .65 : 1.3);
      const inside=robust && word.length>=3 && add("~"+word.split("").sort().join(""),1.75);
      if (!whole && !inside) missing++;
      const stem = "^" + word + "$";
      const scale = (2*word.length-1)**-.5;
      for (const n of [3,4]) {
        for (let start=0;start+n<=stem.length;start++) add(stem.slice(start,start+n),scale);
      }
    }
    const norm = Math.max(1,Math.hypot(...counts.values()));
    const vector = new Float32Array(width);
    for (const [id,n] of counts) {
      for (let i=0;i<width;i++) vector[i] += n/norm*table[id*width+i];
    }
    let definition=0, welcome=0;
    if (task) {
      let x=task.bias,y=task.offset;
      for (const [key,value] of counts) {
        const pair=task.weights[key];
        x+=value/norm*((pair&15)-8)*task.scale;
        y+=value/norm*((pair>>4)-8)*task.gain;
      }
      definition=1/(1+Math.exp(-x));
      welcome=1/(1+Math.exp(-y));
    }
    return {vector,missing,length:tokens.length,definition,welcome,reference:task?.reference?.(counts,norm)};
  }
  const docs = records.map(record=>{
    const {vector} = encode(record.title.replace(" · CV","")+". "+record.text);
    return normalise(dense("source",vector));
  });

  return question=>{
    const {vector,missing,length,definition,welcome,reference} = encode(question);
    const query = normalise(dense("question",vector));
    const scores = docs.map((doc,i)=>({score:dot(query,doc),record:records[i]}))
      .sort((a,b)=>b.score-a.score);
    const top4 = Array.from({length:4},(_,i)=>scores[i]?.score??0);
    const signals = [...top4.map(x=>(x-.4)*3), ...top4.slice(1).map((x,i)=>(top4[i]-x)*3)];
    const logits = dense("action",dense("hidden",[...vector,...signals]).map(gelu));
    const top = Math.max(...logits);
    const z = logits.reduce((sum,x)=>sum+Math.exp(x-top),0);
    return {scores,probabilities:logits.map(x=>Math.exp(x-top)/z),missing,length,definition,welcome,reference};
  };
}

export function firstReader(buffer,records) {
  const {vocab,members,actions,robust,task,split} = unpack(buffer);
  const readers = members.map((layers,i)=>member(layers,vocab,records,robust,i===0 && task));
  return question=>{
    const means = new Map(records.map(row=>[row,0]));
    const probs = new Float32Array(actions.length);
    const responses = readers.map(read=>read(question));
    for (const {scores,probabilities} of responses) {
      probabilities.forEach((p,i)=>{probs[i] += p/readers.length;});
      for (const {record,score} of scores) means.set(record,means.get(record)+score/readers.length);
    }
    const scores = records.map(record=>({record,score:means.get(record)})).sort((a,b)=>b.score-a.score);
    const probability=Math.max(...probs);
    const index=probs.indexOf(probability);
    const {missing,length,definition,welcome,reference}=responses[0];
    // A set of three records has six equivalent permutations. Agreement
    // measures support for the complete set, independently of display order.
    const n=index>0 && index<=3 ? index : 1;
    const chosen=new Set(scores.slice(0,n).map(item=>item.record));
    const agreement=responses.filter(r=>r.scores.slice(0,n).every(item=>chosen.has(item.record))).length;
    return {reference,clauses:split?.(question),scores,probability,definition,welcome,action:actions[index],count:index<=3?index:0,missing,length,agreement,refusal:probs[0]};
  };
}

// A defer is silent. The complete reader has the same records and the
// conversation, and can resolve cases the short-question model cannot.
export function confident(candidate) {
  const {scores,probability,action,count,missing,length,agreement,refusal} = candidate;
  if (!length || length>22) return false;
  // A short greeting carries little evidence about a particular record.
  // Require both the action model and the independent welcome head.
  if (action==="start" && !missing) return candidate.welcome>.9 && probability>.4;
  if (refusal>=.06 || probability<=.80) return false;
  // A broad answer makes more claims, so defer if the ensemble still
  // assigns appreciable mass to an alternative scope or set size.
  if (count>1 && (probability<.85 || refusal>.015)) return false;
  if (!count) return !missing && probability>.95 && action==="cv";
  if (scores.length<=count || missing>(count>1 ? 1 : 0) || agreement<(count>1 ? 2 : 3)) return false;
  const floor = scores[count-1].score;
  const gap = floor-scores[count].score;
  return gap>.11 && (floor>.52 || (gap>.28 && floor>.47));
}

// Recovery can fill a missing first-turn selection. Changing an existing
// one requires both strong support and a likely misspelling. The scoring
// pass sees exactly what the visitor typed, never a substituted question.
export function rescue(candidate,hasSelection,canEdit,corroborated) {
  const {count,probability,refusal,missing,agreement,scores,length} = candidate;
  if (!count || !length || length>22 || missing>1 || agreement<2 || scores.length<=count) return null;
  const floor = scores[count-1].score;
  const gap = floor-scores[count].score;
  if (hasSelection && !(canEdit && floor>.6 && ((probability>.96 && gap>.23) ||
      (!missing && agreement===3 && probability>.85 && gap>.1 && refusal<.01)))) return null;
  if (probability<(hasSelection ? .85 : .90) || refusal>.022 || floor<.48 || gap<.045) return null;
  if (floor<.54 && !canEdit && !corroborated && probability<.94) return null;
  return scores.slice(0,count).map(r=>r.record);
}

// The task head works on pooled MiniLM vectors. Unlike the compact encoder,
// it requires the complete runtime and is only called after source selection.
export function responseMode(buffer) {
  const length = new DataView(buffer).getUint32(0,true);
  const {heads,actions,checks=[]} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
  let position = length+4;
  const decode = layers=>layers.map(head=>head.map(([shape,scale])=>{
    const count=shape.reduce((a,b)=>a*b);
    const codes=new Int8Array(buffer,position,count);
    position+=count;
    return Float32Array.from(codes,x=>x*scale);
  }));
  const params=decode(heads), limits=decode(checks);
  if (position!==buffer.byteLength) throw Error("Invalid response selector");
  function predict(ensemble,vector,width) {
    const logits=new Float32Array(width);
    for (const [weights,bias,output,offset] of ensemble) {
      const hidden=bias.map((b,i)=>Math.tanh(b+12*dot(vector,weights,i*vector.length)));
      for (let i=0;i<logits.length;i++) logits[i]+=(offset[i]+dot(hidden,output,i*hidden.length))/ensemble.length;
    }
    return logits;
  }
  return (vector,reference)=>{
    if (limits.length) {
      const [within,outside]=predict(limits,vector,2);
      // Require a seven-to-one logit preference before vetoing selection.
      if (outside-within>Math.log(7)) return "unsupported";
    }
    const logits=predict(params,vector,actions.length);
    const best=Math.max(...logits);
    const probability=1/logits.reduce((sum,x)=>sum+Math.exp(x-best),0);
    const name=actions[logits.indexOf(best)];
    // Reusing a claim or offering a navigation action requires a strong
    // reference. A low-confidence request retains the ordinary answer.
    if (name==="plain" || name==="why") {
      // Both readings refer to the same evidence. High joint confidence
      // should not be mistaken for uncertainty about the subject.
      const same=actions.reduce((sum,a,i)=>sum+(a==="plain" || a==="why" ?
        probability*Math.exp(logits[i]-best) : 0),0);
      if (same>.92) return name;
      // Require a second independent vote on borderline restatements.
      if (probability>.50 && reference?.action===name && reference.confidence>.75) return name;
    }
    const minimum={plain:.60,why:.49,proof:.84,example:.9,method:.84,define:.48,
      cv:.9,start:.91,reset:.91,back:.94,experience:.89,unknown:.98};
    return probability>(minimum[name]??1) ? name : null;
  };
}
