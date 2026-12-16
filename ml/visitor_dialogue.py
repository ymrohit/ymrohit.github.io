"""Conversation-only practice. No quiz phrases or profile keys ship with the graph."""

from pathlib import Path


def extend(rng, keys, groups, past, turn, add, varied):
    # Revisit a subject after a detour. Contrast requests for an entire
    # answer with a reference to one aspect of a comparison or list.
    pick = rng.choice
    for line in Path("ml/visitor-language.txt").read_text().splitlines():
        context, goal, prompts = line.split("|")
        for question in prompts.split(";"):
            for i in range(45):
                history = past(pick([0, 0, 0, 1, 1, 2, 2, 3, 4, 6, 7]))
                if context != "*":
                    history.append(turn([pick(context.split())]))
                add(varied(question, i % 10), goal, history)
    # New standalone questions should stay on topic even after an unrelated
    # employer, an experiment, a missed answer or a previous comparison.
    for file in ("first-visit", "phone", "clarify-training"):
        for line in Path("ml", file + ".txt").read_text().splitlines():
            goal, prompts = line.split("|")
            if goal.startswith("@"):
                continue
            for question in prompts.split(";"):
                for i in range(9):
                    hist = [] if i < 3 else past()
                    add(varied(question, i % 5), goal, hist)
    # Positional instructions operate on the displayed order. Randomise all
    # three slots, including cases with no natural ranking between the items.
    first = ["first", "very first", "opening", "initial", "original"]
    words = [["one", "1", "first"], ["two", "2", "second"], ["three", "3", "third"]]
    asks = [
        "cover",
        "can we look into",
        "talk about",
        "expand on",
        "focus on",
        "take me to",
        "explain",
        "i want",
        "how about",
        "tell us more on",
        "give me more on",
        "go into",
        "further details on",
        "let's discuss",
    ]
    things = [
        "point",
        "answer",
        "example",
        "part",
        "section",
        "group",
        "entry",
        "item",
        "option",
        "result",
        "topic",
        "reason",
        "thing",
        "part",
    ]
    for i in range(12000):
        prompt, items = pick(groups)
        items = rng.sample(items, len(items))
        if rng.random() < 0.42:
            items = rng.sample(keys, pick([2, 3]))
        target = rng.randrange(len(items))
        noun = pick(things)
        if rng.random() < 0.5:
            where = f"{noun} {pick(words[target][:2])}"
        else:
            where = f"the {words[target][2]} {noun}"
            if target == len(items) - 1 and rng.random() < 0.65:
                where = pick(
                    [
                        "the last " + noun,
                        "the bottom " + noun,
                        "the one at the end",
                        "the one listed last",
                        "the one at the bottom",
                        "the final " + noun,
                    ]
                )
        extra = past(rng.randint(0, 6))
        if rng.random() < 0.5 or not extra:
            hist = extra + [turn(items, prompt)]
            suffix = pick(["", "", " from that list", " in there", " of those", " please"])
        else:
            hist = [turn(items, prompt)] + extra
            suffix = " " + pick(["from", "on", "in"]) + " " + pick(["your", "the", "that"])
            suffix += (
                " "
                + pick(first)
                + " "
                + pick(["answer", "reply", "list", "selection", "set", "message", "summary"])
            )
        request = pick(asks) + " " + where + suffix
        add(request, [items[target]], hist)
    for _ in range(1500):
        head = turn([pick(keys)])
        hist = [head] + past(rng.randint(1, 6))
        q = (
            pick(
                [
                    "can we go back to",
                    "what did you say in",
                    "come back to",
                    "remind me of",
                    "repeat",
                    "take me back to",
                    "return to",
                ]
            )
            + " "
            + pick(
                [
                    "where you started",
                    "what you opened with",
                    "the answer from the start",
                    "the initial topic",
                    "your opening response",
                    "what you first told me",
                    "what we began with",
                    "your very first answer to me",
                ]
            )
        )
        add(q, head[1], hist)

    # A specific topic can be seen earlier in the conversation, rather than
    # only in the last answer. Practise both orders and vary unrelated turns.
    for line in Path("ml/continuations.txt").read_text().splitlines():
        context, goal, prompts = line.split("|")
        for q in prompts.split(";"):
            for i in range(62):
                history = past(pick([0, 0, 0, 1, 1, 2, 3, 5, 6]))
                if context != "*":
                    history.append(turn([pick(context.split())]))
                add(varied(q, i % 8), goal, history)
    # Compare the same measurements at two lengths, or compare two
    # different experiments. Unrelated preceding turns make useful decoys.
    for pair, requests in [
        (
            ["inkling", "inkshort"],
            [
                "long and short",
                "short and long",
                "16 and 200 step",
                "shorter and extended",
                "extended and shorter",
                "early and longer",
                "initial and longer",
                "short and full length",
                "pilot and full length",
            ],
        ),
        (
            ["inkling", "gpt"],
            [
                "two memory saving",
                "two GPU allocation",
                "two memory",
                "two VRAM",
                "two memory reduction",
                "two memory saving techniques",
            ],
        ),
        (
            ["training", "stack"],
            [
                "ML and software",
                "AI and programming",
                "AI and developer",
                "software and AI",
                "programming and ML",
                "software and machine learning",
            ],
        ),
    ]:
        for i in range(1700):
            history = past(pick([0, 0, 1, 2, 4]))
            for key in rng.sample(pair, 2):
                history.append(turn([key]))
            prefix = pick(
                [
                    "could you compare",
                    "i want to see the",
                    "show the two",
                    "help me contrast the",
                    "recall the",
                    "could i have the",
                    "let me see the",
                    "put together those",
                    "give me both the",
                ]
            )
            heading = pick(
                [
                    "",
                    "",
                    "from the last two answers, ",
                    "thinking back, ",
                    "based on our discussion, ",
                    "thinking of your earlier answers, ",
                ]
            )
            noun = (
                pick(["tools", "skills", "libraries"])
                if "stack" in pair
                else pick(
                    ["trials", "tests", "runs", "experiments", "figures", "results", "examples"]
                )
            )
            q = heading + prefix + " " + pick(requests) + " " + noun
            add(q, pair, history)
            if i % 4 == 0:
                add(
                    pick(
                        [
                            "can you recap the two",
                            "give me both side by side",
                            "compare both earlier results",
                            "compare the last two things we discussed",
                            "how did the two compare",
                        ]
                    ),
                    pair,
                    history,
                )
    # A list reference can follow a digression or even an empty answer.
    for i in range(5500):
        prompt, ids = pick(groups)
        ids = rng.sample(ids, len(ids))
        pos = rng.randrange(len(ids))
        history = [turn(ids, prompt)]
        if rng.random() < 0.6:
            history.append(turn([pick(ids)]))
        history += [turn([pick(keys)]) for _ in range(rng.randrange(3))]
        where = (
            pick(["the very first", "the top", "the first"])
            if pos == 0
            else (
                pick(["the bottom", "the last", "the very last", "the final"])
                if pos == len(ids) - 1
                else pick(["the second", "the middle"])
            )
        )
        what = pick(
            [
                "summary",
                "presentation",
                "list",
                "answer",
                "set",
                "response",
                "group",
                "pitch",
                "overview",
            ]
        )
        ref = pick(
            ["your first", "the opening", "that", "your initial", "the original", "your earlier"]
        )
        word = pick(["one", "part", "example", "entry", "item", "point", "result", "suggestion"])
        ordinal = words[pos][2]
        request = pick(
            [
                f"what was {where} {word} in {ref} {what}",
                f"what about {where} in {ref} {what}",
                f"the {word} at {where} of {ref} {what}",
                f"can we discuss just {where} {word} of {ref} {what}",
                f"expand the {ordinal} part of {ref} {what}",
                f"back to {ref} {what}, tell me about {where} {word}",
            ]
        )
        add(varied(request, i % 4), [ids[pos]], history)
