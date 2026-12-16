"""Layout and motion checks at the real form, including a first-visit race."""

import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from probe import url


with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    p = b.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
    p.set_default_timeout(10000)
    held, errors, requests = [], [], []
    p.route("**/v3/planner.onnx", lambda r: held.append(r))
    # Force the complete reader path. The smaller reader has a separate race check.
    p.route("**/v3/first.bin", lambda r: r.abort())
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.add_init_script("""
        window.animations=[];
        document.addEventListener("animationstart",e=>animations.push(e.animationName));
    """)
    p.goto(url, wait_until="domcontentloaded", timeout=60000)
    field = p.locator("#profile-prompt")
    field.fill("What is his current job?")
    field.press("Enter")
    p.wait_for_selector(".queued")
    field.fill("What are your biggest achievements?")
    p.wait_for_selector(".queued", state="detached")
    p.locator(".command-line button").click()
    p.wait_for_selector(".queued")
    before = p.locator("aside").bounding_box()["width"]
    assert len(held) == 1
    held[0].fulfill(path=Path("public/v3/planner.onnx"), content_type="application/octet-stream")
    p.wait_for_selector(".router-state.ready", timeout=60000)
    p.wait_for_selector(".claim", timeout=60000)
    p.context.set_offline(True)
    p.on("request", lambda req: requests.append(req.url))
    p.wait_for_timeout(700)
    assert p.locator(".claim").count() == 3
    assert all(
        token in p.locator(".profile-answer").inner_text()
        for token in ["47", "19", "Triton", "Slack"]
    )
    assert p.locator("aside figure").count() == 3
    overview = p.locator("aside").bounding_box()["width"]
    assert "mark-in" in p.evaluate("animations")
    assert overview > before + 20
    claim = p.locator(".claim").first
    claim.hover()
    p.wait_for_selector(".continuation")
    rest = p.locator(".continuation p").inner_text()
    claim.locator(".read-more").click()
    assert rest in claim.inner_text()
    claim.locator(".read-more").click()
    assert rest not in claim.inner_text()
    plot = p.locator("aside .stability")
    assert plot.locator(".kernel-chart i").count() == 69
    assert "2.038×" in plot.inner_text()
    plot.locator("input").press("End")
    assert "1.113×" in plot.inner_text()
    print("Startup queue, editing, source details and chart animation passed")
    p.mouse.move(1, 1)

    def reset():
        p.locator(".question-row button").click()
        p.wait_for_selector(".profile-answer", state="detached")

    def ask(q, keyboard=False):
        field.fill(q)
        p.evaluate("window.animations=[]")
        if keyboard:
            field.press("Enter")
        else:
            p.locator(".command-line button").click()
        p.wait_for_function(
            """q=>document.querySelector('.question-title')?.textContent===q
            && !!document.querySelector('.profile-answer')""",
            arg=q,
        )
        p.wait_for_timeout(500)

    reset()
    ask("How did Mistral tokenization change?")
    width = p.locator("aside").bounding_box()["width"]
    assert width > overview and p.locator(".measure .graph-line").count() == 4
    assert "compare-in" in p.evaluate("animations")

    def ratios():
        return p.locator(".measure .graph-line i").evaluate_all("""bars=>bars.map(el=>
            el.getBoundingClientRect().width/el.parentElement.getBoundingClientRect().width)""")

    assert all(abs(a - b) < 0.002 for a, b in zip(ratios(), [4.77 / 7.45, 1, 1, 29.5 / 37.7]))
    print("Column widths", before, overview, width, "and bar scales", ratios())
    reset()
    ask("What are your strengths?", keyboard=True)
    assert not p.evaluate("animations")
    p.emulate_media(reduced_motion="reduce")
    reset()
    ask("What measurable business impact has Rohit had?")
    assert not p.evaluate("animations")
    assert p.locator("aside .comparison-plot").count()
    for w in [1920, 1440, 1366, 1221, 1024, 851, 850, 768, 430, 390, 360, 320]:
        p.set_viewport_size({"width": w, "height": 800})
        p.wait_for_timeout(100)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), w
        assert p.locator(".claim").count() >= 2
        if w <= 850:
            assert p.locator(".inline-diagram").count() == p.locator(".claim").count()
            assert not p.locator("aside").count()
        else:
            assert p.locator("aside figure").count() == p.locator(".claim").count()
        clipped = p.locator(".diagram, .claim, .inline-diagram").evaluate_all(
            "els=>els.filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth])"
        )
        assert not clipped, (w, clipped)
    print("12 viewport widths, keyboard and reduced motion passed")
    p.set_viewport_size({"width": 1440, "height": 900})
    reset()
    p.locator("#xeal-ai").scroll_into_view_if_needed()
    p.wait_for_timeout(350)
    for article in p.locator("#xeal-ai dl>div").all():
        article.hover()
        p.wait_for_timeout(500)
        title = article.locator("dt").inner_text()
        figure = p.locator("#xeal-ai figure")
        print("Reading", title, "related", figure.locator("figcaption").all_text_contents())
        if title == "Quality and compliance":
            assert "97" in figure.inner_text() or "GxP" in figure.inner_text()
            p.screenshot(path="screenshots/role-focus.png")
    assert not errors and not requests, (errors, requests)
    b.close()
