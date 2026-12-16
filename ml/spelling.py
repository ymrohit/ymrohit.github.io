"""Learn word frequencies for optional edits from public text and training only."""

from collections import Counter
from pathlib import Path
import re
import json

text = []
for name in (
    "queries",
    "interviews",
    "fragments",
    "contexts",
    "screening",
    "spoken",
    "interview-language",
    "interview-depth",
    "discussion-training",
    "discussion-links",
    "applications",
    "cross-checks",
    "brief-questions",
    "contrasts",
    "clarifications",
    "conversation-examples",
    "distinctions",
    "reader-examples",
    "limits",
    "topic-swaps",
    "panels",
    "interactions",
    "contrast",
    "first-visit",
    "phone",
    "request-actions",
):
    for row in Path("ml", name + ".txt").read_text().splitlines():
        if "|" in row and not row.startswith("#"):
            text.extend(row.split("|")[-1].split(";"))
for record in json.loads(Path("public/v3/evidence.json").read_text()):
    text.extend([record["title"], record["text"]])
counts = Counter()
for s in text:
    counts.update(re.findall(r"\b[a-z]{3,20}\b", s.lower()))
lex = {w: f for w, f in sorted(counts.items()) if f >= 2}
Path("public/v3/spelling.json").write_text(json.dumps(lex, separators=(",", ":")) + "\n")
print(len(lex), "word counts")
