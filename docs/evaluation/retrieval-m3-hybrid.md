# M3 hybrid retrieval on the M2 question set

Draft for the v3 benchmark. **Keep semantic retrieval as the default.** On the M2 holdout, dense found labeled evidence in the top ten for 17 of 20 answerable questions, compared with 16 for hybrid. Hybrid found one additional answerable question by rank five. Dense also ranked evidence higher on average and abstained on two of five negatives without abstaining on any answerable query. The intervals are wide. Repeat the comparison on v3 before changing the default.

## Reproduce locally

Use the migrated local Supabase stack and the five embedded papers from the M2 corpus. If the dedicated local evaluation corpus is absent, run `pnpm eval:ingest` first. The pinned gte-small model executes locally. The offline flag requires its weights to be cached.

```sh
supabase migration up --local
EVAL_OFFLINE=1 pnpm exec tsx --conditions=react-server eval/run-v3.ts --questions eval/questions.json
```

Pass `--questions eval/v3/questions.json` for the v3 run. The runner uses the same indexed papers and validates each gold snippet against the stored document and physical page range. It accepts a single gold object, a list of gold objects, or null. Hard negatives count as unanswerable. The generated [M3 run JSON](../../eval/results/m3-m2.json) includes results for all three pool sizes, each split, bootstrap intervals, and local timings.

## Method

The corpus is 377 passages from five papers. The M2 questions are agent-authored and include 35 answerable questions and 10 negatives. The holdout contains 20 answerable and five negative questions. The other 20 questions form the calibration split. All methods receive the original query and use the same authenticated database role and corpus.

- Keyword uses English stemming with an any-term match and cover-density ranking. Dense uses gte-small inner product on unit vectors. Both mirror the shipped baselines and allow a candidate pool of up to 100.
- Hybrid fuses cosine and Postgres full-text ranks using RRF with k = 60. The text lane uses English web-search query syntax and cover-density ranking, so unquoted adjacent terms normally have to occur together. Hybrid keeps up to four passages per document and suppresses same-document exact content duplicates or ranges with overlapping pages and at least half of the shorter character span in common.
- Deterministic reranking uses the same diverse hybrid pool. It boosts RRF by up to 25% for exact long-term and acronym coverage, plus 25% for an exact contiguous query phrase after tokenization. It uses no second model.
- Recall@k is the mean fraction of a query's gold labels covered in its first k passages. With one gold label it is the usual M2 hit rate. MRR uses the first hit. nDCG uses binary passage relevance and the number of distinct matching stored passages for the ideal order. These ranking metrics score returned passages before the abstention decision.
- Dense uses the existing 0.828 cutoff, originally selected on M2 calibration. The other methods abstain on empty results. No threshold or ranker parameters were selected from the holdout. Abstention precision is undefined when a method never abstains.
- Intervals are query-level 95% percentile bootstrap intervals from 2,000 seeded resamples stratified by answerability. Undefined draws are omitted for the corresponding metric and the JSON reports the number of defined draws.

## Holdout results

The ranking and abstention estimates were identical across candidate pools of 20, 50, and 100 for each method. Keyword and dense serve the same top ten at each pool size by design. Hybrid can change with the size of either fused lane.

| Method          | Recall@1 | Recall@5 | Recall@10 | MRR@10 | nDCG@10 | Abstention precision | Abstention recall |
| --------------- | -------: | -------: | --------: | -----: | ------: | -------------------: | ----------------: |
| Keyword         |      10% |      45% |       65% |  0.264 |   0.331 |                    — |                0% |
| Dense           |      40% |      75% |       85% |  0.573 |   0.598 |                 100% |               40% |
| Hybrid          |      35% |      80% |       80% |  0.538 |   0.562 |                    — |                0% |
| Hybrid + rerank |      35% |      80% |       80% |  0.521 |   0.561 |                    — |                0% |

The 95% bootstrap intervals for Recall@10 were 45–85% for keyword, 70–100% for dense, and 60–95% for both hybrid variants. The deterministic reranker slightly reduced MRR@10 on this holdout. The M2 labels are narrow and were written by an agent with access to the indexed passages. The splits share all five English-language papers. This draft therefore measures ranking against these labels on this corpus.

## LOCAL latency

The JSON reports model load and first embedding separately from warm embedding. For each retrieval configuration, the first invocation is labeled cold and the subsequent 45 invocations supply warm p50/p95. The database stays up and shares its caches across configurations, so cold here means first invocation per configuration. Retrieval timings include the Postgres round trip and, for the reranked mode, local reranking. Application auth, query embeddings, quota calls, and hosted latency are outside the retrieval timing.

| Method, pool 50 | First call (ms) | Warm p50 (ms) | Warm p95 (ms) |
| --------------- | --------------: | ------------: | ------------: |
| Keyword         |            15.1 |          18.2 |          52.0 |
| Dense           |            18.3 |           8.5 |          16.9 |
| Hybrid          |            20.6 |          13.1 |          24.4 |
| Hybrid + rerank |            26.0 |          17.3 |          40.2 |

Model load took 4.34 s and the first embedding took 1.74 s. The 45 warm embeddings had a p50 of 72.5 ms and a p95 of 236.1 ms. The machine was also running a build and integration tests during this run.
