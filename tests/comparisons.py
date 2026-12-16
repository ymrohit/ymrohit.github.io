"""Check the opening comparison and three research decisions on the actual page."""

import os
from playwright.sync_api import sync_playwright
from probe import url


def run(browser, width, touch=False, reduce=True, scale=1):
    context = browser.new_context(
        viewport=dict(width=width, height=450 if scale == 2 else 870),
        has_touch=touch,
        is_mobile=touch,
        device_scale_factor=scale,
        reduced_motion="reduce" if reduce else "no-preference",
    )
    p = context.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector(".router-state.ready", timeout=60000)
    p.evaluate("document.fonts.ready")
    p.set_default_timeout(6000)
    context.set_offline(True)
    context.on("request", lambda r: errors.append(r.url))

    def layout():
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")

    def activate(node):
        if touch:
            node.tap()
        else:
            node.focus()
            node.press("Enter")

    def button_at_rest(node):
        if not touch:
            node.focus()
        node.scroll_into_view_if_needed()
        p.wait_for_timeout(230)
        y = node.bounding_box()["y"]
        activate(node)
        p.wait_for_timeout(230)
        delta = abs(node.bounding_box()["y"] - y)
        assert delta <= 3, (width, node.inner_text(), delta, y, node.bounding_box())
        layout()
        return delta

    layout()
    if p.locator(".short-wait button:visible").count():
        activate(p.locator(".short-wait button:visible"))
    track = p.locator(".time-comparison:visible")
    slider = track.locator("input[type=range]")
    assert (slider.get_attribute("max"), slider.input_value()) == ("10", "2")
    assert all(x in track.inner_text() for x in ["5–10 seconds", "1–2 seconds", "Waiting", "Ready"])
    assert "Before, Waiting. After, Ready" in slider.get_attribute("aria-valuetext")
    slider.press("Home")
    assert slider.get_attribute("aria-valuetext").count("Waiting") == 2
    slider.press("End")
    assert slider.get_attribute("aria-valuetext").count("Ready") == 2
    slider.press("ArrowLeft")
    assert slider.input_value() == "9.9"
    slider.press("Home")
    for _ in range(10):
        slider.press("ArrowRight")
    assert "After, May be ready" in slider.get_attribute("aria-valuetext")
    widths = track.locator(".wait-track i").evaluate_all(
        "a=>a.map(i=>i.getBoundingClientRect().width/i.parentNode.getBoundingClientRect().width)"
    )
    assert abs(widths[0] - 0.5) < 0.01 and abs(widths[1] - 0.1) < 0.01, widths
    assert track.locator("a").get_attribute("href") == "#xeal-ai"
    control = track.get_by_role("button")
    if reduce:
        assert control.count() == 0
    else:
        button_at_rest(control)
        assert control.inner_text() == "Stop"
        p.wait_for_timeout(250)
        assert 0 < float(slider.input_value()) < 1.6
        activate(control)
        stopped = slider.input_value()
        p.wait_for_timeout(180)
        assert stopped == slider.input_value()
        activate(control)
        p.emulate_media(reduced_motion="reduce")
        control.wait_for(state="detached")
        stopped = slider.input_value()
        p.wait_for_timeout(200)
        assert stopped == slider.input_value()
        p.emulate_media(reduced_motion="no-preference")
        activate(control)
        p.wait_for_function(
            "()=>document.querySelector('.wait-feature input').value==='10'", timeout=15000
        )
        assert control.inner_text() == "Replay 10 seconds"
        p.emulate_media(reduced_motion="reduce")

    activate(p.locator("#halo .work-row"))
    ink = p.locator(".inkling-result:visible").first
    ink.wait_for()
    assert "30.97 GiB" in ink.inner_text() and "200 updates" in ink.inner_text()
    assert "1.51% sooner" in ink.inner_text() and "3.05% fewer" in ink.inner_text()
    assert (
        ink.locator("a.data-link").get_attribute("href")
        == "https://ymrohit-halo-competition-entries.static.hf.space/evidence/opt-inkling/inkling_memory/scale/result.json.html"
    )
    deltas = []
    for title, values in [
        ("Training rate", ("960.27", "930.94", "3.05%", "tokens per second")),
        ("Total time", ("257.34", "253.46", "1.51%", "seconds")),
        ("Memory", ("53.63", "22.66", "57.74%", "GiB")),
    ]:
        btn = ink.get_by_role("button", name=title)
        deltas.append(button_at_rest(btn))
        assert btn.get_attribute("aria-pressed") == "true"
        displayed = ink.locator("[role=status]").inner_text()
        assert all(v in displayed for v in values), (width, displayed, values)
    activate(p.locator("#ouroboros-kernelsmith .work-row"))
    origin = p.locator(".origin-key:visible").first
    origin.wait_for()
    assert p.locator(".kernel-chart:visible i[data-origin='seed']").count() == 4
    assert p.locator(".kernel-chart:visible i[data-origin='LM']").count() == 65
    for name, label in [("4 starting examples", "seed"), ("65 AI-written", "LM")]:
        button = origin.get_by_role("button", name=name)
        deltas.append(button_at_rest(button))
        assert button.get_attribute("aria-pressed") == "true"
        assert p.locator(".kernel-chart:visible i.chosen").get_attribute("data-origin") == label
    activate(p.locator("#neurips .work-row"))
    link = p.locator(".peak-preview:visible").first
    link.wait_for()
    assert all(x in link.inner_text() for x in ["1,279", "663", "616", "Both machines"])
    assert link.get_attribute("href") == "#neurips/curves"
    activate(link)
    p.wait_for_url("**/#neurips/curves")
    p.wait_for_function(
        """()=>{const r=document.querySelector('#neurips [data-chapter=curves]').getBoundingClientRect();return r.top>=0 && r.top<innerHeight}"""
    )
    p.locator(".loss-chart:visible input").first.wait_for()
    layout()
    assert not errors, errors
    print(
        width,
        "touch" if touch else "keys",
        "reduced" if reduce else "optional replay",
        "density",
        scale,
        "max control movement",
        round(max(deltas), 3),
        "px",
    )
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        for args in [
            (1440,),
            (320, True),
            (390, True),
            (720, False, True, 2),
            (1440, False, False),
        ]:
            run(browser, *args)
        browser.close()
