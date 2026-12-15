"""Extra supervision for ordered references and changes of subject.

A reference always sees the order in which the evidence was presented, which
can differ from both corpus order and the order returned by a previous model.
All string augmentation in this file runs during training only.
"""

import random
from pathlib import Path


def expand(rows, keys):
    rng = random.Random(904)
    labels = {(q, prior): target for q, target, prior in sorted(rows)}

    def add(q, target="", prior=""):
        labels[q.lower().strip(), prior] = "" if target == "-" else target

    for line in Path(__file__).with_name("spoken.txt").read_text().splitlines():
        target, phrases = line.split("|")
        for phrase in phrases.split(";"):
            add(phrase, target)
            for _ in range(3):
                start = rng.choice(
                    [
                        "",
                        "ok ",
                        "can you explain ",
                        "what about ",
                        "rohit, ",
                        "what about his ",
                        "i'd like to hear about ",
                        "and ",
                        "please, ",
                    ]
                )
                end = rng.choice(
                    ["?", " please", " in a sentence", " exactly", "", ", with examples"]
                )
                context = rng.sample(keys, rng.choice([0, 0, 1, 2, 3]))
                add(start + phrase + end, target, " ".join(context))

    # Randomise the same kinds of phrases across unrelated content, and train
    # both missing positions and jumps to another subject.
    for position, names in enumerate(
        [
            ["first", "1st", "opening", "top", "#1", "number one", "1", "01", "number 1"],
            ["second", "2nd", "next", "#2", "number two", "2", "02", "number 2"],
            ["third", "3rd", "#3", "number three", "3", "03", "number 3"],
            ["last", "final", "bottom", "last mentioned", "very last"],
            ["fourth", "4th", "fifth", "#4", "number four", "04"],
        ]
    ):
        for _ in range(990 if position < 4 else 200):
            noun = rng.choice(
                [
                    "one",
                    "example",
                    "point",
                    "result",
                    "thing",
                    "item",
                    "job",
                    "bullet",
                    "claim",
                    "achievement",
                    "project",
                    "strength",
                    "part",
                    "",
                ]
            )
            name = rng.choice(names)
            action = rng.choice(
                [
                    "",
                    "give some detail about ",
                    "expand ",
                    "explain ",
                    "repeat ",
                    "i want ",
                    "more about ",
                    "and ",
                    "what about ",
                    "go into ",
                    "more details for ",
                    "tell me more on ",
                    "zoom in on ",
                    "show me ",
                    "dig into ",
                    "can we talk about ",
                    "focus on ",
                    "more on ",
                ]
            )
            phrase = rng.choice([f"the {name} {noun}", f"{name} {noun}", f"{noun} {name}", name])
            extra = rng.choice(
                [
                    "",
                    "",
                    "?",
                    " please",
                    " then",
                    " again",
                    " you gave",
                    " in more detail",
                    " from those",
                    " of these",
                    " from that answer",
                    " on that list",
                ]
            )
            context = rng.sample(keys, rng.choice([1, 2, 2, 3, 3, 3, 3, 3]))
            index = len(context) - 1 if position == 3 else position
            target = context[index] if index < len(context) else ""
            add(" ".join((action + phrase + extra).split()), target, " ".join(context))
    for target, phrases in [
        (
            "docathon",
            [
                "where did he take first place",
                "first prize in pytorch",
                "number one in the world for what",
                "first in the docathon",
                "how did you end up #1",
                "who is number 1 in docs",
            ],
        ),
        (
            "career",
            [
                "when did he first start work",
                "what was his first job at xeal",
                "tell me his first title",
                "how did he get started at xeal",
                "in what year did he first join his employer",
            ],
        ),
        (
            "agents kernel",
            [
                "give me two examples",
                "what are his best two strengths",
                "first two reasons to interview him",
                "show me two technical capabilities",
                "two things he can bring to my team",
            ],
        ),
        (
            "agents kernel lead",
            ["top 3 strengths", "tell me 3 things he does well", "his three main strengths"],
        ),
        (
            "docathon agents kernel",
            ["top three achievements", "list 3 accomplishments", "give me 3 highlights"],
        ),
        (
            "pass",
            [
                "what was the first try score",
                "chance of passing on first attempt",
                "first pass correctness",
            ],
        ),
        (
            "-",
            [
                "where did he first live",
                "his second name as a child",
                "what's the first part of his address",
                "does he have a second passport",
                "his last pay rise",
                "last salary",
                "what was his first school",
                "how much did they pay him for the second one",
                "first day he can join us",
            ],
        ),
    ]:
        for phrase in phrases:
            for _ in range(9):
                add(
                    phrase + rng.choice(["?", "", " please", " in detail"]),
                    target,
                    " ".join(rng.sample(keys, rng.randint(0, 3))),
                )
    return sorted((q, target, prior) for (q, prior), target in labels.items())


def fragments(rows, keys):
    """Vary abbreviated questions independently of the previous answer."""
    rng = random.Random(1964)
    labels = {(q, prior): target for q, target, prior in rows}
    for line in Path(__file__).with_name("fragments.txt").read_text().splitlines():
        target, prompts = line.split("|")
        for prompt in prompts.split(";"):
            text = prompt.lower()
            goal = "" if target == "-" else target
            labels[text, ""] = goal
            for _ in range(10):
                start = rng.choice(
                    [
                        "",
                        "",
                        "and ",
                        "his ",
                        "your ",
                        "what about ",
                        "tell me about ",
                        "now ",
                        "what about your ",
                        "how about ",
                        "give me ",
                        "quickly, ",
                        "can you tell me about ",
                    ]
                )
                suffix = rng.choice(
                    ["?", "", "", " please", " then?", " for this role", " in brief"]
                )
                history = rng.sample(keys, rng.choice([0, 0, 0, 1, 1, 2, 3]))
                labels[start + text + suffix, " ".join(history)] = goal
    return sorted((q, target, prior) for (q, prior), target in labels.items())


def varied(rows, keys):
    """Recruiter phrasing with imperfect spelling, distractions and varying length."""
    rng = random.Random(2811)
    labels = {(q, prior): target for q, target, prior in rows}
    frames = [
        "i'm looking at your application, {}",
        "between meetings here, {}",
        "as a recruiter, {}",
        "one thing i wanted to ask was {}",
        "tell me this, {}",
        "hi there. {}",
        "ok great. next, {}",
        "about this engineer - {}",
        "my boss wants to know {}",
        "another question. {}",
        "for our panel, {}",
        "quick one: {}",
        "{}, give details",
        "{}, give examples",
        "{} and how do you know",
        "{} if you had to be specific",
        "{} in a few words",
        "{} pls",
        "{}?",
    ]

    def typo(text):
        # A single random key omission or inversion. No fixed typo dictionary.
        candidates = [i for i in range(1, len(text) - 2) if text[i - 1 : i + 3].isalpha()]
        if not candidates:
            return text
        i = rng.choice(candidates)
        repl = text[i + 1 : i + 2] if rng.random() < 0.4 else text[i : i + 2][::-1]
        return text[:i] + repl + text[i + 2 :]

    examples = Path(__file__).with_name("contexts.txt").read_text().splitlines()
    for line in examples:
        target, prompts = line.split("|")
        goal = "" if target == "-" else target
        for prompt in prompts.split(";"):
            prompt = prompt.strip().lower()
            assert prompt and set(goal.split()) <= set(keys)
            labels[prompt, ""] = goal
            for frame in rng.sample(frames, 8):
                q = frame.format(typo(prompt) if rng.random() < 0.25 else prompt)
                history = rng.sample(keys, rng.choice([0, 0, 0, 1, 2, 3]))
                labels[q, " ".join(history)] = goal
    return sorted((q, target, prior) for (q, prior), target in labels.items())


def dialogue(rows, keys):
    """Contrast singular, plural, explicit counts and unrelated numbers.

    Keep identical introductions for positive and negative questions so the
    introductory words cannot by themselves predict the answer or its length.
    """
    rng = random.Random(289)
    labels = {(q, prior): target for q, target, prior in rows}

    def add(question, target):
        context = rng.sample(keys, rng.choice([0, 0, 0, 1, 2, 3]))
        labels[question.lower().strip(), " ".join(context)] = target

    for topics, targets in [
        (
            [
                "strength",
                "strong point",
                "positive attribute",
                "skill that sets you apart",
                "standout ability",
                "reason to hire you",
                "reason to call you back",
                "professional strength",
                "key quality",
                "good thing about him",
            ],
            ["agents", "agents kernel", "agents kernel lead"],
        ),
        (
            [
                "career achievement",
                "accomplishment",
                "thing you've achieved",
                "big career win",
                "thing he has achieved",
                "thing to be proud of",
                "impressive accomplishment",
                "thing he's delivered",
                "highlight from his career",
                "professional success",
            ],
            ["docathon", "docathon kernel", "docathon kernel agents"],
        ),
    ]:
        for i in range(570):
            n = rng.randrange(3)
            name = rng.choice(topics)
            if n != 0:
                # Select a natural plural form for each full noun phrase.
                name = {
                    "skill that sets you apart": "skills that set you apart",
                    "standout ability": "standout abilities",
                    "reason to hire you": "reasons to hire you",
                    "reason to call you back": "reasons to call you back",
                    "key quality": "key qualities",
                    "good thing about him": "good things about him",
                    "thing you've achieved": "things you've achieved",
                    "thing he has achieved": "things he has achieved",
                    "thing to be proud of": "things to be proud of",
                    "thing he's delivered": "things he's delivered",
                    "highlight from his career": "highlights from his career",
                    "professional success": "professional successes",
                }.get(name, name + "s")
            qty = rng.choice([str(n + 1), ["one", "two", "three"][n]])
            lead = rng.choice(
                [
                    "",
                    "give me ",
                    "can i have ",
                    "pick ",
                    "show me ",
                    "sum it up in ",
                    "list ",
                    "name ",
                ]
            )
            mid = rng.choice(["", "his ", "your ", "rohit's ", "the "]) + rng.choice(
                ["", "top ", "best "]
            )
            end = rng.choice(
                [
                    "",
                    "?",
                    " please",
                    " for my manager",
                    " for this applicant",
                    " to date",
                    " of rohit",
                    " with evidence",
                ]
            )
            q = f"{lead}{mid}{qty} {name}{end}"
            if rng.random() < 0.27:
                t = rng.randrange(len(q) - 1)
                if q[t : t + 2].isalpha():
                    q = q[:t] + q[t : t + 2][::-1] + q[t + 2 :]
            add(q, targets[n])

    intros = [
        "we have several applications to go through.",
        "i only have five minutes.",
        "so,",
        "there are several candidates at this stage.",
        "i can only interview one person.",
        "our director is on the fence.",
        "as the person making the hiring decision,",
        "i need to explain this to our recruitment lead.",
        "i have a lot of resumes to review.",
        "we have a short list of 4 people.",
        "i'm going through dozens of cvs.",
        "we have two interviews left.",
        "could you tell me something?",
        "i am picky.",
        "i'm not sure how to choose.",
        "give me the facts here.",
        "i'm on a phone screen.",
        "i don't want a long story.",
        "i have a quick question.",
        "can i ask you,",
    ]
    for line in Path(__file__).with_name("panels.txt").read_text().splitlines():
        target, phrases = line.split("|")
        for phrase in phrases.split(";"):
            goal = target if target != "-" else ""
            add(phrase, goal)
            for intro in rng.sample(intros, 8):
                add(
                    intro
                    + " "
                    + phrase
                    + rng.choice(["?", "?", " please", " exactly", " in a nutshell", ""]),
                    goal,
                )
    return sorted((q, target, prior) for (q, prior), target in labels.items())
