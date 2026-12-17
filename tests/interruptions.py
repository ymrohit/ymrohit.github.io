"""Hold the real worker response to exercise cancellation and preference races."""

import os

from playwright.sync_api import sync_playwright

from probe import url


# Delay delivery only. The model, its sources and its local state are untouched.
DELAY = """
window.delayNext=false;
window.held=[];
window.asks=[];
window.Worker=class extends Worker {
  postMessage(msg,...args) {
    if (msg.type==="ask") {
      asks.push(msg.id);
      if (delayNext) { window.delayed=msg.id;window.delayNext=false; }
    }
    return super.postMessage(msg,...args);
  }
  addEventListener(type,handler,...args) {
    if(type!=="message")return super.addEventListener(type,handler,...args);
    return super.addEventListener(type,event=>{
      const {data}=event;
      if(data.id===window.delayed && data.type==="answered")
        held.push(()=>handler(event));
      else handler(event);
    },...args);
  }
};
"""


def run(browser, phone):
    p = browser.new_page(
        viewport={"width": 390 if phone else 1370, "height": 844},
        reduced_motion="reduce",
        has_touch=phone,
    )
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.add_init_script(DELAY)
    p.goto(url, wait_until="domcontentloaded", timeout=60000)
    p.wait_for_selector(".router-state.ready", timeout=90000)
    p.set_default_timeout(5000)
    p.context.set_offline(True)
    p.context.on("request", lambda request: errors.append(request.url))
    field = p.locator("#profile-prompt")
    title = p.locator(".question-title")
    controls = p.locator("#preferences")
    dialog = p.locator("dialog[open]")
    modal = p.locator("#learning")
    initial = "What are your strengths?"
    next_question = "How much memory did Halo save?"

    def ask(text, pause=False):
        p.evaluate("on=>window.delayNext=on", pause)
        field.fill(text)
        field.press("Enter")
        if pause:
            p.wait_for_function("held.length===1")
            assert not field.is_editable()
        else:
            shown(text)

    def shown(text):
        p.wait_for_function(
            "q=>document.querySelector('.question-title')?.textContent===q", arg=text
        )
        assert field.is_editable()

    def release():
        p.evaluate("held.shift()()")
        p.wait_for_timeout(200)

    def click(locator):
        if phone:
            locator.tap()
        else:
            locator.click()

    ask(initial, True)
    cancel = p.get_by_role("button", name="Cancel question", exact=True)
    click(cancel)
    p.wait_for_timeout(230)
    assert field.is_editable() and field.input_value() == initial
    assert p.evaluate("asks.length") == 1
    ask(next_question)
    release()
    assert title.inner_text() == next_question and not p.locator(".discussion").count()
    click(p.locator(".question-row button"))

    ask(initial, True)
    field.press("Escape")
    release()
    assert not title.count() and field.is_editable() and field.input_value() == initial
    ask(initial, True)
    click(p.locator(".identity-nav .person"))
    release()
    assert not title.count() and not field.input_value() and field.is_editable()

    ask(initial)
    ask(next_question, True)
    click(modal)
    click(controls.get_by_role("button", name="Turn off", exact=True))
    release()
    shown(next_question)
    assert controls.get_by_role("button", name="Turn on", exact=True).is_visible()
    assert controls.locator("small").inner_text().startswith("0 local")
    assert p.locator(".discussion > span").inner_text() == "2 / 2"
    click(controls.get_by_role("button", name="Turn on", exact=True))
    p.keyboard.press("Escape")
    dialog.wait_for(state="detached")

    ask(initial, True)
    click(modal)
    click(controls.get_by_role("button", name="Reset this visit", exact=True))
    release()
    shown(initial)
    assert controls.locator("small").inner_text().startswith("0 local")
    click(dialog.locator(".close"))
    ask(next_question, True)
    click(p.get_by_role("button", name="Clear context", exact=True))
    release()
    assert not title.count() and field.is_editable()
    assert not p.locator(".discussion").count()

    # Arrival while reading creates two entries with the same fragment. The
    # first Back must keep that chapter open even without a hashchange. Once
    # the visitor follows the notice, Back and Forward switch sections again.
    for anchor in ("experience", "halo/timing"):
        ask(initial, True)
        p.evaluate("id=>location.hash=id", anchor)
        section = p.locator(f'[id="{anchor}"]')
        section.wait_for()
        p.wait_for_timeout(390)
        top = section.bounding_box()["y"]
        assert 0 < top < p.viewport_size["height"], (anchor, top)
        release()
        notice = p.locator(".answer-notice")
        notice.wait_for()
        for follow in [False, True]:
            if follow:
                click(notice)
                p.wait_for_function("!location.hash && scrollY===0")
            p.go_back()
            title.wait_for(state="detached")
            p.wait_for_timeout(400)
            assert p.url.endswith("#" + anchor)
            assert abs(section.bounding_box()["y"] - top) <= 3, anchor
            p.go_forward()
            shown(initial)
            p.wait_for_timeout(360)
            if follow:
                assert p.evaluate("!location.hash && scrollY===0")
            else:
                assert p.url.endswith("#" + anchor)
                assert abs(section.bounding_box()["y"] - top) <= 3
                assert notice.is_visible()
        click(p.get_by_role("button", name="Clear context", exact=True))
    print("Back and Forward with a delayed answer in a section and in a chapter passed")
    assert not errors, errors
    p.close()
    print("phone" if phone else "desktop", "cancel, late responses, Overview, opt-out, reset and clear passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
    run(browser, False)
    run(browser, True)
    browser.close()
