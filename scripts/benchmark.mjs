// Generate the question-by-question review for the static study only.
// These labels describe a frozen test key. They never enter the worker.
import { escape } from "./study-figures.mjs";

const topics = {
  docathon:"PyTorch Docathon", tutorial:"PyTorch tutorial", executorch:"ExecuTorch",
  autogpt:"AutoGPT", kernel:"KernelSmith", crucible:"Crucible Studio", managed:"Managed video",
  local:"Local video", postcode:"UKPostCodeIO", weather:"Weather Copilot", dax:"Dax",
  mapping:"Stock codes", clinical:"Clinical support", portfolio:"Portfolio", packages:"PyPI packages",
  identity:"Professional profile",
};
const describe = items => items.length
  ? items.map(id => escape(topics[id] || id.replace(/^other\//,"Other · ").replaceAll("-"," "))).join(", ")
  : "Decline";

function questionReview(lines, versions) {
  const [initial] = versions, latest = versions.at(-1);
  const total = version => lines.filter(({index}) => version.predictions[index].match).length;
  const rows = lines.map(({question,index})=>{
    const target = latest.predictions[index];
    const first = initial.predictions[index];
    const chips = versions.map(({label,predictions})=>{
      const row = predictions[index];
      return '<tr><th scope="row">'+escape(label)+'</th><td>'+describe(row.topics)+'</td>'+
        '<td data-match="'+row.match+'">'+(row.match ? "Match" : "Miss")+'</td></tr>';
    });
    return '<div class="turn-check"><h3 id="question-'+(index+1)+'">'+first.turn+'. '+escape(question)+'</h3>'+
      '<span>Expected · '+describe(target.expected)+'</span>'+
      '<table aria-labelledby="question-'+(index+1)+'"><thead><tr><th scope="col">Release</th>'+
      '<th scope="col">Selected topics</th><th scope="col">Result</th></tr></thead>'+
      '<tbody>'+chips.join("")+'</tbody></table></div>';
  });
  return '<details class="release-check"><summary><span>'+escape(lines[0].question)+'</span>'+
    '<b><span class="sr-only">Launch </span>'+total(initial)+'<span aria-hidden="true"> → </span>'+
    '<span class="sr-only"> to current </span>'+total(latest)+' / '+lines.length+'</b></summary>'+
    rows.join("")+'</details>';
}

export function questions(text, versions) {
  let index=0;
  const groups = text.trim().split("\n\n").map(group => group.split("\n").map(line => {
    const [target,question] = line.split("|");
    const expected = target==="-" ? [] : target.split(" ").sort();
    if (!question || versions.some(v=>v.predictions[index].expected.join(" ")!==expected.join(" "))) {
      throw Error("Question and launch report disagree at row "+index);
    }
    return {question,index:index++};
  }));
  if (versions.some(v=>v.predictions.length!==index)) throw Error("Incomplete launch questions");
  return '<section id="questions"><h2>All '+index+' questions</h2>'+
    '<p>Each row opens a three-turn conversation. The two numbers show matches at launch and today. Expand a row to inspect every release, including the misses.</p>'+
    '<p>“Other” means the record fell outside the original list of topic names. “Decline” means the model supplied no source. I checked that the correct declines were actual refusals.</p>'+
    groups.map(rows=>questionReview(rows,versions)).join("")+'</section>';
}

export function missedSources(suites,records) {
  const titles = new Map(records.map(r=>[r.id,r.title]));
  const describeSet = ids => ids.length ? ids.map(id=>escape(titles.get(id) ?? id)).join(", ") : "Decline";
  const rows = suites.flatMap(({label,misses})=>misses.map(({question,prior,expected,selected})=>
    '<div class="turn-check"><h3>'+escape(question)+'</h3><span>'+escape(label)+
    (prior ? ' · Previous question “'+escape(prior)+'”' : '')+'</span>'+
    '<div><strong>Expected</strong> · '+describeSet(expected)+'</div>'+
    '<div><strong>Selected</strong> · '+describeSet(selected)+'</div></div>'));
  if (!rows.length) return "";
  return '<details class="release-check" id="misses"><summary><span>Inspect the questions I missed</span><b>'+
    rows.length+'</b></summary>'+rows.join("")+'</details>';
}
