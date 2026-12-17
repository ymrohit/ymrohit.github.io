"""The initial form and headline must survive a late application script."""

from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from probe import url
import os

assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}


def act_before_start(browser, action, width):
    page = browser.new_page(viewport=dict(width=width, height=844), reduced_motion="reduce")
    errors, held, documents = [], [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("request", lambda req: documents.append(req.url) if req.is_navigation_request() else None)
    page.route("**/assets/index-*.js", lambda route: held.append(route), times=1)
    page.goto(url, wait_until="commit")
    field = page.locator("#profile-prompt")
    field.wait_for()
    # The full fonts.ready promise can wait for the very module we are holding.
    page.evaluate("""document.fonts.load('700 16px "Manrope Variable"')""")
    page.set_default_timeout(7000)
    form = page.locator(".command-line")
    halo = page.locator("#halo .work-row")
    question = "What are your strengths?"
    if action == "project":
        halo.click()
        assert halo.get_attribute("aria-busy") == "true"
    elif action == "suggestion":
        page.locator(".prompt-starters button").click()
    else:
        field.fill(question)
        if action == "send":
            form.locator("button").click()
        else:
            field.press("Enter")
        assert form.get_attribute("aria-busy") == "true"
        if action == "edit":
            field.fill("What about Halo?")
        if action == "cancel":
            field.press("Escape")
    assert len(held) == 1
    held.pop().continue_()
    page.wait_for_selector(".router-state.ready", timeout=90000)
    page.wait_for_timeout(250)
    if action == "project":
        assert halo.get_attribute("aria-expanded") == "true"
        page.get_by_label("Halo experiment").wait_for()
    elif action in ("cancel", "edit"):
        assert not page.locator(".profile-answer,.queued").count()
        assert field.input_value() == ("What about Halo?" if action == "edit" else question)
    else:
        page.locator(".profile-answer").wait_for()
        if action != "suggestion":
            assert page.locator(".question-title").inner_text() == question
        assert not page.locator(".discussion").count()
    assert len(documents) == 1 and not errors, (documents, errors)
    print(width, action, "before startup handled once")
    page.close()


def unavailable(browser, width):
    page = browser.new_page(viewport=dict(width=width, height=844), reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/assets/index-*.js", lambda route: route.abort(), times=1)
    page.goto(url + "#work", wait_until="load")
    page.wait_for_selector(".paper", timeout=6000)
    assert page.locator(".cv-page").count() == 2
    assert not page.locator("button:visible,input:visible").count()
    assert page.locator(".cv-tools a[download]").count() == 1
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.get_by_role("link", name="Retry interactive view").click()
    page.wait_for_selector(".router-state.ready", timeout=90000)
    assert not page.locator(".paper").count()
    assert page.url.endswith("#work")
    assert not errors, errors
    page.close()
    print(width, "blocked main script, public CV and retry passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    for width in [1440, 390, 320]:
        page = browser.new_page(viewport=dict(width=width, height=900), reduced_motion="reduce")
        held, errors = [], []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.route("**/assets/index-*.js", lambda route: held.append(route))
        page.goto(url, wait_until="commit")
        page.wait_for_selector(".hero h1", timeout=10000)
        page.evaluate("""document.fonts.load('700 16px "Manrope Variable"')""")
        title = page.locator(".hero h1")
        start = title.inner_text()
        position = title.bounding_box()
        field = page.locator("#profile-prompt")
        first = field.bounding_box()
        q = "What are your strengths?"
        field.fill(q)
        assert len(held) == 1
        held[0].continue_()
        page.wait_for_selector(".router-state.ready", timeout=60000)
        assert title.inner_text() == start and field.input_value() == q
        for initial, after in [(position, title.bounding_box()), (first, field.bounding_box())]:
            assert max(abs(initial[k] - after[k]) for k in initial) < 2, (width, initial, after)
        field.press("Enter")
        page.wait_for_selector(".claim", timeout=6000)
        assert page.locator(".claim").count() == 3 and not errors, errors
        print(width, "stable heading, pre-hydration input preserved and answered")
        page.close()
    for action in ["enter", "send", "edit", "cancel", "suggestion", "project"]:
        act_before_start(browser, action, 1440 if action in ("enter", "cancel", "suggestion") else 390)
    for width in (1440, 320):
        unavailable(browser, width)
    browser.close()
