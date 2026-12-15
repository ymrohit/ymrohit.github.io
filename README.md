# Rohit Yelukati Mahendra

[ymrohit.com](https://ymrohit.com/) is my portfolio and a browser experiment in answering questions about professional work. It covers production AI at Xeal Pharma, [eight Halo entries](https://huggingface.co/spaces/YMRohit/halo-competition-entries), [five NeurIPS hackathon studies](https://huggingface.co/datasets/Neurips-2026-MLIntern-Repro/neurips26-repro-agent-trace), [ICML reproduction logbooks](https://huggingface.co/YMRohit/collections) and [PyTorch Docathon 2026](https://docs.pytorch.org/docs/docathons/docathon-leaderboard-2026.html).

## Profile Reasoner v3

The experiment asks whether repeatedly applying the same transformer block can help a small model choose evidence in a browser. The shipped version uses three planners that share one frozen language encoder. Each planner has its own learned weights and reuses its transformer block four times. The planners jointly decode a sequence of source pointers. The model can stop with an empty answer.

The current planner selected the exact expected source set on **33 of 40** [new visitor questions](tests/visitor.txt). The [previous release](https://github.com/ymrohit/ymrohit.github.io/tree/0c1619aca3edd73395914b8fc996f2ecae03276a) scored 33 as well. Under the same Chrome harness, both had a median answer time of 24 ms after setup. The updated planner correctly declined six of seven unsupported requests, up from five. Both surfaced a database credential in response to an Azure certification question. These are small, author-designed tests. A matching record can still leave part of a question unanswered.

[All 40 predictions for both versions](ml/results.json) include the planner hashes. None of these questions matched a training example after case and punctuation normalization. I used the original 60 questions and 108 development questions as regression checks while selecting the update. The updated model scored 160/168 on that combined set in the Python harness and the previous version scored 157/168.

### Interactive experiments

* [Change a fact](https://ymrohit.com/#lab) runs inference twice. The worker re-encodes a temporary copy of the public evidence after changing or removing a record, then disposes of the copy. The simulation has no citations.
* The role comparison processes at most 12 short requirements, one at a time, without conversation history. It displays selected public records and a separate check of which words appear in the text. That lexical check cannot establish equivalence, proficiency or job fit.
* [Teach this page](https://ymrohit.com/#learning) uses [online logistic regression](src/learning.js) to select an article from [32 Hugging Face links](https://ymrohit.com/#writing). Topic vectors are unit-normalised. Each explicit interaction takes a gradient step at rate 0.85 and decays existing weights by 10%. Opens count as positive examples, skips as negative. The model remembers the last 16 distinct article URLs opened or dismissed. Recommendations are heuristic and have no measured user satisfaction score. Disable, reset or reload to clear the state. No preferences are saved to browser storage. No questions or job descriptions are used for training.
* The [benchmark explorer](https://ymrohit.com/#benchmarks) uses the published Halo reports and the [pinned KernelSmith stability file](https://github.com/ymrohit/ouroboros-kernelsmith/blob/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/rebench_stability_v2.json). It displays recorded measurements. The [project studies](scripts/studies.mjs) build to seven standalone HTML pages that work without JavaScript.

### How it works

1. The worker loads [64 evidence records](public/v3/evidence.json), including professional highlights and source links. The raw CV stays outside this repository. A new session encodes the records in batches of eight. Only assets from this site are fetched.
2. A frozen [MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) encoder supplies 384-dimensional representations for questions and records. The exported network uses int8 linear weights and a separate blockwise 4-bit word table. The original vocabulary contains 30,522 WordPieces.
3. Each [planner](ml/model.py) sees contextual token alignment, token equality, sentence and title similarities, and the previous answer’s source membership. It uses four attention heads, a width of 96 and a learned mix of the initial and recurrent state. All records are considered without document-specific output classes. Input order is immaterial to the architecture, though the quantized encoder can vary with batch padding.
4. The [ensemble](ml/ensemble.py) averages next-pointer scores before every selection. There are up to three evidence pointers, with a learned stop symbol and a mask against repeat selections. There are no topic-specific branches in the browser. Training deliberately removes supporting records, injects unrelated history, and includes unsupported questions.
5. A [26,473-parameter GRU](ml/writer.py) generates linking words and copy pointers for 27 records with structured annotations. Its synthetic training examples describe grammatical structures. It cannot generate arbitrary vocabulary. The [worker](public/profile-worker.js) checks the fields against their source text, coverage and direction of change. For unstructured records or a failed check the worker quotes the record. The output is constrained, with a separate citation per passage. A citation identifies what the model used. It does not prove relevance or independently verify a CV claim.

The question and prior record IDs stay in the tab. Clear context drops the previous IDs. No remote inference or telemetry is used. Following a source opens its destination. Limits include 42 question tokens, 78 tokens per titled record, a single prior selection, fixed depth, and no free-form long answer generation. Longer questions receive a request to shorten them. These models are trained for this subject. Generalization to unrelated portfolios is untested.

### Original v3 comparison

These measurements refer to the earlier release. The results do not isolate an advantage from recurrence. The ensemble uses more inference compute and multiple training runs.

The browser comparison ran in headless Chrome 156 on one local workstation using one WASM thread. Median times cover inference after initialization. A mobile viewport test checks layout only. The payload is 19,666,804 bytes for the model graphs, word table, vocabulary and writer vocabulary. ONNX Runtime Web adds about 11.28 MB before HTTP compression, plus the separate evidence file and page assets.

| Browser model | Exact source sets | Correct refusals | Median answer time |
| --- | ---: | ---: | ---: |
| Single pass | 46/60 | 10/12 | 17 ms |
| Four distinct blocks | 46/60 | 10/12 | 18 ms |
| One block reused four times | 45/60 | 9/12 | 18 ms |
| Three recurrent planners, original | 50/60 | 9/12 | 25 ms |

[Questions](tests/unseen.txt) · [All predictions and planner checksums](ml/results-v3.json) · [Browser comparison](tests/compare.py)

The test measures unordered source IDs, including exact abstentions. It gives no partial credit and does not measure prose quality. These are author-designed questions on familiar subject matter, with no exact training question duplicates after normalization. The test is now public. Use fresh questions for future claims. The 108 development questions guided iteration and model selection. The original model matched 107 of those, including the 16 initial regression questions.

The ensemble missed three valid requests about mentoring, Build Small and Gemma tokenization. Four answers had extra or missing sources. Three unsupported requests returned tangential records about clinical software, degrees and coding scores. No personal medical information is in the corpus. The model can still mistake a related topic for an answer.

In [eight in-memory substitutions](tests/counterfactual.py), both releases followed all eight changed values after the records were shuffled. Removing the sources led to seven refusals in the original release and eight in the current release. No removed value appeared.

### Run and verify

Node 24 builds the static site. The build copies ONNX Runtime assets from the locked package tree. Keep the local site running for browser tests in a second terminal.

```sh
npm ci
npm run build
npm run test:sites
node --test tests/*.test.mjs
npm run preview -- --host 127.0.0.1 --port 4187
```

The tests use Python with Playwright and Chrome. Set `CHROME` if Chrome is installed elsewhere. Use `PROFILE_URL` to target a different preview.

```sh
python tests/browser_v3.py
python tests/visit.py
python tests/offline.py
python tests/counterfactual.py
python tests/probe.py tests/visitor.txt
```

### Rebuild the models

Run from the project root. The training environment used Python 3.13 and PyTorch 2.10 with CUDA 13 on a single RTX 4090. The [pinned dependencies](ml/requirements.txt) are separate from the web build. The encoder downloads its pinned revision from Hugging Face unless already cached. The curated supervision is included, so generating new teacher suggestions is optional. No teacher model runs in production.

```sh
python -m pip install -r ml/requirements.txt
python ml/encoder.py
python ml/corpus.py
python ml/writer.py
python ml/train.py --name selection470 --seed 470 --standard
python ml/train.py --name selection1917 --seed 1917 --standard
python ml/train.py --name balancedloop --seed 470
python ml/train.py --name balancedone --seed 470 --depth 1
python ml/train.py --name balanceddense --seed 470 --depth 4 --untied
python ml/ensemble.py selection470 balancedloop selection1917
```

The standard curriculum has 9,611 rows. The balanced curriculum adds 880 paired exclusion examples. Each comparison planner uses that balanced curriculum for 21 epochs with seed 470. Two other ensemble members use the standard curriculum. The single-pass and shared-block planners each have 198,180 trainable parameters. Four distinct blocks use 422,532. The separate encoder is frozen throughout. Training and quantization can vary by platform. New candidate checkpoints stay in `.training/`. The tracked graphs are the actual release artifacts.

Use the browser harness to compare candidates before replacing the tracked planner. The first result is the current site. Remaining models are substituted locally in separate browser sessions.

```sh
python tests/compare.py tests/unseen.txt .training/balancedloop.onnx .training/balancedone.onnx .training/balanceddense.onnx
```

To update the facts, edit [claims.txt](ml/claims.txt) and the optional [copy spans](ml/spans.json), then run `python ml/corpus.py`. The fifth field in each claim supplies training examples and is omitted from the browser data. New facts can change retrieval and warrant regression checks. The encoder license and changes are recorded in [NOTICE](public/v3/NOTICE.txt).
