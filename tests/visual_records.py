"""Rendering fixtures only. Deliver every cited record to the React interface.

These checks isolate clipping and chart errors from the live-model tests.
The substitute worker exists in this Playwright session only.
"""

from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright
from probe import url


def run(page):
    docs = json.loads(Path("public/v3/evidence.json").read_text())
    fixture = """
    const docs = RECORDS;
    self.onmessage = ({data})=>{
      if(data.type==="load") {
        self.postMessage({type:"index",vectors:{},records:docs});
        self.postMessage({type:"ready",records:docs.length});
      }
      if(data.type==="ask") {
        const sources = data.question.split(" ").map(id=>{
          const rec=docs.find(d=>d.id===id);
          return {...rec,sentence:rec.text,mode:"source"};
        });
        self.postMessage({type:"answered",id:data.id,sources,primary:sources[0].id,answer:""});
      }
    }""".replace("RECORDS", json.dumps(docs))
    page.route(
        "**/profile-worker.js*", lambda r: r.fulfill(body=fixture, content_type="text/javascript")
    )
    errors, clipped = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    page.wait_for_selector(".router-state.ready", timeout=10000)
    keys = [r["id"] for r in docs]
    queries = keys + [" ".join(keys[i : i + 3]) for i in range(0, len(keys), 3)]
    for w in [320, 390, 851, 1221, 1440]:
        page.set_viewport_size({"width": w, "height": 800})
        page.wait_for_timeout(120)
        bad = page.evaluate(
            """async qs=>{
          const exercise=async q=>{
            const field=document.querySelector("#profile-prompt");
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,q);
            field.dispatchEvent(new Event("input",{bubbles:true}));
            await Promise.resolve();
            field.form.requestSubmit();
            for(let n=0;n<60;++n){
              if(document.querySelector(".question-title")?.textContent===q && document.querySelector(".claim")) break;
              await new Promise(requestAnimationFrame);
            }
            if(document.querySelector(".question-title")?.textContent!==q) throw Error("No result for "+q);
            const els=[...document.querySelectorAll(".claim,.inline-diagram,.diagram,.proof,.finding,.graph-line,.measure,.evidence-stat,.summary-plot,.tally,.chronicle,.tool-list,.honour-results,.steps,.evidence-name,.stability,.operator-readout,.applied-tools a,.article-figure,.shape-grid,.heatmap,.control-list,.comparison-plot,.shape-readout,.figure-switch,.seed-plot,.layer-checks,.tile-path,.chapters,.batching-view,.loss-chart,.loss-readout,.trial-series,.policy-path,.replication-table,.study-index,.reading-samples,.reading-sample,.sample-findings,.mini-caption,.workload-table,.workload-link,.sample-links")];
            const issues=els.filter(e=>e.scrollWidth>e.clientWidth+3).map(e=>[e.className,e.scrollWidth-e.clientWidth]);
            if(document.documentElement.scrollWidth>innerWidth+1) issues.push(["page",document.documentElement.scrollWidth-innerWidth]);
            if(document.querySelectorAll(".claim").length!==q.split(" ").length) issues.push(["rows",0]);
            if(innerWidth>850 && !document.querySelector("aside .proof")) issues.push(["missing panel",0]);
            if(innerWidth<=850) for (const row of document.querySelectorAll(".claim")) {
              const illustration = row.querySelector(".inline-diagram");
              if (row.dataset.visual!=="terms" && !illustration) issues.push(["missing mobile plot",0]);
              if (row.dataset.visual==="terms" && (illustration?.querySelector(".tool-list") || !row.querySelector("p")?.textContent.trim())) issues.push(["duplicated or missing terms",0]);
            }
            return issues;
          };
          const bad=[];
          for(const q of qs){
            const errors=await exercise(q);
            if(errors.length) bad.push([q,errors]);
          }
          return bad;
        }""",
            queries,
        )
        if bad:
            clipped.append([w, bad])
        print(w, len(queries), "fixtures", len(bad), "clipped", bad[:8])
    assert not errors and not clipped, (errors, clipped)


with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    run(b.new_page(reduced_motion="reduce"))
    b.close()
