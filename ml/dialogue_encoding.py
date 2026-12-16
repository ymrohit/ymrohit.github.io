"""MiniLM features from the exact encoder and packed word table shipped in the browser."""

import hashlib
import sqlite3
import time
from contextlib import closing
import re
import unicodedata
from pathlib import Path

import numpy as np
from transformers import BertTokenizerFast
from check import session
from encoder import OUT, table

WORK = Path(".training/dialogue")
WORK.mkdir(parents=True, exist_ok=True)
WINDOW = 8
SLOTS = 3


def normalise(text):
    text = "".join(
        ch for ch in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(ch) != "Mn"
    )
    return " ".join(re.findall(r"[a-z0-9]+|[^\sa-z0-9]", text))


def document(d):
    return d["title"].replace(" · CV", "") + ". " + d["text"]


class Vectors:
    def __init__(self):
        self.encoder = session(OUT / "encoder.onnx")
        self.vocab = table()
        self.tokenizer = BertTokenizerFast(vocab_file=str(OUT / "vocab.txt"), do_lower_case=True)
        signature = hashlib.sha256(
            b"mean-1"
            + b"".join(
                (OUT / path).read_bytes() for path in ("encoder.onnx", "words.bin", "vocab.txt")
            )
        ).hexdigest()[:16]
        self.path = WORK / (signature + ".sqlite3")
        self.data = {"": np.zeros(384, dtype="f")}

    def embed(self, texts):
        # Load just this curriculum. Commit each new batch separately so that
        # a stopped run never needs to rewrite every embedding from prior runs.
        keys = sorted({normalise(k) for k in texts} - set(self.data))
        if not keys:
            return
        with closing(sqlite3.connect(self.path, timeout=60)) as cache:
            cache.execute("PRAGMA page_size=8192")
            cache.execute(
                "CREATE TABLE IF NOT EXISTS vectors (text TEXT PRIMARY KEY, vector BLOB NOT NULL) WITHOUT ROWID"
            )
            for i in range(0, len(keys), 400):
                batch = keys[i : i + 400]
                placeholders = ",".join("?" for _ in batch)
                for key, raw in cache.execute(
                    "SELECT text, vector FROM vectors WHERE text IN (" + placeholders + ")", batch
                ):
                    self.data[key] = np.frombuffer(raw, dtype="<f2").astype("f")
            pending = [k for k in keys if k not in self.data]
            if pending:
                self._encode(pending, cache)

    def _encode(self, keys, cache):
        print("Encoding", len(keys), "additional texts", flush=True)
        t = time.time()
        for i in range(0, len(keys), 2048):
            chunk = keys[i : i + 2048]
            ids = self.tokenizer(chunk, truncation=True, max_length=98)["input_ids"]
            new = []
            for key, row in zip(chunk, ids):
                z = np.asarray(row)[None]
                h = self.encoder.run(
                    None, dict(words=self.vocab[z], mask=np.ones(z.shape, dtype="f"))
                )[0][0]
                v = h.sum(0)
                packed = (v / max(np.linalg.norm(v), 1e-8)).astype("<f2")
                self.data[key] = packed.astype("f")
                new.append((key, packed.tobytes()))
            with cache:
                cache.executemany("INSERT OR IGNORE INTO vectors (text,vector) VALUES (?,?)", new)
            if (i + 2048) % 8192 == 0 or i + 2048 >= len(keys):
                print(
                    "Encoded",
                    min(len(keys), i + 2048),
                    "in",
                    round(time.time() - t, 1),
                    "s",
                    flush=True,
                )

    def matrix(self, texts):
        return np.stack([self.data[normalise(k)] for k in texts])


if __name__ == "__main__":
    from release import questions
    import json

    rows = questions(False, False, True, True, True, True, True) + questions(
        True, True, False, True, True, True, True
    )
    v = Vectors()
    docs = json.loads((OUT / "evidence.json").read_text())
    v.embed([q for q, k, p in rows] + [document(d) for d in docs])
