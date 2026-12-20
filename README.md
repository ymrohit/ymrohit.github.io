# Rohit Yelukati Mahendra

[ymrohit.com](https://ymrohit.com/) is my portfolio and a working example of small neural models running in a browser. It brings together production engineering at Xeal Pharma, [PyTorch Docathon 2026](https://docs.pytorch.org/docs/docathons/docathon-leaderboard-2026.html), [open source](https://github.com/ymrohit) and my [writing and research](https://ymrohit.com/#writing).

**[Interview my CV offline](https://ymrohit.com/offline/)**. Open the page online and wait for “Ready to go offline”. Disconnect, keep the tab open and ask “How much memory did Halo save?” Then ask “Was it faster?” The second question leaves out the project name. The reader can use the previous answer to find the measurements for throughput and elapsed time. Try a different project or ask about a result I haven’t published.

The [demo](src/Offline.jsx) uses the same reader, charts and evidence as the homepage. The status follows the browser’s connection signal. There is no connection probe. Questions stay in memory and sharing sends only the public title and link. Opening a fresh page, reloading or visiting a source can require a connection. The [browser test](tests/offline_demo.py) disconnects Chromium, counts requests during both questions, checks the figures and tests the share payload, history and an interrupted load.

Start with [three results](https://ymrohit.com/) or open the [two-page CV](https://ymrohit.com/rohit-yelukati-mahendra-cv.pdf). Both work before the model loads. The CV is built from the public [career summary](https://ymrohit.com/cv/). A comparison on the opening screen lets you replay the wait for a production page to open before and after an engineering change.

Try “What are your biggest achievements?” Then open a numbered result or ask “Why does that matter?” You can switch to a plain explanation, follow a citation or return to a previous answer with Back. Ask “Can I read your articles?” to see the source material behind the visual studies. The page learns from what you open and the level of detail you choose.

## Four experiments you can inspect

| Open a chapter | What to look for |
| --- | --- |
| [Profile Reasoner, one follow-up across three topics](https://ymrohit.com/work/profile-reasoner/) | Change the previous topic and compare the earlier list reader with the conversation reader that runs on the homepage. The [recorded replies](public/work/profile-reasoner/trials.json) include every miss. |
| [Halo on Inkling-2-Mini](https://ymrohit.com/work/halo/) | Over 200 updates on one H200, peak GPU memory fell from 53.63 GiB to 22.66 GiB (57.74%). Warm throughput fell 3.05%. The full job finished 1.51% sooner. See [the tile layout](https://ymrohit.com/#halo/tiles) and [paired timing records](https://ymrohit.com/#halo/timing). |
| [KernelSmith, where the compiler wins](https://ymrohit.com/#kernels/shape-grid) | Move across 816 shape and precision tests. The losses cluster around a particular shape. The [seed comparison](https://ymrohit.com/#kernels/seeds) shows why it is hard to rank the training variants. |
| [NeurIPS reproduction hackathon, loss curves](https://ymrohit.com/#neurips/curves) | Inspect 6,003 readings at three learning rates. A higher rate moves the loss peak earlier. The [counterexample](https://ymrohit.com/#neurips/cycle) explains how a policy sequence can get stuck. |

I also created [OpenSceneSense](https://ymrohit.com/work/openscenesense/), a [Python package](https://pypi.org/project/openscenesense/) for timestamped video analysis. Compare its frame budget with the [local Ollama edition](https://ymrohit.com/work/openscenesense-ollama/).

My [OUROBOROS article](https://huggingface.co/blog/YMRohit/ouroboros), [Kernel Mint article](https://huggingface.co/blog/YMRohit/ouroboros-kernel-mint) and [Halo report](https://ymrohit-halo-competition-entries.static.hf.space/opt-inkling.html) provide the background. The plots use recorded measurements. The [69 stability results](https://github.com/ymrohit/ouroboros-kernelsmith/blob/b0e8e49f18e94cea21cdb05a3e298b08240dd2ee/reports/rebench_stability_v2.json) come from five runs each on an H200. They are a separate experiment from the shape sweeps.

Scroll through an open study to follow the adjacent figure. On narrow screens the graphics sit in the text. Chapter headings link to public fragments you can share. Eight [static studies](scripts/studies.mjs) and the printable profile work without JavaScript. A changed record invalidates figures depending on that version of its evidence.

## How has the site changed since launch?

I rebuilt [the first public release](https://github.com/ymrohit/ymrohit.github.io/tree/3c435dd8f7f8f2f0cff0acc16faecb22961c6305) and seven later milestones, including the first V3. Each ran its original worker, model and public records in a fresh Chrome context. Once the files loaded I took the browser offline. I wrote [20 three-turn conversations](tests/launch.txt) on 16 topics all the releases had in common and froze the [topic key](tests/launch-topics.json) before running them.

| Release | Records | All 60 | First questions / 20 | Follow-ups / 40 | Correct declines / 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Launch · `3c435dd` | 67 | 25 | 7 | 18 | 3 |
| August update · `af0d40f` | 98 | 11 | 2 | 9 | 3 |
| First V3 · `0c1619a` | 64 | 44 | 16 | 28 | 9 |
| New planners · `145a913` | 72 | 45 | 19 | 26 | 9 |
| Dialogue · `0556060` | 108 | 46 | 18 | 28 | 10 |
| Early reader · `94e9a51` | 108 | 46 | 18 | 28 | 10 |
| List reader · `735d5b8` | 108 | 46 | 18 | 28 | 10 |
| Conversation reader · `dcda6a9` | 108 | 51 | 18 | 33 | 10 |

[Inspect each turn](https://ymrohit.com/work/profile-reasoner/#questions) or open the [source selections and file hashes](ml/launch-results.json). The latest worker matched 26 more questions than launch. After three versions tied at 46, it gained six follow-ups and lost one. It recovered a question about Dax dashboards. On a later switch to the Django platform it added a second topic and lost the point. Seven of the nine remaining misses were follow-ups.

The launch worker used different record IDs, and many newer projects didn't exist in August. The test groups records by subject. A match requires the whole expected set of topics without extras. Several citations for the same topic count once. Any unlisted ID counts as an extra, even on a question the model should decline. I checked the actual replies for successful declines. The ten unsupported requests are part of the 60. Every version gets its own previous selections, with the context format its interface supported. This compares the whole evidence selection system, including changes to its records. It does not measure writing quality, satisfaction or an isolated effect of training.

I kept the original key after reviewing the replies. A [separate sensitivity check](tests/launch.test.mjs) groups the older browser router with the portfolio and the independent verification record with KernelSmith. That changes the endpoints from 25 and 51 to 26 and 52, leaving the gain unchanged.

## How often does the current worker choose the exact sources?

The 144-turn test below is a separate development check on the full modern evidence set. It uses exact record identifiers and includes projects added after launch. The oldest release containing every reference is `0556060`. The last four milestones have the required records. I compare the earliest of those with today’s worker. The shared 60 and the modern 144 have different questions and scoring rules.

I ran the [first release with all 108 records](https://github.com/ymrohit/ymrohit.github.io/tree/05560602e73a4241d2d4b663b53363706ce22d41) and this version in headless Chrome 156.0.8078.79 against the same [36 conversations](tests/sessions.txt). The [complete comparison](ml/session-results.json) includes both sets of answers, the source selections, timings, reference sets and SHA-256 fingerprints.

| Measure | First with 108 records | Current |
| --- | ---: | ---: |
| Exact source sets or correct declines | 122/144 | 144/144 |
| Follow-up matches | 91/108 | 108/108 |
| Numbered references | 15/18 | 18/18 |
| Exact sources for answerable questions | 107/127 | 127/127 |
| Answerable questions declined | 11/127 | 0/127 |
| Unsupported questions declined | 15/17 | 17/17 |
| Median response time after loading | 13 ms | 52.5 ms |

For each turn I compared the complete unordered set of selected records with one reference set. An unsupported request required an empty selection. A position such as `@1.2` means the second record in that version's first answer. A missing position counts as a miss. Each worker used its own previous predictions, with no correction between turns. The comparison runs before optional presentation reordering. Separate [answer](tests/readers.py) and [article tests](tests/reading_list.py) check that follow-ups respect the personalised order on screen. After a reading list appears, the page passes the three displayed references to the next turn.

The [earlier reader](https://github.com/ymrohit/ymrohit.github.io/blob/f2edc592eeef3449b36dd7f36055f7a5f6b1aaec/ml/session-results.json) scored 142/144. It returned the wrong item from an earlier list, then both results when asked for the first of a pair. The list reader fixed both, and this release retained those selections. Opening a numbered result directly still uses the displayed item, even while the model loads.

The other comparisons below use the same 108-record baseline and exact-set scoring rule.

| Scripted check | First with 108 records | Current |
| --- | ---: | ---: |
| [Conversation tasks](ml/visit-results.json) | 102/128 | 123/128 |
| [Dialogue tasks](ml/discussion-results.json) | 87/101 | 100/101 |
| [Interview questions](ml/field-results.json) | 87/96 | 95/96 |
| [Recruiter questions](ml/interview-results.json) | 68/72 | 72/72 |

Across the five development sets, the worker kept the 466 original matches and added 68, reaching 534/541. It preserved the list reader’s source order, answers and actions on all 541 checks. It declined all 80 unsupported prompts. [Inspect the seven misses](https://ymrohit.com/work/profile-reasoner/#checks) to see both the expected and selected records. These are regression tests I used to develop the site. Some tasks have several defensible answers. The [conversation audit](ml/dialogue_release.py) and [compact model audit](ml/visitor_release.py) check for exact overlap with the relevant test files after normalising case and punctuation. Training covers similar questions. I also used a local MiniCPM model to vary wording. The five scores describe source selection on these examples. They cannot measure visitor satisfaction, writing quality or the truth of a résumé claim. The website collects no visitor questions for training.

### Where follow-ups still fail

I checked [references to lists](tests/references.py) with the same earlier items in different orders. The worker at `f2edc59` selected 74/106 correct items, the list reader selected 100/106 and the conversation reader selected 102/106. The new reader matched 134 of 135 control decisions. The other question asked whether two projects were team efforts. The earlier answer repeated both project descriptions. Neither passage establishes who worked on the projects, so I now require an explicit decline. The [original control prompts](tests/cases/order-safety.txt) are unchanged. [UI checks](tests/positions.py) compare headings and URLs with the numbered items on screen.

On [32 indirect follow-ups](tests/cases/indirect.txt) I asked for a detail without repeating the name in the opening question. The [list reader](ml/indirect-735d5b8.json) kept the intended source alone on both turns in 12 conversations. The [prototype](ml/conversation-20261218.json) reached 28, gaining 17 and losing one about Inkling. The [current reader](ml/indirect-results.json) reached 29, retaining all 12 earlier matches. It missed the UKPostCodeIO language, OpenSceneSense Ollama audio support and the weather tool’s terminal interface. Another 32 prompts include changes of topic and requests for missing details. They have no single expected answer and stay outside the score.

### Can the reader keep track of “that”?

In the [interactive study](https://ymrohit.com/work/profile-reasoner/#example) the earlier reader answered with Kernel Mint’s 30 cases after three different openings. The current one selects 97 tests for NHS reporting, 30 for Kernel Mint and declines when the record lists tools without a count.

I trained models to identify a reference to an earlier subject, check the supporting words, and ask for clarification when two subjects fit. The browser compares the span with and without its title and checks it against an independent token comparison. A follow-up about the GPU in a long Inkling training run now selects the H200 evidence. The previous reader and the original prototype both quoted the RTX 4090 decoder check.

The [18 December experiment](ml/conversation-20261218.json) fixed a prototype before I wrote two sets of 30 follow-ups. The prototype scored 53/120 on supported attempts. I used its errors to revise the reader, then [reran both public workers](tests/reader_replay.py) on 20 December. These are development results on repeated prompts.

Each question followed two records with different answers and a third missing the detail. Both workers used their own first answers. Those answers matched on all 180 conversations. I alternated the workers’ order in two offline Chrome contexts. Times refer to the follow-up after loading on one desktop.

| Conversational openings | List reader | Conversation reader |
| --- | ---: | ---: |
| Right record on both turns and requested phrase in reply | 13/120 | 55/120 |
| Any citation when the detail was missing | 28/60 | 22/60 |
| Passed all three contexts | 0/60 | 10/60 |
| Median warm follow-up | 18 ms | 114.5 ms |
| 95th percentile | 59.05 ms | 222.2 ms |

A pass needs the right opening, the intended record alone, the target phrase and no unrelated action. The new reader kept all 13 prior hits. Of 65 misses, 15 started on the wrong record, 29 gave no source after a correct opening and 21 picked other or extra evidence. I flag every citation on an absent detail for review. Some are helpful alternative records. A strict decline needs a correct opening followed by no citation, clarification or action. I wrote the tests myself. Their topics and wording can overlap with training, and they give no measure of visitor satisfaction.

The [opening tests](ml/opening-results.json) reuse the same 120 supported cases. Naming the exact title gave 73 matches. Opening a competing subject before the title gave 70. Removing the last question mark from the conversational prompts cut matches to 32. On [24 two-topic conversations](ml/branch-results.json), 17 returned to the earlier topic, up from four, and 17 switched successfully to a new one, down from 18. The model asked for clarification 16 times. It resolved either option by button and typed reply each time.

Giving the previous title more weight in an earlier experiment reached 62/120 but cut routine matches from 534 to 510 of 541. A separate typing experiment reached 15/18 on informal follow-ups. Both remain offline.

I also [changed or removed evidence](ml/grounding-results.json) in private temporary copies. I supplied the prior subject and rebuilt the vectors for every edit. The new reader gave the right original and replacement value in 29/40 pairs and never repeated the replaced value. Removing an answer sentence still led to a citation in 15/66 cases, down from 31/66. These checks isolate grounding with a known subject.

[Inspect the paired replies](public/work/profile-reasoner/trials.json) or run `node --test tests/conversation-study.test.mjs`. The [scorer](scripts/conversation-metrics.mjs) checks worker and model fingerprints, opening text, evidence, individual targets and question order. The web page loads only aggregate counts. Test questions, transcripts and expected results are excluded from the inference worker.

### Response time on a slow connection

[Cold-load tests](tests/arrivals.py) use separate, fresh phone-sized Chrome sessions and an 80 ms delay on a single shared link. They charge uncompressed bytes and submit the question two seconds after navigation. The clock for the answer starts on submission.

| Cold link | Correct by deadline | Median for the 19 early answers | Longest early answer |
| --- | ---: | ---: | ---: |
| 5 Mbps | 19/20 in 3 seconds | 1,580 ms | 1,600 ms |
| 10 Mbps | 19/20 in 2 seconds | 29 ms | 51 ms |

The compact reader deferred the request for unpublished report timings on both links. I counted both deferrals as misses. Feedback on submission appeared within 14 ms in this run. These are local simulations in Chrome 156 on a desktop CPU with other browser checks running. Real hardware, network contention and how soon somebody asks a question will affect the result.

## What runs in a tab

1. The [worker](public/profile-worker.js) reads [108 replaceable public records](public/v3/evidence.json). A record can carry a reviewed explanation, example and reason the result matters. A digest binds each reading to its source text and URL. Editing or withdrawing the record invalidates the old reading. The two Xeal appointments, research post, ML contract and degrees are separate in the [career history](src/career.js).
2. The [quick reader](public/first-reader.js) runs native JavaScript while WebAssembly loads. Three subword encoders independently score questions against the current records. A convolutional tagger proposes boundaries between two questions, and a sparse classifier recognises some requests to reread the last result. Uncertain cases wait for full inference. The compact binary and inference script together fit in 750 kB. The page, worker, vocabulary and sources are additional downloads.
3. A frozen [MiniLM-L6-v2 encoder](public/v3/NOTICE.txt) uses int8 linear weights, a blockwise 4-bit word table and 384-dimensional vectors. A [projection](ml/related.py) learns which passages are related. The worker verifies a [snapshot](ml/snapshot.py) of public token states and vectors. It can recompute them if the file is missing, damaged or stale.
4. The [conversation graph](ml/dialogue-models.json) contains two groups of three attention models. They consider the question, public records and up to eight previous exchanges, including the actual order of cited items. The second group can revise a selection when the scores are sufficiently separated. The [training](ml/discussion_data.py) includes comparisons, corrections, older references, topic changes, masked evidence and temporary records. An independent [classifier](ml/response_mode.py) assesses scope and distinguishes clarification, evidence, examples, technical details and navigation. A second, spelling-aware retriever can recover a missed topic. Optional spelling suggestions leave the original input intact. For references to a list, a [64,510-parameter reader](ml/list_reader.py) uses the encoder’s word representations and the order of items in earlier answers. It can narrow an existing selection to one previously displayed item. It cannot turn a decline into a selection. Its [export](ml/list-model.json) takes 271,989 bytes.
5. The optional [conversation reader](ml/reader-release.json) packs eight model blocks and a difference file against the existing encoder. The browser authenticates the 1,117,529-byte file, decompresses 1,352,806 bytes and verifies the reconstructed graph. Moving the parameters out of JavaScript saved about 410 kB without changing their values. The [packing test](tests/reader-package.test.mjs) checks each block. A missing file, invalid digest or unavailable decoder leaves the previous planner usable. Choosing a subject repeats the evidence check and can still produce a decline.
6. For harder selections the token reader uses [eight planners](ml/interview-models.json) over 72 core records. Each [planner](ml/model.py) reuses a 128-wide transformer block four times. A [26,473-parameter GRU](ml/writer.py) can assemble 26 structured records from approved spans and connecting words. The worker checks field coverage, quoted text and direction of change. It can fall back to the original record. The plain explanations, source descriptions, chart narratives and opening highlights are editorial.
7. A [logistic model](src/learning.js) learns which subjects to bring forward. [Recursive least squares](src/reading.js) estimates preferences for summaries, technical detail, sources and charts. A [kernel regressor](src/depth.js) lets explicit requests for a reading style influence closely related results. Choices fade as you read. A [layout network](src/layout.js) trained on browser measurements sizes the columns. Personalisation can reorder examples while preserving the selected evidence and the order of explicit subquestions.

If the answer lacks evidence, the page can keep the earlier topic visible under a separate label. An unconfirmed detail can retain a previously cited subject for the next turn. It adds no new citation. “Edit question” restores the wording without submitting it.

Questions and preferences stay in memory in the current tab. The only on-page learning updates the reading models. Typing can preview evidence without storing the draft as a turn. The field allows 400 characters and the encoder supports up to 96 question WordPieces. Clear context forgets the conversation. [Adaptive view](https://ymrohit.com/#learning) can reset or turn off personalisation. Reloading clears both. Public files can be cached. External links open the sites named in the citations.

## Run the checks

Node 24 builds both React entry pages, the public CV, eight studies and the Sites packaging. The [budget test](tests/payload.test.mjs) counts the entire uncompressed client against 50,000,000 bytes. The complete static build occupies 49,722,687 bytes, including the error page and routing configuration. Two local [cold navigations](tests/download.py) each used 27 requests. The homepage loaded 48,486,493 decoded body bytes and the offline demo loaded 48,483,989. The test matches each response with a browser timing entry from the page or its worker. It counts preloaded images even when Chrome reports a zero transfer size. It reports encoded bodies separately from estimated header overhead. The homepage never requests the study transcripts. The comparison page works offline once loaded, including its topic switch and release inspector. Downloading the complete trial file is a separate request. The build fingerprints thirteen public binaries. The worker verifies cached copies before reuse and can share downloads across simultaneous tabs where browser locks are available. The worker waits up to 1.2 seconds for optional downloads after the required files are ready. [Delayed helper tests](tests/helpers.py) hold ten separate requests open, inject stale files and verify that the question can still be answered or retried. Browser checks also cover blocked storage and missing snapshots.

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
    download returns timeline reading_paths reading_list starters stories study_pages engineering_study cold_study \
    entry delayed controls interruptions comparisons conversation_modes choices reviewed \
    helpers positions indirect reader_replay reader_controls reader_branches reader_openings
do
    python "tests/$check.py" || exit 1
done
mkdir -p .training
python tests/arrivals.py --save .training/cold-visits.json
```

[First paint](tests/first_paint.py) checks early typing, Enter, clicking, editing and cancellation before the main script arrives. If that script fails, the public CV and a retry link stay usable. [First visits](tests/entry.py) cover a stalled or blocked model, direct results, browser history and recovery. [Delayed answers](tests/delayed.py) exercise focus, position and scrolling. [Interruptions](tests/interruptions.py) hold real worker responses through cancellation, reset, opt-out and browser navigation.

[Chart controls](tests/controls.py) use native selections in Chromium, Firefox and WebKit. They cover the first selection, a pause, switching back to Inkling, crossing other rows on the way to a chart, and keeping keyboard focus while an explanation changes into a comparison. A scripted selection alone can miss an event-ordering bug in a controlled dropdown.

[Conversation tasks](tests/conversation_modes.py) check actions, facts, references and refusals. [Reading choices](tests/choices.py) compare deliberate choices on the same page with adaptation on and off. [Source changes](tests/reviewed.py) test revised text, links and removed records. These scripts use simulated visitors.

[Study checks](tests/engineering_study.py) exercise the topic switch with native arrow keys and touch, including a session without scripts. They compare the visible answers and JSON download with the recorded evidence, and check all expanded tables at widths from 320 to 1,920 pixels.

### Check search discovery

The [sitemap](https://ymrohit.com/sitemap.xml) lists eleven canonical pages, including the [offline interview](https://ymrohit.com/offline/), the [public CV](https://ymrohit.com/cv/) and my [PyTorch Docathon contribution notes](https://ymrohit.com/work/docathon-2026/). The homepage and the script-free CV link to all eight studies. The [build](scripts/discovery.mjs) connects the pages to one author through JSON-LD and cites public sources. No visitor input, tracking code or remote model is needed to read them.

The build checks the generated files. [The crawl test](tests/discovery.py) also checks the HTTP responses an actual reader receives. Cloudflare prepends its managed rules to [robots.txt](https://ymrohit.com/robots.txt). The source file permits OAI-SearchBot for search and keeps GPTBot blocked. A successful check verifies access and markup. Indexing and citations depend on the search service.

The sitemap uses the last substantial edit of each page. Each [revision](scripts/sitemap-revisions.json) pairs that time in UTC with the SHA-256 hash of its final HTML. When the content changes, the build omits the old date until the revision is recorded. Rebuilding alone never advances a date.

The homepage uses the same JPEG portrait as my GitHub profile. The two OpenSceneSense articles identify the author, repository and Python package for each edition. The [Halo benchmark](https://ymrohit.com/work/halo/) separates the change in peak allocation from throughput and elapsed time.

The canonical domain uses Cloudflare Pages, which builds separately from GitHub Pages. A top-level [404 page](public/404.html) keeps missing URLs out of the index and offers direct routes back to the work and CV.

Only [the ownership check](functions/%5Bfile%5D.js) for [IndexNow](https://www.indexnow.org/documentation) uses a Pages Function. The [routing file](public/_routes.json) keeps the portfolio, studies and model files static. The function serves a plain text response on the canonical domain when the requested key matches its published SHA-256 digest. To rotate the key, generate a fresh 32-character lowercase hexadecimal value privately and replace the digest. Use the corresponding root-level filename with the indexnow- prefix in the keyLocation field. URL submissions are manual. No browser code or build step submits URLs.

```sh
python tests/discovery.py
python tests/offline_demo.py
PROFILE_URL=https://ymrohit.com/ python tests/discovery.py
```

### Rebuild the launch comparison

The exact commits are pinned in [tests/launch.py](tests/launch.py). Use a checkout with the full Git history, Node 24, Python Playwright and Chrome. The following uses a fresh temporary folder for each group of static builds. Each site is built with its own package lock. It runs from a loopback server only during its test.

```sh
set -eu
snapshots=$(mktemp -d)
for id in 3c435dd af0d40f 0c1619a 145a913 0556060 94e9a51 735d5b8 dcda6a9
do
    mkdir -p "$snapshots/$id-src"
    git archive "$id" | tar -x -C "$snapshots/$id-src"
    (cd "$snapshots/$id-src" && npm ci --ignore-scripts && npm run build)
    ln -s "$snapshots/$id-src/dist/client" "$snapshots/$id"
done
python tests/launch.py --sites "$snapshots"
python tests/launch.py --current-url http://127.0.0.1:4187/
```

The default replay compares every selected source and worker fingerprint with the frozen report. Use `--save` with a separate output path to inspect a candidate. Historical scoring is offline test code. None of its project mappings run in the browser. The current label identifies the deployed model files. UI-only releases may keep those files intact.

### Repeat the exact-source comparison

For the 144-turn source test, serve the 108-record baseline at `0556060` from a second checkout at port 4291. The same Chrome version must run both sides.

```sh
mkdir -p .training
for suite in sessions visits discussions
do
    python tests/discussions.py --suite "tests/$suite.txt" --url http://127.0.0.1:4291/ --save ".training/previous-$suite.json"
    python tests/discussions.py --suite "tests/$suite.txt" --previous ".training/previous-$suite.json" --save ".training/comparison-$suite.json"
done
```

To replay the controlled list experiment with the earlier worker, build `f2edc59` in a separate directory and point the test at its static files. The current site should remain available at the preview URL.

```sh
previous=$(mktemp -d)
git archive f2edc59 | tar -x -C "$previous"
(cd "$previous" && npm ci --ignore-scripts && npm run build)
python tests/references.py --baseline "$previous/dist/client"
```

In a [substitution check](tests/counterfactual.py), eight edits to the underlying evidence changed all eight answers and removing those records produced eight declines. In a [transfer check](tests/transfer.py), the worker found nine of ten new fictional records in a shuffled collection and declined the other. It declined all ten questions when the records were removed. These are development checks for this particular profile. The [snapshot test](tests/snapshot.py) also compares 45 answers with and without a usable cache.

### Reproduce the conversation study

Run `python tests/reader_replay.py` against the release preview to verify the new worker’s answers against the saved [pairs](public/work/profile-reasoner/trials.json). With the older client built separately from `a14b6d5`, add `--previous /path/to/dist/client --save .training/replay.json` to repeat the timed comparison. The [frozen experiment](ml/conversation-20261218.json) preserves the original questions and prototype responses. The evidence and tests stay separate. I used the same questions to diagnose later changes.

### Model provenance

The additional reader uses a small adapter for the six-layer [MiniLM encoder](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), an answerability and span model, independent token alignment and learned conversation pointers. Training used fictional passages, altered facts, missing details, general question answering and conversational rewrites. [MiniCPM5-2B-SFT](https://huggingface.co/openbmb/MiniCPM5-2B-SFT) helped propose fictional examples offline. The public release includes the measured weights and browser replay code. The private training archive and teacher are excluded. The training commands below cover the earlier models.

I used [conversational rewrite pairs](https://huggingface.co/datasets/redis/langcache-cqr-v1) from Zhechev, Ralev, Rajamohan and Redis, based on [CANARD](https://sites.google.com/view/qanta/projects/canard) by Elgohary, Peskov and Boyd-Graber ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) and [QReCC](https://aclanthology.org/2021.naacl-main.44/) by Anantha and colleagues. The [QReCC authors](https://github.com/apple/ml-qrecc#license) list [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) for their data. The Redis dataset card lists Apache 2.0 for QReCC and its own examples. I derived approximate dependence labels from the rewrites and cropped and tokenised [SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/) examples from Rajpurkar, Jia and Liang ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Raw corpora are excluded.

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

For the list reader, `python ml/list_reader.py` verifies 89,482 training examples, excludes exact matches to reserved prompts and checks the encoder and exported model hashes. Use `--retrain` to train and export a candidate or `--repack` to compare an existing checkpoint to the release. The export uses the existing encoder and never stores profile answers.

The [visitor model audit](ml/visitor_release.py) trains or repacks three early encoders, three spelling-aware encoders, term and greeting classifiers, a clause tagger, an immediate follow-up classifier, and the full set of task and scope classifiers. The export writes candidate files under `.training/first/`. Run `python ml/visitor_release.py --retrain` for a new training run, or `python ml/visitor_release.py --repack` with the existing checkpoints. Repacking verifies all three binaries against the checkout. Device and training library changes can affect a fresh fit. The spelling frequency table is generated by `python ml/spelling.py`.

The [public CV](scripts/public-cv.mjs) uses the same [reviewed highlights](scripts/cv-content.mjs), job titles, dates and links as the HTML version and the script-free print view. After editing, run `python scripts/render_cv.py` to generate the tagged two-page PDF in offline Chrome. Check both pages and run `python tests/summary.py` for A4 and US Letter. The build verifies the PDF and source hashes. Use only career details approved for public release.

Update [reviewed readings](ml/reading-notes.txt), [claims](ml/claims.txt), [spans](ml/spans.json), [research notes](ml/study-notes.txt), [display metadata](ml/presentation.txt), [figure dependencies](ml/figures.txt) and [opening stories](ml/features.txt) together. Run `python ml/corpus.py` to regenerate public evidence. The [measurement extractor](scripts/measurements.py) and [reproduction extractor](scripts/reproductions.py) check the hashes of their public inputs. Each accepts `--directory` for local copies and `--out` to compare a newly generated file with the checked-in data.

After changing the evidence, catalogue text, encoder or projection, rebuild the local preview, run `python ml/snapshot.py` against it and build again. Fit the layout separately with `python ml/measure_layout.py` and `python ml/layout.py --output src/layout.json`. Rebuild and check with `python ml/measure_layout.py --check`. Use a fresh reserve before reporting performance on a new release.
