"""Create replaceable cited claims and separate supervision. Only claims ship to visitors."""

import json, pathlib, re

root = pathlib.Path(__file__).resolve().parents[1]
links = {
    "n": "https://huggingface.co/spaces/Neurips-2026-MLIntern-Repro/neurips26-repro-",
    "g": "https://github.com/ymrohit/",
    "h": "https://ymrohit-halo-competition-entries.static.hf.space/",
}


def read():
    annotations = json.loads((root / "ml/spans.json").read_text())
    docs = []
    questions = {}
    for line in (root / "ml/claims.txt").read_text().splitlines():
        key, title, url, body, samples = line.split("|")
        if url[:2] in ("g:", "h:", "n:"):
            url = links[url[0]] + url[2:] + (".html" if url.startswith("h:") else "")
        if url == "cv" or url.startswith("cv:"):
            title += " · CV"
            url = "#" + (url.partition(":")[2] or "experience")
        assert key not in questions and (url.startswith(("https://", "mailto:", "#")))
        docs.append(dict(id=key, title=title, text=body, url=url))
        if key in annotations:
            frame = annotations[key]
            assert all(word in body for word in frame.values()), (
                key,
                [w for w in frame.values() if w not in body],
            )
            docs[-1]["frame"] = frame
        questions[key] = samples.split(";")
    return docs, questions


def presentation(docs):
    # Optional rendering hints live with cited facts, never with query examples.
    # Scores and document keys come from the planner, not from these labels.
    lookup = {d["id"]: d for d in docs}
    seen = set()
    for line in (root / "ml/presentation.txt").read_text().splitlines():
        key, facet, kind, anchors, labels, *title = line.split("|")
        assert key not in seen
        seen.add(key)
        doc = lookup[key]
        # A plus sign marks an optional second sentence that can be folded
        # in broad overviews. Never discard caveats about scope or performance.
        if kind.endswith("+"):
            kind = kind[:-1]
            first, mark, _ = doc["text"].partition(". ")
            assert mark and len(first) > 40
            doc["excerpt"] = first + "."
        values = anchors.split("/")
        assert all(v.casefold() in doc["text"].casefold() for v in values), key
        doc["facet"] = facet
        doc["visual"] = dict(kind=kind, values=values, labels=re.split(r"(?<! )/(?! )", labels))
        if title:
            doc["visual"]["title"] = title[0]
    for line in (root / "ml/features.txt").read_text().splitlines():
        key, opening, emphasis, intro = line.split("|")
        lookup[key]["feature"] = dict(opening=opening, emphasis=emphasis, intro=intro)
    return docs


if __name__ == "__main__":
    docs, questions = read()
    (root / "public/v3/evidence.json").write_text(
        json.dumps(presentation(docs), ensure_ascii=False, indent=2) + "\n"
    )
    print(len(docs), "claims", sum(map(len, questions.values())), "seed questions")
