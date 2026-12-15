"""Offline context augmentation for interview-style prompts.

The training and public evidence files are independent. Only the labelled prompts
in this curriculum are augmented, never visitor text in the browser.
"""

from pathlib import Path
import random
import re


def extend(rows, strict=False):
    by_input = {(q, prior): target for q, target, prior in sorted(rows)}
    rng = random.Random(2411)

    def add(q, target):
        by_input[q.lower().strip(), ""] = "" if target == "-" else target

    for line in Path(__file__).with_name("screening.txt").read_text().splitlines():
        keys, qs = line.split("|")
        for q in qs.split(";"):
            add(q, keys)
            direct = re.sub(r"\b(his|rohit's)\b", "your", q)
            direct = re.sub(
                r"\b(is|has|does|was) (he|rohit)\b",
                lambda m: {"is": "are", "has": "have", "does": "do", "was": "were"}[m[1]] + " you",
                direct,
            )
            direct = re.sub(r"\b(he|him|rohit)\b", "you", direct)
            add(direct, keys)
            prefix = rng.choice(
                [
                    "i'm looking at his profile and wondering ",
                    "please explain ",
                    "would you tell me ",
                    "tell me about ",
                    "",
                    "a question about the candidate. ",
                ]
            )
            add(
                prefix
                + direct
                + rng.choice(["?", " please", " in simple terms", "? be specific."]),
                keys,
            )

    examples = [
        (
            "dax stack speed",
            [
                "backend development",
                "Python and Django",
                "backend software",
                "Python engineering",
                "Python APIs and databases",
                "backend engineering with SQL",
                "web app development",
            ],
        ),
        (
            "training kernel anthology",
            [
                "GPU inference",
                "Triton kernels",
                "deep learning systems",
                "GPU performance engineering",
                "inference optimisation",
                "ML systems",
            ],
        ),
        (
            "lead adoption agents",
            [
                "leading an ai project",
                "technical leadership for an ai team",
                "helping teams adopt AI",
                "AI delivery leadership",
                "introducing AI into a business",
            ],
        ),
        (
            "agents mapping kernel",
            [
                "applied AI",
                "applied machine learning",
                "AI product engineering",
                "AI engineering",
                "building ML products",
                "practical machine learning",
            ],
        ),
        (
            "agents automation",
            [
                "AI agents and business data",
                "llm automation",
                "business agents with tools",
                "integrating LLMs with production workflows",
                "agentic AI and integrations",
            ],
        ),
        (
            "neurips icml",
            [
                "paper reproduction",
                "ml research",
                "replicating scientific experiments",
                "research engineering",
                "machine learning research engineering",
            ],
        ),
        (
            "-",
            [
                "Kubernetes",
                "C++ trading systems",
                "SAS analytics",
                "Java on AWS",
                "Scala and Spark",
                "Apache Kafka",
                "Rust systems programming",
                "Swift on iOS",
                "mobile development in Kotlin",
                "cloud infrastructure on Google Cloud",
                "Microsoft Azure",
                "SAP consulting",
                "Java backend",
                "financial services",
                "Power BI",
                "Tableau sales analytics",
                "investment banking",
                "Oracle ERP",
                "embedded C",
                "Ruby on Rails",
                "Salesforce integration",
                "PHP development",
                "English and Spanish translation",
                "SAP and ABAP",
                "COBOL banking",
                "data engineering with Flink",
                "AWS solutions architecture",
                "medical practice",
                "electrical engineering",
                "Android and Kotlin",
            ],
        ),
    ]
    # Vary the role descriptor independently of the rest of the question. Match
    # supported and unsupported requests inside the same hiring frames.
    for target, roles in examples:
        for role in roles:
            for i in range(13):
                who = rng.choice(
                    [
                        "We're hiring",
                        "I need a senior engineer",
                        "Our open position is",
                        "We need an engineer",
                        "We are looking for a developer",
                        "Our company needs someone",
                    ]
                )
                requirement = (
                    rng.choice(
                        [
                            " for ",
                            " specialising in ",
                            " with a track record in ",
                            " with hands-on experience in ",
                            " who has worked on ",
                        ]
                    )
                    + role
                )
                question = rng.choice(
                    [
                        "What evidence shows he could do this?",
                        "Does he have these skills?",
                        "Do you think his background matches the job?",
                        "Is he a good fit?",
                        "Where would his experience be relevant?",
                        "Should we interview him?",
                        "Does he have any experience in this area?",
                        "Does he meet that requirement?",
                        "How is this related to his previous work?",
                        "What qualifies him?",
                    ]
                )
                add(who + requirement + ". " + question, target)
    positives = [
        (q, t)
        for (q, prior), t in by_input.items()
        if not prior and 3 <= len(q.split()) <= 12 and t
    ]
    for q, target in rng.sample(positives, 920):
        prefix = rng.choice(
            [
                "I am a recruiter reviewing this profile before the first phone interview. ",
                "As a member of the hiring panel, I have one thing I want you to address. ",
                "Thanks for the overview. Looking at what you have already done in your career, ",
                "I want an answer based on his professional experience and work samples. ",
                "Our business is growing quickly and we are considering putting him on the shortlist. ",
                "Just had a look through the site and the profile on Github and wanted to know, ",
            ]
        )
        suffix = rng.choice(
            [
                "? I'd like some examples.",
                "? Include the supporting material.",
                "? A short answer would help.",
                "? Please give actual results if possible.",
            ]
        )
        add(prefix + q + suffix, target)
    if strict:
        for line in Path(__file__).with_name("distinctions.txt").read_text().splitlines():
            keys, qs = line.split("|")
            for q in qs.split(";"):
                add(q, keys)
                alt = re.sub(r"\b(his|he|him)\b", lambda m: "your" if m[1] == "his" else "you", q)
                alt = (
                    alt.replace("does you", "do you")
                    .replace("is you ", "are you ")
                    .replace("has you ", "have you ")
                )
                add(alt, keys)
                for template in rng.sample(
                    [
                        "tell me {}",
                        "can you explain {}",
                        "{}",
                        "rohit, {}?",
                        "please give me {}",
                        "my question is {}",
                        "could you share {} with me",
                        "{}",
                        "{} in his case",
                    ],
                    2,
                ):
                    add(template.format(rng.choice([q, alt])), keys)
    return sorted((q, target, prior) for (q, prior), target in by_input.items())
