# M2 retrieval evaluation

> **Reporting corrections (2027-01-02):** the numbers below are unchanged. How the M2 progress report summarised them (held-out abstention, local vs hosted latency, parity) is corrected in [m2-corrections.md](m2-corrections.md).

Dense retrieval found the labeled evidence within ten results for 22 of 35 answerable queries. The shipped keyword baseline (any-term matching) also found 22 of 35 within ten, but ranks the evidence lower: MRR@10 0.408 dense versus 0.268 keyword, and 10 versus 4 at rank 1. The first keyword baseline, which required every query term, found only 5 of 35. Dense returned a result for every negative query. Its calibrated score cutoff caught two of five negatives on the held-out split without rejecting any held-out answerable query. Hosted embeddings match the local evaluation model exactly (cosine 1.000000 on six passages).

## Corpus and queries

Five English research papers contribute 91 physical pages and 377 passages. The repository contains the original versioned PDFs, each under CC BY 4.0 as listed on its arXiv abstract page. The [manifest](../../eval/corpus/MANIFEST.json) records the authors, source and license URLs, and SHA-256 checksums. The two PDFs in `eval/corpus/fixtures/` are copies of the app's synthetic text and blank fixtures. A smoke run extracted four passages from the text fixture and flagged the blank fixture as scanned with zero passages. The ranking corpus consists of the five real papers.

| Paper     | Pages | Passages | Ingestion (s) | Mean embedding + insert (ms/passage) |
| --------- | ----: | -------: | ------------: | -----------------------------------: |
| Ragas     |     8 |       41 |          3.61 |                                83.50 |
| ARES      |    17 |       78 |         10.05 |                               126.75 |
| DARTH     |    26 |      110 |         10.12 |                                84.71 |
| PARK      |    12 |       49 |          5.66 |                               111.87 |
| FusionRAG |    28 |       99 |         13.31 |                               127.59 |
| Total     |    91 |      377 |         42.75 |                                      |

The agent read the app-extracted passages and wrote 35 answerable queries, seven per paper, before running retrieval. These include 14 factual lookups, 11 multi-word technical searches, and 10 paraphrases designed to reduce shared wording. The agent also wrote 10 negatives, including off-topic questions and questions about plausible but unreported experiments, settings, or results. [Question labels](../../eval/questions.json) specify the source PDF, zero-based physical page indices, and a short snippet. A negative has a null gold label. Every positive label is checked against the passages in the local database before scoring that query.

## Reproduction

From the repository root, with Node.js 22 or newer, pnpm from `package.json`, and the migrated local Supabase database listening on `127.0.0.1:54322`:

```sh
pnpm install --frozen-lockfile --ignore-scripts --config.strict-dep-builds=false
pnpm eval:ingest
EVAL_OFFLINE=1 pnpm eval
pnpm eval:parity
```

The install command uses the packaged CPU runtime and skips dependency lifecycle scripts. pnpm 12 otherwise exits on the unclassified esbuild, onnxruntime-node, and protobufjs build scripts. CI can explicitly decline those scripts in its workspace configuration. Run ingestion before retrieval. Ingestion rebuilds the dedicated local eval user's rows in one transaction. A database restart interrupted the first attempt, which rolled back. The rerun loaded the full corpus. No database reset was needed.

The first ingestion downloads the pinned model into `${XDG_CACHE_HOME:-$HOME/.cache}/scholarstratum-eval`. Subsequent runs can set `EVAL_OFFLINE=1` for model loading, including a full offline rebuild with `EVAL_OFFLINE=1 pnpm eval:ingest`. Allow the first download to finish before starting another model process. If ONNX reports a protobuf parse error after an interrupted download, remove the incomplete model from the eval cache and retry online.

The parity command skips when `EMBED_TOKEN` is absent. With that environment variable it sends six public corpus passages in pairs to the hosted embedding function and requires cosine similarity of at least 0.99 for every pair. The harness worker ran without the token, so the maintainer ran parity separately: all six passages scored cosine 1.000000 between local Transformers.js and the hosted Supabase function. The first attempt timed out at 30 s on a hosted cold start after the function had been idle; the next warm calls took 0.31–0.64 s end to end. The parity timeout is now 90 s, and the app's embedding timeout is 60 s.

## Method

- Ingestion uses the app's `validatePdf`, `extractPdf`, and default `chunkDocument`. The harness limits corpus files to 4 MiB and 40 pages and checks their hashes. It writes as local Postgres and measures extraction, chunking, embedding, and inserts. It bypasses the upload path, Storage, the job queue, and the hosted embedder.
- Transformers.js 3.8.1 runs `Supabase/gte-small` revision `93b36ff09519291b77d6000d2e86bd8565378086` on CPU with FP32 ONNX, 384 dimensions, mean pooling, L2 normalization, and index version `gte-small/384/mean/l2/v1`. Both queries and passages use that pipeline. The run used Node 26.13.1 on Linux with an AMD Ryzen 5 5500U and two intra-op threads.
- Each query opens a read-only transaction, sets the local `authenticated` role with the eval user's JWT claims, and calls `public.match_passages` and `public.search_passages_lexical` across the full corpus with a limit of 10. Both receive the original query, either as a vector or as text. The lexical SQL function uses English `websearch_to_tsquery` and cover-density ranking.
- An evidence hit requires the gold document, an intersection with the labeled physical pages, and the literal snippet after whitespace normalization. Recall@k is the fraction of answerable queries with at least one labeled hit in the first k results. MRR@10 gives an absent hit a zero. Mean gold passage coverage counts all matching stored passages per query, including overlapping chunks. Top-1 page attribution is conditional on the first result coming from the gold document, and measures whether its page range includes the labeled page independently of its text.
- The runner measures query embedding after model warmup and each SQL round trip after transaction and role setup. Document time includes file reads, validation, extraction, chunking, and inserts. Passage time includes embedding and inserting that passage. Model startup and transaction commit are outside these timings. Percentiles use the nearest rank.

## Ranking and latency

| Method                          | Recall@1 | Recall@3 | Recall@5 | Recall@10 | MRR@10 | Mean passage coverage@10 | Top-1 page attribution |
| ------------------------------- | -------: | -------: | -------: | --------: | -----: | -----------------------: | ---------------------: |
| Dense                           |    28.6% |    51.4% |    54.3% |     62.9% |  0.408 |                    58.1% |          15/33 (45.5%) |
| Keyword, any term (shipped)     |    11.4% |    37.1% |    42.9% |     62.9% |  0.268 |                    61.4% |          10/31 (32.3%) |
| Keyword, all terms (superseded) |     8.6% |    11.4% |    14.3% |     14.3% |  0.106 |                    14.3% |            3/8 (37.5%) |

Dense found evidence in 7 of 10 paraphrases, 6 of 11 technical queries, and 9 of 14 factual lookups at rank 10. The first keyword function used `websearch_to_tsquery`, which requires every term, so it returned zero rows for 27 of the 35 answerable queries (0, 4 and 1 hits by category). Migration `20270101100000_lexical_any_term.sql` changed it to match any stemmed query term with cover-density ranking; every query now returns passages. Both keyword rows come from the same corpus and questions; the superseded row is kept for comparison. One keyword SQL call took 15.3 s (the first query after a local database restart); the p50 and p95 values are not affected by that single outlier.

Latency figures come from the rerun after the keyword change, on a machine also running builds, so they are higher than an idle run.

| Latency                           | Samples |  p50 (ms) |  p95 (ms) |
| --------------------------------- | ------: | --------: | --------: |
| Query embedding                   |      45 |     98.30 |    838.37 |
| Dense SQL round trip              |      45 |     13.69 |     87.19 |
| Keyword SQL round trip (any term) |      45 |     27.99 |     86.96 |
| End-to-end ingestion per document |       5 | 10,049.06 | 13,309.08 |
| Embedding and insert per passage  |     377 |    103.61 |    202.41 |

## Insufficient evidence

| Method and query label | Top scores observed |    Min |    p50 |    p95 |    Max |
| ---------------------- | ------------------: | -----: | -----: | -----: | -----: |
| Dense, answerable      |               35/35 | 0.8352 | 0.8963 | 0.9310 | 0.9586 |
| Dense, negative        |               10/10 | 0.7647 | 0.8195 | 0.9043 | 0.9043 |
| Lexical, answerable    |                8/35 | 0.0015 | 0.0135 | 0.0798 | 0.0798 |
| Lexical, negative      |                0/10 |      — |      — |      — |      — |

The calibration split uses the first three positives per paper and the first five negatives. The remaining 20 positives and five negatives are held out. The runner sweeps midpoints between distinct calibration scores and includes both extreme decisions. It maximizes abstention F1 with ties resolved toward the lower cutoff. An abstention is a true positive when the question is unanswerable. The selected dense rule is to abstain below **0.827929**, using the unrounded threshold in the JSON.

| Abstention method                             | True abstentions | False abstentions | Missed negatives | Precision | Recall |
| --------------------------------------------- | ---------------: | ----------------: | ---------------: | --------: | -----: |
| Dense, calibration                            |                4 |                 0 |                1 |      100% |    80% |
| Dense, held out                               |                2 |                 0 |                3 |      100% |    40% |
| Dense, pooled                                 |                6 |                 0 |                4 |      100% |    60% |
| Keyword (all terms, superseded), empty result |               10 |                27 |                0 |     27.0% |   100% |
| Keyword (any term, shipped), empty result     |                0 |                 0 |               10 |         — |     0% |

Some negative queries contain the right paper and topic vocabulary but request unreported evidence. Their scores overlap those of answerable questions. The cutoff is specific to this corpus and model. An above-threshold score measures similarity and can still accompany a wrong passage, including on an answerable question.

## Limitations

The agent authored both the questions and their narrow evidence labels from the corpus, with no independent human relevance judgments. Another passage can genuinely answer a question while receiving no credit. Splitting by question retains all five papers on both sides of the cutoff experiment. The sample is small, English-only, and concentrated in retrieval-related computing papers. Timings are local and hardware-specific.

The app parser left the arXiv margin identifier inside a Ragas prose passage and linearized FusionRAG's figure and table content into hard-to-read text. These artifacts enter the index and can influence both ranking methods. Scanned papers, OCR, generation quality, and hosted or end-to-end application latency are outside the measurement.

[Machine-readable results](../../eval/results/latest.json) and the [generated Markdown table](../../eval/results/latest.md) contain the measured run.

## Next steps

- Hybrid retrieval (reciprocal rank fusion of dense and keyword results) should lift top-rank quality, since the two methods tie at rank 10 but differ at ranks 1–5. Evaluate it in Milestone 3 before shipping.
- Extend the question set with questions written by someone other than the agent that read the passages, to reduce authoring bias.
- Re-calibrate the insufficient-evidence cutoff as the corpus grows; it is specific to this corpus and model.
