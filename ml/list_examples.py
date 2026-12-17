"""Supervision for one-item references. No source names are used for the target."""

import random
import re
from pathlib import Path

# Slots are first, second, third, tail and the only unvisited item. Sources in a list can be in any
# order. An unrelated request belongs to slot zero and has no list target.
LISTS = ("latest", "oldest", "pair", "trio")
POSITIONS = (
    ("first", "top", "1st", "first", "leading", "topmost", "first", "first"),
    ("second", "2nd", "second", "middle", "second", "second", "second"),
    ("third", "3rd", "third", "third"),
    ("last", "final", "bottom", "last", "bottommost", "final", "last"),
)
ACTIONS = [
    "discuss",
    "show",
    "tell me more about",
    "describe",
    "go over",
    "dig into",
    "expand on",
    "let's unpack",
    "remind me about",
    "could we see",
    "return to",
    "zoom in on",
    "i meant",
    "repeat",
    "explain",
    "what about",
    "bring up",
    "take me through",
    "look at",
    "i want to see",
    "outline",
    "clarify",
    "let's go back to",
    "can you describe",
    "revisit",
    "elaborate on",
    "break down",
    "pull up",
    "review",
    "can we look into",
    "can we talk about",
    "go into detail about",
    "i'd like to know more about",
    "talk about",
]
ITEMS = [
    "one",
    "one",
    "item",
    "part",
    "choice",
    "line",
    "result",
    "point",
    "option",
    "entry",
    "example",
    "bullet",
    "project",
    "suggestion",
    "link",
    "achievement",
    "skill",
    "recommendation",
    "measure",
    "finding",
    "topic",
    "accomplishment",
]
TAILS = [
    "",
    "",
    "",
    "",
    "",
    "again",
    "in detail",
    "in depth",
    "please",
    "a bit more",
    "only",
    "this time",
    "for me",
    "if possible",
    "with evidence",
    "more simply",
    "again please",
]
SCOPE = (
    (
        4,
        "",
        "your list",
        "this list",
        "that set",
        "the last list",
        "the list above",
        "your most recent suggestions",
        "that breakdown",
        "the list you gave",
        "the latest list",
        "those entries",
        "the previous options",
        "the last set",
        "those you mentioned",
        "the group above",
    ),
    (
        0,
        "the original list",
        "your opening set",
        "the first list",
        "your initial suggestions",
        "the earliest list",
        "your first reply",
        "your initial list",
        "the first set you shared",
        "the original group",
        "the opening list",
        "that original selection",
        "the first results",
        "the list at the start",
        "your earliest suggestions",
        "the list you initially showed",
    ),
    (
        0,
        "that pair",
        "those two",
        "the two examples",
        "the pair of results",
        "both choices",
        "the two names",
        "the earlier pair",
        "that duo",
        "the pair you gave",
        "these two",
        "those two options",
        "the pair of items",
        "the two results",
        "the pair",
        "the two entries",
    ),
    (
        0,
        "the three examples",
        "the trio",
        "those three",
        "the set of three",
        "the three options",
        "those three points",
        "the triple",
        "the trio of examples",
        "the list of three",
        "the three entries",
    ),
)


def normal(s):
    return re.sub("[^a-z0-9]", "", s.lower())


def reserved():
    paths = list(Path("tests").glob("*.txt")) + list(Path("tests/cases").glob("order-*.txt"))
    return {
        normal(p)
        for f in paths
        for line in f.read_text().splitlines()
        for p in line.split("|")
        if p.strip()
    }


def plural(noun):
    return "entries" if noun == "entry" else noun + "s"


def labels(seed=741):
    rng = random.Random(seed)
    pick = rng.choice
    blocked = reserved()
    rows = {}

    def add(q, slot=0, scope=-1):
        q = " ".join(q.lower().strip(" .?,").split())
        k = normal(q)
        if k and k not in blocked:
            rows.setdefault(k, (q, slot, scope))

    for i in range(17000):
        scope = pick([0, 0, 0, 1, 1, 2, 2, 3])
        slot = pick([1, 2, 3, 4] if scope != 2 else [1, 2, 4])
        n, *forms = SCOPE[scope]
        group = pick(forms + [""] * n)
        where = pick(["from", "of", "in", "on", "out of"]) + " " + group if group else ""
        position = pick(POSITIONS[slot - 1])
        if group and i % 4 == 0:
            position = ["first", "second", "third", "last"][slot - 1]
        noun = pick(ITEMS)
        phrase = "the " + position + " " + noun
        if i % 7 == 1 and slot != 4:
            phrase = (
                pick([noun, "number", "option", "bullet", "no."])
                + " "
                + pick([str(slot), "0" + str(slot), ["one", "two", "three"][slot - 1]])
            )
        if i % 7 == 2 or (i % 2 == 0 and position in ("bottom", "top", "middle", "last")):
            loc = pick(
                [
                    ["the top", "the start"],
                    ["the middle", "position two"],
                    ["position three", "spot 3"],
                    ["the bottom", "the end"],
                ][slot - 1]
            )
            phrase = "the " + noun + " " + pick(["at ", "in "]) + loc
        if i % 7 == 3 and group:
            phrase = "the " + position
        if i % 7 == 4 and scope == 2:
            slot = 1 if slot == 1 else 4
            phrase = "the former" if slot == 1 else "the latter"
        if i % 7 == 5 and position != "middle":
            phrase = (
                "the "
                + noun
                + " you "
                + pick(["put", "gave", "mentioned", "listed", "showed"])
                + " "
                + ["first", "second", "third", "last"][slot - 1]
            )
        start = pick(
            ["", "", "", "", "also", "please", "could you", "now", "then", "ok", "and", "so"]
        )
        verb = pick(ACTIONS) if i % 5 else ""
        tail = pick(TAILS)
        parts = (
            [start, verb, phrase, where, tail]
            if not group or i % 4
            else [where + ",", start, verb, phrase, tail]
        )
        add(" ".join(parts), slot, scope)

    # Closely related instructions which require the existing retrieval and
    # comparison models. They must not be collapsed to a single list item.
    terms = [
        "experience",
        "role",
        "job",
        "game",
        "place",
        "degree",
        "day",
        "salary",
        "report",
        "article",
        "program",
        "project",
        "name",
        "dataset",
        "employer",
        "task",
        "model",
        "course",
        "application",
        "test",
        "interview",
        "contact",
        "release",
        "contest",
        "hackathon",
        "company",
        "award",
        "repository",
        "training",
        "deadline",
        "assignment",
        "file",
        "week",
        "month",
        "year",
        "date",
        "version",
        "competition",
        "run",
        "contract",
        "leadership",
        "contribution",
        "conference",
        "class",
        "language",
    ]
    prefixes = (
        "tell me about",
        "where was",
        "what is",
        "was",
        "what happened after",
        "how long was",
        "what was",
        "why did you take",
        "show me",
        "who was",
        "how did you handle",
    )
    for i in range(6200):
        first, second = rng.sample(["first", "second", "third", "last", "top", "bottom"], 2)
        noun = pick(ITEMS)
        if i % 4 == 0:
            if i % 8:
                add(
                    f"{pick(['compare', 'choose between', 'contrast', 'explain', 'tell me about'])} {noun} {pick(['one', '1'])} {pick(['and', 'vs', 'with', 'or'])} {noun} {pick(['two', '2', 'three', '3'])} {pick(TAILS)}"
                )
                continue
            add(
                f"{pick(['compare', 'contrast', 'summarise', 'discuss', 'explain', 'which is better between'])} the {first} and {second} {plural(noun)} {pick(TAILS)}"
            )
        elif i % 4 == 1:
            add(
                f"{pick(ACTIONS)} {pick(['all', 'the two', 'the top three', 'both', 'your first three', 'the best two', 'some more', 'the remaining'])} {plural(noun)} {pick(TAILS)}"
            )
        elif i % 4 == 2:
            add(f"{pick(prefixes)} {pick(['his', 'your', 'their', 'my'])} {first} {pick(terms)}")
        else:
            add(
                f"{pick(ACTIONS)} {pick(['that', 'your first', 'the previous', 'my original', 'the latest', 'your last', 'the whole'])} {pick(['answer', 'response', 'list', 'results', 'pair', 'question', 'group', 'reply', 'breakdown', 'set', 'trio', 'issue'])} {pick(TAILS)}"
            )
    for question in [
        "which one is better",
        "your most recent job",
        "how fast per second",
        "can i see both of those",
        "can we get some figures for that",
        "which project won first place",
        "the top three",
        "where did you finish first",
        "first name",
        "is it your last name",
        "the whole list",
        "repeat your previous answer",
        "the last question",
        "the previous item",
        "degree grade",
        "in what order would you do that",
        "your best example",
        "your main achievement",
        "how much did it cost",
        "how much time did you save",
        "why does this matter",
        "the bottom line",
        "how long did it take",
        "what did you get in your first year",
        "first job in tech",
        "the fourth option",
        "fifth item",
        "sixth one",
        "all three of those",
        "more examples",
        "one more",
        "two more",
        "your top result",
        "another project",
        "both examples",
        "what's next",
        "your last article",
    ]:
        add(question)

    # Lists described in a separate clause. Balance asking for one item
    # against requests for pairs, entire sets and missing positions with
    # otherwise identical language.
    for _ in range(16000):
        scope = pick([0, 0, 1, 1, 2, 3])
        noun = pick(
            ITEMS
            + [
                "area",
                "suggestion",
                "alternative",
                "detail",
                "thing",
                "bullet point",
                "claim",
                "fact",
                "highlight",
            ]
        )
        many = plural(noun)
        anchor = pick(
            [
                pick(["these", "those", "your latest", "the last", "your recent", "the above"]),
                pick(
                    [
                        "your first",
                        "the original",
                        "the earliest",
                        "the initial",
                        "your opening",
                        "your very first",
                    ]
                ),
                pick(
                    [
                        "the pair of",
                        "the two",
                        "this pair of",
                        "those two",
                        "that pair of",
                        "your two",
                    ]
                ),
                pick(
                    ["the three", "that trio of", "the set of three", "those three", "your three"]
                ),
            ][scope]
        )
        out = pick(
            [
                "",
                " you described",
                " you mentioned",
                " you chose",
                " you shared",
                " you listed",
                " you offered",
                " we saw",
                " we had before",
                " we covered",
            ]
        )
        group = f"{anchor} {many}{out}"
        frame = pick(
            [
                "in",
                "of",
                "going back to",
                "out of",
                "regarding",
                "thinking of",
                "looking at",
                "consider",
                "from",
            ]
        )
        if scope == 1 and rng.random() < 0.25:
            group = (
                pick(
                    [
                        "at the beginning",
                        "at the start",
                        "when we began",
                        "in the beginning",
                        "originally",
                        "when we started",
                        "to start with",
                    ]
                )
                + f" you gave me some {many}"
            )
            frame = ""
        intro = pick(
            [
                "",
                "please",
                "on reflection",
                "right",
                "I mean",
                "OK",
                "could you",
                "can you",
                "actually",
                "now",
                "we should",
                "then",
            ]
        )
        action = pick(ACTIONS)
        tail = pick(TAILS + ["thanks", "I want to learn more", "let's hear more"])
        slot = pick([1, 2, 4] if scope == 2 else [1, 2, 3, 4])
        pos = pick(POSITIONS[slot - 1])
        phrase = pick(
            [
                "the " + pos,
                "the " + pos + " one",
                "the " + pos + " " + noun,
                "the one you mentioned " + pos,
                "your " + pos + " " + noun,
            ]
        )
        if slot != 4 and rng.random() < 0.22:
            phrase = pick(["number ", "#", "choice ", noun + " "]) + pick(
                [str(slot), ["one", "two", "three"][slot - 1]]
            )
        target = slot
        if rng.random() < 0.5:
            target = 0
            a, b = rng.sample(["first", "second", "third", "last"], 2)
            phrase = pick(
                [
                    "the "
                    + pick(["fourth", "fifth", "sixth", "4th", "next", "seventh"])
                    + " "
                    + noun,
                    pick(["option ", "number ", "#", "entry ", "item "]) + str(rng.randint(4, 11)),
                    pick(
                        [
                            "all",
                            "both",
                            "all three",
                            "each of",
                            "some of",
                            "the rest of",
                            "the other",
                            "the remaining",
                        ]
                    )
                    + " "
                    + pick(["them", "the " + many, "those " + many]),
                    f"the {a} and {b} {many}",
                    f"the {a} with the {b}",
                    f"the {a} two",
                    "the " + a + " and the " + b + " one",
                    "the " + a + " one and the " + b + " one",
                    "the " + a + " two " + many,
                    "the best one",
                    "the strongest " + noun,
                    "which one is better",
                ]
            )
            if rng.random() < 0.3:
                tail = pick(
                    ["side by side", "together", "as a comparison", "at once", "at the same time"]
                )
        question = pick(
            [
                f"{frame} {group}, {intro} {action} {phrase} {tail}",
                f"{intro} {action} {phrase} {frame} {group} {tail}",
                f"{intro} {action} {phrase} {tail}",
            ]
        )
        listed = group in question
        add(question, target, (scope if listed else 0) if target else -1)

    for _ in range(3300):
        noun = pick(
            ITEMS
            + [
                "article",
                "paper",
                "talk",
                "role",
                "job",
                "project",
                "result",
                "achievement",
                "benefit",
                "offer",
                "topic",
                "award",
                "example",
            ]
        )
        amount = pick(
            [
                "all the",
                "all three",
                "both",
                "these",
                "all of the",
                "the top three",
                "two of those",
                "three of those",
                "the first two",
                "the last two",
                "the remaining",
                "the other",
                "these two",
                "the available",
                "the previous",
            ]
        )
        add(
            f"{pick(ACTIONS)} {amount} {plural(noun)} {pick(['from before', 'listed above', 'you mentioned', 'in your reply', 'you listed', 'in your profile', 'from earlier', 'from that list', 'again', ''])} {pick(TAILS)}"
        )

    from release import questions

    for q, _, history in questions(False, False, True, True, True, True, True):
        if not history:
            add(q)
    for path in (Path("ml/clarify-training.txt"), Path("ml/discussion-training.txt")):
        for line in path.read_text().splitlines():
            if "@" in line.split("|")[-2]:
                continue
            for q in line.split("|")[-1].split(";"):
                add(q)

    # In a longer conversation someone may want the sole unused item.
    # A whole list, a remaining pair or a question about an earlier reply
    # need a different answer. Do not guess which one of them to present.
    nouns = ITEMS + [
        "row",
        "area",
        "application",
        "contribution",
        "heading",
        "study",
        "thing",
        "sentence",
        "paragraph",
        "highlight",
        "experiment",
        "strength",
        "group",
        "detail",
        "article",
        "name",
        "option",
        "step",
        "one",
        "one",
        "project",
    ]
    requests = ACTIONS + [
        "start with",
        "focus on",
        "only",
        "share",
        "name",
        "expand",
        "give more context for",
        "could i see",
        "do",
        "how about",
        "clarify",
        "cover",
        "go for",
        "select",
        "could you do",
        "i'm curious about",
        "what was",
        "what is",
        "which is",
        "i would like",
        "can we try",
        "how about",
        "more on",
        "write about",
        "show me",
        "visit",
        "i'll take",
        "give me",
    ]
    lead = [
        "",
        "",
        "",
        "also",
        "and",
        "again",
        "hey",
        "hold on",
        "please",
        "next",
        "instead",
        "actually",
        "finally",
        "perhaps",
        "now",
        "first of all",
    ]
    endings = TAILS + [
        "in simpler terms",
        "and explain why",
        "in plain english",
        "thanks",
        "and explain",
        "and elaborate",
        "for a bit",
        "a little more",
        "if that's ok",
        "for now",
    ]
    for _ in range(12500):
        intro = pick(lead)
        verb = pick(requests)
        item = pick(nouns)
        tail = pick(endings)
        group = pick([0, 0, 0, 0, 1, 1, 2, 3])
        place = pick([1, 2, 4, 5] if group == 2 else [1, 2, 3, 4, 5])
        if place == 5:
            position = pick(
                [
                    f"the other {item}",
                    f"the remaining {item}",
                    f"the one {item} left",
                    f"the {item} we missed",
                    f"the {item} we did not cover",
                    f"the {item} you skipped",
                    f"the {item} that's still left",
                    f"the {item} we haven't talked about",
                    f"the {item} we haven't discussed",
                    f"the {item} we never explored",
                    f"the {item} that is left over",
                    f"the last outstanding {item}",
                    f"whichever {item} is left",
                    f"the {item} i haven't seen",
                    f"the {item} we have yet to discuss",
                    f"the {item} you haven't explained",
                    "the only one left",
                    "the other half",
                    "the option we left out",
                    "the one we haven't looked at",
                    "the one still missing",
                    "the one we didn't get to",
                    "the one that wasn't covered",
                    "the last one left",
                ]
            )
        else:
            rank = pick(
                [
                    ["first", "first", "top", "initial", "opening", "top", "first"],
                    ["second", "middle", "second", "second", "2nd"],
                    ["third", "3rd", "third"],
                    ["last", "bottom", "final", "last", "bottom"],
                ][place - 1]
            )
            position = pick(
                [
                    f"{pick(['that', 'your', 'the', 'the', 'the'])} {rank} {item}",
                    f"the {item} listed {rank}",
                    f"the {rank} one",
                    f"the {item} you placed {rank}",
                    f"the {item} that came {rank}",
                ]
            )
        grp = pick(
            [
                [
                    "",
                    "",
                    "",
                    "",
                    "from earlier",
                    "of the most recent ones",
                    "in those results",
                    "in the latest reply",
                    "in this list",
                    "in the most recent group",
                    "among the suggestions above",
                ],
                [
                    "at the start of our discussion",
                    "from our opening choices",
                    "right at the start",
                    "in your first response",
                    "of all those first examples",
                    "in the original version",
                    "among the ones you first provided",
                    "on the original list",
                ],
                [
                    "from the two you listed",
                    "out of the pair",
                    "from the two suggestions",
                    "out of the two",
                    "of the duo",
                    "from those two projects",
                ],
                [
                    "from the three you mentioned",
                    "of that trio",
                    "out of the three items",
                    "in the list of three",
                    "from those three choices",
                ],
            ][group]
        )
        if rng.random() < 0.32:
            group = 0
            place = 0
            grp = pick(["", "here", "from earlier", "you mentioned", "on that list"])
            position = pick(
                [
                    f"the other {plural(item)}",
                    f"two more {plural(item)}",
                    f"both {plural(item)}",
                    f"your earliest {plural(item)}",
                    f"your most recent {item}",
                    f"your best {item}",
                    f"all remaining {plural(item)}",
                    f"the two other {plural(item)}",
                    f"the {item} you like best",
                    f"your last {pick(['answer', 'job', 'company', 'business', 'role', 'reply', 'question', 'publication'])}",
                    f"the last {pick(['question', 'message', 'answer', 'reply', 'group', 'pair', 'list'])}",
                    f"how much the {pick(['first', 'last', 'second'])} {item} paid",
                    "the other employer",
                    "what was missing from your career",
                    "your first employer",
                    "the missing dates",
                    "your second job",
                    "the first time you won",
                    "the second year",
                    "how much money you made",
                    "questions about your personal life",
                    "your last name",
                    "the remaining two",
                    "the other ones",
                    "the missing ones",
                    "a different one",
                    "the other topic",
                    "your first reply",
                    "a summary of your first answer",
                    "the other question",
                    "the first few",
                    "the first things to know",
                    "your first contribution to programming",
                ]
            )
        q = pick(
            [f"{intro} {verb} {position} {grp} {tail}", f"{grp} {intro} {verb} {position} {tail}"]
        )
        add(q, place, group if place else -1)

    # Time, rank, process and other business questions can contain the
    # very same ordinal words. These are negative examples even after a list.
    for _ in range(6900):
        ordinal = pick(
            [
                "first",
                "second",
                "third",
                "last",
                "middle",
                "other",
                "final",
                "top",
                "initial",
                "original",
            ]
        )
        part = pick(
            [
                "stage",
                "term",
                "step",
                "year",
                "day",
                "role",
                "run",
                "position",
                "phase",
                "version",
                "project",
                "year at work",
                "record",
                "example",
                "stage of training",
                "job",
                "attempt",
                "test",
                "time",
                "contribution",
                "contest",
                "result",
                "iteration",
                "place",
                "task",
                "iteration",
                "phase of the experiment",
                "round",
                "school",
                "paper",
            ]
        )
        what = pick(["the", "your", "his", "their", "my"]) + " " + ordinal + " " + part
        question = pick(
            [
                f"{pick(['what follows', 'what came after', 'what did you do after', 'what changed after', 'what went wrong at', 'what comes before', 'what led to', 'who did', 'why did you leave', 'what did he learn from', 'how many people worked on', 'how much was', 'what have you done since', 'how long since', 'what happened in', 'what did you do in', 'who owns', 'who won', 'how did you win'])} {what}",
                f"{pick(['who', 'when', 'why', 'how often', 'where', 'how much'])} {pick(['is', 'did', 'was', 'does', 'will', 'has'])} {what} {pick(['take', 'go', 'change', 'cost', 'happen', 'matter', 'come out', 'involve', 'finish', 'start', 'last', 'save', 'pay', 'pay you', 'win'])}",
                f"is {what} {pick(['public', 'a solo project', 'at university', 'paid', 'available', 'better', 'the fastest', 'still available', 'expensive', 'worth learning', 'in python', 'the winning one'])}",
                f"what is {what} of {pick(['the verification process', 'training', 'this technique', 'your method', 'your career', 'this job', 'your degree', 'college', 'your workflow', 'the evaluation', 'an application', 'learning python'])}",
                f"who was {ordinal} {pick(['to try that', 'on the leaderboard', 'on that team', 'in that competition', 'in your department', 'at your employer'])}",
                f"{pick(requests)} {pick(['one example of', 'two results for', 'the different', 'one detail for each of', 'what you learned about', 'what you did for', 'one way to compare', 'the differences between', 'an example of', 'one thing about'])} {pick(['these', 'all', 'those', 'both', 'some', 'the three', 'the other', 'each of the'])} {plural(pick(nouns))}",
            ]
        )
        add(question)
    for _ in range(4400):
        slot = pick([1, 2, 3, 4])
        rank = pick(
            [
                ["top", "first", "initial", "first"],
                ["middle", "second", "second"],
                ["third", "third"],
                ["bottom", "last", "final"],
            ][slot - 1]
        )
        group = pick([0, 0, 1, 1, 2])
        if group == 2 and slot == 3:
            group = 0
        qualifier = pick(
            [
                [
                    "",
                    "the most recent list",
                    "those items",
                    "the list above",
                    "what you just showed",
                    "the last results",
                    "the latest answer",
                    "the list",
                ],
                [
                    "the list you started with",
                    "the list at the beginning",
                    "your earliest list",
                    "the opening set",
                    "the one you led with",
                    "our first group of choices",
                    "the original items",
                ],
                [
                    "the two options",
                    "the earlier pair",
                    "the two you mentioned",
                    "those two",
                    "the pair before",
                    "the pair you described",
                    "these two examples",
                ],
            ][group]
        )
        noun = pick(nouns + ["bullet", "row", "option", "one", "choice", "example"])
        selection = pick(
            [f"the {rank} {noun}", f"your {rank} {noun}", f"the {rank} one", f"that {rank} one"]
        )
        if qualifier:
            selection = pick(
                [
                    f"{selection} from {qualifier}",
                    f"of {qualifier}, {selection}",
                    f"{selection} on {qualifier}",
                ]
            )
        add(f"{pick(lead)} {pick(requests)} {selection} {pick(endings)}", slot, group)
    return list(rows.values())
