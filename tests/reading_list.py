"""Compare the on-screen articles with the sources returned by follow-ups.

This is intentionally separate from the raw worker comparison. The UI ranks
the three articles once per visit and passes the actual display order back.
"""

from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright
from probe import url

docs = {item["id"]: item for item in json.loads(Path("public/v3/evidence.json").read_text())}
articles = {
    docs["loop"]["url"]: "#kernels/learning",
    docs["small"]["url"]: "#kernels/seeds",
    docs["inkling"]["url"]: "#halo/memory",
}


def run(browser, width, initial):
    page = browser.new_page(viewport={"width": width, "height": 910}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector(".router-state.ready", timeout=95000)
    page.context.set_offline(True)
    page.context.on("request", lambda req: errors.append(req.url))
    page.mouse.move(0, 0)
    page.set_default_timeout(6500)
    box = page.locator("#profile-prompt")

    def ask(text):
        box.fill(text)
        box.press("Enter")
        page.wait_for_function(
            "q=>document.querySelector('.question-title')?.textContent===q && !document.querySelector('#profile-prompt').value",
            arg=text,
        )
        page.wait_for_timeout(165)
        return page.locator(".claim .answer-sources>a").evaluate_all("links=>links.map(a=>a.href)")

    def check_list():
        page.wait_for_selector(".reading-sample")
        rows = page.locator(".reading-sample").evaluate_all(
            """nodes=>nodes.map(el=>[el.querySelector('[data-reading="source"]').href,el.querySelector('[data-reading="method"]').hash])"""
        )
        assert len(rows) == 3 and dict(rows) == articles, rows
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        return [original for original, chapter in rows]

    if initial:
        assert ask(initial)
    assert ask("Can I read your articles?") == [docs["writing"]["url"]]
    shown = check_list()
    assert set(page.locator(".mini-caption").all_inner_texts()) == {
        "1.11–2.04×",
        "1.02–1.14×",
        "−57.74%",
    }
    # Pausing on an example should move the article up the separate reading
    # list, without reordering the answer that is still on screen.
    last = page.locator(".reading-sample").last
    if width > 850:
        last.hover()
    else:
        last.evaluate("n => n.scrollIntoView({block:'center'})")
    page.wait_for_timeout(2360)
    assert check_list() == shown
    assert page.locator("#writing .catalog a").first.get_attribute("href") == shown[-1]
    page.mouse.move(0, 0)
    for position, question in [
        (1, "Could you expand on the second example?"),
        (0, "Explain the first one"),
        (2, "Can you tell me about the third article?"),
        (1, "Can you summarise the second article?"),
    ]:
        answer = ask(question)
        assert answer == [shown[position]], (width, question, shown, answer)
        page.get_by_role("button", name="Previous answer", exact=True).click()
        assert check_list() == shown
    page.locator(".reading-sample").first.locator('a[data-reading="method"]').click()
    target = articles[shown[0]]
    chapter = target.split("/")[1]
    page.wait_for_selector('[data-chapter="' + chapter + '"]')
    assert page.evaluate("location.hash") == target
    page.evaluate("scrollTo(0,0)")
    page.wait_for_timeout(360)
    page.locator(".question-row button").click()
    assert ask("Tell me about Halo") == [docs["halo"]["url"]]
    rows = page.locator(".workload-metric")
    assert rows.count() == 3
    assert [el.locator(".workload-link").count() for el in rows.all()] == [2, 1, 4]
    for group in rows.all():
        pairs = group.locator(".workload-link").evaluate_all(
            r"""els=>els.map(el=>({
            href:el.href,
            lengths:[...el.querySelectorAll('i')].map(i=>parseFloat(i.style.width)),
            values:el.lastElementChild.innerText.match(/\d+\.\d+/g).map(Number)
          }))"""
        )
        maximum = max(v for pair in pairs for v in pair["values"])
        for pair in pairs:
            assert pair["href"].startswith(
                "https://ymrohit-halo-competition-entries.static.hf.space/opt-"
            )
            assert len(pair["lengths"]) == len(pair["values"]) == 2
            for value, length in zip(pair["values"], pair["lengths"]):
                assert abs(length - value / maximum * 100) < 0.001, (pair, maximum)
    page.locator(".question-row button").click()
    assert ask("How did you speed up tokenization?") == [docs["tokenizers"]["url"]]
    assert page.locator(".workload-link").count() == 4
    assert "29.50" in page.locator(".workload-table").inner_text()
    page.locator(".question-row button").click()
    assert docs["kernel"]["url"] in ask("What are your biggest achievements?")
    link = page.locator('.claim a[href="#kernels/stability"]')
    assert link.count() == 1
    link.click()
    page.wait_for_selector('[data-chapter="stability"]')
    assert not errors, errors
    print(
        width,
        "article order, four numbered references, seven paired charts and grouped links verified",
    )
    page.close()
    return tuple(shown)


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    orders = {
        run(browser, w, initial)
        for w, initial in [
            (1440, None),
            (390, "How much memory did Halo save?"),
            (320, "What is Kernel Mint?"),
            (1440, "How much memory did Halo save?"),
        ]
    }
    assert len(orders) >= 2, orders
    browser.close()
