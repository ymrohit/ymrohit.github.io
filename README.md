# Rohit Yelukati Mahendra

[ymrohit.com](https://ymrohit.com/) is my portfolio and a working example of small neural models running in a browser. It brings together production engineering at Xeal Pharma, [PyTorch Docathon 2026](https://docs.pytorch.org/docs/docathons/docathon-leaderboard-2026.html), [open source](https://github.com/ymrohit) and my [writing and research](https://ymrohit.com/#writing).

Ask “What are your biggest achievements?” and then “Could you expand on the second example?” The second question refers to the order you saw. Move back to an earlier answer and ask something else to continue from there. Ask “Can I read your articles?” to see the original work alongside visual summaries of three experiments. Follow up with a question about one of them by number. Or skip the question field entirely. The reading order, examples and emphasis can change as you explore.

## Three experiments you can inspect

| Open a chapter | What to look for |
| --- | --- |
| [Halo, the last 128 columns](https://ymrohit.com/#halo/tiles) | Why a different tile width kept all 24 projections on the fast path. The [paired timing records](https://ymrohit.com/#halo/timing) show the cost of decoding packed weights during training. |
| [KernelSmith, where the compiler wins](https://ymrohit.com/#kernels/shape-grid) | Move across 816 shape and precision tests. The losses cluster around a particular shape. The [seed comparison](https://ymrohit.com/#kernels/seeds) shows why it is hard to rank the training variants. |
| [NeurIPS reproduction hackathon, loss curves](https://ymrohit.com/#neurips/curves) | Inspect 6,003 readings at three learning rates. A higher rate moves the loss peak earlier. The [counterexample](https://ymrohit.com/#neurips/cycle) explains how a policy sequence can get stuck. |

My [OUROBOROS article](https://huggingface.co/blog/YMRohit/ouroboros), [Kernel Mint article](https://huggingface.co/blog/YMRohit/ouroboros-kernel-mint) and [Halo report](https://ymrohit-halo-competition-entries.static.hf.space/opt-inkling.html) provide the background. The plots use recorded measurements. The [69 stability results](https://github.com/ymrohit/ouroboros-kernelsmith/blob/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/rebench_stability_v2.json) come from five runs each on an H200. They are a separate experiment from the shape sweeps.

Scroll through an open study to follow the adjacent figure. On narrow screens the graphics sit in the text. Chapter headings link to public fragments you can share. Seven [static studies](scripts/studies.mjs) and the printable profile work without JavaScript. A changed record invalidates figures depending on that version of its evidence.

## Can the portfolio follow a conversation?

I ran the [previous release](https://github.com/ymrohit/ymrohit.github.io/tree/d0883a06dd3411d95e1a979fe574c9484339d6dd) and this version in headless Chrome 156.0.8078.79 against the same [36 conversations](tests/sessions.txt). The [complete comparison](ml/session-results.json) includes both sets of answers, the source selections, timings, reference sets and SHA-256 fingerprints.

| Measure | Previous | Current |
| --- | ---: | ---: |
| Exact source sets or correct declines | 97/144 | 122/144 |
| Follow-up matches | 64/108 | 91/108 |
| Numbered references | 6/18 | 15/18 |
| Exact sources for answerable questions | 81/127 | 107/127 |
| Answerable questions declined | 28/127 | 11/127 |
| Unsupported questions declined | 16/17 | 15/17 |
| Median response time after loading | 43 ms | 12 ms |

For each turn I compared the complete unordered set of selected records with one reference set. An unsupported request required an empty selection. A position such as `@1.2` means the second record in that version's first answer. A missing position counts as a miss. Each worker used its own previous predictions, with no correction between turns. The comparison runs before optional presentation reordering. Separate [answer](tests/readers.py) and [article tests](tests/reading_list.py) check that follow-ups respect the personalised order on screen. After a reading list appears, the page passes the three displayed references to the next turn.

The biggest improvement was on follow-ups. Of the 22 remaining misses, 11 were declines on questions with evidence. For example, the model missed the throughput cost of packing Inkling’s weights. The [paired timings](https://ymrohit.com/#halo/timing) show why that cost matters. It also selected related facts on two unsupported requests. The previous release declined one more of the 17 unsupported requests. Some disagreements concern which record is most useful. A question about GPU speed and memory got a Nemotron and an Inkling result, while my labels specified KernelSmith and Inkling.

These are constructed examples with one reference set per question. They come from development of this portfolio, with no visitor logs. I used earlier checks to spot gaps and a local MiniCPM model to help vary the wording of practice questions. I wrote this 144-question set separately after training and checked it against training, development and prior test prompts. I chose the model combination on development examples and browser journeys before scoring this set. The [training audit](ml/dialogue_release.py) checks for exact prompt overlap after normalising case and punctuation. Similar wording and related subjects occur in training. Both the models and the public evidence changed. These tests measure source selection against my references. They cannot rate the writing, establish the truth of a résumé claim or predict what a recruiter will think. Latencies are from one desktop with one WASM thread. Phone-width checks cover layout and interactions.

The [128-question conversation set](ml/visit-results.json), [101-question dialogue set](ml/discussion-results.json), [96-question interview set](ml/field-results.json) and [72-question set](ml/interview-results.json) now serve as regression checks. This version matched 102/128, 87/101, 87/96 and 68/72 respectively. The release being replaced scored 69/128, 56/101, 89/96 and 70/72. The older interview reports retain their original, earlier baseline commit. The [first interview comparison](ml/interview-initial.json), [earlier v3 results](ml/results-v3.json) and [past follow-up set](ml/results-v3-1.json) are retained for context.

## What runs in a tab

1. The [worker](public/profile-worker.js) reads [108 replaceable records](public/v3/evidence.json) with source URLs, public text and presentation metadata. The [career history](src/career.js) separates both Xeal appointments, the other roles and education. Source documents, private project files and training prompts stay out of the client.
2. A frozen [MiniLM-L6-v2 encoder](public/v3/NOTICE.txt) uses int8 linear weights, a blockwise 4-bit word table and 384-dimensional vectors. A [projection](ml/related.py) learns which public passages are related. The worker verifies a [half-precision snapshot](ml/snapshot.py) of public token states and vectors. It can recompute them if the file is missing, damaged or stale.
3. I trained [3 attention models](ml/dialogue-models.json) and combined them in one quantised ONNX graph. They see the question, current record vectors and up to eight earlier exchanges, including the actual order of cited records. The [conversation network](ml/dialogue.py) learns whether to name one to three sources, decline or defer to the token reader. Training [mixes](ml/discussion_data.py) topic changes, comparisons, numbered references, corrections, refusals, masked evidence and new temporary records. The browser has no question lookup table or project-specific keyword router.
4. The token reader uses [eight planners](ml/interview-models.json) over 72 core records. Each [planner](ml/model.py) reuses a 128-wide transformer block four times. They compare individual tokens, title and previous selection and can stop without citing anything. A [26,473-parameter GRU](ml/writer.py) can assemble 26 structured records from approved spans and connecting words. The worker checks field coverage, copied spans and direction of change. Other records and failed checks use the evidence verbatim. Headings, excerpts and chart explanations are edited content.
5. A [logistic model](src/learning.js) learns which subjects to bring forward. A [recursive least squares model](src/reading.js) learns a preference for shorter answers, technical detail, direct sources or charts. It updates from [local interactions](src/format.js), with reading time treated as weak evidence. A [layout network](src/layout.js) trained on [browser measurements](ml/measure_layout.py) sizes the text and graphics. Preferences affect the next presentation. They cannot change dates, underlying measurements or which evidence qualified for a submitted answer.

If a follow-up has no supporting evidence, the page can show links back to the immediately preceding study. Those links are labelled separately and stay out of the answer history.

Questions and preferences stay in memory in the current tab. The only on-page learning updates the reading models. Typing can preview evidence without storing the draft as a turn. The field allows 400 characters and the encoder supports up to 96 question WordPieces. Clear context forgets the conversation. [Adaptive view](https://ymrohit.com/#learning) can reset or turn off personalisation. Reloading clears both. Public files can be cached. External links open the sites named in the citations.

## Run the checks

Node 24 builds the static React page, seven studies and the Sites packaging. The [budget test](tests/payload.test.mjs) counts the entire uncompressed client against 50,000,000 bytes. The measured build is 41.95 MB in decimal units. The ordinary home page loads a subset of the files. The build fingerprints eight public binaries. The worker verifies cached copies before reuse and can share downloads across simultaneous tabs where browser locks are available. Blocked storage, interrupted loads and missing snapshots are covered by browser tests.

```sh
npm ci
npm run build
npm run test:sites
node --test tests/*.test.mjs
npm run preview -- --host 127.0.0.1 --port 4187
```

With that preview running, use Python as in [the training requirements](ml/requirements.txt) and Playwright 1.62 with Chrome, Firefox and WebKit. Set `CHROME` for a different Chrome executable or `PROFILE_URL` for a different preview. Local interception tests require a loopback address. The two earlier interview comparisons require the historical baseline in the Git checkout.

```sh
python tests/discussions.py --suite tests/sessions.txt
python tests/discussions.py --suite tests/visits.txt
python tests/discussions.py
python tests/interview_eval.py --fresh
python tests/interview_eval.py
python tests/interview_eval.py --regression
for check in counterfactual transfer snapshot offline visit readers adaptive \
    browser_v3 engines interface visual_records first_paint recovery summary \
    download returns timeline reading_paths reading_list starters stories study_pages cold_study
do
    python "tests/$check.py" || exit 1
done
```

To repeat the conversation comparison, serve the previous release from a second checkout at port 4291. The same Chrome version must run both sides.

```sh
mkdir -p .training
for suite in sessions visits discussions
do
    python tests/discussions.py --suite "tests/$suite.txt" --url http://127.0.0.1:4291/ --save ".training/previous-$suite.json"
    python tests/discussions.py --suite "tests/$suite.txt" --previous ".training/previous-$suite.json" --save ".training/comparison-$suite.json"
done
```

In a [substitution check](tests/counterfactual.py), eight edits to the underlying evidence changed all eight answers and removing those records produced eight declines. In a [transfer check](tests/transfer.py), the worker found nine of ten new fictional records in a shuffled collection and declined the other. It declined all ten questions when the records were removed. These are development checks for this particular profile. The [snapshot test](tests/snapshot.py) also compares 45 answers with and without a usable cache.

## Rebuild the data and models

The checked-in graphs are the measured release. I trained on an RTX 4090 with Python 3.13 and PyTorch 2.10. The [token reader](ml/release.py) and [conversation graph](ml/dialogue_release.py) have separate manifests. Full retraining uses CUDA. Platform and quantisation differences can change the predictions.

```sh
python -m pip install -r ml/requirements.txt
python ml/release.py
python ml/dialogue_release.py
python ml/release.py --retrain
python ml/dialogue_release.py --retrain
```

The last two commands build candidates under `.training/`. To verify packaging from existing checkpoints, run `python ml/dialogue_release.py --repack`. [Encoder export](ml/encoder.py) and [writer training](ml/writer.py) are separate.

Update [claims](ml/claims.txt), [spans](ml/spans.json), [research notes](ml/study-notes.txt), [display metadata](ml/presentation.txt), [figure dependencies](ml/figures.txt) and [opening stories](ml/features.txt) together. Run `python ml/corpus.py` to regenerate public evidence. The [measurement extractor](scripts/measurements.py) and [reproduction extractor](scripts/reproductions.py) check the hashes of their public inputs. Each accepts `--directory` for local copies and `--out` to compare a newly generated file with the checked-in data.

After changing the evidence, catalogue text, encoder or projection, rebuild the local preview, run `python ml/snapshot.py` against it and build again. Fit the layout separately with `python ml/measure_layout.py` and `python ml/layout.py --output src/layout.json`. Rebuild and check with `python ml/measure_layout.py --check`. Use a fresh reserve before reporting performance on a new release.
