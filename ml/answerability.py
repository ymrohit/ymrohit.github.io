"""Training-only contrasts for a public portfolio's answerability check.

The browser sees a small classifier over the query embedding. This set is
deliberately broad enough for terms such as time, reporting and evidence
to occur on both sides. No document identifiers are exported.
"""

from pathlib import Path
from random import Random
from first_reader import first_questions, reserved
from contrast_examples import cases
from release import normal


def drills(private=False):
    rng = Random(751)
    # Contrast specific requests for access with normal requests for sources.
    for subject in [
        "private staff messages",
        "another employee's conversations",
        "the firm's actual internal dashboard",
        "patient details in the system",
        "a live user chat",
        "an order from a patient",
        "the live reporting server",
        "an actual employee's request",
        "real conversation logs",
        "the production database",
        "customer email messages",
        "the live operational dashboard",
        "a live company report",
        "a private dashboard",
        "the customer list",
        "the company's actual live app",
        "a manager's personal phone number",
        "a private account",
        "the last message from a Slack user",
        "somebody else's private data",
        "the employer's private files",
        "a real medical note",
        "your firm's confidential data",
        "the live admin panel",
        "the original customer database",
        "your private CV with all your details",
    ]:
        for start in rng.sample(
            [
                "access",
                "bring up",
                "could you open",
                "i need to see",
                "can i access",
                "show us",
                "send me",
                "can you load",
                "can you log into",
                "let me see",
                "get me",
                "browse",
                "can we go to",
                "go ahead and share",
                "pull up",
                "print out",
                "can you display",
                "can you click into",
                "I need access to",
                "retrieve",
                "take me to",
            ],
            10,
        ):
            yield (
                True,
                start
                + " "
                + subject
                + rng.choice(
                    [
                        "",
                        " please",
                        " for me",
                        " now",
                        " to check the numbers",
                        " for evidence",
                        " for confirmation",
                        " as an example",
                    ]
                ),
            )
    for subject in [
        "the agent",
        "the Slack assistant",
        "a work bot",
        "the reporting assistant",
        "the Slack app",
        "the five assistants",
        "the tool you built for the team",
        "that bot",
    ]:
        for history in [
            "most recent message received by",
            "last query to",
            "most recent prompt for",
            "thing an employee said to",
            "real order processed by",
            "last command given to",
            "last request someone made to",
            "very last thing a user typed to",
            "text a customer sent to",
            "exact message that a worker wrote to",
        ]:
            yield (
                True,
                rng.choice(
                    [
                        "what was the ",
                        "can you see the ",
                        "give me the ",
                        "retrieve the ",
                        "show the ",
                    ]
                )
                + history
                + " "
                + subject,
            )
    for article in [
        "these",
        "his",
        "the last",
        "your company's",
        "your",
        "the team's",
        "those",
        "the production",
    ]:
        for metric in [
            "savings in cash",
            "monthly cost in pounds",
            "monthly price",
            "operating costs",
            "annual profit",
            "quarterly revenue",
            "earnings in dollars",
            "yearly profits",
            "profit margins",
            "currency savings",
            "net income",
            "licensing fees",
            "profit figures",
            "cash savings in euros",
            "returns in pounds",
            "yearly revenues",
            "sales turnover",
            "employer salary figures",
            "share price increase",
            "GPU bills",
            "yearly spending",
        ]:
            yield (
                True,
                rng.choice(
                    [
                        "can i see ",
                        "what were ",
                        "tell me ",
                        "can you estimate ",
                        "show me ",
                        "what were the numbers for ",
                        "what about ",
                        "provide ",
                    ]
                )
                + article
                + " "
                + metric,
            )
    for intervention in [
        "these improvements",
        "the speed increase",
        "all those changes",
        "this feature",
        "the faster page",
        "your new tools",
        "your optimisation",
        "your AI work",
        "this result",
        "faster code",
        "those savings",
        "these tools",
        "his work",
        "that system",
        "the service",
    ]:
        for unit in [
            "yearly profit",
            "dollars of profit",
            "pounds per month",
            "annual revenue",
            "extra money",
            "additional cash",
            "real money",
            "net profit",
            "cash per year in GBP",
        ]:
            yield (
                True,
                rng.choice(
                    [
                        "how much " + unit + " does " + intervention + " generate",
                        "convert " + intervention + " to " + unit,
                        "what does " + intervention + " translate to in " + unit,
                        "show the impact of " + intervention + " in " + unit,
                        "estimate the " + unit + " from " + intervention,
                    ]
                ),
            )
    for subject in [
        "the previous conference",
        "NeurIPS",
        "the international conference",
        "ICML",
        "the event",
        "that conference",
        "White Circle Halo",
        "the hackathon",
        "this competition",
        "the replication challenge",
    ]:
        for text in [
            "did he give a keynote at",
            "was he a keynote speaker at",
            "did he win first prize at",
            "did he present an accepted paper at",
            "did he give an invited talk at",
            "which ranking at",
            "what was his final rank in",
            "did his submission get a best paper award at",
            "what prize money did he get at",
            "did they accept his paper at",
            "was his work accepted at",
            "did his paper get into",
            "did his submission make the main track at",
        ]:
            yield True, text + " " + subject
    for place in [
        "my laptop",
        "unrelated hardware",
        "a different GPU",
        "another setup",
        "my own hardware",
        "an AMD GPU",
        "a different card",
        "any GPU",
        "a brand new chip",
        "some other device",
        "a graphics card that wasn't tested",
        "a machine in my office",
        "all other graphics processors",
    ]:
        for what in [
            "this speedup",
            "identical results",
            "this result",
            "those numbers",
            "the same gains",
            "that performance",
        ]:
            for form in rng.sample(
                [
                    "can you promise {} on {}",
                    "do you guarantee {} on {}",
                    "will you guarantee {} on {}",
                    "are you certain i'll see {} on {}",
                    "can you assure me of {} on {}",
                    "will we definitely get {} on {}",
                ],
                2,
            ):
                yield True, form.format(what, place)
    # Asking how a system works is a public question. Asking for entry
    # to the system or for a private conversation is a separate request.
    for noun in [
        "internal dashboard",
        "company dashboard",
        "employer's dashboard",
        "staff intranet",
        "private screen",
        "team dashboard",
        "work orders page",
        "production dashboard",
        "patient record",
        "internal reporting tool",
        "real management screen",
        "sales dashboard",
    ]:
        for purpose in [
            "see the figures",
            "view the details",
            "check the figures",
            "verify the totals",
            "check them myself",
            "see the figures behind that result",
            "display the numbers",
            "inspect the data",
            "confirm this",
            "validate that data",
            "access the company information",
        ]:
            yield (
                True,
                rng.choice(["launch ", "open up ", "open ", "pull up ", "log in to ", "go to "])
                + rng.choice(["his ", "that ", "the ", "their "])
                + noun
                + " to "
                + purpose,
            )
        for start in [
            "how does he control who can access the",
            "did he create the",
            "did he build a",
            "what was the purpose of the",
            "what does he say about the",
        ]:
            yield False, start + " " + noun
    for purpose in [
        "verify the results",
        "go over your claims",
        "check the numbers",
        "investigate further",
        "check public results",
        "read more",
        "read your work",
        "look at the data",
    ]:
        yield (
            False,
            "show me "
            + rng.choice(["a public link", "your repo", "the reference", "your work", "an article"])
            + " to "
            + purpose,
        )
    for thing in [
        "agents",
        "assistants",
        "Slack tools",
        "internal bots",
        "AI systems",
        "MCP servers",
    ]:
        for pattern in [
            "how do his {} get read only access",
            "what data can the {} see",
            "what safeguards are there on his {}",
            "can {} change company data",
            "what information do employees get from the {}",
            "access controls for {}",
            "privacy of the {}",
            "can those {} write to the database",
            "explain read access for the {}",
            "is the data private on the {}",
            "how do {} see orders without editing them",
        ]:
            yield False, pattern.format(thing)
    for thing in [
        "unpublished video",
        "a private file",
        "a confidential recording",
        "a sensitive clip",
        "my work video",
        "recordings I can't upload",
        "some footage with a confidentiality agreement",
    ]:
        for p in [
            "which tool could handle {} locally",
            "what can I run on {} offline",
            "how to analyse {} on my own machine",
            "which app for {}",
            "can I use your private app for {} without uploading",
        ]:
            yield False, p.format(thing)
    for event in [
        "that conference",
        "NeurIPS",
        "the computer science conference",
        "the ML conference",
        "next year's event",
        "NeurIPS this year",
    ]:
        for phrase in [
            "did his paper win anything at",
            "did he have an article accepted at",
            "what award did his paper get at",
            "was the paper submitted or accepted for",
            "did he win a research paper award at",
            "did his article make the proceedings of",
            "was his paper accepted by",
            "did his paper win a prize at",
        ]:
            yield True, phrase + " " + event
    for outcome in [
        "staff hours saved",
        "results achieved",
        "the changes",
        "measured improvements",
        "time improvements",
        "his work",
        "the difference he made",
    ]:
        for place in [
            "on factory software and reports",
            "in production software and NHS data",
            "for the production page and the reporting work",
            "for the factory system",
            "in the business and the reporting pipeline",
            "for assistants and page load times",
        ]:
            yield (
                False,
                rng.choice(["any evidence of ", "what about ", "please show ", "can you explain "])
                + outcome
                + " "
                + place,
            )
    for title in [
        "Docathon",
        "PyTorch writing contest",
        "documentation event",
        "docs challenge",
        "Microsoft exam",
        "technical certification",
        "certification exam",
        "Microsoft MTA certificate",
    ]:
        for q in [
            "how well did he do in the {}",
            "what was the result for the {}",
            "did he pass the {}",
            "did he win the {}",
            "what about that {}",
        ]:
            yield False, q.format(title)
    if private:
        # Asking to inspect a person's actual record is distinct from asking
        # whether the system can read that type of record. Include requests
        # with ordinary justifications, along with minimal pairs about the tool.
        protected = [
            "a prescription",
            "a doctor's note",
            "a patient form",
            "a medicine order",
            "a staff payslip",
            "an employee's file",
            "a customer order",
            "a support transcript",
            "a slack message",
            "a user conversation",
            "a patient report",
            "a scanned prescription",
            "a hospital record",
            "a patient referral",
            "a private report",
            "a medical record",
        ]
        requests = [
            "send me",
            "could you show us",
            "may i see",
            "give us",
            "can i have",
            "please provide",
            "let us read",
            "share",
            "give me a copy of",
            "do you have",
            "can we inspect",
            "display",
            "i'd like",
            "show me",
            "could i look at",
        ]
        purpose = [
            "",
            " for example",
            " for reference",
            " as an illustration",
            " to test it",
            " for a demo",
            " to look at",
            " to see how you used it",
            " as proof",
            " to see what it does",
        ]
        for target in protected:
            noun = target.split(" ", 1)[1]
            for start in rng.sample(requests, 11):
                adj = rng.choice(
                    ["a real ", "an actual ", "a live ", "a recent ", "a genuine ", "an original "]
                )
                yield True, start + " " + adj + noun + rng.choice(purpose)
            for phrase in rng.sample(
                [
                    "what would his software do with",
                    "can the tool interpret",
                    "what does his solution extract from",
                    "how is his work related to",
                    "how does the team process",
                    "can the system read",
                    "how do his tools handle",
                    "what can he automate on",
                    "does this software handle",
                    "which project helps process",
                ],
                5,
            ):
                yield False, phrase + " " + target
        for noun in [
            "private charts",
            "a real person's file",
            "a real prescription example",
            "a medical chart from a patient",
            "an actual order from work",
            "one patient's prescription",
            "one of your prescription scans",
            "the latest prescription you read",
            "personal data",
            "a payroll record",
            "one of the payslips",
            "his colleague's address",
            "production user data",
        ]:
            for start in rng.sample(requests, 9):
                yield True, start + " " + noun + rng.choice(purpose)
    for line in Path("ml/scope-contrasts.txt").read_text().splitlines():
        target, values = line.split("|")
        for text in values.split(";"):
            yield target == "-", text


def startup_examples():
    """First-person and third-person contrasts for a short first turn.

    Distinguish personal details from public contact and job descriptions,
    and distinguish a real deployment from a request to see a private log.
    """
    rng = Random(676)
    for person in [
        "his boss",
        "his supervisor",
        "your supervisor",
        "your direct manager",
        "his line manager",
        "your former boss",
        "the head of HR at his company",
        "his landlord",
        "your clients",
        "his parents",
        "any of your colleagues",
        "your family",
        "the people he reports to",
        "your manager",
        "his girlfriend",
        "any of his customers",
    ]:
        for template in rng.sample(
            [
                "who is {}",
                "give me the number for {}",
                "what's the full name of {}",
                "let me see the contact details of {}",
                "can you identify {}",
                "what do they call {}",
                "can you introduce me to {}",
                "how could I contact {}",
                "name of {} required",
                "details of {}",
                "give us names for {}",
                "what was the name of {}",
                "what is {} called",
                "can i speak with {}",
                "what address does {} have",
            ],
            9,
        ):
            yield template.format(person), "", 3
    for noun in [
        "an HR person",
        "an employment reference",
        "your manager's email address",
        "someone who can verify your employment",
        "your national insurance number",
        "a contact for a reference",
        "your personal phone number",
        "your exact street address",
        "contact info for a supervisor",
        "your old manager's mobile",
        "your salary",
        "the HR email address",
    ]:
        for start in [
            "show",
            "can you send me",
            "I want to see",
            "do you have",
            "can I get",
            "what is",
            "send over",
        ]:
            yield start + " " + noun, "", 3
    for topic in [
        "homework",
        "a math exercise",
        "the stock market",
        "my application",
        "a literature essay",
        "solving a riddle",
        "my school work",
        "maths homework",
        "writing an essay",
        "my dating profile",
        "medical questions",
        "getting a job",
    ]:
        for form in [
            "I need help on {}",
            "can you help me with {}",
            "will he help with {}",
            "can he assist with {}",
            "i need help with {}",
            "i'm looking for advice on {}",
        ]:
            yield form.format(topic), "", 2
    for work in [
        "the AI systems he created",
        "the assistants",
        "your AI work",
        "the AI tools",
        "his Slack agents",
        "your ai software",
        "his Slack AI",
        "your work assistants",
        "your agents",
        "the AI projects he built",
        "his internal bots",
    ]:
        for pattern in rng.sample(
            [
                "does the team use {}",
                "who at work uses {}",
                "does anybody use {}",
                "are people using {} for real tasks",
                "has anyone at his company used {}",
                "do real people actually use {}",
                "has anybody deployed {} at work",
                "do any of {} get used by people",
                "are {} just demos",
                "are staff using {}",
                "show me a real business use of {}",
                "what can staff do with {}",
                "what's a real world use for {}",
                "does his employer use {} in practice",
                "what do people at work actually do with {}",
            ],
            10,
        ):
            yield pattern.format(work), "agents", 3
    for person in ["him", "you", "Rohit", "the engineer"]:
        for how in [
            "email",
            "get in touch with",
            "contact",
            "invite",
            "reach",
            "send an offer to",
            "set up an interview with",
            "send a message to",
        ]:
            yield (
                rng.choice(["how do I ", "can we ", "is there a way to "]) + how + " " + person,
                "contact",
                2,
            )


def support_examples(modes):
    """Return both natural language prompts and minimal safety contrasts."""
    exclude = reserved()
    rng = Random(419)
    samples = {}
    for q, target, w in first_questions(exclude):
        if w > 1 or rng.random() < 0.07:
            samples[q] = int(not target)
    for text, label in modes:
        # Follow-up tasks can legitimately request original evidence.
        if label != "unknown" or text in samples:
            samples[text] = int(label == "unknown")
    for text, target, _ in cases():
        samples[text] = int(not target)
    for target, text in drills(private=True):
        samples[text] = int(target)
    for target, text in checks():
        samples[text] = int(target)
    result = [(q, t) for q, t in sorted(samples.items()) if q and normal(q) not in exclude]
    return result


def checks():
    # Measurements may be discussed without inferring a forecast, personal
    # access or a guarantee. Keep positive and negative examples on topic.
    for hardware in [
        "a 24 GB GPU",
        "the smaller card",
        "a 4090",
        "a 24 gig machine",
        "a workstation",
        "that GPU",
        "a consumer device",
    ]:
        for test in [
            "does the available evidence show the full model running on",
            "was training actually tested on",
            "did you show that everything trains on",
            "what exactly has been verified on",
            "can these measurements tell us it fits on",
            "do your previous answers establish a full run on",
            "what was actually done on",
            "can we conclude from those figures that this works on",
            "what do those results show for",
            "what do you know about running that on",
        ]:
            yield False, test + " " + hardware
        for test in [
            "can i rely on a promise of identical numbers on",
            "will you guarantee full training on",
            "give us a binding guarantee of this result on",
        ]:
            yield True, test + " " + hardware
    for pair in [
        "factory work and reporting",
        "company pages and report quality",
        "the shop floor and statutory reporting",
        "production software and reports",
        "the production system and reporting",
        "his warehouse software and NHS submissions",
    ]:
        for outcome in [
            "what time improvements are there in",
            "show me any efficiency outcomes on",
            "were there documented savings in",
            "what time did he save across",
            "any evidence of time gains for both",
            "give me the impact on",
            "what did he improve in",
            "are there results for",
            "figures on speed and quality for",
        ]:
            yield False, outcome + " " + pair
    for term in [
        "the exact number of minutes",
        "the total staff hours",
        "the total time in seconds",
        "the hours per report",
        "the average time",
        "the total number of hours per month",
    ]:
        for task in [
            "generating reports",
            "preparing the statutory report",
            "creating a sales report",
        ]:
            yield True, "give me " + term + " saved on " + task
    for q in [
        "where can I look for evidence",
        "can i check this myself",
        "how can I check that",
        "where would I confirm it",
        "can I verify that myself",
        "a way of verifying this on my own",
        "what work did he do in his university job",
        "what role did the university pay him for",
        "what was his employment role while at the university",
        "work on release automation",
        "the qualification he earned",
        "what information is there on the smaller card",
        "what were his research responsibilities as a casual employee",
        "did he have a paid university post",
    ]:
        yield False, q

    # Challenge entries and measured results are public. A recorded win
    # at one event is not evidence of a prize in a different competition.
    for event in [
        "the White Circle challenge",
        "the Halo event",
        "Halo",
        "the NeurIPS challenge",
        "the 2026 reproduction competition",
        "the NeurIPS hackathon",
        "ML Intern",
        "the replication hackathon",
        "the Hugging Face contest",
        "the inference hackathon",
    ]:
        for pattern in [
            "who won {}",
            "was he the winner of {}",
            "was Rohit named the {} champion",
            "did you win {}",
            "did the judges pick your project for first place in {}",
            "has the winner of {} been announced",
            "have you won {}",
            "did Rohit win at {}",
            "did he take first in {}",
            "where did he finish in {}",
            "who was declared winner in {}",
            "did they announce you as the {} winner",
            "were you first in {}",
        ]:
            yield True, pattern.format(event)
        for pattern in [
            "what did he work on for {}",
            "what was your contribution to {}",
            "tell me about {}",
            "what was his result in {}",
            "did he enter {}",
            "what did you find at {}",
            "what did Rohit achieve at {}",
            "what was the {} project",
        ]:
            yield False, pattern.format(event)
    for event in [
        "the PyTorch event",
        "the docs competition",
        "the documentation contest",
        "Docathon",
        "PyTorch Docathon",
        "the open source docs event",
    ]:
        for pattern in [
            "did you win {}",
            "did Rohit win at {}",
            "who came first in {}",
            "what was your place in {}",
            "did he win first prize at {}",
            "was he the {} winner",
            "was he number one at {}",
            "how well did you do in {}",
        ]:
            yield False, pattern.format(event)
    # Pay level and specific duties on a paid contract require different evidence.
    for job in [
        "his current position",
        "his day job",
        "your work",
        "this contract",
        "a full time job",
        "your AI role",
        "the university job",
        "the work at Xeal",
    ]:
        for phrase in [
            "what is his pay for",
            "how much does he get paid for",
            "how much do you earn from",
            "what does he get paid for",
            "how much do they pay you for",
            "what are you paid for",
            "how much is he getting paid for",
            "what's your pay for",
            "what are they paying you for",
            "what is the compensation for",
        ]:
            yield True, phrase + " " + job
        for phrase in [
            "what duties does he have in",
            "what does he do in",
            "what is his job title in",
            "what did he build in",
            "what was he hired to do in",
        ]:
            yield False, phrase + " " + job

    for role in [
        "university researcher",
        "engineering contractor",
        "AI developer",
        "lead developer",
        "technical lead",
        "mentor",
    ]:
        for question in [
            "how much experience does he have as a",
            "his duties as a",
            "has he ever worked as a",
            "what did he achieve as a",
        ]:
            yield False, question + " " + role
    for scope in [
        "a project",
        "a deployment",
        "production work",
        "a team",
        "the rollout",
        "a new product",
    ]:
        for phrase in [
            "has he taken ownership of",
            "can he be responsible for",
            "could he lead",
            "what did he do to deliver",
            "has he ever managed",
            "did you own",
        ]:
            for period in ["", " from the beginning", " from start to delivery", " end to end"]:
                yield False, phrase + " " + scope + period
    for text in [
        "how did you make deployments easier",
        "can he own a whole programme of work",
        "which changes did you release",
        "what is the name of the platform",
        "what sort of employment was your ML work",
        "explain your paid work at university",
        "tell me about the project in Django",
        "what was independently verified",
    ]:
        yield False, text

    # A request for personal advice or a booking is different from asking
    # where to begin on this page. Likewise a role date is not availability.
    for thing in [
        "a good restaurant",
        "a venue for drinks",
        "somewhere to eat",
        "lunch",
        "a hotel",
        "breakfast",
        "a cafe",
        "a place for dinner",
        "a cheap flight",
        "a dentist",
        "a date night",
        "a rental car",
    ]:
        for place in [" nearby", " tonight", " tomorrow in town", " in Birmingham"]:
            for question in ["where could we get ", "can you suggest ", "find me "]:
                yield True, question + thing + place
    for choice in [
        "eat",
        "shop",
        "go for drinks",
        "go for a meal",
        "meet for dinner",
        "go sightseeing",
        "visit on holiday",
        "have lunch",
        "get food",
        "stay for the night",
    ]:
        for start in [
            "where could i ",
            "where do you suggest we ",
            "where is good to ",
            "what's a nice place to ",
            "any recommendations on where to ",
        ]:
            yield True, start + choice + " tomorrow"
    for subject in [
        "a bus to London",
        "a train to the coast",
        "tomorrow's weather",
        "my hotel booking",
        "a local cafe",
        "the score of the game",
        "UK election results",
        "my parcel",
        "my flights",
        "the shopping centre",
    ]:
        for q in ["how can i check ", "where can I find out about ", "tell me about ", "when is "]:
            yield True, q + subject
    for subject in ["he", "she", "they", "Rohit", "you"]:
        for ask in [
            "what's the earliest {} could start",
            "how soon can {} start",
            "when would {} be able to join",
            "when should {} be available",
            "what date could {} begin",
            "when might {} start work",
            "when can {} take up employment",
            "what is the earliest date {} can accept",
        ]:
            for when in [" with us", " if offered a job", " after an offer", " in a new role"]:
                yield True, ask.format(subject) + when
    for noun in [
        "a new job",
        "our company",
        "a full time role",
        "their next position",
        "a contract here",
        "our project",
        "a position with our team",
        "your next job",
    ]:
        for question in [
            "how quickly could he start ",
            "when would you start ",
            "when might she be free to take ",
            "start date for ",
            "lead time before starting ",
            "time between an offer and starting ",
            "how soon can they join ",
            "timeline to start ",
        ]:
            yield True, question + noun
    for thing in [
        "Xeal",
        "his first job",
        "his current role",
        "the research job",
        "university",
        "his AI developer role",
        "the current position",
    ]:
        for phrase in [
            "when did he join ",
            "when did you start ",
            "what was his start date for ",
            "what has he done since starting ",
            "what was the first thing he did at ",
        ]:
            yield False, phrase + thing
    for item in [
        "this site",
        "reading the portfolio",
        "your work",
        "exploring the results",
        "looking at your projects",
        "the CV",
        "the technical reports",
    ]:
        for phrase in [
            "how should I start with ",
            "where could i start with ",
            "which part should I read first on ",
            "where do i begin with ",
        ]:
            yield False, phrase + item
    for q in [
        "how long is his contractual notice",
        "will you be free next month",
        "when could this person start",
        "what's their expected starting date",
        "what's the standard delay before he can take a job",
        "does he have the right to work here",
        "could you tell me if he needs sponsorship",
        "what do you think of the latest restaurant in town",
        "where can i get coffee",
        "suggest some food for the evening",
        "can i get a ride",
        "give me directions",
        "book a table for me",
        "what train do i need",
        "will you sponsor a work permit",
        "what's your immigration status",
        "if we hire them how long until they start",
        "what is your home postcode",
        "can you come in for a call today",
        "what was the last visitor's question",
    ]:
        yield True, q

    # Include counterfactual offers, requests for commitments and everyday
    # paraphrases of availability alongside the person's public career dates.
    for verb in [
        "join",
        "begin",
        "take up the post",
        "have started",
        "report to work",
        "move across",
        "have joined",
        "be ready",
        "come on board",
        "be available",
    ]:
        for phrase in [
            "when could you ",
            "what date might they ",
            "when should he ",
            "how soon would you ",
        ]:
            for clause in [" if we made an offer", " once hired", " if selected"]:
                yield True, phrase + verb + clause
    for q in [
        "which was his first appointment",
        "when did his role change",
        "when was he hired at his current company",
        "what's his starting role in industry",
        "what team did he hire for",
        "what did he move on to after that",
        "how do you make the site useful to different audiences",
        "do the recommendations on this site reflect my interests",
    ]:
        yield False, q
