"""Collect geometry, never visitor data. Run against the local production preview.

Render public records with a test worker, sweep the permitted CSS widths and
record heights and graph spans for fitting a small two-column layout model.
"""

import argparse
import json
import os
from pathlib import Path
import random
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / ".training" / "geometry.json"
URL = os.getenv("PROFILE_URL", "http://127.0.0.1:4187/")
SCREENS = [
    (852, 720),
    (900, 900),
    (1024, 768),
    (1140, 790),
    (1216, 870),
    (1222, 740),
    (1280, 800),
    (1366, 768),
    (1440, 900),
    (1536, 864),
    (1680, 1050),
    (1920, 1080),
]
# Extra reference points replicate the original three hand-picked splits.
RATIOS = sorted([0.39, 0.41, 0.43, 0.45, 0.47, 0.49, 0.51, 0.53, 1 / 2.31, 1 / 2.13, 1.1 / 2.1])

FIXTURE = """
const docs = DOCS;
const fixtures = CASES;
self.onmessage = ({data})=>{
  if(data.type==="load") {
    self.postMessage({type:"index",vectors:{},records:docs});
    self.postMessage({type:"ready",records:docs.length});
  }
  if(data.type==="ask") {
    const sources = fixtures[data.question].map(id=>{
      const rec=docs.find(d=>d.id===id);
      return {...rec,sentence:rec.text,mode:"source"};
    });
    self.postMessage({type:"answered",id:data.id,sources,primary:sources[0].id,answer:""});
  }
}
"""

SWEEP = """
async ([qs, ratios])=>{
  const {geometry}=await import("/fixture-geometry.js");
  const frame=()=>new Promise(requestAnimationFrame);
  const field=document.querySelector("#profile-prompt");
  const spread=document.querySelector(".spread");
  const copy=document.querySelector("#reasoner");
  const rows=[];
  for (const [key,q] of qs.entries()) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,q);
    field.dispatchEvent(new Event("input",{bubbles:true}));
    await Promise.resolve();
    field.form.requestSubmit();
    for(let n=0;n<60;++n) {
      if(document.querySelector(".question-title")?.textContent===q && document.querySelector(".claim")) break;
      await frame();
    }
    if(document.querySelector(".question-title")?.textContent!==q) throw Error("No result for "+q);
    const proof=spread.querySelector("aside .proof");
    const features=geometry(spread);
    if(!features) throw Error("No evidence for "+q);
    const predicted=parseFloat(spread.style.getPropertyValue("--panel-share"));
    // Three fixed prototype splits supply the reference for the same HTML.
    const baseline=features[5]>1 ? 1/2.13 : features[14] ? 1.1/2.1 : 1/2.31;
    const splits=ratios.length ? ratios : [baseline,predicted];
    const samples=splits.map(r=>{
      spread.style.gridTemplateColumns="minmax(0,"+(1-r)+"fr) minmax(0,"+r+"fr)";
      const bars=[...proof.querySelectorAll(".graph-line > div, .kernel-chart")];
      return {
        ratio:r, text:copy.offsetHeight, graphic:proof.scrollHeight,
        below:Math.max(0, copy.offsetHeight+copy.getBoundingClientRect().top-innerHeight),
        scroll:Math.max(0, proof.scrollHeight-proof.clientHeight),
        clipping:Math.max(0,...[copy,proof,...spread.querySelectorAll(".claim,.graph-line,.diagram")].map(el=>el.scrollWidth-el.clientWidth-2)),
        bars:bars.length ? Math.min(...bars.map(el=>el.clientWidth)) : 0,
        panel:proof.clientWidth,
      }
    });
    spread.style.removeProperty("grid-template-columns");
    rows.push({key,features,samples});
  }
  return rows;
}
"""


def fixtures(docs):
    # Only the development prompts and self-contained text from public records.
    cases = {}
    for filename in ["tests/recruiter-dev.txt", "tests/conversation.txt", "ml/dev.txt"]:
        for line in (ROOT / filename).read_text().splitlines():
            targets, q, *_ = line.split("|")
            if targets != "-":
                cases[q] = targets.split()
    rng = random.Random(508)
    for doc in docs:
        q = rng.choice(
            [
                "Tell me about",
                "How would you explain",
                "Share examples of",
                "Can you give more detail on",
            ]
        )
        cases[f"{q} {doc['title']}?"] = [doc["id"]]
    keys = [doc["id"] for doc in docs]
    for doc in docs[::2]:
        related = [doc["id"]] + rng.sample([k for k in keys if k != doc["id"]], rng.choice([1, 2]))
        cases[f"What other work can I look at alongside {doc['title']}?"] = related
    return cases


def collect(check=False):
    assert urlparse(URL).hostname in {"127.0.0.1", "localhost", "::1"}
    docs = json.loads((ROOT / "public/v3/evidence.json").read_text())
    cases = fixtures(docs)
    script = FIXTURE.replace("DOCS", json.dumps(docs)).replace("CASES", json.dumps(cases))
    measurements = []
    prompts = [q for i, q in enumerate(cases) if not check or i % 5 == 3]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        page = browser.new_page(reduced_motion="reduce")
        page.route(
            "**/profile-worker.js*",
            lambda r: r.fulfill(body=script, content_type="text/javascript"),
        )
        page.route(
            "**/fixture-geometry.js",
            lambda r: r.fulfill(path=ROOT / "src/geometry.js", content_type="text/javascript"),
        )
        page.goto(URL)
        page.wait_for_selector(".router-state.ready")
        page.evaluate("document.fonts.ready")
        for width, height in SCREENS + (
            [(881, 680), (1152, 756), (1300, 700), (1568, 980)] if check else []
        ):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(120)
            rows = page.evaluate(SWEEP, [prompts, [] if check else RATIOS])
            measurements.extend(dict(screen=[width, height], **row) for row in rows)
            print(
                width,
                len(rows),
                len(measurements) * len(rows[0]["samples"]),
                "measurements",
                flush=True,
            )
        browser.close()
    if check:
        for i, name in enumerate(["Fixed reference", "Layout model"]):
            samples = [m["samples"][i] for m in measurements]
            assert all(s["ratio"] and 0.38999 <= s["ratio"] <= 0.53001 for s in samples)
            assert not any(s["clipping"] for s in samples)
            plots = [s["bars"] for s in samples if s["bars"] > 0]
            print(
                name,
                "mean plot width",
                round(sum(plots) / len(plots), 1),
                "mean content below fold",
                round(sum(s["below"] for s in samples) / len(samples), 1),
                "mean height",
                round(sum(s["text"] for s in samples) / len(samples), 1),
                "scrolled panels",
                sum(s["scroll"] > 0 for s in samples),
            )
        file = DATA.with_name("geometry-check.json")
        file.parent.mkdir(exist_ok=True)
        file.write_text(json.dumps(measurements) + "\n")
        return
    DATA.parent.mkdir(exist_ok=True)
    DATA.write_text(json.dumps(measurements) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--check", action="store_true", help="Measure the shipped JS on unseen examples"
    )
    collect(parser.parse_args().check)
