// Counts and dimensions of the answer that was just committed. No vocabulary,
// project keys, user history or inferred topic is available to the layout model.
export function geometry(spread) {
  const proof=spread.querySelector("aside .proof");
  const question=spread.querySelector(".question-title");
  if (!proof || !question) return null;
  const sizes=selector=>[...spread.querySelectorAll(selector)].map(el=>el.textContent.trim().length);
  const sum=ns=>ns.reduce((a,b)=>a+b,0);
  const max=ns=>Math.max(0,...ns);
  const count=selector=>proof.querySelectorAll(selector).length;
  const prose=sizes(".claim > p");
  const headings=sizes(".claim h2");
  const captions=sizes("aside figcaption, aside .report-name");
  const title=question.textContent.trim();
  const style=getComputedStyle(question);
  return [
    spread.clientWidth-parseFloat(getComputedStyle(spread).columnGap), innerHeight,
    parseFloat(style.fontSize), title.length, max(title.split(/\s+/).map(t=>t.length)),
    prose.length, sum(prose), max(prose), sum(headings), max(headings),
    max(sizes(".answer-sources a")), sum(captions), max(captions),
    proof.textContent.trim().length, count(".graph-line"), count(".kernel-chart i"),
    count(".tally i"), count(".steps span"), count(".tool-list span"),
    count(".chronicle li"), count(".honour-results div"), count(".comparison-plot"),
    count(".position-line"), count("select"), count("details"),
    sum(sizes("aside .steps, aside .tool-list, aside .chronicle")),
    max(sizes("aside .graph-line b, aside .evidence-stat b, aside .evidence-name b")),
  ];
}
