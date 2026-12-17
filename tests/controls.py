"""Trusted browser events for controls in a moving evidence panel.

select_option() synthesises change synchronously. A native select can perform
a microtask checkpoint between capture and bubble, which is how a React render
used to restore the old selection before onChange saw the visitor's choice.
"""

import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from probe import url


def open_page(browser, width=1440, height=900, touch=False):
    p = browser.new_page(
        viewport={"width": width, "height": height},
        reduced_motion="reduce",
        has_touch=touch,
    )
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url, wait_until="domcontentloaded", timeout=60000)
    p.wait_for_selector(".router-state.ready", timeout=90000)
    p.evaluate("document.fonts.ready")
    p.set_default_timeout(6000)
    p.context.set_offline(True)
    p.context.on("request", lambda request: errors.append(request.url))
    return p, errors


def choose(p, menu, key, expected, popup=False):
    menu.evaluate("""s=>{
        window.changes=[];
        s.addEventListener('change',e=>changes.push([e.isTrusted,e.target.value]),
                           {capture:true,once:true});
    }""")
    if popup:
        menu.click()
        p.keyboard.press(key)
        p.keyboard.press("Enter")
    else:
        menu.press(key)
    p.wait_for_timeout(260)
    trace = p.evaluate("changes")
    assert trace == [[True, expected]], (key, trace)
    assert menu.input_value() == expected, (key, trace, menu.input_value())


def hover_and_choose(browser, engine):
    p, errors = open_page(browser)
    p.locator('.identity-nav a[href="#work"]').click()
    p.wait_for_timeout(350)
    halo = p.locator("#halo .work-row")
    halo.hover()
    menu = p.get_by_label("Halo experiment")
    menu.wait_for()
    assert menu.input_value() == "0"
    # A slow diagonal from Halo to the dropdown crosses the previous row.
    # The chart has to survive the trip, including the last part in the gutter.
    source, target = halo.bounding_box(), menu.bounding_box()
    start = (source["x"] + source["width"] / 2, source["y"] + source["height"] / 2)
    end = (target["x"] + target["width"] / 2, target["y"] + target["height"] / 2)
    for i in range(1, 25):
        p.mouse.move(*(a + (b - a) * i / 24 for a, b in zip(start, end)))
        p.wait_for_timeout(36)
    assert menu.is_visible()
    # Use the real Chromium popup. Arrow keys on a closed native menu also
    # dispatch trusted changes in WebKit and Firefox.
    popup = engine == "chromium"
    choose(p, menu, "End" if popup else "ArrowDown", "6" if popup else "1", popup)
    panel = p.locator('aside [data-study="halo"]')
    assert ("37.20%" if popup else "45.2%") in panel.inner_text()
    # Give the reading model time to accept another gesture on this control.
    p.wait_for_timeout(1100)
    choose(p, menu, "Home" if popup else "ArrowUp", "0", popup)
    assert "57.74%" in panel.inner_text() and panel.locator(".inkling-result").is_visible()
    assert menu.evaluate("s=>s===document.activeElement")
    # No click elsewhere to blur the select. A focused native menu alone
    # mustn't suppress subsequent intentional mouse previews.
    p.locator("#profile-reasoner .work-row").hover()
    p.locator("aside .release-metrics").wait_for()
    p.locator("#ouroboros-kernelsmith .work-row").hover()
    operator = p.get_by_label("Kernel operator")
    operator.wait_for()
    choose(p, operator, "ArrowDown", "1")
    rows = json.loads(Path("src/kernels.json").read_text())
    assert f"{rows[1][1]:.4f}" in p.locator("aside .proof").inner_text()
    # Browser scroll nudges must not remove a keyboard user's control.
    p.evaluate("scrollBy(0,45)")
    p.wait_for_timeout(320)
    assert operator.evaluate("s=>s===document.activeElement")
    halo.hover()
    menu.wait_for()
    # A detailed answer and its comparison must share the focused select.
    # Subsequent keys go to the page if the first one unmounts the control.
    p.locator(".identity-nav .person").click()
    p.mouse.move(1, 1)
    field = p.locator("#profile-prompt")
    for prompt in ["How did you save GPU memory on Inkling?", "How did this optimisation work?"]:
        field.fill(prompt)
        field.press("Enter")
        p.wait_for_function(
            """q=>document.querySelector('.question-title')?.textContent===q &&
            !!document.querySelector('.profile-answer')""",
            arg=prompt,
        )
    p.wait_for_selector('aside [data-figure="packed"]')
    menu.focus()
    for key, value in [("ArrowDown", "1"), ("ArrowDown", "2"), ("ArrowUp", "1"), ("ArrowUp", "0")]:
        p.keyboard.press(key)
        p.wait_for_timeout(250)
        assert menu.input_value() == value
        assert menu.evaluate("s=>s===document.activeElement")
    assert panel.locator(".inkling-result").is_visible()
    assert not errors, errors
    p.close()
    print(engine, "mouse crossing, native selection, return to Inkling and keyboard focus passed")


def study_and_resize(browser, engine):
    p, errors = open_page(browser, 851, 521)
    work = p.locator('.identity-nav a[href="#work"]')
    work.click()
    p.wait_for_timeout(350)
    halo = p.locator("#halo .work-row")
    halo.click()
    menu = p.get_by_label("Halo experiment")
    p.wait_for_timeout(480)
    assert menu.is_visible(), p.locator(".margin").inner_text()[:80]
    choose(p, menu, "ArrowDown", "1")
    assert not p.locator("#halo .chapters").count()
    p.set_viewport_size({"width": 1366, "height": 760})
    halo.evaluate("n=>n.scrollIntoView({block:'center'})")
    p.locator("#profile-reasoner .work-row").hover()
    p.locator("aside .release-metrics").wait_for()
    assert not p.locator("#halo .chapters").count()
    p.set_viewport_size({"width": 390, "height": 760})
    p.locator('#halo [data-study="halo"]').wait_for()
    assert menu.input_value() == "1"
    assert p.locator("#halo .proof [aria-label='Halo experiment']").count() == 1
    p.set_viewport_size({"width": 1366, "height": 760})
    p.mouse.move(1, 1)
    for key, label in [
        ("quantisation", "Model and corpus"),
        ("regrets", "Bandit setting"),
        ("widths", "Prediction dataset"),
    ]:
        anchor = "neurips/" + key
        p.evaluate("id=>location.hash=id", anchor)
        control = p.get_by_label(label)
        control.wait_for()
        p.wait_for_timeout(420)
        values = control.locator("option").all_text_contents()
        before = control.input_value()
        step = 1 if values.index(before) + 1 < len(values) else -1
        choose(p, control, "ArrowDown" if step == 1 else "ArrowUp", values[values.index(before) + step])
        p.wait_for_timeout(1100)
        choose(p, control, "ArrowUp" if step == 1 else "ArrowDown", before)
    paragraph = p.locator(f'[id="{anchor}"]')
    for width in [390, 1150]:
        p.set_viewport_size({"width": width, "height": 760})
        p.wait_for_timeout(490)
        y = paragraph.bounding_box()["y"]
        assert 90 <= y <= 320, (width, anchor, y)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    for fragment in ["learning", "limits"]:
        p.evaluate("s=>location.hash=s", fragment)
        p.locator("dialog[open]").wait_for()
        p.go_back()
        p.locator("dialog[open]").wait_for(state="detached")
        assert p.url.endswith("#" + anchor)
        p.get_by_label("Prediction dataset").wait_for()
    assert not errors, errors
    p.close()
    print(engine, "short viewport, inline ownership, study controls, chapter position and Back passed")


def introductory_crossing(browser):
    """With the worker blocked, reading the portfolio is still possible."""
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/profile-worker.js*", lambda route: route.abort())
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector(".router-state.error")
    page.set_default_timeout(5500)
    page.evaluate("document.fonts.ready")
    row = page.locator("#halo .work-row")
    row.evaluate("e=>scrollBy({top:e.getBoundingClientRect().top-640,behavior:'instant'})")
    row.hover(position={"x": 125, "y": 40})
    menu = page.get_by_label("Halo experiment")
    menu.wait_for()
    target = menu.bounding_box()
    # This lower start crosses the intro above Work as well as another row.
    page.mouse.move(target["x"] + target["width"] * .6, target["y"] + 18, steps=32)
    page.wait_for_timeout(370)
    assert menu.is_visible()
    choose(page, menu, "ArrowDown", "1")
    page.locator("#profile-prompt").hover()
    page.wait_for_timeout(460)
    assert not menu.is_visible()
    assert not errors, errors
    page.close()
    print("Direct chart access without the worker and a crossing over the intro passed")


def landscape(browser):
    p, errors = open_page(browser, 568, 320, touch=True)
    for section in ["work", "writing", "experience", "education"]:
        link = p.locator(f'.identity-nav a[href="#{section}"]')
        link.tap()
        p.wait_for_timeout(320)
        assert link.get_attribute("aria-current") == "location", section
    assert not errors, errors
    p.close()
    print("Landscape phone navigation passed")


with sync_playwright() as pw:
    for name in os.environ.get("ENGINES", "chromium firefox webkit").split():
        executable = (
            os.getenv("CHROME", "/usr/bin/google-chrome")
            if name == "chromium"
            else os.getenv(name.upper())
        )
        browser = getattr(pw, name).launch(executable_path=executable)
        hover_and_choose(browser, name)
        study_and_resize(browser, name)
        if name == "chromium":
            landscape(browser)
            introductory_crossing(browser)
        browser.close()
