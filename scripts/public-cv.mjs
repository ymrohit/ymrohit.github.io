// Offline PDF input. No browser state, live app markup or private documents.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { summary } from "./profile.mjs";

const pdf="public/rohit-yelukati-mahendra-cv.pdf";
const font=readFileSync("node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2").toString("base64");
const style=readFileSync("src/print.css","utf8");
const records=JSON.parse(readFileSync("public/v3/evidence.json","utf8"));
const sheet=summary(records).replaceAll('href="/work/', 'href="https://ymrohit.com/work/');
const html=[
  '<!doctype html><html lang="en-GB"><head><meta charset="utf-8">',
  '<title>Rohit Yelukati Mahendra | Applied AI Engineer</title><style>',
  '@font-face{font-family:Manrope;font-style:normal;font-weight:200 800;src:url(data:font/woff2;base64,'+font+') format("woff2")}',
  ':root{--ink:#151812;--accent-strong:#2d5510;--muted:#52594d;--line:#dce2d7}',
  '*{box-sizing:border-box}body{margin:0;color:var(--ink);font-family:Manrope,sans-serif}a{text-decoration:none}',
  style,'</style></head><body>',sheet,'</body></html>'
].join("\n");
const digest=data=>createHash("sha256").update(data).digest("hex");
if (process.argv.includes("--html")) process.stdout.write(html);
else {
  const saved=readFileSync(pdf);
  const metadata={source:digest(html),pdf:digest(saved)};
  if (process.argv.includes("--hashes")) console.log(JSON.stringify(metadata,null,2));
  else {
    const snapshot=JSON.parse(readFileSync("scripts/cv-release.json","utf8"));
    if (snapshot.source!==metadata.source || snapshot.pdf!==metadata.pdf)
      throw Error("Public CV changed. Regenerate with python scripts/render_cv.py and review the single page.");
    console.log("Public CV checked against the printable source.");
  }
}
