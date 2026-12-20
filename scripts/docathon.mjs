import { escape, figure } from "./study-figures.mjs";

// These are the review links in the official PyTorch Docathon results.
// Keep this editorial reading list separate from the browser model.
const reviews = [
  ["PyTorch", "pytorch", [183460,183352,183338,183332,183331,182958,182708,182681,182680,182589,182588,182559,182556,182543]],
  ["ExecuTorch", "executorch", [19518,19385,19338]],
  ["Tutorials", "tutorials", [3881]],
  ["Website", "pytorch.github.io", [2074]],
];
const pull = (repo, number) => "https://github.com/pytorch/"+repo+"/pull/"+number;
const link = ({url, label}) => '<a href="'+escape(url)+'">'+escape(label)+'</a>';

export const docathon = {
  headline: "What I changed in the PyTorch docs",
  description: "Rohit Yelukati Mahendra won the 2026 PyTorch Docathon with 47 points. Explore his work on Python source links, training examples and mobile computer vision.",
  sources: [
    { label: "Source links for Python bindings", url: pull("pytorch",182559) },
    { label: "Neural Networks tutorial", url: pull("tutorials",3881) },
    { label: "Mobile vision examples", url: pull("executorch",19518) },
  ],
};

export function docathonArticle(item) {
  const [source,tutorial,vision] = docathon.sources;
  const groups = reviews.map(([name,repo,ids]) =>
    '<div><dt>'+name+'</dt><dd>'+ids.map(number =>
      '<a href="'+pull(repo,number)+'">#'+number+'</a>').join(" ")+'</dd></div>');
  return [
    '<article id="article">',
    '<p class="eyebrow">'+escape(item.title)+'</p>',
    '<h1>'+docathon.headline+'</h1>',
    '<p class="study-result" id="result">I won the 2026 PyTorch Docathon with 47 points. I led the PyTorch repository with 31 points and shared first place for ExecuTorch with 12.</p>',
    '<p>The <a href="'+escape(item.sourceUrl)+'">official global leaderboard</a> lists me as <a href="https://github.com/ymrohit">ymrohit</a>. Here are three problems I worked on during the event.</p>',
    '<h2 id="source-links">A missing link to the source</h2>',
    '<p>When I read an API reference, I often want to see how the function is defined. For <code>torch.nn.functional.linear</code>, Python’s inspection tools could miss the line where PyTorch attaches documentation to a compiled function.</p>',
    '<p>I added a fallback to the documentation builder. If inspection fails, it looks for the assignment in the Python module. The source link can then take the reader to that exact line. '+link(source)+' ↗</p>',
    '<h2 id="tutorial">Updating weights in a training loop</h2>',
    '<p>In the neural networks tutorial, a manual update used <code>.data</code>. I rewrote the example using <code>torch.no_grad()</code> so a reader can see exactly where PyTorch stops tracking operations for gradients. I also explained why the example clears gradients on the network before introducing the optimiser. '+link(tutorial)+' ↗</p>',
    '<h2 id="mobile-vision">From camera pixels to a tensor</h2>',
    '<p>A phone camera gives you an image. A model expects a tensor with a particular size, pixel range and channel order. I documented the conversion from Android bitmaps and iOS images, including where to crop and normalise pixels. I also covered how to interpret outputs for classification, detection and segmentation. '+link(vision)+' ↗</p>',
    figure("Review the contributions", '<dl class="review-links">'+groups.join("")+'</dl>',
      'These are the pull requests linked from the <a href="'+escape(item.sourceUrl)+'">competition results</a>. Each number opens the public discussion and code changes.'),
    '<a class="text-link" href="/cv/">Read my CV →</a>',
    '</article>',
  ].join("\n");
}
