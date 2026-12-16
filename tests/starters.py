"""Every initial prompt the visit ranker may suggest should have supporting sources."""

import json
import os
import subprocess
from playwright.sync_api import sync_playwright
from probe import probe


def questions():
    raw = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            'import {prompts} from "./src/research.js"; console.log(JSON.stringify(prompts.map(p=>p.text)))',
        ]
    )
    return json.loads(raw)


def run(browser):
    examples = questions()
    assert len(examples) == len(set(examples))
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    # Reference sets are used by this offline test only. Their order matches
    # the public suggestions in src/research.js.
    targets = [
        "docathon agents kernel",
        "agents kernel lead",
        "speed agents reporting",
        "career researcher anthology",
        "training stack",
        "inkling",
        "kernel",
        "neurips",
        "agents speed reporting",
        "docathon",
        "ollama video",
        "profile",
        "gpt",
        "orca",
        "pass",
        "mistral",
        "nemotron",
        "razer",
        "agents kernel",
        "starts",
        "bandit",
        "sharp",
        "rates",
        "tiles",
        "parity",
        "wall",
        "shapes",
        "ablation",
        "device",
        "lead",
        "dialogue",
        "presentation",
        "publication",
        "delivery",
    ]
    answers = probe(page, list(zip(targets, examples, strict=True)))
    assert not errors, errors
    for row in answers:
        assert row["correct"] and row["answer"], row["q"]
    print(len(answers), "distinct opening suggestions returned citations")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
        )
        run(b)
        b.close()
