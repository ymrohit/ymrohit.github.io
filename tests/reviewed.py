"""Withdrawals, changed statements and stale editorial readings in real Chrome."""

import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from entry import controls, opened, press
from probe import url


def run(browser, width):
    docs = json.loads(Path("public/v3/evidence.json").read_text())
    docs = [r for r in docs if r["id"] != "kernel"]
    byid = {r["id"]: r for r in docs}
    byid["speed"]["text"] = "This revised entry does not include a loading-time measurement."
    byid["dax"]["plain"]["text"] = "This statement has not been approved."
    byid["docathon"]["url"] = "https://example.org/changed"
    byid["inkling"]["text"] += " Revised."
    p, errors = opened(browser, width)
    p.add_init_script("""window.Worker=class extends Worker{
        constructor(...args){
          super(...args);
          this.addEventListener("message",({data})=>{
            if(data.type==="evidence")window.snapshot=data;
            if(data.type==="quick-ready")window.quick=true;
          });
        }
    }""")
    held = []
    p.context.route("**/v3/evidence.json*", lambda r: held.append(r))
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector(".results-link")
    press(p, ".results-link")
    assert p.locator(".claim").count() == 3
    assert len(held) == 1
    held.pop().fulfill(json=docs)
    p.wait_for_selector(".router-state.ready", timeout=95000)
    assert p.evaluate("!snapshot.current && !window.quick")
    served = {d["id"]: d for d in p.evaluate("snapshot.records")}
    assert "kernel" not in served
    for key in ["speed", "dax", "docathon", "inkling"]:
        assert not served[key].get("plain") and not served[key].get("feature"), key
    assert "figure" not in served["inkling"]["visual"]
    assert served["agents"]["plain"]
    assert not p.locator(".claim,.kernel-feature,.time-comparison,.results-link").count()
    assert "entry changed" in p.locator(".profile-answer").inner_text()
    press(p, ".answer-footer button")
    assert not p.locator(".kernel-feature,.time-comparison,.short-wait,.results-link").count()
    _, submit = controls(p)
    submit("Where should I start?")
    assert not p.locator(".profile-answer button", has_text="See three results").count()
    assert p.locator('.profile-answer a[href="#work"]').count()
    submit("What is Dax?")
    answer = p.locator(".profile-answer")
    assert "Dax" in answer.inner_text() and "not been approved" not in answer.inner_text()
    assert not answer.locator(".simpler").count()
    submit("Can you say that in plain English?")
    assert "Dax" in answer.inner_text() and "not been approved" not in answer.inner_text()
    assert not errors, errors
    p.context.close()
    print(
        width,
        "replaced text, stale plain reading, revised URL, withdrawal and prior navigation respected",
    )


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        run(b, 1440)
        run(b, 390)
        b.close()
