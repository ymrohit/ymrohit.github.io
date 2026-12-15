"""Diagnostic only. Fictional entries are injected into local test memory.

This measures transfer to new, explicitly named records in the same corpus.
It is a small exploratory check, with no claims about general open-domain QA.
"""

import os
import random
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from probe import url
from counterfactual import check

assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}
docs = json.loads(Path("public/v3/evidence.json").read_text())
rows = [
    (
        "Redwood photogrammetry",
        "The Redwood photogrammetry experiment rebuilt a boat from 242 images in 3.8 minutes.",
        "How many photographs did the Redwood test use?",
    ),
    (
        "Green Pier microservice",
        "Green Pier was an internal pricing service for picking which quotes to send to buyers.",
        "What did Green Pier do?",
    ),
    (
        "Dandelion kiosk",
        "Dandelion let visitors to a public library rent a tablet for use on site.",
        "Explain the Dandelion kiosk",
    ),
    (
        "Puffin optimisation",
        "Puffin cut the 95th percentile autocomplete delay from 530 ms to 120 ms using caching.",
        "How much faster did autocomplete get with Puffin?",
    ),
    (
        "Willow newsletter",
        "The Willow newsletter on the history of transport reached 800 subscribers in June.",
        "What was the subscriber count for Willow?",
    ),
    (
        "Mallard training",
        "The Mallard fine-tuning project reached 95% on a reading test for handwritten menus.",
        "What result did the Mallard model get?",
    ),
    (
        "Seabird prize",
        "The Seabird prize went to the most accurate weather prediction model in a field of 32 entrants.",
        "Tell me about the Seabird prize.",
    ),
    (
        "Quartz Ops",
        "Quartz Ops used stream processing to report stock levels to store managers every six minutes.",
        "How often did Quartz update the stock levels?",
    ),
    (
        "Sunbeam GPU research",
        "Sunbeam used mixed precision to halve the time it takes to render a synthetic forest.",
        "What was the purpose of Sunbeam GPU research?",
    ),
    (
        "Icemark package",
        "The Icemark Python package adds calendars to meeting invitations.",
        "What does the Icemark library do?",
    ),
]
refs = [(f"_test_{i}", q) for i, (_, _, q) in enumerate(rows)]
out = docs + [
    dict(id=key, title=t, text=x, url="https://example.com/fixtures/" + key)
    for (key, _), (t, x, q) in zip(refs, rows)
]
random.Random(331).shuffle(out)
with sync_playwright() as pw:
    b = pw.chromium.launch(
        headless=True, executable_path=os.getenv("CHROME", "/usr/bin/google-chrome")
    )
    a = check(b, out, refs)
    for row, (_, fact, _) in zip(a, rows):
        if row["correct"]:
            assert row["answer"] == fact
        else:
            assert not row["predicted"], row
    missing = check(b, docs, [("-", q) for _, q in refs])
    for result in missing:
        assert not any(fact in result["answer"] for _, fact, _ in rows)
    print("Unseen record exact", sum(case["correct"] for case in a), "/", len(rows))
    print(
        "Correct declines without those records",
        sum(case["correct"] for case in missing),
        "/",
        len(rows),
    )
    b.close()
