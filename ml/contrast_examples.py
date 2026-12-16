"""Additional training examples for related experiments and unsupported quantities.

Called only during offline training. Use the same question forms for several
different subjects to make reliance on the measurement alone unhelpful.
"""

import random
from pathlib import Path


def cases():
    rng = random.Random(807)
    pairs = [
        (
            "inkling",
            [
                "the 200 step run",
                "Inkling Mini",
                "inkling",
                "the packed experts trial",
                "the long inkling training",
                "Inkling in Halo",
                "training inkling mini in 200 iterations",
            ],
        ),
        (
            "gpt",
            [
                "GPT OSS",
                "the GPT-OSS test",
                "gptoss",
                "the shared teacher",
                "the distillation teacher",
                "GPT-OSS in Halo",
                "halo's teacher experiment",
            ],
        ),
        (
            "inkshort",
            [
                "16 steps on inkling",
                "the shorter inkling run",
                "inkling 16 updates",
                "the short Inkling trial",
                "Inkling in just sixteen steps",
                "the brief Inkling experiment",
            ],
        ),
    ]
    patterns = [
        "how did {} affect memory",
        "amount of memory needed by {}",
        "in {}, how much vram did you use",
        "space saved with {}",
        "what do we know about {}",
        "GPU allocation numbers for {}",
        "what changed in the {} memory figures",
        "{} results compared with stock",
        "show me the memory used in {}",
        "allocation in {}",
        "how did he get less memory use in {}",
        "any GPU stats from {}",
        "the memory test on {}",
        "memory cost of {}",
        "what is your performance claim for {}",
        "was {} any good",
        "peak memory saving for {}",
        "show how allocation changed when running {}",
        "what did they measure for {}",
        "evidence for the memory change in {}",
        "tell me about memory in {}",
        "what did {} involve",
        "how much was freed in {}",
        "measured difference in memory after {}",
        "did {} use fewer resources",
        "any outcome for {}",
        "what did he manage on {}",
        "what changed for {} in the competition",
    ]
    for target, names in pairs:
        for name in names:
            for prompt in rng.sample(patterns, 19):
                yield prompt.format(name), target, 3
    # One word can change the scope of the number being asked for.
    for item in [
        "producing the NHS report",
        "reconciling reports",
        "business reporting",
        "his reporting work",
        "generating a report",
        "reporting",
        "preparing reports",
        "running the NHS reports",
        "doing reports",
        "the report workflow",
        "making the statutory reports",
    ]:
        for prompt in [
            "how long did {} take",
            "what amount of time did you save on {}",
            "total minutes for {}",
            "got a figure for the time saved with {}",
            "how much quicker is {}",
            "before and after times for {}",
            "hours saved in {}",
            "actual time reduction for {}",
            "is there a number in seconds for {}",
        ]:
            yield prompt.format(item), "", 2
        for prompt in [
            "how many checks cover {}",
            "what was your role in {}",
            "what changed about {}",
            "how did you check the figures when {}",
            "what evidence do you have for {}",
        ]:
            yield prompt.format(item), "reporting", 2
    for topic in [
        "healthcare work",
        "work at Xeal",
        "your current employer",
        "Xeal Pharma",
        "your main company",
        "your pharmaceutical company",
        "the current workplace",
    ]:
        for q in [
            "past job titles at {}",
            "what's your job at {}",
            "explain your titles at {}",
            "describe your positions at {}",
            "list the roles you held at {}",
            "career moves at {}",
            "how did your job change at {}",
            "run through your jobs at {}",
            "what positions have you held with {}",
            "when did you start with {}",
        ]:
            yield q.format(topic), "career", 3
    for noun in [
        "tech blogging",
        "technical posts",
        "your public writing",
        "articles",
        "what you wrote",
        "research blog posts",
        "writing on hugging face",
        "technical blog",
        "posts",
        "blogging",
        "blogged",
        "guides",
    ]:
        for q in [
            "where can I find {}",
            "read some of {}",
            "have you published {}",
            "anything on {} recently",
            "show some {}",
            "have you done any {}",
            "any recent {}",
        ]:
            yield q.format(noun), "writing", 2
    for line in Path("ml/request-actions.txt").read_text().splitlines():
        kind, items = line.split("|")
        if kind in {"unknown", "start"}:
            for q in items.split(";"):
                yield q, "" if kind == "unknown" else "@start", 2
    for line in Path("ml/clarify-training.txt").read_text().splitlines():
        label, phrases = line.split("|")
        for q in phrases.split(";"):
            yield q, "" if label == "-" else label, 6
