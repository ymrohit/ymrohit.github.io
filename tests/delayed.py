"""Hold the full model, then deliver the answer during active reading."""

import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright
from probe import url

CASES = [
    (1366, 768, "Experience"),
    (390, 844, "Experience"),
    (390, 844, "Writing"),
    (1366, 768, "Work"),
    (390, 844, "Stay"),
    (1366, 768, "Stay"),
    (320, 568, "Education"),
    (1366, 768, "Writing"),
    (390, 844, "Work"),
    (390, 844, "Study"),
    (390, 844, "Scroll"),
    (1366, 768, "Education"),
]


def check(browser, width, height, section):
    mobile = width <= 600
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        locale="en-GB",
        is_mobile=mobile,
        has_touch=mobile,
        service_workers="block",
    )
    p = ctx.new_page()
    p.set_default_timeout(12000)
    errors, held = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    # Deliberately make the compact model unavailable. Test the slower path
    # with the same prompt shown to a visitor, even if it usually resolves early.
    ctx.route("**/v3/first.bin*", lambda r: r.abort())
    ctx.route("**/v3/planner.onnx*", lambda r: held.append(r), times=1)
    p.goto(url, wait_until="domcontentloaded", timeout=60000)
    p.evaluate("document.fonts.ready")
    for _ in range(250):
        if held:
            break
        p.wait_for_timeout(80)
    assert len(held) == 1, (p.url, errors)

    def choose(loc):
        (loc.tap if mobile else loc.click)()

    choose(p.locator(".prompt-starters button"))
    p.locator(".queued").wait_for()
    target = section.lower()
    if section == "Stay":
        target = "reasoner"
    elif section == "Scroll":
        target = "experience"
        p.mouse.wheel(0, 2500)
    else:
        if section == "Study":
            target = "work"
        choose(p.locator('nav[aria-label="Main"] a[href="#' + target + '"]'))
        if section == "Study":
            p.wait_for_timeout(320)
            choose(p.locator(".work-row").first)
            target = p.locator('article:has(.work-row[aria-expanded="true"])').first.get_attribute(
                "id"
            )

    def snapshot():
        p.wait_for_timeout(1100)
        return p.evaluate(
            """id=>{
          const node=document.getElementById(id);
          const {top,bottom}=node.getBoundingClientRect();
          const active=document.activeElement;
          return {hash:location.hash,y:scrollY,top,bottom,visible:bottom>0&&top<innerHeight,
          wide:document.documentElement.scrollWidth>innerWidth,
          open:document.querySelector('article:has(.work-row[aria-expanded="true"])')?.id||null,
          answers:document.querySelectorAll('.profile-answer .claim').length,
          focus:[active.tagName,active.id,active.getAttribute('href'),active.className],
          notice:!!document.querySelector('.answer-notice')}
        }""",
            target,
        )

    before = snapshot()
    held.pop().continue_()
    p.wait_for_selector(".router-state.ready", timeout=95000)
    p.wait_for_selector(".claim", timeout=40000)
    after = snapshot()
    assert after["answers"] and not before["answers"]
    assert not errors and not before["wide"] and not after["wide"], errors
    delta = round(after["top"] - before["top"], 2)
    same = all(before[k] == after[k] for k in ["hash", "open", "focus"])
    ok = after["y"] == 0 if section == "Stay" else abs(delta) <= 3 and same and after["notice"]
    if section == "Experience" and after["notice"]:
        choose(p.locator(".answer-notice"))
        p.wait_for_selector(".answer-notice", state="detached")
        assert p.evaluate("scrollY===0 && document.activeElement.matches('.question-title')")
    print(width, section, delta, ok, "" if ok else (before, after), flush=True)
    ctx.close()
    return dict(
        width=width, height=height, section=section, before=before, after=after, delta=delta, ok=ok
    )


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        results = []
        for case in CASES:
            results.append(check(browser, *case))
            if os.getenv("REPORT"):
                Path(os.environ["REPORT"]).write_text(json.dumps(results, indent=2))
        browser.close()
    assert all(row["ok"] for row in results)
    print("Preserved position and focus across", len(results), "delayed answers")
