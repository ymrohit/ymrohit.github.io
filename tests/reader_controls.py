"""Exercise visible follow-ups, clarification and fallback without server inference."""
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from probe import url

DOCS = {r["id"]: r for r in json.loads(Path("public/v3/evidence.json").read_text())}
TRACE = """
window.Worker=class extends Worker {
  constructor(...args) {
    super(...args);
    this.addEventListener("message",({data})=>{
      if(data.type==="ready")window.readyInfo=data;
      if(data.type==="answered" && data.answer!==undefined)window.lastAnswer=data;
    });
  }
}
"""


def session(browser, width, failure=None):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 500,
                            reduced_motion="reduce", service_workers="block")
    page.set_default_timeout(12000)
    page.add_init_script(TRACE)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if failure == "missing":
        page.route("**/v3/reader.bin*", lambda route: route.abort())
    elif failure == "damaged":
        page.route("**/v3/reader.bin*", lambda route: route.fulfill(
            body=b"unverified update", content_type="application/octet-stream"))
    elif failure == "unsupported":
        script = 'Object.defineProperty(self,"DecompressionStream",{value:undefined});\n'
        page.route("**/profile-worker.js*", lambda route: route.fulfill(
            content_type="text/javascript", body=script + Path("public/profile-worker.js").read_text()))
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_selector(".router-state.ready", timeout=90000)
    assert page.evaluate("readyInfo.verifiedReader") == (failure is None)
    page.context.on("request", lambda request: errors.append(request.url))
    page.context.set_offline(True)
    return page, errors


def submit(page, question):
    field = page.locator("#profile-prompt")
    field.fill(question)
    page.evaluate("window.lastAnswer=null")
    field.press("Enter")
    page.wait_for_function("!!window.lastAnswer")
    expect(page.locator(".command-line")).to_have_attribute("aria-busy", "false")
    expect(page.locator(".profile-answer")).to_be_visible()
    return page.evaluate("lastAnswer")


def clear(page):
    page.get_by_role("button", name="Clear context", exact=True).click()
    expect(page.locator(".profile-answer")).to_have_count(0)


def controls(browser, width):
    page, errors = session(browser, width)
    for start, follow, claim, key in [
        ("Tell me about Halo · Inkling Mini", "What amount of memory did that save?", "57.74%", "inkling"),
        ("How much memory did the long Inkling job actually free up in GiB?",
         "Which kind of GPU did he check that on in the end?", "H200", "allocation"),
        ("Tell me about Inkling · RTX 4090 decoder",
         "Which kind of GPU did he check that on in the end?", "RTX 4090", "sample"),
    ]:
        submit(page, start)
        result = submit(page, follow)
        assert [r["id"] for r in result["sources"]] == [key], result
        expect(page.locator(".profile-answer")).to_contain_text(claim)
        clear(page)
    submit(page, "Tell me about Halo · Inkling Mini")
    assert not submit(page, "How much cash did that save?")["sources"]
    clear(page)
    for action, index in (("button", 0), ("typed", 1), ("number", 1), ("switch", 0)):
        for record in ("lead", "community"):
            submit(page, "Tell me about " + DOCS[record]["title"])
        prompt = "I was after the start year for one of those two roles"
        question = submit(page, prompt)
        assert [x["id"] for x in question["clarify"]] == ["lead", "community"]
        assert not question["sources"]
        buttons = page.locator(".choose-source button")
        expect(buttons).to_have_count(2)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        if action == "switch":
            reply = submit(page, "Did he get people using those Slack agents day to day?")
            assert [r["id"] for r in reply["sources"]] == ["agents"]
            clear(page)
            continue
        if action == "button":
            page.evaluate("window.lastAnswer=null")
            if width < 500:
                buttons.nth(index).tap()
            else:
                buttons.nth(index).focus()
                page.keyboard.press("Enter")
            page.wait_for_function("!!window.lastAnswer")
        else:
            submit(page, "2" if action == "number" else "Make that the second choice please")
        expect(buttons).to_have_count(0)
        expect(page.locator(".profile-answer")).to_contain_text(("Since 2026", "in 2019")[index])
        assert page.evaluate("lastAnswer.resolved") == ("lead", "community")[index]
        clear(page)
    assert not errors, errors
    page.context.close()


def fallback(browser):
    for mode in ("missing", "damaged", "unsupported"):
        page, errors = session(browser, 390, mode)
        assert submit(page, "What are your strengths?")["sources"]
        clear(page)
        submit(page, "Tell me about Halo · Inkling Mini")
        reply = submit(page, "What amount of memory did that save?")
        assert [r["id"] for r in reply["sources"]] == ["inkling"]
        expect(page.locator(".profile-answer")).to_contain_text("57.74%")
        assert not errors, errors
        page.context.close()
        print("Planner fallback passed", mode, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        for name in os.getenv("ENGINES", "chromium firefox webkit").split():
            executable = os.getenv("CHROME", "/usr/bin/google-chrome") if name == "chromium" else os.getenv(name.upper())
            b = getattr(pw, name).launch(executable_path=executable)
            for w in (1440, 390):
                controls(b, w)
                print(name, w, "conversation controls passed", flush=True)
            if name == "chromium" and os.getenv("SKIP_FAILURES") != "1":
                fallback(b)
            b.close()
