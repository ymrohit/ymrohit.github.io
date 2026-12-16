"""Exercise format learning against the same topics and a fixed question."""

import os
from playwright.sync_api import sync_playwright
from probe import url


def run(browser):
    p = browser.new_page(viewport={"width": 1390, "height": 920}, reduced_motion="reduce")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector(".router-state.ready", timeout=80000)
    p.context.set_offline(True)
    p.context.on("request", lambda req: errors.append(req.url))
    p.set_default_timeout(7000)
    p.mouse.move(0, 0)
    field = p.locator("#profile-prompt")
    mode = lambda: p.locator(".profile-answer").get_attribute("data-view")

    def button(label):
        p.get_by_role("button", name=label, exact=True).first.click()

    def ask(text="What are your biggest achievements?"):
        field.fill(text)
        field.press("Enter")
        p.wait_for_function(
            """q=>document.querySelector('.question-title')?.textContent===q &&
            document.getElementById('profile-prompt').value==='' """,
            arg=text,
        )
        p.wait_for_timeout(170)
        return p.locator(".answer-sources>a").all_text_contents()

    def reset():
        if p.locator(".answer-footer").count():
            button("Clear context")
        p.locator("#learning").click()
        button("Reset this visit")
        assert "0 local updates" in p.locator("#preferences").inner_text()
        button("Close")

    def focus(query, delay):
        p.locator(query).evaluate(
            "el=>scrollBy(0,el.getBoundingClientRect().top+el.offsetHeight/2-innerHeight*.45)"
        )
        p.wait_for_timeout(delay)

    def check(kind):
        actual = mode()
        print(kind, "received", actual)
        assert actual == kind, (kind, actual)
        assert p.locator(".work-list").get_attribute("data-view") == kind
        p.screenshot(path=f"screenshots/reading-{kind}.png")

    baseline = sorted(ask())
    check("balanced")
    reset()
    # A pause on the same project but a different experiment should
    # prioritise its own report. Nothing under the reading line may jump.
    p.locator("#neurips .work-row").click()
    p.mouse.move(1, 1)
    for key, topic in [("curves", "Sharpness"), ("widths", "ORCA"), ("regrets", "GP Bandits")]:
        chapter = p.locator('[data-chapter="' + key + '"]')
        chapter.evaluate(
            "n=>scrollBy(0,n.getBoundingClientRect().top+n.offsetHeight/2-innerHeight*.44)"
        )
        p.wait_for_timeout(300)
        before = chapter.bounding_box()
        p.wait_for_timeout(2100)
        assert abs(chapter.bounding_box()["y"] - before["y"]) < 2
        first = p.locator(".catalog a span").first.inner_text()
        assert first.startswith(topic), (key, first)
        print(key, "first recommended", first)
        p.evaluate("window.scrollTo(0,0)")
        p.wait_for_timeout(400)
        assert p.locator(".feature-proof .article-figure").get_attribute("data-figure") == key
        assert (
            p.locator(".feature-proof .read-chapter a").get_attribute("href") == "#neurips/" + key
        )
    reset()
    # Neither quick reading nor the longer study path uses a topic button.
    for key in ["#halo", "#ouroboros-kernelsmith", "#profile-reasoner", "#halo"]:
        focus(key + " .work-row", 810)
    assert sorted(ask()) == baseline
    check("brief")
    assert not p.locator(".work-row .description:visible").count()
    reset()
    for key in ["#halo", "#ouroboros-kernelsmith", "#profile-reasoner"]:
        focus(key + " .work-row", 7800)
    assert sorted(ask()) == baseline
    check("method")
    assert p.locator('.read-more[aria-expanded="true"]').count() >= 2
    reset()
    ask()
    p.locator(".read-more").first.click()
    # Deliberate actions affect the next decision, never this answer.
    assert mode() == "balanced"
    ask("How much memory did Halo save?")
    check("method")
    assert p.locator(".claim .companion").count() == 1
    assert len(p.locator(".answer-sources>a").all_text_contents()) == 1
    reset()
    p.locator(".kernel-feature input").press("End")
    assert sorted(ask()) == baseline
    check("chart")
    reset()
    ask("Which Slack agents are used at Xeal?")
    link = p.locator('.claim a[href="#xeal-ai"]')
    link.first.click()
    assert sorted(ask()) == baseline
    check("source")
    assert p.locator(".direct-reading a[data-reading=source]").count() == 7
    p.locator("#learning").click()
    button("Turn off")
    button("Close")
    assert not p.locator(".direct-reading").count()
    assert mode() == "balanced"
    p.locator(".read-more").first.click()
    ask("How much memory did Halo save?")
    check("balanced")
    assert not p.locator(".companion").count()
    assert p.evaluate("!localStorage.length&&!sessionStorage.length&&!document.cookie")
    assert not errors, errors
    print("Stable answers, preference changes, same source set, opt-out and offline checks passed")
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        run(browser)
        browser.close()
