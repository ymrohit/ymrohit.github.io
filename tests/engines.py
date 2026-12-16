"""Run the public interaction path on desktop browser engines, with phone layouts."""

import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from probe import url


def visit(pw, name):
    engine = getattr(pw, name)
    executable = (
        os.getenv("CHROME", "/usr/bin/google-chrome")
        if name == "chromium"
        else os.getenv(name.upper())
    )
    browser = engine.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    errors, calls = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on(
        "console", lambda msg: print("browser", msg.text[:180]) if msg.type == "error" else None
    )
    page.goto(url, wait_until="domcontentloaded", timeout=65000)
    page.wait_for_selector(".router-state.ready,.router-state.error", timeout=90000)
    assert page.locator(".router-state.ready").count(), (
        name,
        errors,
        page.locator(".router-state").inner_text(),
    )
    page.set_default_timeout(15000)
    page.context.set_offline(True)
    page.context.on("request", lambda r: calls.append(r.url))
    field = page.locator("#profile-prompt")

    def ask(text):
        field.fill(text)
        field.press("Enter")
        page.wait_for_function(
            """q=>document.querySelector('.question-title')?.textContent===q &&
            !!document.querySelector('.profile-answer')""",
            arg=text,
        )
        return page.locator(".profile-answer").inner_text()

    def clear():
        page.locator(".answer-footer button").click()
        page.wait_for_selector(".profile-answer", state="detached")

    text = ask("What are your achievements?")
    assert all(x in text for x in ("47", "19", "Triton", "Slack")), text
    assert page.locator("aside .stability .kernel-chart i").count() == 69
    Path("screenshots").mkdir(exist_ok=True)
    page.screenshot(path="screenshots/" + name + "-achievements.png")
    links = page.locator(".claim .answer-sources a").all_text_contents()
    follow = ask("More on the first one please")
    assert page.locator(".claim .answer-sources a").all_text_contents() == links[:1], follow
    clear()
    text = ask("How did you save GPU memory on Inkling?")
    assert (
        "57.74%" in text and "3.05%" in text and page.locator(".measure .graph-line").count() == 2
    ), text
    ask("How did this optimisation work?")
    page.wait_for_selector('aside [data-figure="packed"]')
    ask("What did you test on the 4090?")
    page.wait_for_selector('aside [data-figure="decoder"]')
    page.get_by_role("button", name="Previous answer").click()
    page.wait_for_selector('aside [data-figure="packed"]')
    page.get_by_role("button", name="Next answer").click()
    page.wait_for_selector('aside [data-figure="decoder"]')
    clear()
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(300)
    text = ask("What are your strengths?")
    assert all(x in text for x in ("leadership", "Triton", "Slack")), text
    assert page.locator(".inline-diagram").count() == 3
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.screenshot(path="screenshots/" + name + "-strengths-mobile.png")
    clear()
    assert "enough evidence" in ask("What is his notice period?")
    history = page.locator(".answer-footer").get_by_role("link", name="View career history")
    assert history.get_attribute("href") == "#experience"
    history.click()
    page.wait_for_function(
        """() => location.hash === '#experience'
        && document.getElementById('experience').getBoundingClientRect().top < innerHeight"""
    )
    clear()
    page.evaluate("location.hash='neurips/curves'")
    curve = page.locator('[data-chapter="curves"]')
    curve.get_by_role("button", name="Peak 663").click()
    slider = curve.get_by_role("slider")
    assert slider.input_value() == "663"
    slider.press("ArrowRight")
    assert slider.input_value() == "664", name
    page.evaluate("location.hash='kernels/shape-grid'")
    grid = page.locator('[data-chapter="shapeGrid"]')
    grid.wait_for()
    page.wait_for_timeout(440)
    assert 90 < grid.bounding_box()["y"] < 180, (name, grid.bounding_box())
    grid.get_by_role("button", name="First 32 kernels").click()
    assert "376" in grid.inner_text()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors and not calls, (errors, calls)
    print(name, browser.version, "passed desktop and mobile-width offline interaction")
    browser.close()


with sync_playwright() as pw:
    for name in os.getenv("ENGINES", "chromium firefox webkit").split():
        visit(pw, name)
