"""First visits, immediate actions and the browser's own back stack."""

import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from probe import url

AUDIT = """
window.sent=[];window.received=[];
window.Worker=class extends Worker{
    constructor(...args){
        super(...args);
        this.addEventListener("message",({data})=>{
            if(data.type==="answered")received.push([data.early,data.deferred,data.sources?.map(r=>r.id)]);
            if(data.type==="index")window.features=data.vectors;
        });
    }
    postMessage(data,...args) {
        sent.push([data.type,data.id]);
        super.postMessage(data,...args);
    }
};
"""


def opened(browser, width):
    mobile = width < 500
    ctx = browser.new_context(
        viewport={"width": width, "height": 850 if mobile else 900},
        is_mobile=mobile,
        has_touch=mobile,
        service_workers="block",
        reduced_motion="reduce",
    )
    p = ctx.new_page()
    p.set_default_timeout(6000)
    p.add_init_script(AUDIT)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    return p, errors


def controls(page):
    field = page.locator("#profile-prompt")

    def submit(q):
        field.fill(q)
        field.press("Enter")
        heading(page, q)
        page.wait_for_selector(".profile-answer")
        assert not field.input_value()

    return field, submit


def heading(p, name):
    p.wait_for_function("s=>document.querySelector('.question-title')?.textContent===s", arg=name)


def press(p, selector):
    loc = p.locator(selector).first
    (loc.tap if p.viewport_size["width"] < 500 else loc.click)()


def must_be_local(p):
    assert p.evaluate("""()=>{
        const h=history.state||{};
        return !localStorage.length && !sessionStorage.length && !location.search &&
         Object.keys(h).every(k=>["folio","turn","step","parent","detached"].includes(k)) &&
         Object.values(h).every(x=>x===null||["boolean","number"].includes(typeof x)||/^[0-9-]+$/.test(x));
    }""")


def blocked(browser, width):
    p, errors = opened(browser, width)
    p.context.route("**/profile-worker.js*", lambda r: r.abort())
    p.goto(url, wait_until="domcontentloaded", timeout=45000)
    p.wait_for_selector(".router-state.error")
    p.evaluate("document.fonts.ready")
    for key in ["a.public-cv", "a.email-action"]:
        box = p.locator(".identity-nav " + key).bounding_box()
        assert box["height"] >= 44 and box["width"] >= 44 and 0 <= box["x"] < width, (key, box)
    pdf = p.locator(".identity-nav a.public-cv").get_attribute("href")
    assert urlsplit(pdf).path.endswith(".pdf") and p.locator(".email-action").get_attribute("href").startswith(
        "mailto:"
    )
    p.evaluate("""document.addEventListener('click',()=>{
      const start=performance.now();
      const test=()=>{if(document.querySelectorAll('.claim').length===3)window.elapsed=performance.now()-start;
        else requestAnimationFrame(test);};requestAnimationFrame(test);
      },{once:true,capture:true})""")
    press(p, ".results-link")
    p.wait_for_function("!!window.elapsed")
    elapsed = p.evaluate("elapsed")
    assert elapsed < 200 and p.locator(".open-result").count() == 3, elapsed
    assert all(t in p.locator(".profile-answer").inner_text() for t in ("65", "19", "1–2"))
    press(p, ".claim:nth-of-type(2) .open-result")
    assert p.locator(".claim").count() == 1 and "Docathon" in p.locator(".claim").inner_text()
    p.go_back()
    heading(p, "Three results")
    p.go_forward()
    p.wait_for_selector(".question-title:text('Open-source recognition')")
    press(p, '.identity-nav nav a[href="#experience"]')
    p.wait_for_url("**/#experience")
    assert p.locator(".roles article").count() == 4
    assert p.locator("#experience").bounding_box()["y"] < 500
    p.go_back()
    heading(p, "Open-source recognition")
    p.wait_for_function("scrollY<5")
    must_be_local(p)
    assert not errors, errors
    p.context.close()
    print(
        "With model blocked",
        width,
        "three results first frame",
        round(elapsed),
        "ms and CV/contact/roles/back/forward",
    )


def queued(browser):
    p, errors = opened(browser, 390)
    first, full = [], []
    p.context.route("**/v3/first.bin*", lambda r: first.append(r), times=1)
    p.context.route("**/v3/planner.onnx*", lambda r: full.append(r), times=1)
    p.goto(url, wait_until="domcontentloaded", timeout=45000)
    f, ask = controls(p)
    p.wait_for_selector(".router-state.loading")
    f.fill("What is his current job?")
    f.press("Enter")
    p.wait_for_selector(".queued")
    press(p, ".queued button")
    assert not p.locator(".queued").count() and f.input_value() == "What is his current job?"
    f.press("Enter")
    f.fill("What are your strengths?")
    assert not p.locator(".queued").count()
    f.press("Enter")
    p.wait_for_selector(".queued")
    assert first
    first.pop().continue_()
    heading(p, "What are your strengths?")
    assert p.locator(".claim").count() == 3
    assert p.evaluate("received.at(-1)[0] && !sent.some(([t])=>t==='ask')")
    labels = p.locator(".claim h2").all_inner_texts()
    f.fill("2")
    f.press("Enter")
    p.wait_for_function("document.querySelectorAll('.claim').length===1")
    assert p.locator(".question-title").inner_text() in labels[1], labels
    for query, label in [
        ("Explain that simply", "In plain English"),
        ("Why does that matter?", "Why it matters"),
    ]:
        ask(query)
        assert label in p.locator(".profile-answer").inner_text()
        assert p.evaluate("received.at(-1)[0] && received[0][2][1]===received.at(-1)[2][0]")
    # A new topic is left for the full model to consider in context.
    f.fill("How much memory did Halo save?")
    f.press("Enter")
    p.wait_for_selector(".queued")
    assert full
    full.pop().continue_()
    p.wait_for_selector(".router-state.ready", timeout=45000)
    heading(p, "How much memory did Halo save?")
    assert p.evaluate("received.at(-1)[2][0]==='inkling'")
    assert "57.74%" in p.locator(".claim").inner_text()
    assert not errors, errors
    p.context.close()
    print("Both cancellation paths, early result, displayed number and full model continuation")


def cold_tour(browser, width):
    p, errors = opened(browser, width)
    held = []
    p.context.route("**/v3/planner.onnx*", lambda route: held.append(route), times=1)
    p.goto(url, wait_until="domcontentloaded", timeout=45000)
    f, ask = controls(p)
    ask("where do i start")
    assert p.locator(".open-result").count() == 3
    assert "these three results" in p.locator(".tour-intro").inner_text()
    f.fill("2")
    f.press("Enter")
    heading(p, "Open-source recognition")
    assert "Docathon" in p.locator(".claim").inner_text()
    ask("Explain that simply")
    assert "In plain English" in p.locator(".claim").inner_text()
    assert p.evaluate("received.at(-1)[0] && received.at(-1)[2][0]==='docathon'")
    assert held and not p.evaluate("sent.some(([type])=>type==='ask')")
    held.pop().continue_()
    p.wait_for_selector(".router-state.ready", timeout=45000)
    must_be_local(p)
    assert not errors, errors
    p.context.close()
    print("Tour to second result to plain language with full model stalled", width)


def history_flow(browser, width):
    p, errors = opened(browser, width)
    p.goto(url, wait_until="domcontentloaded", timeout=45000)
    p.wait_for_selector(".router-state.ready", timeout=60000)
    p.context.set_offline(True)
    p.context.on("request", lambda req: errors.append(req.url))
    f, ask = controls(p)
    for text in ["q" * 481, "why " * 98]:
        f.fill(text)
        f.press("Enter")
        p.wait_for_selector("#question-issue")
        assert f.input_value() == text and not p.locator(".profile-answer").count()
        assert f.get_attribute("aria-invalid") == "true"
    start = p.evaluate("sent.filter(([type])=>type==='ask').length")
    first = "What are your biggest achievements?"
    f.fill(first)
    f.evaluate("e=>{e.form.requestSubmit();e.form.requestSubmit()}")
    heading(p, first)
    assert p.evaluate("sent.filter(([type])=>type==='ask').length") == start + 1
    names = p.locator(".answer-sources>a").all_inner_texts()
    ask("How much memory did Halo save?")
    p.go_back()
    heading(p, first)
    assert p.locator(".answer-sources>a").all_inner_texts() == names
    p.go_forward()
    heading(p, "How much memory did Halo save?")
    p.go_back()
    heading(p, first)
    ask("Can I see your CV?")
    assert p.locator(".profile-answer .public-cv").count()
    assert p.locator(".career-overview li").count() == (0 if width < 500 else 4)
    assert p.locator(".discussion>span").inner_text() == "2 / 2"
    assert p.go_forward(timeout=1500) is None
    heading(p, "Can I see your CV?")
    must_be_local(p)
    press(p, ".answer-footer button")
    assert not p.locator(".profile-answer").count()
    p.go_back()
    p.wait_for_timeout(320)
    assert not p.locator(".profile-answer,.discussion").count()
    assert not f.input_value() and not errors, errors
    p.context.close()
    print("History, replace forward branch, clear, invalid input, duplicate enter", width)


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        for width in [1440, 390, 320]:
            blocked(b, width)
        queued(b)
        for width in [1440, 390]:
            cold_tour(b, width)
            history_flow(b, width)
        b.close()
