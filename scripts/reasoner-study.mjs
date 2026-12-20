// A script-free article. The only interactive comparison is a radio group
// over recorded trials. No question in this page is sent to the worker.
import { escape, figure, table, bars } from "./study-figures.mjs";
import { missedSources, questions } from "./benchmark.mjs";
import { passed, scoreStudy } from "./conversation-metrics.mjs";

const fraction = m => m.matched+" / "+m.total;
const link = (href,text) => '<a href="'+escape(href)+'">'+escape(text)+'</a>';
const versions = {previous:"List reader", current:"Current"};
const topics = {reporting:"NHS reporting", controls:"Kernel Mint", qa:"Testing tools"};

// Show the exact short phrases in the two source records. A lack of evidence
// is a distinct outcome. Full replies remain available under the comparison.
function example(trials) {
  const question = trials.find(t => t.record==="reporting" && t.target==="97 tests")?.question;
  const rows = trials.filter(r => r.question===question);
  if (rows.map(r => r.record).join() !== Object.keys(topics).join())
    throw Error("Check the context example against the evidence");
  const notes = [
    "The NHS pipeline had 97 tests. My previous reader picked a real number from my GPU project.",
    "The same 30 cases are right here. They checked the referee I used to test generated GPU code.",
    "I listed the tools I use, without a test count. The current reader declined to give a number.",
  ];
  const phrase = new Map(rows.map(r => [r.record,r.target]));
  function result(row,version) {
    const {sources,answer} = row[version];
    const value = phrase.get(sources[0]);
    if (sources.length && (sources.length !== 1 || !value || !answer.includes(value)))
      throw Error("Recorded reply changed");
    const ok = passed(row,version);
    return `<div class="replay-result" data-match="${ok}">
      <span>${versions[version]}</span>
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
      <li><strong>Check the follow-up</strong> When a question points back, the model compares the previous subject with the new result. It checks whether the same words support the answer with and without a title. When two subjects fit, you can choose one or simply type a reply.</li>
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
    <p>I rebuilt ${history.length} published releases from August to December 2026. I asked each the same ${total} questions. The first update expanded the collection from ${launch.versions[0].records} to ${launch.versions[1].records} records, yet the score fell from ${first.all.matched} to ${history[1].all.matched}. The first V3 reached ${history[2].all.matched}. Three versions then tied at ${history.at(-2).all.matched}. The conversation reader reached ${last.all.matched}.</p>
    ${figure("From "+first.all.matched+" to "+last.all.matched+" matches in "+total+" questions",
      '<div class="history-bars">'+bars(history.map(v=>v.all.matched),history.map(v=>v.label),total)+'</div>'+
      table(["Shared test","Launch","Current"],[
        ["All questions",fraction(first.all),fraction(last.all)],
        ["Follow-ups",fraction(first.followups),fraction(last.followups)],
        ["Correct declines",fraction(first.unsupported),fraction(last.unsupported)]
      ]),
      'Each version ran in Chrome with its own public records and earlier answers. I counted the exact set of expected topics or a correct decline. The ten unsupported questions are included in the total. <a href="#questions">Inspect all '+total+' questions</a>.')}
    <p>When I switched from managed video analysis to the version that runs on a laptop, the launch model started talking about this website. The current reader found OpenSceneSense Ollama. It also recovered a question about Dax dashboards that the previous reader declined. But when I switched from a clinical tool to the Django platform, it added an extra topic and lost a point.</p>
    <details class="release-check"><summary><span>How I compared different evidence sets</span></summary>
      <p>I chose 16 shared topics and fixed the questions and scoring key before the first comparison. Several records about one topic count once. Extra topics count as a miss. The results reflect changes to both the models and their records.</p>
      <p>Two records fell outside the original key. Grouping the launch router with this website and the independent code checker with KernelSmith would change the endpoints to 26 and 52. The gain stays at 26. I kept the original key.</p>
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
  const {previous,current,kept,supported} = scores;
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
    '<div class="answer-plots">'+plot("List reader",previous)+plot("Current",current)+'</div>',
    'Each pair of marks represents one question about two different records. Dark marks passed. The current reader kept all '+kept+' successes and added '+(current.matched-kept)+'.');
}

function followups({indirect,history,checks},scores) {
  const {data,archive,previous,current,supported,absent,branches,openings} = scores;
  const {details,matched_both,matched_first} = indirect.counts;
  const earlier = history.at(-2), latest = history.at(-1);
  const first = archive.workers.published;
  return `<section id="follow-ups">
    <div class="case-kicker">Conversation reader</div>
    <h2>What happens when I leave the name out?</h2>
    <p>My previous reader kept the right source on both turns in <strong>${scores.initial} of ${details}</strong> conversations. My current reader found it on ${matched_first} opening questions and kept it on <strong>${matched_both} of ${details}</strong> follow-ups. I asked for a detail without repeating the project name.</p>
    <p>The prototype reached ${scores.intermediate} of ${details}. It lost one answer the previous version knew. After a question about Inkling, “What amount of memory did that save?” drew a blank. Both readings of the passage pointed at the same figure. A low confidence score overruled them.</p>
    <p>I now check whether a second lookup with the subject supplied agrees with the original choice. When the reference is clear and the models also agree on the exact passage, the reader can keep that answer. Here it gives the <a href="/work/halo/">57.74% drop in peak GPU allocation</a>. It still misses a question about the language used by UKPostCodeIO.</p>
    <details class="release-check"><summary><span>Where the gains came from</span></summary>
      ${table(["Test","List reader","Current"],[
        ["Shared topics",fraction(earlier.all),fraction(latest.all)],
        ["Follow-ups in that test",fraction(earlier.followups),fraction(latest.followups)],
        ["Indirect follow-ups",scores.initial+" / "+details,scores.retained+" / "+details],
        ["Development checks",checks.exact+" / "+checks.total,checks.exact+" / "+checks.total]
      ])}
      <p>The new reader gained ${scores.gains} indirect matches and lost ${scores.losses.length}. This test counts only source selection. A further ${indirect.counts.controls} prompts include topic switches and missing details without a single expected answer. I kept those out of the score.</p>
      <p>I reused the development tests while improving the reader. It returned the same text, actions and sources in the same order on all ${checks.total} checks.</p>
    </details>
    <h3>One question, three different histories</h3>
    <p>I wrote ${absent} harder follow-ups after freezing the first prototype. I asked each about two records with different answers and a third missing the detail. Both readers used their own first replies. Those replies matched in all ${data.trials.length} trials.</p>
    ${outcomes(scores)}
    <p>I used the original misses to improve the reader. This is a repeat test. A pass requires the right opening, a single correct source on the follow-up, the target phrase in the reply and no unrelated action.</p>
    <p>The current reader still missed ${supported-current.matched} of ${supported} answerable cases. It started on the wrong record ${current.missedOpening} times. After a correct opening it gave no source ${current.noSource} times and selected other or extra evidence ${current.other} times.</p>
    <p>When the starting record lacked the detail, citations fell from <strong>${previous.flagged} to ${current.flagged} of ${absent}</strong>. I flag those for review because a related source may help or may give an unrelated answer. The current reader passed all three contexts for ${current.trios} questions, up from ${previous.trios}.</p>
    <details class="release-check"><summary><span>How wording and topic switches affected the result</span></summary>
      ${table(["Opening","List reader","Current"],[
        ["Conversational",previous.matched+" / "+supported,current.matched+" / "+supported],
        ...[["title","Exact title"],["decoy","Other title, then target"]].map(([key,label])=>[
          label,first.otherOpenings[key].endToEnd+" / "+supported,openings[key]+" / "+supported])
      ])}
      <p>The other openings use the same ${supported} supported cases. In the last row I also required the distracting topic to open correctly. The tests share wording and public records, so their scores are related.</p>
      <p>In ${branches.n} separate two-topic conversations, returning to the earlier topic improved from ${first.twoTopics.earlier} to ${branches.earlier}. The reader asked for clarification ${branches.ask} times. It followed each choice by button and typed reply. Switching to a new subject fell from ${first.twoTopics.switch} to ${branches.switch}.</p>
      <p>I count a strict decline only when the first reply chose the right record and the follow-up gave no citation, action or clarification. A correct phrase can still appear in a poor answer. These are scripted tests. I have no visitor ratings from them.</p>
    </details>
    ${grounding(scores)}
    <a class="study-download" href="/work/profile-reasoner/trials.json" download="profile-reasoner-trials.json">Download all ${data.trials.length} paired conversational trials (JSON) ↓</a>
  </section>`;
}

function grounding(scores) {
  const before=scores.archive.workers.published, after=scores.grounding;
  return `<details class="release-check"><summary><span>What if I change the evidence?</span></summary>
    <p>I replaced one value at a time in ${after.changedValues.n} temporary copies, supplying the earlier topic directly. To pass, the reader had to cite the right record and give the correct value both before and after the edit. The previous reader passed ${before.changedValues.both} pairs and the current reader passed ${after.changedValues.both}.</p>
    <p>I also removed the sentence containing the answer. The previous reader still cited a source in ${before.removeSentence.anyCitation} of ${after.removeSentence.n} cases. The current reader did so in ${after.removeSentence.anyCitation}. A related source might still be useful, so these cases need individual review.</p>
  </details>`;
}

function gpuExample(trials) {
  const question = trials.find(r => r.record==="sample" && r.target==="RTX 4090")?.question;
  const rows = trials.filter(r => r.question===question);
  const names = ["Decoder check","Training run","Photo retakes"];
  if (rows.map(r=>r.record).join() !== "sample,allocation,photo" ||
      !passed(rows[0],"previous") || !passed(rows[1],"current") || !passed(rows[2],"current") || passed(rows[1],"previous") || passed(rows[2],"previous"))
    throw Error("Check the Halo comparison against the recorded replies");
  const value = reply => {
    if (!reply.sources.length && !reply.action && !reply.choices.length) return "Decline";
    const target = rows.find(r=>r.record===reply.sources[0])?.target;
    if (!target || reply.sources.length!==1 || !reply.answer.includes(target))
      throw Error("Missing GPU in the selected passage");
    return escape(target);
  };
  return figure("“"+question+"”",
    table(["Earlier topic","List reader","Current"],rows.map((row,i) =>
      [names[i]+'<span class="gpu-key">Expected '+escape(row.target || "a decline")+'</span>',
       value(row.previous),value(row.current)])),
    'The photo record gives no GPU. The current reader declined there. <a href="/work/halo/">Check the two Halo workloads</a>.');
}

function decisions({checks},scores) {
  const {data,archive,previous,current,prototype,supported,openings} = scores;
  const {preferPrevious,typing} = archive.experiments;
  return `<section id="trade-offs">
    <h2>The right number for the wrong experiment</h2>
    <p>I checked Halo’s decoder on an RTX 4090 and measured training memory on an H200. The previous reader picked the decoder’s GPU for both. So did the original prototype. Both answers came from a real Halo record.</p>
    ${gpuExample(data.trials)}
    <p>A strong match on the latest question could pull the reader away from the experiment under discussion. When the follow-up clearly points back, I now compare both passages. The earlier source can win if the models agree on the supporting words and that passage scores well above the alternative.</p>
    <h3>What the extra reading costs</h3>
    <p>I store the difference between the two encoders along with the smaller models in a single file. Moving weights out of JavaScript saved about 410 kB. If this file fails to load, the previous planner remains available. Checking each passage takes longer.</p>
    ${figure("Time to answer a follow-up",
      table(["Measurement","List reader","Current"],[
        ["Median reply",previous.median+" ms",current.median+" ms"],
        ["95th percentile",previous.p95+" ms",current.p95+" ms"],
      ]),
      'I alternated the two readers on '+data.trials.length+' follow-ups each after loading, on one desktop with Chrome '+data.chrome.split(".")[0]+' and one WebAssembly thread. Times exclude network and rendering.')}
    <h3>A higher score I turned down</h3>
    <p>I tried giving the previous title more weight. That recovered ${preferPrevious.hits-prototype.matched} more facts than the original prototype, reaching ${preferPrevious.hits} of ${supported}. It also broke ${preferPrevious.changed} routine answers, bringing the score down from ${checks.exact} to ${preferPrevious.routine} of ${checks.total}. I dropped that version.</p>
    <h3>A missing question mark</h3>
    <p>Removing just the final question mark dropped the current reader from ${current.matched} to ${openings.unpunctuated} of ${supported} on the same prompts. In an earlier experiment I tried a separate input model that also recognises swapped letters. On ${typing.questions} new informal follow-ups it raised the score from ${typing.before} to ${typing.after}. It still cited a source in ${typing.flagged} of ${typing.absent} missing-detail cases. That small experiment remains offline.</p>
  </section>`;
}

export function reasonerArticle(input) {
  const {item,links,launchText,releases:versions} = input;
  const scores = scoreStudy(input);
  const index = [["example","One follow-up"],["design","Browser design"],["releases","Eight releases"],
    ["checks","Source checks"],["follow-ups","Follow-ups"],["trade-offs","Trade-offs"],
    ["sources","Sources"],["questions","All "+versions[0].predictions.length+" questions"]];
  return `<article class="case-article" id="article">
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
          <p>On the <a href="/#reasoner">homepage</a>, let the reader finish loading and disconnect from the network. Ask about Halo, then ask how warm throughput changed. Try another project. Your questions run locally. The comparisons above are recorded replies from the previous and current readers.</p>
          <ul>${links.map(x => "<li>"+link(x.url,x.label+" ↗")+"</li>").join("")}</ul>
        </section>
        ${questions(launchText,versions)}
        <footer><a href="#example">Back to the example ↑</a><a href="/#profile-reasoner">Open this project →</a></footer>
      </div>
    </div>
  </article>`;
}
