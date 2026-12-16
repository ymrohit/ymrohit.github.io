"""Counterbalance synthetic reading tasks against the same site with adaptation off.

This measures rendered actions needed to reach the requested format.
It says nothing about visitor satisfaction.
"""

from playwright.sync_api import sync_playwright
from probe import url
from entry import controls, opened, press
import os

LONG = "How much memory did Halo save?"
SHORT = "Could you provide the peak allocation details for the 16 update trial involving Inkling?"
OTHER = "What did he achieve in the PyTorch Docathon?"


def settings(p, action):
    press(p, "#learning")
    p.get_by_role("button", name=action, exact=True).click()
    p.get_by_role("button", name="Close", exact=True).click()
    p.wait_for_selector("dialog", state="hidden")


def test(browser, width, adaptive):
    p, errors = opened(browser, width)
    p.goto(url, wait_until="domcontentloaded", timeout=60000)
    p.wait_for_selector(".router-state.ready", timeout=50000)
    f, ask = controls(p)
    if not adaptive:
        settings(p, "Turn off")
    # All following tasks are performed offline.
    p.context.set_offline(True)
    sent = []
    p.context.on("request", lambda r: sent.append(r.url))

    def source():
        return p.evaluate("received.at(-1)[2]")

    def simple():
        return p.locator(".simpler-label", has_text="In plain English").count() == 1

    def fresh():
        press(p, ".answer-footer button")

    ask(LONG)
    assert source() == ["inkling"] and not simple()
    press(p, ".simpler summary")
    assert "graphics processor" in p.locator(".simpler p").inner_text()
    # The same subject, a different measurement. The result must remain
    # the short replay irrespective of the reader's desired level of detail.
    ask(SHORT)
    assert source() == ["inkshort"], (source(), p.locator(".profile-answer").inner_text())
    assert simple() == adaptive, (adaptive, p.locator(".profile-answer").inner_text())
    actions = 0
    if not simple():
        press(p, ".simpler summary")
        actions += 1
    assert "16 training steps" in p.locator(".profile-answer").inner_text()
    ask(OTHER)
    assert "docathon" in source() and not simple(), source()
    fresh()
    ask(LONG)
    ask("Can you say that in plain English?")
    assert source() == ["inkling"] and simple()
    assert "57.74%" in p.locator(".claim").inner_text()
    if width > 850:
        assert p.locator(".plain-proof").count() == 1
        assert not p.locator(".margin .inkling-result").count()
    fresh()
    ask(SHORT)
    assert source() == ["inkshort"] and simple() == adaptive
    fresh()
    ask(LONG)
    assert simple() == adaptive
    if adaptive:
        press(p, ".simpler summary")
        assert "original wording" in p.locator(".simpler summary").inner_text()
        fresh()
        ask(LONG)
        assert not simple()
    # Proof is stronger than a passive dwell. It can be requested even
    # with the adaptive presentation turned off.
    ask("where can I check that myself?")
    assert source() == ["inkling"] and p.locator(".simpler-label").count()
    ask("source please")
    assert source() == ["inkling"]
    fresh()
    ask(SHORT)
    assert source() == ["inkshort"]
    assert (p.locator(".profile-answer").get_attribute("data-view") == "source") == adaptive
    settings(p, "Reset this visit")
    assert p.locator(".profile-answer").get_attribute("data-view") == "balanced"
    assert not simple()
    fresh()
    ask(LONG)
    assert not simple()
    if adaptive:
        press(p, ".simpler summary")
        fresh()
        ask(SHORT)
        assert simple()
        settings(p, "Turn off")
        assert not simple()
        settings(p, "Turn on")
        fresh()
        ask(SHORT)
        assert not simple()
    assert not errors and not sent, (errors, sent)
    p.context.set_offline(False)
    p.reload(wait_until="domcontentloaded")
    p.wait_for_selector(".router-state.ready", timeout=40000)
    assert not f.input_value() and not p.locator(".profile-answer").count()
    ask(LONG)
    assert not simple() and not errors
    print(
        "Read related result in plain English",
        width,
        "adaptive",
        adaptive,
        "extra actions",
        actions,
    )
    p.context.close()
    return actions


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/google-chrome"))
        for width, order in [(1440, [True, False]), (390, [False, True])]:
            result = {mode: test(b, width, mode) for mode in order}
            assert result[True] < result[False]
        b.close()
