"""Create replaceable cited claims and separate supervision. Only claims ship to visitors."""

import json, pathlib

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


if __name__ == "__main__":
    docs, questions = read()
    (root / "public/v3/evidence.json").write_text(
        json.dumps(docs, ensure_ascii=False, indent=2) + "\n"
    )
    print(len(docs), "claims", sum(map(len, questions.values())), "seed questions")
