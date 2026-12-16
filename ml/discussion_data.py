"""Build trajectories for training only. No topic keys, phrases or examples go into the runtime."""

from collections import defaultdict, Counter
from functools import lru_cache
import json
import random
from pathlib import Path

from release import questions, normal
from dialogue_encoding import WINDOW, SLOTS, document, Vectors, OUT

ROOT = Path(__file__).resolve().parents[1]


@lru_cache
def curriculum(
    seed=219,
    extended=False,
    joint=False,
    robust=False,
    open_world=False,
    breadth=False,
    natural=False,
    clean=False,
    interview=False,
    resolve_sets=False,
    indexes=False,
    visitor=False,
):
    rng = random.Random(seed)
    pick = rng.choice
    docs = json.loads((OUT / "evidence.json").read_text())
    keys = [d["id"] for d in docs]
    singles = defaultdict(list)
    rows = []
    groups = []
    reserves = set()
    if visitor:
        from first_reader import reserved
        reserves.update(reserved())
    for name in ("discussions", "field", "recruiters", "visits"):
        for line in (ROOT / "tests" / (name + ".txt")).read_text().splitlines():
            if line:
                reserves.add(normal(line.split("|")[1]))
    replay = sorted(
        set(
            questions(False, False, True, True, True, True, True)
            + questions(True, True, False, True, True, True, True)
        )
    )
    for q, target, prior in replay:
        if not prior and target:
            ids = target.split()
            if len(ids) == 1:
                singles[target].append(q)
            elif len(ids) <= SLOTS:
                groups.append((q, tuple(ids)))
    rules = []
    supervision = ["discussion-training.txt", "discussion-links.txt"]
    if extended:
        supervision.extend(["conversation-examples.txt", "clarifications.txt"])
    if joint:
        supervision.append("contrast.txt")
    if robust:
        supervision.append("cross-checks.txt")
    supervision.extend(["limits.txt", "interview-depth.txt"])
    if breadth:
        supervision.append("topic-swaps.txt")
    if natural:
        supervision.append("applications.txt")
    for name in supervision:
        for line in (ROOT / "ml" / name).read_text().splitlines():
            context, target, phrases = line.split("|")
            for phrase in phrases.split(";"):
                rules.append((context, target, phrase))
                if context == "*" and target in keys:
                    singles[target].append(phrase)
                if context == "*" and " " in target:
                    groups.append((phrase, tuple(target.split())))
    titles = {d["id"]: d["title"].replace(" · CV", "") for d in docs}

    def utterance(key):
        return pick(singles[key]) if singles[key] else titles[key]

    def turn(ids, initial=None):
        ids = tuple(ids)
        assert len(ids) == len(set(ids)) <= SLOTS and all(k in keys for k in ids), ids
        return (initial or (utterance(ids[0]) if ids else ""), ids)

    def past(n=None):
        if n is None:
            n = pick([0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 7])
        history = []
        for _ in range(n):
            p = rng.random()
            if p < 0.17:
                text, items = pick(groups)
                history.append(turn(rng.sample(items, len(items)), text))
            elif p < 0.23:
                history.append(turn([]))
            else:
                history.append(turn([pick(keys)]))
        return history

    def add(q, goal, hist):
        q = " ".join(q.lower().split())
        if not q or normal(q) in reserves:
            return
        if any(s and normal(s) in reserves for s, _ in hist):
            return
        targets = tuple(goal.split()) if isinstance(goal, str) else tuple(goal)
        assert (
            (targets[:1] == ("=",) and set(targets[1:]) <= set(keys))
            or targets == ("-",)
            or (1 <= len(targets) <= SLOTS and set(targets) <= set(keys))
        ), (targets, q)
        rows.append((q, targets, tuple(hist[-WINDOW:])))

    def varied(q, i):
        if i == 0:
            return q
        pre = pick(
            [
                "",
                "",
                "",
                "and ",
                "okay, ",
                "right, ",
                "can you clarify ",
                "i'm curious, ",
                "just to follow up, ",
                "briefly, ",
                "so ",
                "btw ",
                "quick question, ",
                "what about this, ",
                "help me understand ",
                "could you explain ",
                "specifically ",
                "one more thing, ",
                "then ",
                "hang on, ",
                "while we're here, ",
            ]
        )
        end = pick(
            [
                "",
                "",
                "",
                "?",
                " please",
                " in detail",
                " again",
                " exactly",
                " for us",
                " in numbers",
                " briefly",
                " in plain english",
                " with evidence",
                " for an interview",
                " in his case",
                " in that case",
                " in practice",
                " for the team",
                " from his work",
                " with proof",
            ]
        )
        if i % 9 == 7:
            j = rng.randrange(1, max(2, len(q) - 1))
            q = q[:j] + q[j + 1 : j + 2] + q[j : j + 1] + q[j + 2 :]
        return pre + q + end

    # Ordinary brief questions train an option to defer to the frozen, more
    # expensive token-level reader. It has its own independent answer/stop decision.
    # Known prior answers can appear after unrelated earlier turns.
    existing = {normal(q) for _, _, q in rules}
    for q, t, prior in replay:
        if normal(q) in existing:
            continue
        hist = past()
        if prior:
            hist.append(turn(prior.split()))
        add(q, "= " + t if joint else "=", hist)
    for context, target, q in rules:
        # When several projects support similar language, the previous
        # exchange can be the only way to tell which experiment is meant.
        if context == "*":
            for i in range(24 if target != "-" else 28):
                add(varied(q, i), target, past())
        else:
            for i in range(29):
                hist = past()
                choices = context.split()
                if "+" in context:
                    ids = context.split("+")
                else:
                    ids = [pick(choices)]
                if len(ids) == 1 and rng.random() < 0.24:
                    ids += rng.sample(
                        [k for k in keys if k not in ids and k not in choices], pick([1, 1, 2])
                    )
                rng.shuffle(ids)
                hist.append(turn(ids))
                add(varied(q, i), target, hist)
                # Do not invent an antecedent when no relevant material exists.
                if i == 1 and len(q.split()) < 8:
                    add(q, "=", [])

    # Predict a pointer across entire exchanges without knowing any of the source IDs.
    def group(n):
        if rng.random() < 0.45:
            text, items = pick(groups)
            if len(items) == n:
                return turn(rng.sample(items, n), text)
        ids = rng.sample(keys, n)
        return turn(
            ids,
            pick(
                [
                    "what are the main examples",
                    "show me some good projects",
                    "give me a list",
                    "what evidence do you have",
                    "what are his strengths",
                    "show the results",
                    "career wins",
                    "what are his achievements",
                    "technical skills",
                    "what opportunities is he suited to",
                ]
            ),
        )

    verbs = [
        "go back to",
        "explain",
        "pull up",
        "compare",
        "tell me about",
        "summarise",
        "show",
        "i wanted",
        "revisit",
        "repeat",
        "take me back to",
        "more on",
        "return to",
        "elaborate on",
        "could you bring back",
        "could you go into",
        "can you discuss",
        "what about",
        "talk through",
        "i meant",
        "unpack",
        "can we look at",
        "can we cover",
        "i'd like to see",
        "i'm interested in",
        "show me",
        "focus on",
        "detail",
        "clarify",
    ]
    parts = [
        "point",
        "example",
        "item",
        "result",
        "one",
        "answer",
        "job",
        "part",
        "entry",
        "achievement",
        "strength",
        "skill",
        "project",
        "thing",
        "bullet",
        "of those",
    ]
    ordinals = [
        ["first", "opening", "1st", "first", "top", "initial", "number one", "number 1", "01"],
        ["second", "next", "2nd", "second", "number two", "number 2", "02"],
        ["third", "3rd", "third", "number three", "number 3", "03"],
        ["last", "final", "last", "very last", "bottom"],
        ["fourth", "4th", "fifth", "number four", "number five"],
    ]
    origin = [
        "from the original list",
        "from earlier",
        "on that list",
        "from the previous list",
        "of the list you gave me",
        "on that list of examples",
        "from that earlier breakdown",
        "in the original group",
        "of the items above",
        "of that set",
        "on the list",
        "from those examples",
        "from the last list",
        "from your longer list",
        "of the options you mentioned",
        "of the ones from before",
        "from those suggestions",
        "in your list of results",
        "in the list of projects",
        "from that list of strengths",
        "in the previous set of achievements",
        "of the earlier groups",
        "in your most recent list",
    ]
    for i in range(14400):
        n = pick([2, 3, 3, 3])
        g = group(n)
        hist = past(pick([0, 0, 1, 2, 3]))
        pick_turn = pick(["last", "first", "list", "list", "list", "first", "last"])
        tail = [turn([pick(keys)]) for _ in range(pick([1, 1, 2, 3, 4]))]
        if pick_turn == "first":
            hist = [g] + past(pick([1, 2, 3, 4, 5]))
            phrase = pick(
                [
                    "of your first answer",
                    "from your opening list",
                    "in the first list",
                    "from the original answer",
                    "of your first response",
                    "in your initial reply",
                    "from the very first group",
                    "from the first batch",
                    "when we started",
                    "from our opening exchange",
                    "of those initial three",
                    "from that initial list",
                    "from the first set",
                ]
            )
        elif pick_turn == "list":
            hist = hist + [g] + tail
            phrase = pick(origin)
        else:
            hist = hist + [g]
            phrase = pick(
                [
                    "",
                    "please",
                    "in more detail",
                    "of these",
                    "you just gave",
                    "of those",
                    "you just listed",
                    "in that list",
                    "there",
                    "again",
                    "from that answer",
                    "of those examples",
                ]
            )
        which = pick([0, 1, 2, 3, 0, 1, 2, 3, 4])
        choice = pick(ordinals[which])
        if which == 1 and n == 3 and rng.random() < 0.34:
            choice = pick(["middle", "central", "one in the middle", "middle"])
        idx = n - 1 if which == 3 else which
        target = g[1][idx] if idx < n else "-"
        q = f"{pick(verbs)} the {choice} {pick(parts)} {phrase}"
        if i % 4 == 1:
            q = f"{phrase}, {pick(verbs)} the {choice} {pick(parts)}"
        if i % 6 == 2:
            q = f"{pick(verbs)} {pick(parts)} {choice} {phrase}"
        if i % 11 == 3:
            q = f"{pick(verbs)} the {choice} {phrase}"
        add(varied(q, i % 4), target, hist)

    for i in range(4600):
        hist = past(pick([0, 0, 1, 2]))
        g = group(3)
        earlier = rng.random() < 0.67
        hist += [g]
        if earlier:
            hist.extend([turn([pick(keys)]) for _ in range(pick([1, 2, 3]))])
        pos, label = pick(
            [
                ([0, 1], "first two"),
                ([1, 2], "last two"),
                ([0, 2], "first and last"),
                ([0, 2], "first and third"),
                ([0, 1], "first and second"),
                ([1, 2], "second and third"),
                ([0, 1], "top two"),
                ([0, 2], "outer two"),
                ([1, 2], "final two"),
                ([0, 1], "first pair"),
                ([1, 2], "last pair"),
                ([0, 2], "first one and the third"),
            ]
        )
        where = (
            pick(origin)
            if earlier
            else pick(["", "from that list", "you just cited", "on that list", "of those"])
        )
        query = pick(
            [
                "compare",
                "contrast",
                "put side by side",
                "show",
                "give me only",
                "explain",
                "focus on",
                "bring together",
                "repeat",
                "choose",
                "could you discuss",
                "just",
                "put together",
                "pair up",
                "pull up both",
                "sum up",
            ]
        )
        q = f"{query} the {label} {pick(parts + ['item', 'option'])}s {where}"
        if i % 3 == 0:
            q = f"{query} the {label} {where}"
        add(varied(q, i % 4), [g[1][v] for v in pos], hist)

    references = [
        (
            0,
            [
                "your opening answer",
                "the first topic we talked about",
                "my first question",
                "the very first thing you mentioned",
                "what i first asked about",
                "your initial answer",
                "the original topic",
                "the first answer again",
                "our first exchange",
                "where we began",
                "what you said at the beginning",
                "the opening question",
                "my first message",
                "the first response in this conversation",
                "where we started",
                "the original response",
                "the first question from me",
                "what you began with",
                "your first reply",
            ],
        ),
        (
            -2,
            [
                "the one before that",
                "the previous topic before this",
                "two exchanges ago",
                "the answer before this one",
                "your second to last reply",
                "two questions ago",
                "the thing we were discussing before this",
                "the previous answer before the last one",
                "what i asked two messages ago",
                "what you said just before the last answer",
                "the penultimate one",
            ],
        ),
        (
            1,
            [
                "the topic of my second question",
                "answer to the second question",
                "the second topic we discussed",
                "your second reply in this discussion",
                "our second exchange",
                "what i asked about second",
                "your response to question 2",
                "my second message",
            ],
        ),
        (
            -3,
            [
                "what we talked about three questions ago",
                "the one three turns back",
                "your answer three turns ago",
                "three questions back",
                "topic from three messages ago",
            ],
        ),
        (
            -1,
            [
                "that last reply",
                "your most recent answer",
                "what you just said",
                "the last response",
                "what you just explained",
                "that response",
                "those same examples",
                "the last topic",
                "the above",
                "what we just discussed",
                "that last answer in full",
            ],
        ),
    ]
    references[0][1].extend(
        [
            "the topic I started with",
            "that very first message",
            "the original answer in full",
            "the opening response",
            "what you initially told us",
            "what you were talking about at first",
            "your earliest answer",
            "the initial response",
            "the answer to question one",
            "what I started by asking",
            "question number one",
            "response number 1",
        ]
    )
    references[2][1].extend(
        [
            "what did I ask second",
            "the second question I put to you",
            "topic number two",
            "what the second topic was",
            "my second query",
            "your second answer please",
            "earlier question 2",
            "what was question number two",
            "my second request",
        ]
    )
    references.append(
        (
            2,
            [
                "what we covered third",
                "what you told me third",
                "question three",
                "third question I asked",
                "what my third query was about",
                "your third response to me",
                "our third exchange",
                "what I asked in question 3",
            ],
        )
    )
    for i in range(10900):
        n = rng.randint(3, WINDOW)
        hist = past(n)
        index, phrases = pick(references)
        if not hist[index][1]:
            hist[index] = turn([pick(keys)])
        prefix = pick(
            verbs
            + [
                "",
                "",
                "what was",
                "remind me of",
                "read out",
                "tell me again",
                "can we return to",
                "let's start over with",
            ]
        )
        fragment = pick(phrases)
        suffix = pick(
            [
                "",
                "",
                "",
                "about",
                "once more",
                "please",
                "in full",
                "at the start of our chat",
                "from scratch",
                "in this conversation",
                "earlier in our conversation",
            ]
        )
        if index >= 0 and i % 6 == 0:
            word = ["first", "second", "third"][index]
            fragment = f"{pick(['my', 'the', 'our', 'your'])} {word} {pick(['question', 'message', 'query', 'response', 'exchange', 'topic'])}"
            if rng.random() < 0.45:
                prefix = "what was"
        add(varied(f"{prefix} {fragment} {suffix}", i % 5), hist[index][1], hist)
    for i in range(4700):
        a, b = rng.sample(keys, 2)
        hist = past(rng.randint(0, WINDOW - 2)) + [turn([a]), turn([b])]
        compare = pick(
            [
                "the two",
                "the last two",
                "those two",
                "both",
                "both of them",
                "the pair",
                "the two things we just covered",
                "these last two",
                "those two results",
                "both methods",
                "the pair of studies",
                "the last two experiments",
                "the last two answers",
                "both results",
                "both projects",
                "the two we just discussed",
                "my last two questions",
                "both of the examples",
                "those last two things",
                "both earlier answers",
            ]
        )
        q = pick(
            [
                "compare",
                "combine",
                "recap",
                "contrast",
                "repeat",
                "show",
                "bring back",
                "sum up",
                "weigh up",
                "how do you compare",
                "can you explain",
                "can we put together",
                "how about",
                "lay out",
                "give me",
                "list",
                "go over",
            ]
        )
        add(
            varied(
                f"{q} {compare} "
                + pick(
                    [
                        "",
                        "side by side",
                        "at once",
                        "in one answer",
                        "together",
                        "in brief",
                        "in one place",
                        "again",
                        "for me",
                        "from this conversation",
                        "in a comparison",
                    ]
                ),
                i % 5,
            ),
            [a, b],
            hist,
        )
    for i in range(2400):
        hist = past(rng.randint(0, WINDOW - 1))
        g = group(2)
        hist.append(g)
        add(
            varied(
                pick(
                    [
                        "compare the two",
                        "compare both",
                        "what's the difference between those",
                        "how do the two differ",
                        "tell me about both",
                        "summarise those two",
                        "which of those two",
                        "can you bring the two examples together",
                        "give both in full",
                        "tell me more about them",
                        "go into both examples",
                        "can we see them side by side",
                    ]
                ),
                i % 6,
            ),
            g[1],
            hist,
        )
    for i in range(4700):
        hist = [group(pick([2, 3]))]
        items = list(hist[0][1])
        omit = pick(items)
        other = [k for k in items if k != omit]
        # Sometimes the examples were explored one by one.
        if i % 5 == 0:
            hist = past(pick([1, 2, 3])) + hist
        if i % 2 == 0:
            hist += [turn([k]) for k in rng.sample(other, len(other))]
        else:
            hist += ([turn([pick(keys)])] if rng.random() < 0.2 else []) + [turn(other)]
        add(
            varied(
                pick(
                    [
                        "and the remaining example",
                        "which one did we miss",
                        "now the one we haven't covered",
                        "what about the other one",
                        "the example we skipped",
                        "which one haven't we done yet",
                        "which did i miss out",
                        "what about the remaining one",
                        "what did I leave off",
                        "what about that other example",
                        "which item is missing",
                        "what have we left out of the original list",
                        "can we see what's left",
                        "which from the original set did we skip",
                        "what item got left out",
                        "what does that leave",
                        "didn't we miss one",
                        "was there another one we're missing",
                        "the only one not discussed yet",
                        "what did those leave out",
                        "did we cover the other one",
                        "what was the missing one from that list",
                        "which result did we leave behind",
                        "that leaves one to cover",
                        "the one we passed over",
                        "what's left from those three",
                        "something was missing, which one",
                        "the one you didn't mention this time",
                        "the other entry we still need to look at",
                    ]
                ),
                i % 6,
            ),
            omit,
            hist,
        )

    # Abstain on requests for an earlier answer when no such exchange exists.
    for i in range(2000):
        ix, phrases = pick(references)
        n = rng.randrange(ix + 1 if ix >= 0 else -ix)
        hist = past(n)
        add(varied(f"{pick(verbs)} {pick(phrases)}", i % 6), "-", hist)
    for i in range(2400):
        hist = [turn([pick(keys)]) for _ in range(pick([0, 0, 0, 1, 1, 2, 3]))]
        k = pick([1, 2, 4])
        phrase = pick(ordinals[k])
        add(varied(f"{pick(verbs)} the {phrase} {pick(parts)} {pick(origin)}", i % 6), "-", hist)
    # Titles and previous questions are compared semantically. The same phrases
    # are paired with different histories so no fixed document position works.
    for i in range(6300):
        n = rng.randint(2, WINDOW)
        hist = past(n)
        k = pick(keys)
        idx = rng.randint(0, n - 2)
        hist[idx] = turn([k])
        title = titles[k].lower()
        tag = pick(
            [
                "earlier",
                "at the start",
                "before",
                "previously",
                "that you discussed earlier",
                "that you mentioned",
                "from before",
                "again",
                "we talked about earlier",
                "from our conversation",
                "we discussed",
            ]
        )
        q = f"{pick(verbs)} {pick(['the bit about', 'what you said about', 'the answer on', 'the example on', 'that part about', 'what you told me about', 'your comments on', 'the details of', 'the topic of', ''])} {title} {tag}"
        add(varied(q, i % 4), k, hist)
    for i in range(2600):
        n = rng.randint(2, WINDOW)
        hist = past(n)
        text, ids = pick(groups)
        hist[rng.randrange(n - 1)] = turn(ids, text)
        add(
            varied(
                f"{pick(verbs)} {text} "
                + pick(
                    [
                        "again",
                        "like before",
                        "from earlier",
                        "as you did initially",
                        "as we discussed",
                    ]
                ),
                i % 4,
            ),
            ids,
            hist,
        )
    if extended:
        # Resolve omissions even when the final pair is preceded by another
        # list, an unrelated detail or an unanswered question.
        for i in range(5400):
            hist = past(pick([0, 0, 1, 1, 2]))
            g = group(3)
            omit = pick(g[1])
            covered = [k for k in g[1] if k != omit]
            rng.shuffle(covered)
            hist.append(g)
            if i % 2:
                hist += [turn(covered[:1]), turn(covered[1:])]
            else:
                hist += [turn([pick(g[1])]) for _ in range(pick([0, 1, 2]))]
                if i % 4 == 2:
                    hist += [turn([])]
                hist += [turn(covered)]
            part = pick(
                [
                    "item",
                    "strength",
                    "one",
                    "point",
                    "result",
                    "achievement",
                    "entry",
                    "example",
                    "project",
                    "option",
                ]
            )
            direction = pick(
                [
                    "was missing",
                    "is left",
                    "hasn't been mentioned",
                    "did that leave out",
                    "was excluded",
                    "did we skip",
                    "did you leave off",
                    "is missing from that",
                    "do we still need to see",
                    "did we pass over",
                    "is the odd one out",
                    "isn't there",
                    "is missing",
                    "remains",
                ]
            )
            quantity = pick(
                [
                    "of the original three",
                    "of those three",
                    "from the starting group",
                    "out of three",
                    "from your earlier list",
                    "of them",
                    "from the main list",
                    "of the other answers",
                    "",
                    "",
                ]
            )
            q = f"which {part} {quantity} {direction}"
            if i % 3 == 0:
                q = f"which {quantity} {direction}"
            if i % 3 == 1:
                q = f"{pick(verbs)} the {pick(['missing', 'remaining', 'third', 'omitted', 'skipped', 'other', 'last outstanding', 'one remaining'])} {part} {quantity}"
            add(varied(q, i % 4), omit, hist)
        for i in range(2300):
            g = group(3)
            idx = rng.randrange(3)
            hist = (
                past(pick([0, 1, 2]))
                + [g]
                + [turn([pick(keys)]) for _ in range(pick([0, 0, 1, 2]))]
            )
            verb = pick(
                ["compare", "take", "talk about", "show", "bring together", "contrast", "focus on"]
            )
            skip = pick(
                [
                    "apart from",
                    "other than",
                    "leaving out",
                    "except",
                    "excluding",
                    "without",
                    "minus",
                    "ignoring",
                ]
            )
            label = pick(
                [
                    ["first", "first", "very first"],
                    ["middle", "second"],
                    ["third", "last", "final"],
                ][idx]
            )
            q = f"{verb} the {pick(['other two', 'pair', 'other examples', 'two', 'ones', 'examples', 'results'])} {skip} the {label} {pick(parts)}"
            add(varied(q, i % 4), [key for j, key in enumerate(g[1]) if j != idx], hist)
        # Recovery after an unsupported question should not require restarting.
        for i in range(3700):
            context, target, q = pick(rules)
            if context == "*" or "+" in context:
                continue
            hist = past(pick([0, 1, 2, 3])) + [turn([pick(context.split())]), turn([])]
            add(varied(q, i % 5), target, hist)
    if joint:
        for i in range(4200):
            hist = past(pick([0, 0, 1, 2, 3]))
            g = group(3)
            idx = pick([0, 1, 2])
            slot = pick(
                [
                    ["first", "top", "very first"],
                    ["second", "next", "middle"],
                    ["third", "last", "final"],
                ][idx]
            )
            target = g[1][idx]
            hist += [g] + [turn([pick(g[1])]) for _ in range(pick([0, 1, 2]))]
            q = f"{pick(verbs)} {pick(['the', 'that', 'your', 'our'])} {slot} {pick(parts)} {pick(['instead', 'then', 'again', 'this time', 'now', 'in more detail', 'from above', 'rather than that', 'from those', ''])}"
            if i % 4 == 0:
                hist = hist[: next(j for j, t in enumerate(hist) if t == g) + 1]
                hist += [turn([k]) for k in g[1] if k != target]
                q = pick(
                    [
                        "one more left",
                        "and the one remaining",
                        "which was left out",
                        "there's one left what is it",
                        "and the remaining one",
                        "what did we leave out",
                        "the only one left",
                        "missing one left isn't there",
                        "what's the last one left to cover",
                        "now please the other one",
                    ]
                )
            add(varied(q, i % 6), target, hist)
    if robust:
        for i in range(4100):
            hist = past(rng.randint(3, WINDOW))
            distance = pick([1, 2, 3, 2, 3])
            item = hist[-distance]
            if not item[1]:
                continue
            number = pick([[1, "one", "1"], [2, "two", "2"], [3, "three", "3"]][distance - 1])
            unit = pick(["questions", "answers", "messages", "topics", "turns", "replies", "steps"])
            prefix = pick(
                [
                    "go back",
                    "can you take me back",
                    "jump back",
                    "return",
                    "go backwards",
                    "back",
                    "take me back",
                    "rewind",
                    "move back",
                    "return to",
                    "please go back",
                ]
            )
            phrase = pick(
                [
                    f"{prefix} {number} {unit}",
                    f"{pick(verbs)} {number} {unit} ago",
                    f"what were we discussing {number} {unit} back",
                ]
            )
            add(varied(phrase, i % 4), item[1], hist)
        for i in range(1500):
            # Comparing two previously discussed items should survive
            # changes to the last answer, including a refusal.
            hist = past(pick([0, 1, 2, 3]))
            g = group(3)
            hist.extend([g] + [turn([pick(g[1])]) for _ in range(pick([1, 2, 3]))])
            x, y = pick([[0, 1], [0, 2], [1, 2]])
            label = ["first", "second", pick(["third", "last"])]
            add(
                varied(
                    f"{pick(verbs)} the {label[x]} and {label[y]} {pick(parts)}s {pick(origin)}",
                    i % 4,
                ),
                [g[1][x], g[1][y]],
                hist,
            )
    if breadth:
        # An independent question after another subject is just as common as
        # a reference to it. Vary what came before each unambiguous request.
        standalone = [(q, t) for c, t, q in rules if c == "*" and t != "-"]
        for i in range(12500):
            q, t = pick(standalone)
            pre = pick(
                [
                    "switching gears,",
                    "anyway",
                    "right, back to",
                    "unrelated,",
                    "now",
                    "one last thing,",
                    "different subject,",
                    "enough about that.",
                    "ok but",
                    "moving on,",
                    "could we change topic,",
                    "before i go",
                    "next",
                    "well then,",
                    "also",
                    "tell me",
                    "a different question,",
                    "something else,",
                    "how about",
                    "what about",
                    "the next thing is",
                    "new topic,",
                    "and",
                    "instead",
                ]
            )
            add(varied(pre + " " + q, i % 3), t, past(rng.randint(1, WINDOW)))
        # Return to an item in an earlier list even across refusals and
        # intervening single-record turns. The position is its displayed order.
        for i in range(5000):
            g = group(3)
            history = [g] + past(rng.randint(0, WINDOW - 1))
            idx = rng.randrange(3)
            place = pick(ordinals[idx] + (["middle"] if idx == 1 else []))
            part = pick(
                [
                    "one",
                    "point",
                    "example",
                    "result",
                    "claim",
                    "strength",
                    "skill",
                    "achievement",
                    "project",
                ]
            )
            action = pick(verbs + ["remind me about", "let's take a look at", "talk about"])
            where = pick(
                [
                    "in the initial answer",
                    "of our first list",
                    "when we started",
                    "from the original list of three",
                    "of those examples",
                    "of his strengths",
                    "from the initial set",
                    "at the start",
                    "of the opening three",
                    "from your very first response",
                ]
            )
            add(varied(f"{action} the {place} {part} {where}", i % 4), [g[1][idx]], history)
            if i % 2:
                history = [g, turn([g[1][idx]])]
                add(
                    varied(
                        pick(
                            [
                                "what about the rest",
                                "which two did we leave out",
                                "the others please",
                                "both of the other ones",
                                "remind me of the remaining two",
                                "show me those other two together",
                                "what else did the original list include",
                                "how do those other two compare",
                                "summarise the others from before",
                            ]
                        ),
                        i % 5,
                    ),
                    [k for j, k in enumerate(g[1]) if j != idx],
                    history,
                )
    if natural:
        # Expose the same comparison to a range of list orders. The requested
        # complement can include one or two entries or be empty.
        for i in range(4800):
            start = group(pick([2, 3, 3, 3]))
            ids = list(start[1])
            rng.shuffle(ids)
            last = ids[: pick([1, 1, 1, 2, 2, len(ids)])]
            rest = [v for v in ids if v not in last]
            prefix = pick(
                [
                    "bring back",
                    "what about",
                    "show",
                    "please go into",
                    "could we discuss",
                    "summarise",
                    "tell me",
                    "which were",
                    "can we look at",
                    "now",
                ]
            )
            subject = pick(
                [
                    "the rest",
                    "the rest of them",
                    "the remaining ones",
                    "the others",
                    "the remaining entries",
                    "the items still to cover",
                    "the other examples",
                    "everything left",
                    "all the others",
                    "the rest of the options",
                ]
            )
            origin = pick(
                [
                    "from the beginning",
                    "on that list",
                    "you originally mentioned",
                    "out of those",
                    "from your opening answer",
                    "on your earlier list",
                    "of your original recommendations",
                    "that we didn't cover",
                    "please",
                    "",
                    "",
                ]
            )
            hist = [start, turn(last)]
            add(varied(f"{prefix} {subject} {origin}", i % 5), rest or "-", hist)
        # Topic switches and terse follow-ups in the same session. Some short
        # phrases are ambiguous without the cited evidence from the last turn.
        anchors = [(q, t) for c, t, q in rules if c == "*" and t in keys]
        dependent = [(c.split(), t, q) for c, t, q in rules if c != "*" and "+" not in c]
        for i in range(8300):
            q, t = pick(anchors)
            previous = past(rng.randint(1, WINDOW - 1))
            style = pick(
                [
                    "",
                    "no, ",
                    "switch to this, ",
                    "actually ",
                    "one more, ",
                    "new topic ",
                    "let's change subject ",
                    "to be clear ",
                    "i was wondering, ",
                    "and also ",
                ]
            )
            add(varied(style + q, i % 5), t, previous)
            context, goal, phrase = pick(dependent)
            key = pick(context)
            add(varied(phrase, i % 6), goal, previous + [turn([key])])
    if clean:
        # The perturbation-heavy curriculum can make an ordinary short request
        # look unlike a training example. Replay clean utterances with no prior
        # discussion, a short digression or a longer history on another topic.
        for c, goal, q in rules:
            if c == "*":
                add(q, goal, [])
                add(q, goal, past(1))
                add(q, goal, past(rng.randint(2, 7)))
            elif "+" not in c:
                for key in rng.sample(c.split(), min(2, len(c.split()))):
                    add(q, goal, [turn([key])])
        for line in (ROOT / "ml/brief-questions.txt").read_text().splitlines():
            _, goal, queries = line.split("|")
            for q in queries.split(";"):
                for i in range(45):
                    hist = past(pick([0, 0, 0, 1, 1, 2, 3, 5, 8]))
                    add(varied(q, i % 12), goal, hist)
                    if i < 10:
                        pieces = q.split()
                        j = rng.randrange(len(pieces))
                        add(" ".join(pieces[:j] + pieces[j + 1 :]), goal, hist)
        # Abbreviated requests should survive the loss of a word too.
        for i in range(4100):
            c, goal, q = pick(rules)
            if c != "*" or len(q.split()) < 6 or goal == "-":
                continue
            pieces = q.split()
            j = rng.randrange(len(pieces))
            add(" ".join(pieces[:j] + pieces[j + 1 :]), goal, past())
    if interview:
        # Everyday interview wording is useful with no history and also as
        # a topic switch. Keep the rest of the trajectories intact, including
        # missing records, numbers and positions within a previous answer.
        for line in (ROOT / "ml/interview-language.txt").read_text().splitlines():
            context, goal, queries = line.split("|")
            assert context == "*"
            for q in queries.split(";"):
                for i in range(39):
                    hist = past(pick([0, 0, 0, 0, 1, 1, 2, 3, 4, 6, 8]))
                    add(varied(q, i % 8), goal, hist)
                    tokens = q.split()
                    if i < 7 and len(tokens) >= 7:
                        # Omit one word to expose the network to shorthand.
                        j = rng.randrange(len(tokens))
                        add(" ".join(tokens[:j] + tokens[j + 1 :]), goal, hist)
        if indexes:
            # Some answers introduce a short reading list. Titles can be
            # rearranged by the visit model, so shuffle the pointers on every
            # example. Learn the same operation for unrelated sets of papers,
            # roles, techniques, and projects without seeing their names.
            nonfiction = [d["id"] for d in docs if d["url"].startswith("https://")]
            lists = [
                "what has he written",
                "suggest some reading",
                "show the articles",
                "give me a few reports",
                "which blog posts can i read",
                "tell me about his articles",
                "link me to his writing",
                "some things to read about this work",
                "are there published posts",
                "can i read any articles by him",
                "list some recent reports",
                "where can i find details about your studies",
                "do you have examples of your writing",
                "what are the main examples",
            ]
            extra = [
                "article",
                "post",
                "paper",
                "study",
                "report",
                "link",
                "option",
                "piece",
                "experiment",
                "publication",
                "reading",
                "suggestion",
                "group",
                "choice",
                "entry",
                "technical article",
                "blog",
                "writeup",
                "example",
                "one",
                "one",
            ]
            requests = [
                "please tell me about",
                "can we dig into",
                "i'd like to know about",
                "let me read",
                "what's in",
                "could you explain",
                "what was",
                "can you summarise",
                "can you tell me about",
                "what's",
                "pull up",
                "walk me through",
                "open",
                "discuss",
                "show me",
                "more on",
                "read",
            ]
            for i in range(8300):
                n = pick([2, 3, 3, 3])
                values = rng.sample(nonfiction if i % 2 else keys, n)
                g = turn(values, pick(lists) if i % 2 else group(n)[0])
                hist = past(pick([0, 1, 1, 2, 3, 4])) + [g]
                if i % 4 == 0:
                    hist.append(turn([pick(keys)]))
                index = rng.randrange(n)
                order = pick(ordinals[3 if index == n - 1 and i % 5 == 0 else index])
                word = pick(extra)
                if i % 11 == 0:
                    utter = f"{word} {index + 1} {pick(['please', 'in that list', 'instead', 'again', ''])}"
                else:
                    utter = f"{pick(requests + verbs)} {pick(['the', 'the', 'the', 'your', 'that'])} {order} {word}"
                add(varied(utter, i % 4), [values[index]], hist)
            # Project names in questions about reading should still work
            # when the previous answer was about an entirely different job.
            for key in nonfiction:
                label = titles[key].replace(" · ", " ")
                for phrase in [
                    "the post about",
                    "his blog on",
                    "your notes on",
                    "the writeup for",
                    "the article on",
                    "your article about",
                    "the publication about",
                    "the report for",
                    "the piece about",
                    "your work on",
                ]:
                    for i in range(3):
                        add(f"{pick(requests)} {phrase} {label}", [key], past())
            for row in (ROOT / "ml/reader-examples.txt").read_text().splitlines():
                prior, goal, queries = row.split("|")
                for q in queries.split(";"):
                    for j in range(31):
                        hist = past()
                        if prior != "*":
                            hist.append(turn([pick(prior.split())]))
                        add(varied(q, j % 7), goal, hist)
        if resolve_sets:
            # Give the joint head responsibility for ordinary multi-record
            # answers as well as questions explicitly referring to history.
            # Single-fact lookups keep the option to defer to the token reader.
            assert joint
            rows = [(q, t[1:] if t[0] == "=" and len(t) > 2 else t, hist) for q, t, hist in rows]
    if visitor:
        from visitor_dialogue import extend
        extend(rng, keys, groups, past, turn, add, varied)
    print(
        "Curriculum",
        len(rows),
        "unique questions",
        len({normal(q) for q, t, h in rows}),
        "targets",
        Counter(
            "defer" if t[:1] == ("=",) else "stop" if t == ("-",) else len(t) for q, t, h in rows
        ),
    )
    return rows


def prepare(
    seed=219,
    extended=False,
    joint=False,
    robust=False,
    open_world=False,
    breadth=False,
    natural=False,
    clean=False,
    interview=False,
    resolve_sets=False,
    indexes=False,
    visitor=False,
):
    items = curriculum(
        seed,
        extended,
        joint,
        robust,
        open_world,
        breadth,
        natural,
        clean,
        interview,
        resolve_sets,
        indexes,
        visitor,
    )
    docs = json.loads((OUT / "evidence.json").read_text())
    text = {q for q, t, h in items}
    for q, t, history in items:
        text.update(v for v, ids in history)
    embed = Vectors()
    embed.embed(list(text) + [document(d) for d in docs])
    return items, docs, embed


if __name__ == "__main__":
    prepare()
