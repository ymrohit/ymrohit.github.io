// A script-free article. The only interactive comparison is a radio group
// over recorded trials. No question in this page is sent to the worker.
import { escape, figure, table, bars } from "./study-figures.mjs";
import { missedSources, questions } from "./benchmark.mjs";
import { passed, scoreStudy } from "./conversation-metrics.mjs";

const fraction = m => m.matched+" / "+m.total;
const link = (href,text) => '<a href="'+escape(href)+'">'+escape(text)+'</a>';
const versions = {published:"Published", prototype:"Prototype"};
const topics = {reporting:"NHS reporting", controls:"Kernel Mint", qa:"Testing tools"};

// Show the exact short phrases in the two source records. A lack of evidence
// is a distinct outcome. Full replies remain available under the comparison.
function example(trials) {
  const question = trials.find(t => t.record==="reporting" && t.target==="97 tests")?.question;
  const rows = trials.filter(r => r.question===question);
  if (rows.map(r => r.record).join() !== Object.keys(topics).join())
    throw Error("Check the context example against the evidence");
  const notes = [
    "The NHS pipeline had 97 tests. The published reader picked a real number from my GPU project.",
    "The same 30 cases are right here. They checked the referee I used to test generated GPU code.",
    "I listed the tools I use, without a test count. The prototype declined to give a number.",
  ];
  const phrase = new Map(rows.map(r => [r.record,r.target]));
  function result(row,version) {
    const {sources,answer} = row[version];
    const value = phrase.get(sources[0]);
    if (sources.length && (sources.length !== 1 || !value || !answer.includes(value)))
      throw Error("Recorded reply changed");
    const ok = passed(row,version);
    return `<div class="replay-result" data-match="${ok}">
      <span>${versions[version]}${version==="prototype" ? " · unreleased" : ""}</span>
      <strong>${value ? escape(value) : "Declined"}</strong>
      <small>${ok ? (value ? "Correct project" : "No count given") : "Wrong project"}</small>
    </div>`;
  }
  function panel(row,i) {
    return `<div class="recorded-answers" data-title="${topics[row.record]}" id="replies-${row.record}" aria-labelledby="topic-${row.record}">
      <div class="replay-pair">${Object.keys(versions).map(v => result(row,v)).join("")}</div>
      <p>${notes[i]}</p>
      <details class="exact-replies"><summary>Read the exchange</summary>
        <dl><dt>Opening question</dt><dd>${escape(row.opening)}</dd>
        <dt>Both readers replied</dt><dd>${escape(row.openingAnswer)}</dd>
        <dt>Follow-up</dt><dd>${escape(row.question)}</dd>
        ${Object.entries(versions).map(([id,label]) =>
          `<dt>${label} reply</dt><dd>${escape(row[id].answer)}</dd>`).join("")}</dl>
      </details>
    </div>`;
  }
  return `<figure class="case-replay" id="example">
    <figcaption class="case-kicker">Recorded browser test</figcaption>
    <blockquote>“${escape(rows[0].question).replace(" that "," <mark>that</mark> ")}”</blockquote>
    <fieldset>
      <legend>Change the previous topic</legend>
      <div class="replay-choices">
        ${rows.map(({record},i) => `<input class="sr-only" type="radio" name="topic" id="pick-${record}"
          aria-controls="replies-${record}" ${i ? "" : "checked"}>
          <label id="topic-${record}" for="pick-${record}">${topics[record]}</label>`).join("")}
        <div class="replay-output" aria-live="polite" aria-atomic="true">${rows.map(panel).join("")}</div>
      </div>
    </fieldset>
  </figure>`;
}

function design({evidence,dialogue,manifest,coreCount}) {
  return `<section id="design">
    <h2>A whole portfolio under 50 MB</h2>
    <p>You can lose your connection halfway through a conversation and keep asking questions. To make that practical, I gave the whole site a budget of 50 million bytes. That includes the models, the runtime, the CV and every project page.</p>
    <p>I quantised the encoder’s linear layers to eight bits and packed the word embeddings into four bits per weight. A smaller reader can answer clear questions while those files load. Both run in your tab. The full reader uses ONNX Runtime and WebAssembly. External sources still need a connection.</p>
    <h3>How a question becomes an answer</h3>
    <ol class="reader-path">
      <li><strong>Find the subject</strong> A shared MiniLM encoder represents the question and ${evidence.length} public records. Two groups of attention models consider up to ${dialogue.window} previous exchanges. A separate reader uses the order you saw to interpret “the second one”.</li>
      <li><strong>Read the evidence</strong> For a closer comparison, ${manifest.planners.length} small planners examine ${coreCount} core records. Each reuses the same transformer block for ${manifest.planners[0].depth} passes. I can change the source text without retraining the planners.</li>
      <li><strong>Check the wording</strong> A small neural writer can assemble approved phrases. Code checks the quoted text and the direction of a change. If those checks fail, the site can quote the original record. Answers cite up to three sources.</li>
    </ol>
    <details class="release-check"><summary><span>What the page learns while you read</span></summary>
      <p>Opening a source tells the page more than pausing over it. A logistic model learns which subjects you explore. A second model uses recursive least squares to estimate whether you prefer summaries, methods, links or charts. The page can bring an example forward or give a chart more room without changing the sources selected for your answer.</p>
      <p>I wrote the plain-language explanations and tied each to its source. The reader’s weights stay fixed during a visit. You can reset preferences under <a href="/#learning">Adaptive view</a> and forget a conversation with Clear context. Reloading clears both.</p>
    </details>
  </section>`;
}

function releases({history,launch,suites,checks,now,conversations,evidence}) {
  const first=history[0], last=history.at(-1), total=first.all.total;
  return `<section id="releases">
    <h2>The first update made it worse</h2>
    <p>I rebuilt ${history.length} published releases from August to December 2026. I asked each the same ${total} questions. The first update expanded the collection from ${launch.versions[0].records} to ${launch.versions[1].records} records, yet the score fell from ${first.all.matched} to ${history[1].all.matched}. The first V3 reached ${history[2].all.matched}. The last three releases tied at ${last.all.matched}.</p>
    ${figure("From "+first.all.matched+" to "+last.all.matched+" matches in "+total+" questions",
      '<div class="history-bars">'+bars(history.map(v=>v.all.matched),history.map(v=>v.label),total)+'</div>'+
      table(["Shared test","Launch","Current"],[
        ["All questions",fraction(first.all),fraction(last.all)],
        ["Follow-ups",fraction(first.followups),fraction(last.followups)],
        ["Correct declines",fraction(first.unsupported),fraction(last.unsupported)]
      ]),
      'Each version ran in Chrome with its own public records and earlier answers. I counted the exact set of expected topics or a correct decline. The ten unsupported questions are included in the total. <a href="#questions">Inspect all '+total+' questions</a>.')}
    <p>When I switched from managed video analysis to the version that runs on a laptop, the launch model started talking about this website. The published reader found OpenSceneSense Ollama and stayed with it for a question about audio. On a follow-up about Dax dashboards, the launch model was right and the published reader declined.</p>
    <details class="release-check"><summary><span>How I compared different evidence sets</span></summary>
      <p>I chose 16 shared topics and fixed the questions and scoring key before the first comparison. Several records about one topic count once. Extra topics count as a miss. The results reflect changes to both the models and their records.</p>
      <p>Two records fell outside the original key. Grouping the launch router with this website and the independent code checker with KernelSmith would change the endpoints to 26 and 47. The gain stays at 21. I kept the original key.</p>
    </details>
  </section>
  <section id="checks">
    <h2>What the source tests missed</h2>
    <p>I also checked the exact records returned on five development sets. These include newer projects that the launch reader never saw. A model can pick the expected record and still fail to answer the question.</p>
    ${figure("Published reader · exact sources or correct declines",
      table(["Development test","Matches"],[
        ...suites.map(({label,total,exact})=>[escape(label),exact+" / "+total]),
        ["Total",checks.exact+" / "+checks.total],
      ]),
      'The reader declined '+checks.correct_declines+' of '+checks.unsupported+' unsupported requests. In the '+conversations+' scripted conversations, '+now.supported_exact+' turns matched the exact records and '+now.correct_declines+' were correct declines. I scored list references in the model’s original order, before personalisation.')}
    ${missedSources(suites,evidence)}
  </section>`;
}

// Each column pair represents the same follow-up after two different openings.
// The compact graphic stays in the article, separate from the homepage assets.
function outcomes(scores) {
  const {published,prototype,kept,supported} = scores;
  function plot(name,{matched,hits}) {
    const marks = hits.map((hit,i) => {
      const x = (i%20)*10 + Math.floor((i%20)/2)*3;
      const y = Math.floor(i/20)*15;
      return `<rect x="${x}" y="${y}" width="8" height="11" rx="1.25" class="${hit ? "hit" : "miss"}"/>`;
    });
    return `<div><span>${name}</span><strong>${matched} <small>/ ${supported}</small></strong>
      <svg viewBox="0 0 225 86" aria-hidden="true">${marks.join("")}</svg></div>`;
  }
  return figure("Did the reply contain the requested fact?",
    '<div class="answer-plots">'+plot("Published",published)+plot("Unreleased prototype",prototype)+'</div>',
    'Each pair of marks represents one question about two different records. Dark marks passed. The prototype kept all '+kept+' successes and added '+(prototype.matched-kept)+'.');
}

function followups({indirect,history,checks},scores) {
  const {data,published,prototype,supported,absent,losses} = scores;
  const {details,matched_both,matched_first} = indirect.counts;
  const {workers} = data;
  const current = history.at(-1);
  const hit = (model,mode) => model.otherOpenings[mode].endToEnd;
  return `<section id="follow-ups">
    <div class="case-kicker">Unreleased prototype</div>
    <h2>What happens when I leave the name out?</h2>
    <p>The published reader found the right record on ${matched_first} of ${details} named questions. When I asked for a detail without repeating the name, it kept the right record on both turns in just <strong>${matched_both} of ${details}</strong> cases.</p>
    <p>I trained a prototype to work out which earlier subject a question refers to. It can ask for clarification when two subjects fit. It then compares words in the question with words in a candidate passage and looks for a span that supports the answer. To fit a second reader in the download budget, I stored just the changes to the shared encoder weights.</p>
    <p>That raised the result to <strong>${scores.retained} of ${details}</strong>. The prototype recovered ${scores.gains} and lost ${losses.length}. After a question about Inkling, it drew a blank on “${escape(losses[0].question)}” Both readers still missed a question about the language used by UKPostCodeIO.</p>
    <details class="release-check"><summary><span>How the prototype did on the earlier tests</span></summary>
      ${table(["Test","Published","Prototype"],[
        ["Shared topics",fraction(current.all),scores.shared+" / "+current.all.total],
        ["Follow-ups in that test",fraction(current.followups),scores.followups+" / "+current.followups.total],
        ["Indirect follow-ups",matched_both+" / "+details,scores.retained+" / "+details],
        ["Development checks",checks.exact+" / "+checks.total,workers.prototype.routine.correct+" / "+checks.total]
      ])}
      <p>I reused these tests while developing the prototype. It returned the same text, actions and source lists on all ${checks.total} development checks. The indirect test scores only the chosen record and includes a separate set of ${indirect.counts.controls} controls without a single expected answer.</p>
    </details>
    <h3>One question, three different histories</h3>
    <p>I froze the prototype and wrote two more sets of 30 follow-ups. Each question followed two records with different answers and a third that lacked the requested detail. Each reader used its own first answer. Those answers matched across all ${data.trials.length} trials. The differences came on the follow-up, as in the <a href="#example">NHS example</a>.</p>
    ${outcomes(scores)}
    <p>To pass, the opening had to find the right record. The follow-up had to cite that record alone, include the target phrase and avoid unrelated actions. The prototype missed ${prototype.missedOpening} openings. After a correct opening, it gave no source ${prototype.noSource} times and selected other or extra evidence ${prototype.other} times.</p>
    <p>When the starting record lacked the detail, citations fell from <strong>${published.flagged} to ${prototype.flagged} of ${absent}</strong>. I flagged every citation for review. Some led to useful related evidence. Only ${prototype.trios} of ${absent} questions passed all three contexts with the prototype, up from ${published.trios}.</p>
    <details class="release-check"><summary><span>How phrasing and topic changes affected the result</span></summary>
      ${table(["Opening","Published","Prototype"],[
        ["Conversational",published.matched+" / "+supported,prototype.matched+" / "+supported],
        ...[["title","Exact title"],["decoy","Other title, then target"]].map(([key,label])=>[
          label,hit(workers.published,key)+" / "+supported,hit(workers.prototype,key)+" / "+supported])
      ])}
      <p>I repeated the same questions using the record title and then a competing topic followed by the title. These ${data.trials.length*3} runs per reader share ${absent} underlying questions. Their scores are related. I wrote the tests myself, and the topics overlap with training.</p>
      <p>In ${workers.published.twoTopics.n} separate two-topic scenarios, returning to the earlier topic improved from ${workers.published.twoTopics.earlier} to ${workers.prototype.twoTopics.earlier}. The prototype asked the right clarifying question ${workers.prototype.twoTopics.ask} times. Switching to a newly named topic slipped from ${workers.published.twoTopics.switch} to ${workers.prototype.twoTopics.switch}.</p>
      <p>A strict decline requires the correct opening and no citation, action or clarification on the next turn. A correct phrase can still appear inside an unhelpful reply. These tests measure the recorded behaviour of two readers. I have no visitor ratings from them.</p>
    </details>
    <details class="release-check"><summary><span>What if I change the evidence?</span></summary>
      <p>I changed one value in each of ${workers.prototype.changedValues.n} temporary records, supplying the earlier topic directly. To pass, a reader had to cite the right record and give the correct value both before and after the edit. The published reader passed ${workers.published.changedValues.both} pairs. The prototype passed ${workers.prototype.changedValues.both}.</p>
      <p>In a separate test I removed the sentence that contained the answer. The published reader still cited a source in ${workers.published.removeSentence.anyCitation} of ${workers.published.removeSentence.n} cases. The prototype did so in ${workers.prototype.removeSentence.anyCitation}. A citation could point to related evidence, so I use this as a prompt for review.</p>
    </details>
    <a class="study-download" href="/work/profile-reasoner/trials.json" download="profile-reasoner-trials.json">Download all ${data.trials.length} paired conversational trials (JSON) ↓</a>
  </section>`;
}

function gpuExample(trials) {
  const question = trials.find(r => r.record==="sample" && r.target==="RTX 4090")?.question;
  const rows = trials.filter(r => r.question===question);
  const names = ["Decoder check","Training run","Photo retakes"];
  if (rows.map(r=>r.record).join() !== "sample,allocation,photo" ||
      !passed(rows[0],"published") || passed(rows[1],"prototype") || !passed(rows[2],"prototype"))
    throw Error("Check the Halo comparison against the recorded replies");
  const value = reply => {
    if (!reply.sources.length && !reply.action && !reply.choices.length) return "Decline";
    const target = rows.find(r=>r.record===reply.sources[0])?.target;
    if (!target || reply.sources.length!==1 || !reply.answer.includes(target))
      throw Error("Missing GPU in the selected passage");
    return escape(target);
  };
  return figure("“"+question+"”",
    table(["Earlier topic","Published","Prototype"],rows.map((row,i) =>
      [names[i]+'<span class="gpu-key">Expected '+escape(row.target || "a decline")+'</span>',
       value(row.published),value(row.prototype)])),
    'The photo record gives no GPU. Only the prototype declined there. <a href="/work/halo/">Check the two Halo workloads</a>.');
}

function decisions({checks},scores) {
  const {data,published,prototype,supported} = scores;
  const {preferPrevious,removeQuestionMark,typing} = data.experiments;
  const {workers} = data;
  const mb = n => (n/1e6).toFixed(2)+" MB";
  return `<section id="trade-offs">
    <h2>Why the prototype is still an experiment</h2>
    <p>I checked Halo’s decoder on an RTX 4090 and measured training memory on an H200. Both readers found the right project and still named the wrong GPU for the training run.</p>
    ${gpuExample(data.trials)}
    <p>Before I switch readers, I want the model to check which workload, unit and comparison the question calls for. Each extra check also has a cost. The prototype fits the download budget, but its median reply took over six times as long.</p>
    ${figure("What the extra reading cost",
      table(["Measurement","Published","Prototype"],[
        ["Median reply",published.median+" ms",prototype.median+" ms"],
        ["95th percentile",published.p95+" ms",prototype.p95+" ms"],
        ["Whole site",mb(workers.published.staticBytes),mb(workers.prototype.staticBytes)],
      ]),
      'I timed '+data.trials.length+' follow-ups per reader after loading, on one desktop with Chrome '+data.chrome.split(".")[0]+' and one WebAssembly thread. These times exclude network and rendering. Sizes cover every uncompressed static file in the 18 December 2026 comparison builds, before this article.')}
    <h3>A higher score I turned down</h3>
    <p>I tried giving the previous title more weight. That recovered ${preferPrevious.hits-prototype.matched} more facts on the same questions, reaching ${preferPrevious.hits} of ${supported}. It also broke ${preferPrevious.changed} routine answers, bringing the development score down from ${checks.exact} to ${preferPrevious.routine} of ${checks.total}. I dropped that version.</p>
    <h3>A missing question mark</h3>
    <p>Removing just the final question mark dropped the prototype from ${prototype.matched} to ${removeQuestionMark} of ${supported} on the reused prompts. I tried a separate input model that also recognises swapped letters. On ${typing.questions} new, informal follow-ups it raised the score from ${typing.before} to ${typing.after}. It still cited a source in ${typing.flagged} of ${typing.absent} missing-detail cases. That sample is small, and neither experiment runs on the homepage.</p>
  </section>`;
}

export function reasonerArticle(input) {
  const {item,links,launchText,releases:versions} = input;
  const scores = scoreStudy(input);
  const index = [["example","One follow-up"],["design","Browser design"],["releases","Seven releases"],
    ["checks","Source checks"],["follow-ups","New prototype"],["trade-offs","Trade-offs"],
    ["sources","Sources"],["questions","All "+versions[0].predictions.length+" questions"]];
  return `<article class="case-article">
    <header class="case-opening">
      <div class="case-intro">
        <p class="case-kicker">${escape(item.title)} · Engineering case study</p>
        <h1>Can a portfolio follow&nbsp;a <em>conversation?</em></h1>
        <p>${escape(item.detail)}</p>
        <div class="case-actions"><a href="/#reasoner">Ask about my work →</a><a href="#releases">See the results ↓</a></div>
      </div>
      ${example(scores.data.trials)}
    </header>
    <details class="case-jump release-check">
      <summary>In this study</summary>
      <div>${index.map(([key,title]) => link("#"+key,title)).join("")}</div>
    </details>
    <div class="case-layout">
      <aside aria-label="Study contents"><div class="case-kicker">In this study</div>${index.map(([key,title]) => link("#"+key,title)).join("")}</aside>
      <div class="case-text">
        ${design(input)}
        ${releases(input)}
        ${followups(input,scores)}
        ${decisions(input,scores)}
        <section id="sources">
          <h2>Check my work</h2>
          <p>On the <a href="/#reasoner">homepage</a>, let the reader finish loading and disconnect from the network. Ask about Halo, then ask how warm throughput changed. Try another project. The public reader will answer locally. The prototype replies above are recordings.</p>
          <ul>${links.map(x => "<li>"+link(x.url,x.label+" ↗")+"</li>").join("")}</ul>
        </section>
        ${questions(launchText,versions)}
        <footer><a href="#example">Back to the example ↑</a><a href="/#profile-reasoner">Open this project →</a></footer>
      </div>
    </div>
  </article>`;
}
