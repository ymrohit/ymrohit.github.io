"""Compare real answers with the order and links visible to the reader."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from probe import url


def claims(page):
    return page.locator(".claim").evaluate_all("""rows=>rows.map(row=>{
      const h=row.querySelector("h2").cloneNode(true);
      h.querySelector(".ordinal")?.remove();
      const a=row.querySelector(".answer-sources a");
      return [h.textContent.trim(),a.textContent.trim(),a.getAttribute("href")];
    })""")


def ask(page, question):
    field = page.locator("#profile-prompt")
    field.fill(question)
    field.press("Enter")
    expect(page.locator(".question-title")).to_have_text(question)
    expect(page.locator(".profile-answer")).to_be_visible()
    return claims(page)


def check(browser, width):
    page = browser.new_page(
        viewport={"width": width, "height": 826},
        has_touch=width < 800,
        reduced_motion="reduce" if width < 800 else "no-preference",
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector(".router-state.ready", timeout=95000)
    page.context.set_offline(True)
    page.context.on("request", lambda r: errors.append(r.url))
    page.set_default_timeout(8000)
    groups = Path("tests/sessions.txt").read_text().strip().split("\n\n")
    for number, size, earlier, target in [(28, 3, 0, 2), (32, 2, 1, 0)]:
        initial, select, follow, _ = [
            line.split("|", 1)[1] for line in groups[number - 1].splitlines()
        ]
        shown = ask(page, initial)
        assert len(shown) == size and len({row[0] for row in shown}) == size, shown
        assert ask(page, select) == [shown[earlier]]
        answer = ask(page, follow)
        assert answer == [shown[target]], (follow, shown, answer)
        # Branch from the same displayed list via the numeric shortcut.
        back = page.get_by_role("button", name="Previous answer", exact=True)
        for q in (select, initial):
            back.click()
            expect(page.locator(".question-title")).to_have_text(q)
        assert claims(page) == shown
        assert ask_number(page, target + 1, shown[target][0]) == answer
        page.get_by_role("button", name="Clear context", exact=True).click()
        expect(page.locator(".profile-answer")).to_have_count(0)
        print(width, number, [r[0] for r in shown], "->", answer[0][0], flush=True)
    assert not errors, errors
    page.close()


def ask_number(page, number, title):
    field = page.locator("#profile-prompt")
    field.fill(str(number))
    field.press("Enter")
    expect(page.locator(".question-title")).to_have_text(title)
    return claims(page)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome")
        )
        for width in (1440, 390):
            check(browser, width)
        browser.close()
