"""Back, forward and branch with the same positions the visitor saw."""

from pathlib import Path
import os
import json
from playwright.sync_api import sync_playwright
from probe import url


def visit(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 870}, reduced_motion="reduce")
    observed = []
    page.on("pageerror", lambda e: observed.append(str(e)))
    # Record only pointer order and operation types in the test harness.
    page.add_init_script("""
        window.sent=[];
        window.Worker=class extends Worker {
          postMessage(data,...args){
            if(["ask","preview","forget"].includes(data.type))
              window.sent.push([data.type,data.history?.map(t=>t.sources)]);
            return super.postMessage(data,...args);
          }
        };
    """)
    page.goto(url, wait_until="domcontentloaded", timeout=65000)
    page.wait_for_selector(".router-state.ready", timeout=85000)
    page.context.set_offline(True)
    page.context.on("request", lambda r: observed.append(r.url))
    page.set_default_timeout(8500)
    field = page.locator("#profile-prompt")
    doc = json.loads(Path("public/v3/evidence.json").read_text())
    ids = {row["title"]: row["id"] for row in doc}

    def names():
        return [ids[s] for s in page.locator(".answer-sources>a").all_text_contents() if s in ids]

    def click(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def submit(text):
        field.fill(text)
        field.press("Enter")
        page.wait_for_function(
            """q=>document.querySelector('.question-title')?.textContent===q &&
            document.getElementById("profile-prompt").value===''""",
            arg=text,
        )
        page.wait_for_timeout(125)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        if width <= 850:
            assert page.evaluate("""document.querySelector('.hero > :first-child').getBoundingClientRect().top>=
                 document.querySelector('.identity-nav').getBoundingClientRect().bottom""")
        return names()

    lead = "Why should I hire Rohit?"
    initial = submit(lead)
    assert set(initial) == {"kernel", "agents", "lead"}, initial
    next = submit(
        "We're a startup with limited GPU resources. Which of those strengths would benefit us?"
    )
    assert set(next) == {"inkling", "small"}, next
    third = submit("How realistic are those efficiency improvements for our team?")
    assert third == ["device"], third
    assert "untested" in page.locator(".claim").inner_text()
    fourth = submit("What would be the biggest risk in hiring him?")
    assert fourth == ["limits"], fourth
    assert page.evaluate("sent.filter(([kind])=>kind==='ask').at(-1)[1]") == [initial, next, third]
    click("Previous answer")
    assert names() == third
    click("Next answer")
    assert names() == fourth
    for _ in range(3):
        click("Previous answer")
    assert names() == initial
    prompt = "Could you expand on the second example?"
    field.fill(prompt)
    page.wait_for_selector(".preview-note", timeout=8000)
    assert page.evaluate("sent.at(-1)") == ["preview", [initial]]
    assert names() == initial
    assert submit(prompt) == [initial[1]]
    assert page.evaluate("sent.at(-1)") == ["ask", [initial]]
    assert page.get_by_role("button", name="Next answer").is_disabled()
    assert page.locator(".discussion > span").inner_text() == "2 / 2"
    assert page.evaluate("!location.search&&!location.hash")
    click("Clear context")
    assert not page.locator(".discussion,.profile-answer,.question-title").count()
    assert page.evaluate("sent.at(-1)[0]") == "forget"
    assert submit("Where are you based?") == ["identity"]
    assert page.evaluate("sent.at(-1)") == ["ask", []]
    for q in [
        "What did Rohit study?",
        "What did he do for the 2026 PyTorch Docathon?",
        "What is his current role?",
        "Where is he located?",
        "How much GPU memory did he save on Inkling over 200 updates?",
        "What was the cost of saving memory on GPT-OSS?",
        "What did he do at NeurIPS 2026?",
        "What are your strengths?",
        "What are your biggest achievements?",
    ]:
        submit(q)
    assert page.locator(".discussion > span").inner_text() == "8 / 8"
    logs = page.evaluate("sent.filter(it=>it[0]==='ask').map(it=>it[1].length)")
    assert logs[-10:] == [0, 1, 2, 3, 4, 5, 6, 7, 8, 8], logs
    click("Return to overview")
    assert page.evaluate(
        "sent.at(-1)[0]==='forget' && !localStorage.length && !sessionStorage.length"
    )
    # Navigation can recover the last study without claiming that it answers
    # a different question. No recovered links may enter the dialogue state.
    assert submit("How much memory did Halo save?") == ["inkling"]
    assert not submit("What is his notice period?")
    index = page.get_by_role("navigation", name="Continue reading Halo")
    assert index.get_by_role("link").count() == 6
    assert "previous answer" in index.inner_text()
    assert page.locator(".profile-answer .answer-sources").count() == 0
    index.locator('a[href="#halo/timing"]').click()
    page.wait_for_function("""() => {
        const r=document.querySelector('#halo [data-chapter="timing"]')?.getBoundingClientRect()
        return r && r.top < innerHeight && r.bottom > 0
    }""")
    assert "3.05%" in page.locator('#halo [data-chapter="timing"]').inner_text()
    page.evaluate("scrollTo(0,0)")
    click("Previous answer")
    assert not page.locator(".previous-study").count()
    click("Next answer")
    assert index.is_visible()
    submit("What did he study?")
    assert page.evaluate("sent.filter(([k])=>k==='ask').at(-1)[1]") == [["inkling"], []]
    assert not page.locator(".previous-study").count()
    click("Clear context")
    assert not page.locator(".previous-study,.discussion").count()
    # An unmatched follow-up can still show the preceding source, even
    # for work without a chapter index. Never count it as a fresh match.
    assert submit("What is UKPostCodeIO for?") == ["postcode"]
    assert not submit("Can you share your bank details?")
    old = page.get_by_role("region",name="From your previous answer")
    assert old.is_visible() and "Python" in old.inner_text()
    assert old.locator("a").get_attribute("href").startswith("https://")
    assert not page.locator(".profile-answer .answer-sources,.profile-answer .claim").count()
    submitted = page.evaluate("sent.filter(([k])=>k==='ask').length")
    click("Edit question")
    assert field.input_value() == "Can you share your bank details?"
    assert field.evaluate("el=>el===document.activeElement")
    assert page.evaluate("sent.filter(([k])=>k==='ask').length") == submitted
    field.fill("")
    click("Previous answer")
    assert not old.count()
    click("Next answer")
    assert old.is_visible()
    submit("What did he study?")
    assert page.evaluate("sent.filter(([k])=>k==='ask').at(-1)[1]")==[["postcode"],[]]
    assert not old.count()
    click("Clear context")
    assert not page.locator(".previous-evidence,.discussion").count()
    assert not observed, observed
    print(
        width, "all timeline, position, branch, eight-turn limit, recovery and clear checks passed"
    )
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        for w in (1440, 390, 320):
            visit(browser, w)
        browser.close()
