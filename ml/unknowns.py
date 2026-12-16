"""Training-only exercises for replacing and removing unfamiliar records.

Each batch can introduce previously unrelated, fictional software projects.
Examples switch between a named record being present or absent. The spelling
of a project and the place where its record appears carry no information about
whether a reference should be returned. No fictional material ships.
"""

import random
import torch
from dialogue_encoding import Vectors, document

# Match a variety of subjects to newly composed names, independently for each seed.
tasks = [
    ("package", "produces a monthly rainfall summary from sensor data", "weather data"),
    ("library", "counts duplicate lines in log files", "log entries"),
    ("application", "keeps a volunteer roster for community kitchens", "volunteer shifts"),
    ("benchmark", "measures network delay between data centres", "latency"),
    ("tool", "reads text aloud using a local speech model", "spoken text"),
    ("service", "lets clubs print entry passes for their members", "membership cards"),
    ("app", "finds nearby bicycle parking", "bike racks"),
    ("library", "converts musical scores into chord progressions", "sheet music"),
    ("study", "compares two learning rates on synthetic images", "training rates"),
    ("Python package", "turns text transcripts into subtitles", "film captions"),
    ("project", "checks if guitar parts are available in local shops", "stock checks"),
    ("prototype", "summarises running times from model training logs", "training time"),
    ("experiment", "tests a clustering algorithm on bird calls", "audio clips"),
    ("system", "sorts food orders by pickup time", "catering"),
    ("library", "adds labels to plots in a data notebook", "chart labels"),
    ("package", "converts CSV files to nested dictionaries", "tabular files"),
    ("demo", "translates descriptions of paintings for museum visitors", "museum art"),
    ("framework", "manages the memory used by audio models on a GPU", "audio models"),
    ("SDK", "synchronises a reading list between devices", "books"),
    ("model", "ranks possible translations of poetry", "literature"),
    ("agent", "looks up the times of local events", "meeting times"),
    ("program", "classifies articles using a compact transformer", "article topics"),
    ("API", "lists upcoming bus departures", "travel"),
    ("library", "makes cooking recipes searchable by ingredient", "ingredients"),
]
templates = [
    "tell me about {name}",
    "what's the purpose of {name}",
    "how is {name} used",
    "explain the {name} {kind}",
    "do you know what {name} is for",
    "what is the main function of the {kind} called {name}",
    "summarise {name}",
    "what problem did he tackle with {name}",
    "what does {name} do",
    "i heard of {name}, what does that {kind} do",
    "what did he build for {topic} with {name}",
    "any more on {name} and {topic}",
    "anything about a {kind} named {name}",
    "give me details on {name}",
    "how did he use {name} for {topic}",
    "what was {name} designed for",
]


def examples(seed, clean=False):
    rng = random.Random(seed)
    formats = templates + (
        [
            "what does the {name} {kind} do",
            "what does the {kind} {name} do",
            "can you tell me about that {name} {kind}",
            "what is {name} for",
            "does {name} have a purpose",
            "what's the {name} {kind} used for",
            "what role does {name} play",
            "is there an overview for {name}",
        ]
        if clean
        else []
    )
    names = [
        a + b
        for a in "sun sand mud granite gold fir rock brass hazel cobalt starlit soft paper east pearl storm coral ink".split()
        for b in "fall dale box cap stand glow tail rose berry way wing fern tune kite".split()
    ]
    rng.shuffle(names)
    names = [name if i % 3 else name[:3] + " " + name[3:] for i, name in enumerate(names)]
    docs = []
    questions = []
    for name in names:
        kind, activity, topic = rng.choice(tasks)
        docs.append(document(dict(title=name + " " + kind, text=f"The {name} {kind} {activity}.")))
        questions.extend(q.format(name=name, kind=kind, topic=topic) for q in formats)
    return docs, questions


class Additions:
    def __init__(self, seed, clean=False):
        docs, questions = examples(seed, clean)
        v = Vectors()
        v.embed(docs + questions)
        self.d = torch.from_numpy(v.matrix(docs)).cuda()
        self.q = (
            torch.from_numpy(v.matrix(questions))
            .cuda()
            .view(len(docs), len(questions) // len(docs), -1)
        )

    def mix(self, docs, q, live, goal, reader, slots=10):
        # A few unseen records in random order. An experiment appears only
        # if unmasked for this row, independently of the query's wording.
        n = len(q)
        draw = lambda count, limit: torch.randint(limit, (count,), device=q.device)
        add = torch.randperm(self.d.shape[0], device=q.device)[:slots]
        assignments = draw(n, slots)
        choices = self.q[add[assignments], draw(n, self.q.shape[1])]
        use = torch.rand(n, device=q.device) < 0.058
        known = torch.rand(n, slots, device=q.device) < 0.67
        target = assignments[:, None] == torch.arange(slots, device=q.device)
        return (
            torch.cat((docs, self.d[add])),
            torch.where(use[:, None], choices, q),
            torch.cat((live, known), 1),
            torch.cat((goal * (~use[:, None]), target & use[:, None]), 1),
            reader * (~use),
        )
