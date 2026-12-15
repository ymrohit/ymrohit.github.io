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
    assert not errors and not calls, (errors, calls)
    print(name, browser.version, "passed desktop and mobile-width offline interaction")
    browser.close()


with sync_playwright() as pw:
    for name in os.getenv("ENGINES", "chromium firefox webkit").split():
        visit(pw, name)
