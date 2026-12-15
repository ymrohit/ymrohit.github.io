# Rohit Yelukati Mahendra

[ymrohit.com](https://ymrohit.com/) is my portfolio and an experiment in running small neural models in a browser. It covers production engineering at Xeal Pharma, [KernelSmith](https://ymrohit.com/work/ouroboros-kernelsmith/), [Halo](https://ymrohit.com/work/halo/), [NeurIPS reproduction studies](https://ymrohit.com/work/neurips/), [Hugging Face writing](https://ymrohit.com/#writing) and [PyTorch Docathon 2026](https://docs.pytorch.org/docs/docathons/docathon-leaderboard-2026.html).

Ask about my strengths, then ask for more detail on the second example. The answer uses the order you saw. Alternatively, spend time reading about GPU performance or production software and return to the top. The opening story and supporting examples can change as you read.

## How well does it answer interview questions?

I compared [the previous site](https://github.com/ymrohit/ymrohit.github.io/tree/de903129e37a25f89338d6d28f105fa0ad465e67) with this release on [96 questions](tests/field.txt) in headless Chrome 156. The [full report](ml/field-results.json) includes both sets of answers, source IDs, per-question timings and asset hashes.

| Measure | Previous | Current |
| --- | ---: | ---: |
| Exact source sets, including correct declines | 53/96 | **89/96** |
| Exact sources for answerable questions | 36/76 | **69/76** |
| At least one expected source | 57/76 | **74/76** |
| Answerable questions incorrectly declined | 14 | **2** |
| Correct declines without supporting evidence | 17/20 | **20/20** |
| Median inference time after loading | 24 ms | 44 ms |

The model missed a hiring committee briefing and a location question after a change of subject. Five other answers added, omitted or substituted evidence. In one case it gave three strengths when the question also asked about a gap. A source link identifies the basis for a statement. It cannot independently verify a résumé claim.

I wrote and reviewed the interview prompts and reference sets. An offline MiniCPM model suggested alternative phrasings. I fixed the second set before the last round of training. It includes short prompts, typos, follow-ups, switches of subject and questions outside the public record. None of its questions exactly matched a training prompt after normalising case and punctuation. Related phrasings and topics do occur in training.

Exact scoring compares unordered source IDs with one reference per question. Unsupported questions require an empty selection. Overlap allows other sources. These are small, author-designed tests of a specific portfolio. They measure source selection. They do not measure prose quality, predict recruiter opinions or isolate the effect of any one architectural change. Both the models and the coverage of public records changed. The timings are from one desktop machine with one WASM thread. Phone viewport checks cover layout only.

The first [72-question comparison](ml/interview-initial.json) went from 26 to 63 exact matches. Its misses informed further training, so the final [70/72 result](ml/interview-results.json) is a regression check. The initial [model manifest](ml/interview-initial-models.json) is preserved. The final browser release also matched 43/45 recruiter development cases and 242/244 earlier cases. Older experiments are archived in [the original v3 comparison](ml/results-v3.json), [the 40-question follow-up](ml/results-v3-1.json) and [the earlier conversation test](ml/results.json).

## What runs in a tab

1. **Public evidence.** The [worker](public/profile-worker.js) reads [72 replaceable records](public/v3/evidence.json). Each carries text and a source. The PDF, private project files, training prompts and visitor data are excluded from these records. The site's [professional history](src/career.js) separates four appointments, including both Xeal roles, from education. The public profile doubles as a one-page print view.
2. **Language and retrieval.** A frozen [MiniLM-L6-v2 encoder](public/v3/NOTICE.txt) uses int8 linear weights, a blockwise 4-bit word table and 384-dimensional vectors. A [learned projection](ml/related.py) was trained on 13,855 positive examples. A checksummed half-precision snapshot stores token states and vectors for public content. If the inputs change or the file is damaged or missing, the browser computes them again.
3. **Source selection.** Eight [planners](ml/model.py) share this encoder. Each has a 128-wide, four-head transformer block reused four times. They compare the question with every record, including title, token alignment and context from the last answer. The [ensemble](ml/ensemble.py) averages scores at each step and can stop before selecting any record. It can choose up to three distinct sources. Training includes unrelated context, masked evidence, numbered references, requested example counts and unsupported questions. There is no per-project classifier or keyword router.
4. **Writing.** A [26,473-parameter GRU](ml/writer.py) can assemble 26 structured records from approved spans and connecting words. The worker checks copied spans, field coverage and direction of change. For unstructured records or failed checks it quotes the source. Overview headings, shorter excerpts, chart labels and story text are edited content. The page never runs a general-purpose text generator.
5. **Reading preferences.** A separate [online logistic model](src/learning.js) updates a preference vector from the public items a visitor opens, skips, pauses on or receives in an answer. Longer pauses are weak signals. The model ranks projects, stories, reading, examples within a role, and the order of already selected evidence. A draft can preview evidence without updating preferences. An example attached to a skill must name that exact term in its own public record. Dates, job titles, underlying claims and the set of cited answers stay fixed.
6. **Presentation.** A [small layout network](src/layout.js) predicts column widths from text lengths, viewport dimensions and the chart elements in a submitted answer. Training used [27,456 Chrome measurements](ml/measure_layout.py) over 208 examples and 12 screen sizes. I reserved 41 examples from the fit. The [objective](ml/layout.py) penalises clipping, scrolling, cramped charts and long answers. In 656 follow-up comparisons across 16 screens the graph area averaged 362 pixels wide against 351 with fixed splits. Answers averaged about three pixels taller. This is a rendering check, without usability survey data. Small screens show evidence inline.

The [charts](src/Benchmarks.jsx) show recorded measurements. The kernel plot uses [69 operators measured five times](https://github.com/ymrohit/ouroboros-kernelsmith/blob/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/rebench_stability_v2.json). The in-browser models run live. The GPU experiments were run elsewhere.

**Privacy and limits.** Questions stay in the current tab. The site sends no question or preference telemetry. Its assets load from the same origin. Following links opens their destinations. The input allows 400 characters and the encoder accepts up to 96 question WordPieces and 78 per titled record. Follow-ups receive only the previous selection. Clear context drops that selection. [Adaptive view](https://ymrohit.com/#learning) can pause or reset learning. Reloading clears preferences. The answer models are frozen during a visit. Reading time is an imperfect proxy for interest.

## Reproduce the checks

Node 24 builds the static React page, a script-free version, seven studies and the Sites packaging. The [build test](tests/payload.test.mjs) caps the entire uncompressed client directory at 50,000,000 bytes. This release is about 38.35 MB including ONNX Runtime Web, weights, text, fonts and media. A normal visit uses a subset of the files.

The build calculates SHA-256 fingerprints for seven public binary files. The worker checks each cached copy before reuse. Where supported, a browser lock lets simultaneous tabs share downloads. If storage is blocked or cleared, inference still works after a fresh download. [The return-visit test](tests/returns.py) checks the transfer budget across five navigations, verifies all retained files against the build and checks that each new view starts without learned preferences. It also tests damaged storage, blocked storage and two tabs in parallel on a local preview. Progress reflects decoded bytes of those seven files. If startup makes no measurable progress for 90 seconds, Retry can resume the queued question. Editing the question cancels that submission.

```sh
npm ci
npm run build
npm run test:sites
node --test tests/*.test.mjs
npm run preview -- --host 127.0.0.1 --port 4187
```

The browser tests use Python with Playwright 1.62 and local Chrome. Set `CHROME` for a different executable. Install the Playwright Firefox and WebKit browsers for cross-engine checks. Set `PROFILE_URL` for another preview. The historical comparison requires a local preview and the baseline commit in Git history.

```sh
python tests/interview_eval.py --fresh
python tests/interview_eval.py
python tests/interview_eval.py --regression
python tests/counterfactual.py
python tests/transfer.py
python tests/snapshot.py
python tests/offline.py
python tests/visit.py
python tests/readers.py
python tests/adaptive.py
python tests/browser_v3.py
python tests/engines.py
python tests/interface.py
python tests/visual_records.py
python tests/first_paint.py
python tests/recovery.py
python tests/summary.py
python tests/download.py
python tests/returns.py
```

The [substitution check](tests/counterfactual.py) shuffles records and changes eight facts in memory. The browser followed all eight edits and declined all eight queries after removal. The [transfer check](tests/transfer.py) inserts ten explicitly named fictional records locally. It selected nine exactly and declined the other. With those records absent it declined all ten. This narrow check cannot establish generalisation to unrelated sites. The [snapshot check](tests/snapshot.py) compares all 45 development answers with and without an intact cache.

## Rebuild the models

The checked-in graphs are the tested release. Training used Python 3.13, PyTorch 2.10 with CUDA 13 and an RTX 4090. The layout model and relatedness projection train on CPU. The [manifest](ml/interview-models.json) specifies planner seeds, dimensions, curricula and row counts. Running the audit alone checks training coverage, labels and both reserved sets. The full replay writes candidate graphs under `.training/`. Floating point and quantisation differences across platforms can affect predictions.

```sh
python -m pip install -r ml/requirements.txt
python ml/release.py
python ml/release.py --retrain
```

[Encoder export](ml/encoder.py) and [writer training](ml/writer.py) are separate. Edit [claims](ml/claims.txt), [copy spans](ml/spans.json), [display metadata](ml/presentation.txt) and [opening stories](ml/features.txt) together when changing the public evidence. Run `python ml/corpus.py` to produce the public file. Its exporter omits the training examples in the fifth field.

To prepare a new release, stage the candidate `.training/interview.onnx` as `public/v3/planner.onnx` and `.training/related.onnx` as `public/v3/related.onnx` in a working tree. Rebuild and serve the preview. Run `python ml/snapshot.py` after changing evidence, catalog text, the language encoder or projection, then rebuild. To fit the layout again, run `python ml/measure_layout.py` followed by `python ml/layout.py --output src/layout.json`. Rebuild and check it with `python ml/measure_layout.py --check`. Compare the exported graphs with fresh, independently reserved questions before making new performance claims.
