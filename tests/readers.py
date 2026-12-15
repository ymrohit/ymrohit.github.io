"""Compare two ordinary offline visits and follow the actual displayed order."""

import os
from playwright.sync_api import sync_playwright
from probe import url


def ask(page, text):
    field = page.locator("#profile-prompt")
    field.fill(text)
    field.press("Enter")
    page.wait_for_function(
        """text=>document.querySelector('.question-title')?.textContent===text
        && !!document.querySelector('.profile-answer')""",
        arg=text,
    )
    page.wait_for_timeout(250)


def reader(browser, interests):
    page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    errors, calls = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    page.wait_for_selector(".router-state.ready", timeout=60000)
    page.set_default_timeout(8000)
    page.context.set_offline(True)
    page.on("request", lambda req: calls.append(req.url))
    page.mouse.move(1, 1)
    original = page.locator("h1").inner_text()
    roles = page.locator(".roles h4").all_text_contents()
    for selector in interests:
        el = page.locator(selector)
        el.evaluate("e=>e.scrollIntoView({block:'center'})")
        page.wait_for_timeout(350)
        top = el.bounding_box()["y"]
        page.wait_for_timeout(2000)
        assert abs(el.bounding_box()["y"] - top) < 2, (selector, top, el.bounding_box())
    assert roles == page.locator(".roles h4").all_text_contents()
    page.evaluate("window.scrollTo(0,0)")
    page.wait_for_timeout(300)
    headline = page.locator("h1").inner_text()
    starter = page.locator(".prompt-starters button").inner_text()
    suggestion = page.locator(".catalog a").first.get_attribute("href")
    ask(page, "What are your strengths?")
    titles = page.locator(".claim h2").all_inner_texts()
    sources = page.locator(".answer-sources > a").all_text_contents()
    assert len(titles) == len(sources) == 3 and page.locator("aside figure").count() == 3
    # Hover and keyboard focus connect text and graphics without moving the text.
    second = page.locator(".claim").nth(1)
    top = second.bounding_box()["y"]
    second.hover()
    assert "in-focus" in page.locator("aside figure").nth(1).get_attribute("class")
    assert abs(second.bounding_box()["y"] - top) < 1
    page.locator(".claim a").last.focus()
    assert "in-focus" in page.locator("aside figure").last.get_attribute("class")
    page.mouse.move(1, 1)
    ask(page, "Could you expand on the second example?")
    assert page.locator(".answer-sources > a").all_text_contents() == [sources[1]], (
        titles,
        page.locator(".profile-answer").inner_text(),
    )
    page.get_by_role("button", name="Return to overview").click()
    page.locator("#learning").click()
    page.get_by_role("button", name="Reset this visit").click()
    assert "0 local updates" in page.locator("#preferences").inner_text()
    page.get_by_role("button", name="Close", exact=True).click()
    page.wait_for_timeout(250)
    assert page.locator("h1").inner_text() == original and page.locator(".kernel-feature").count()
    assert not calls and not errors, (calls, errors)
    result = (headline, starter, suggestion, sources)
    print(result)
    page.close()
    return result


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    gpu = reader(browser, ["#halo", "#ouroboros-kernelsmith"])
    business = reader(
        browser, ["#xeal-python dl > div:first-child", "#xeal-ai dl > div:first-child"]
    )
    assert all(x != y for x, y in zip(gpu, business))
    assert set(gpu[-1]) == set(business[-1])
    assert "KernelSmith" in gpu[-1][0] and "agents" in business[-1][0]
    print(
        "Two distinct offline visits, same underlying evidence, correct positional follow-ups and reset"
    )
    browser.close()
