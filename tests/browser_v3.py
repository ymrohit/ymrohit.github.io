from playwright.sync_api import sync_playwright
import os
from pathlib import Path

url = os.getenv("PROFILE_URL", "http://127.0.0.1:4187/")
with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    p = b.new_page(viewport={"width": 1440, "height": 950}, reduced_motion="reduce")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    p.goto(url, wait_until="domcontentloaded", timeout=30000)
    p.wait_for_selector(".router-state.ready", timeout=45000)
    p.set_default_timeout(6500)
    shots = Path("screenshots")
    shots.mkdir(exist_ok=True)

    def snap(name):
        p.screenshot(path=str(shots / (name + ".png")))

    snap("desktop-v3")
    assert p.locator(".work-item").count() == 7
    assert p.locator("#experience article").count() == 3
    examples = set()
    for i in range(4):
        examples.add(p.locator(".prompt-starters button").inner_text())
        p.locator(".prompt-starters button").click()

        p.wait_for_selector(".profile-answer")
        print("prompt", i, p.locator(".profile-answer").inner_text()[:90])
        assert p.locator(".claim").count() > 0
        p.locator(".answer-footer button").click()
    assert len(examples)==4,examples
    p.locator("#profile-prompt").fill("What did he optimize in Halo?")
    p.locator("#profile-prompt").press("Enter")
    p.wait_for_selector(".claim")
    p.locator(".local-router").scroll_into_view_if_needed()
    snap("answer-v3")
    p.locator(".answer-footer button").click()
    for w in [1440, 1024, 390, 320]:
        p.set_viewport_size({"width": w, "height": 900})
        p.wait_for_timeout(250)
        if w == 390:
            p.evaluate("window.scrollTo(0,0)")
            snap("phone-v3")
        for i, item in enumerate(p.locator(".work-item").all()):
            item.locator(".work-row").click()
            p.wait_for_timeout(80)
            assert p.locator(".proof").is_visible()
            bad = item.evaluate(
                "n=> [n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight]"
            )
            assert max(bad) <= 3, (w, i, bad)
            if i == 0 and w in [1440, 390]:
                item.scroll_into_view_if_needed()
                snap("work-" + str(w))
            item.locator(".work-row").click()
        assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth"), w
    assert not errors, errors
    print("UI passed")
    b.close()
