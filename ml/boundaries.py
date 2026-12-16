"""Learn clause boundaries for questions that need two separate lookups.

One binary tag per token. The output is a span in the visitor's text, never
a topic, answer or record ID. Correct and unrelated second clauses are both
used in practice. Sentences with coordinated nouns stay intact.
"""

from collections import Counter
import random
import re

import numpy as np
import torch
from torch import nn
import torch.nn.functional as F

from first_reader import first_questions, reserved, WORK
from release import normal


parts = {
    "identity": [
        "who is this",
        "what's his name",
        "where is he based",
        "what part of the UK are you in",
        "where is your home base",
        "where do you live",
        "what city do you call home",
        "where are you located",
        "where are you based",
        "who are you",
    ],
    "career": [
        "where do you work",
        "who's he working for",
        "what is his current position",
        "what job do you have",
        "what do you currently do for work",
        "where is he employed",
        "what do you do for a living",
        "what is your role",
        "what company do you work for",
        "who is your employer",
        "where does he work today",
        "what experience do you have",
        "how many years of work experience do you have",
        "what is your job history",
        "what about his professional experience",
    ],
    "education": [
        "where did he go to university",
        "what degrees has he earned",
        "which university did you go to",
        "what subjects did you study at uni",
        "what are his academic qualifications",
        "where did you graduate",
        "what do you have a degree in",
        "what is your educational background",
        "what are his degrees",
        "what did he study",
        "what qualifications do you have",
        "what's your education",
        "where did you get your degree",
        "what did you study at school",
    ],
    "contact": [
        "how do i get in touch",
        "how can someone reach him",
        "how do I contact you",
        "can i email you",
        "what's your email",
        "how should we approach you",
        "what is his LinkedIn",
        "what is the best way to contact him",
        "how do i invite him for interview",
        "how can I send an email",
        "how to reach out",
    ],
    "stack": [
        "what programming languages do you use",
        "what software do you work with",
        "what frameworks does he know",
        "what tools has he worked with",
        "what does he code in",
        "what's in your stack",
        "what languages can he program in",
        "what technologies do you use",
    ],
    "lead": [
        "do you lead anyone",
        "does he mentor others",
        "what is his leadership experience",
        "does he have management experience",
        "has he led a team",
        "what has he led",
        "what has he done in technical leadership",
        "have you hired anyone",
    ],
    "agents": [
        "what are the five agents for",
        "what are people doing with the ai at work",
        "where is he using AI at work",
        "what are the Slack assistants",
        "what can his agents do",
        "what is he doing in Slack",
        "is his AI in production",
    ],
    "docathon": [
        "how did you do at the PyTorch event",
        "what place did he get at Docathon",
        "how many PRs were merged",
        "what did he win at PyTorch",
        "what was the docathon result",
    ],
    "kernel": [
        "what is KernelSmith",
        "what was achieved by the GPU kernels",
        "what did he get from kernel generation",
        "tell me his kernel speed results",
    ],
    "inkling": [
        "what were the Inkling memory savings",
        "how much GPU memory did you save",
        "how much less VRAM was needed",
        "what was the longer Inkling result",
    ],
    "github": [
        "where is the github profile",
        "where do you share your code",
        "how can I see your GitHub",
        "what is his github username",
        "can i look at his github",
    ],
    "writing": [
        "where can i find his articles",
        "has he written any technical posts",
        "what has he written about",
        "can i read his blogs",
        "which articles has he written",
    ],
}


def tokens(s):
    return re.findall(r"[a-z0-9]+|[^\sa-z0-9]", s.lower())


def examples():
    rng = random.Random(4382)
    choose = rng.choice
    excluded = reserved()
    data = {}

    def sample(q, start=0, size=0):
        words = tokens(q)
        if not 1 <= len(words) <= 35 or normal(q) in excluded:
            return
        data[q] = (words, start, size)

    others = []
    for q, t, w in first_questions(excluded):
        if w > 1 or rng.random() < 0.2:
            sample(q)
        if 4 <= len(q.split()) <= 10 and w > 1 and " " not in t and not t.startswith("@"):
            others.append(q)
    clauses = [q for questions in parts.values() for q in questions]
    clauses += [
        "can i see a sample of a patient's records",
        "can you send a private message",
        "when are you free to start",
        "how much money do you make",
        "what time can he start",
        "what were your best achievements",
        "what is your expected salary",
        "has he done any contract work",
        "how do i get in touch about hiring",
        "where are you from",
        "what is his actual job",
        "can i find him on linkedin",
        "can you tell me your name",
        "what is your mobile number",
        "what did he win in PyTorch",
        "what did he do for the open source community",
        "what are his biggest strengths",
    ]
    # Elliptical follow-ups can share a verb with the first request.
    # Include incomplete fragments, neutral questions and unrelated pairs.
    clauses += [
        "read the blog",
        "find the articles",
        "see his posts",
        "browse their articles",
        "look at your writing",
        "get to the source code",
        "read your papers",
        "visit his GitHub",
        "download your resume",
        "open that writeup",
        "reach you by email",
        "see the code",
        "message him on LinkedIn",
        "get hold of him",
        "read your CV",
        "get a short employment summary",
        "your current title",
        "his education history",
        "the role you have now",
        "the latest employer",
        "the public projects",
        "a short professional bio",
        "the last award",
        "Docathon result",
        "the PyTorch contest",
        "time saved at work",
        "memory saved",
        "article links",
        "the university name",
        "your biggest achievement",
        "the GitHub link",
        "your programming toolkit",
        "what was tested",
        "how many PRs were accepted",
        "how fast were the kernels",
        "how many submissions were tried",
        "what tools were used",
        "how much did it save",
        "can he work tomorrow",
        "call my landline",
        "your birth date",
        "your personal email",
        "what's your pay",
        "text me",
        "private files",
        "salary expectations",
    ]
    # A request for a public detail can be followed by a private one,
    # even without a second verb. Keep these fragments in both orders.
    fragments = [
        "the work you do",
        "the company's address",
        "his job title",
        "your city",
        "the role you hold",
        "his place of study",
        "your education",
        "my own messages",
        "your personal contact number",
        "his address",
        "their phone details",
        "your private contact information",
        "staff details",
        "your direct telephone number",
        "your annual income",
        "your present pay",
        "your starting date",
        "his personal details",
        "his home address",
        "your current salary",
        "your mobile number",
        "his personal email",
    ]
    for q in clauses + fragments:
        sample(q)
    extra = random.Random(295)
    for _ in range(1300):
        a, b = extra.sample(fragments, 2)
        a = extra.choice(["list ", "give me ", "tell us ", "show ", "please share ", ""]) + a
        link = extra.choice([" and ", " and ", " plus ", " & ", " and also ", ", and "])
        sample(a + link + b, len(tokens(a)), len(tokens(link)))
    # Teach coordination inside a single clause as a negative control.
    for a, b in [
        ("python", "ML"),
        ("degrees", "university"),
        ("name", "location"),
        ("strengths", "weaknesses"),
        ("models", "training methods"),
        ("AI", "machine learning"),
        ("tools", "frameworks"),
        ("career", "education"),
        ("skills", "experience"),
        ("sales", "reporting"),
        ("jobs", "projects"),
        ("SQL", "Python"),
        ("production", "research"),
        ("costs", "benefits"),
    ]:
        for form in [
            "show me your {}",
            "what are his {}",
            "what about the {}",
            "do you use {} at work",
            "how well does he know about {}",
            "which {} did he use when he was there",
            "are his {} good enough",
            "does he have time to discuss {} with the team",
            "I want to see some {}",
        ]:
            for link in [" and ", " & ", " plus "]:
                sample(form.format(a + link + b))
    for _ in range(14500):
        left = choose(clauses if rng.random() < 0.8 else others).strip().rstrip("?.!,")
        right = choose(clauses if rng.random() < 0.8 else others).strip()
        mid = choose(
            [
                " and ",
                " and ",
                " and ",
                " and also ",
                " plus ",
                "? ",
                ". ",
                "? and ",
                "? Also, ",
                ", also ",
                " & ",
                ", and ",
                " and then ",
                "; ",
            ]
        )
        start, size = len(tokens(left)), len(tokens(mid))
        sample(left + mid + right, start, size)
    return data


class Boundary(nn.Module):
    def __init__(self, n):
        super().__init__()
        self.embed = nn.Embedding(n, 10, padding_idx=0)
        self.left = nn.Conv1d(10, 18, 5, padding=2)
        self.right = nn.Conv1d(18, 16, 5, padding=2)
        self.tag = nn.Linear(16, 1)

    def forward(self, ids):
        valid = ids.ne(0)[:, None, :]
        x = self.embed(ids).transpose(1, 2)
        h = torch.relu(self.left(F.dropout(x, p=0.17, training=self.training))) * valid
        g = torch.relu(self.right(F.dropout(h, p=0.15, training=self.training)))
        return self.tag(g.transpose(1, 2)).squeeze(-1)


def fit():
    # cuDNN may choose a nondeterministic convolution on the same device.
    # Its last few float bits would change the exported scale metadata.
    torch.backends.cudnn.deterministic = True
    torch.manual_seed(331)
    rng = random.Random(93)
    sample = examples()
    counts = Counter(w for words, _, _ in sample.values() for w in words)
    vocab = {w: i + 2 for i, w in enumerate(sorted(counts, key=lambda k: (-counts[k], k))[:464])}
    inp = np.zeros((len(sample), 35), dtype="i8")
    tags = np.zeros_like(inp, dtype="f")
    for i, (words, start, size) in enumerate(sample.values()):
        inp[i, : len(words)] = [vocab.get(w, 1) for w in words]
        tags[i, start : start + size] = 1
    (WORK / "boundaries.training.txt").write_text("\n".join(sample) + "\n")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    x, y = torch.tensor(inp, device=device), torch.tensor(tags, device=device)
    model = Boundary(len(vocab) + 2).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=0.008)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 17, eta_min=0.0005)
    order = list(range(len(sample)))
    rng.shuffle(order)
    split = len(order) // 12
    dev, train = (
        torch.tensor(order[:split], device=device),
        torch.tensor(order[split:], device=device),
    )
    for _ in range(17):
        for idx in train[torch.randperm(len(train), device=device)].split(192):
            valid = x[idx].ne(0)
            pred = model(x[idx])
            loss = F.binary_cross_entropy_with_logits(
                pred, y[idx], reduction="none", pos_weight=y.new_tensor(1.7)
            )
            loss = (valid * loss).sum() / valid.sum()
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
        schedule.step()
    model.eval()
    with torch.inference_mode():
        pred = model(x[dev]).sigmoid().gt(0.5) & x[dev].ne(0)
        correct = (pred == y[dev]).all(1)
        print("Boundaries", len(train), "train", correct.sum().item(), "/", len(dev), "development")
    layers = []
    chunks = []
    for param in model.parameters():
        val = param.detach().cpu()
        scale = float(val.abs().max()) / 127
        layers.append([list(val.shape), scale])
        chunks.append((val / scale).round().clamp(-127, 127).to(torch.int8).numpy().tobytes())
    return dict(terms=" ".join(vocab), layers=layers), b"".join(chunks)
