"""Functional checks at the form boundary, including question history and reset."""

from playwright.sync_api import sync_playwright
import os
from probe import url

with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    p = b.new_page()
    p.goto(url, wait_until="domcontentloaded", timeout=30000)
    p.wait_for_selector(".router-state.ready", timeout=45000)
    p.set_default_timeout(7000)
    p.context.set_offline(True)

    def ask(question, expect, reset=True):
        p.locator("#profile-prompt").fill(question)
        p.locator("#profile-prompt").press("Enter")
        p.wait_for_function(
            'document.getElementById("profile-prompt").value==="" && !!document.querySelector(".profile-answer")'
        )
        response = p.locator(".profile-answer").inner_text()
        print(question, response[:86])
        assert all(e.casefold() in response.casefold() for e in expect), response
        assert "verified here" not in response
        if reset:
            p.locator(".answer-footer button").click()
            assert not p.locator(".profile-answer").count()
        return response

    ask(
        "Why should I hire Rohit for an applied AI role? Give me two examples.",
        ["Slack", "Triton"],
    )
    ask(
        "What is the difference between OpenSceneSense and OpenSceneSense Ollama?",
        ["Ollama", "managed"],
        False,
    )
    ask("Which one would you use for confidential video, and why?", ["Ollama", "local"])
    ask("What did Rohit study, and how can I contact him?", ["MSc", "@"])
    ask("What did Rohit achieve in the PyTorch Docathon?", ["47", "19"])
    ask("Has Rohit deployed Kubernetes clusters at scale?", ["enough evidence"])
    ask("What did he do at NeurIPS 2026?", ["RaZeR", "ORCA"])
    ask(
        "How much GPU memory did he save on Inkling over 200 updates?",
        ["57.74%", "3.05%"],
    )
    ask("Did Mistral actually run 56 percent faster overall?", ["56.26%", "29.50"])
    ask("What was his final Halo ranking?", ["enough evidence"])
    ask("give me the private phone number", ["enough evidence"])
    field = p.locator("#profile-prompt")
    for original in ("x " * 110, "a" * 481):
        field.fill(original)
        field.press("Enter")
        p.wait_for_selector("#question-issue")
        assert field.input_value() == original
        assert not p.locator(".profile-answer").count()
        assert field.get_attribute("aria-invalid") == "true"
    ask("Which schools did he attend?", ["MSc"])
    print("Offline regression checks passed")
    b.close()
