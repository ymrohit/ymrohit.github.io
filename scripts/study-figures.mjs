import { chapterPath, stories } from "../src/articles.js";
import { grids } from "../src/shapes.js";
import measurements from "../src/measurements.json" with { type:"json" };
import { ablations, longRun, shortRun, originalGrid, secondGrid, decoder, stabilitySource } from "../src/articles.js";

export const escape = text => String(text).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const link=(url,label)=>'<a href="'+escape(url)+'">'+escape(label)+' ↗</a>';

function figure(title,body,caption) {
  return '<figure class="study-figure"><figcaption><strong>'+escape(title)+'</strong></figcaption>'+
    body+'<div class="figure-note">'+caption+'</div></figure>';
}
function bars(values,labels,max,unit="") {
  return '<div class="study-bars">'+values.map((value,i)=>
    '<div><span>'+escape(labels[i])+'</span><span aria-hidden="true"><i style="width:'+
    (100*Number(value)/max).toFixed(2)+'%"></i></span><b>'+escape(value+unit)+'</b></div>').join("")+'</div>';
}
function table(headers,rows) {
  return '<table><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join("")+
    '</tr></thead><tbody>'+rows.map(([head,...values])=>'<tr><th scope="row">'+head+'</th>'+
      values.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
}

function halo() {
  const {memory,short,speed,time,changes}=measurements.inkling;
  const size=Math.max(...memory,...short);
  const comparison=(pair,heading)=>'<div class="study-pair"><b>'+heading+'</b>'+
    bars(pair.map(n=>n.toFixed(2)),["Stock","Packed"],size," GiB")+'</div>';
  return figure("Peak GPU allocation on one H200",
    comparison(memory,"200 updates · 1,024 tokens")+comparison(short,"16 updates · short trial"),
    'Packing freed '+(memory[0]-memory[1]).toFixed(2)+' GiB on the long run. Both trials include loading. Each compares three pairs of runs on its own workload. '+
    link(longRun,"200 updates")+' · '+link(shortRun,"16 updates")+' · '+link("/#halo/tiles","See the tile layout"))+
    figure("Training slowed down. The job finished sooner.",
      table(["200 updates","Stock","Packed","Change"],[["Tokens/s",...speed,changes[1]+"%"],["Seconds",...time,changes[2]+"%"]]),
      'Tokens per second measure warm training. Seconds cover the entire process. Each column shows a median, including the percentage change within each run pair. All 240 adapter tensors matched byte for byte. '+link("/#halo/timing","Compare each pair"))+
    '<p>I also checked the decoder on an RTX 4090. All 110,592 sampled BF16 values matched the stock converter. I haven’t run the full training job on that card. '+link(decoder,"Decoder check")+'</p>';
}

function kernels() {
  const matrix=grids.map(g=>[...g.major,{key:"Rotary",rows:g.minor.flatMap(v=>v.rows),
    losses:g.minor.reduce((n,v)=>n+v.losses,0)}]);
  const rows=matrix[0].map(({key},i)=>[key,...matrix.map(group=>{
    const {losses,rows}=group[i];
    const total=rows.flat().length;
    return '<span class="loss-rate" style="--loss:'+(100*losses/total).toFixed(2)+'%">'+losses+' / '+total+'</span>';
  })]);
  const variants={"control":"Full loop","no-feedback":"No feedback","distill-only":"Distil only","no-learn":"No learning"};
  return figure("Where the compiler won",
    table(["Shape","First 32","Next 37"],rows),
    'Compiler wins out of all FP16 and BF16 measurements at each shape. Rotary operations use four other shapes. These sweeps are separate from the '+link(stabilitySource,"345 measurements in the five-run check")+'. '+
      link(originalGrid,"First 376 tests")+' · '+link(secondGrid,"Next 440 tests")+' · '+link("/#kernels/shape-grid","Explore every cell"))+
    figure("Four variants of MiniCPM5-1B on one RTX 4090",
      table(["Training","Seed 0","Seed 1","Seed 2"],Object.entries(measurements.arms).map(([name,runs])=>
        [variants[name],...runs.map(x=>x.toFixed(3)+"×")])),
      'Geometric mean speed relative to the compiler across six operations. All 12 runs cleared 1×. Variation across seeds made it hard to rank the four approaches. '+link(ablations,"Ablation report")+' · '+link("/#kernels/seeds","Compare seeds"));
}

export function studyFigures(item,records,{now,history,conversations,suites,checks}) {
  const record=id=>records.find(r=>r.id===id);
  switch(item.id) {
    case "halo": return halo();
    case "ouroboros-kernelsmith": return kernels();
    case "neurips": return figure("What I could reproduce",
      '<dl>'+item.relatedLinks.map(({label,url},i)=>'<div><dt>'+link(url,label)+'</dt><dd>'+
         escape(records.find(r=>r.url===url).text)+' '+link("/#"+chapterPath(item.id,stories.neurips[i+1][0]),"Explore the result")+'</dd></div>').join("")+'</dl>',
      "The study names link to the public hackathon reports. Open a result to inspect the measurements.");
    case "crucible-studio": return figure("Pass@1 on 40 coding problems",
      bars(record("pass").visual.values.map(v=>v.replace("%","")),["One shot","Repair"],100,"%"),
      'Three seeds with Gemma 4 31B. I tested whole applications separately. In that test the repair loop took the number of passing applications from zero to four out of four.');
    case "profile-reasoner": {
      const launch=history[0], latest=history.at(-1);
      const total=launch.all.total;
      const fraction=m=>m.matched+" / "+m.total;
      return figure("From "+launch.all.matched+" to "+latest.all.matched+" matches in "+total+" questions",
        '<div class="history-bars">'+bars(history.map(v=>v.all.matched),history.map(v=>v.label),total)+'</div>'+
        table(["Shared test","Launch","Current"],[
          ["All questions",fraction(launch.all),fraction(latest.all)],
          ["Follow-ups",fraction(launch.followups),fraction(latest.followups)],
          ["Correct declines",fraction(launch.unsupported),fraction(latest.unsupported)]
        ]),
        'I rebuilt '+history.length+' releases from 25 August to 17 December 2026 and ran each in Chrome. The first version had 67 public records. Today’s has 108. I used 16 topics they all covered. A match required exactly the expected topics, with no extras, or a decline for an unsupported question. Each model used its own earlier answers. <a href="#questions">Inspect the questions and results</a>.')+
        '<section id="checks">'+figure("How often did the model choose the right sources?",
        table(["Development test","Matches"],[
          ...suites.map(({label,total,exact})=>[escape(label),exact+" / "+total]),
          ["Total",checks.exact+" / "+checks.total],
        ]),
        'These '+suites.length+' tests use today’s records, including projects added after launch. I counted an exact set of sources or a correct decline. The model declined '+checks.correct_declines+' of '+checks.unsupported+' unsupported requests. It missed '+(checks.total-checks.exact)+' questions overall.<br><br>'+
        'In the '+conversations+' scripted conversations, '+now.supported_exact+' matches were exact source sets and '+now.correct_declines+' were correct declines. I scored references such as “the second one” in the order the model returned before personalisation. I used these tests during development. They cannot measure how useful visitors found the answers.')+'</section>';
    }
    case "openscenesense":
    case "openscenesense-ollama": {
      const local=item.id.endsWith("-ollama");
      return figure("Where the video goes",
        table(["Step","Managed","Ollama"],[["Select frames","Local","Local"],["Analyse","Provider","Local"],["Output","JSON v1.2","JSON v1.2"]]),
        local?"The Ollama edition can run offline once the models are installed. Optional audio uses local Whisper.":
          "The managed edition sends selected images to a provider. A frame budget controls the input size.");
    }
    default:throw new Error("Missing study figure for "+item.id);
  }
}
