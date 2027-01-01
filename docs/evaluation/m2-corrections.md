# Milestone 2 evaluation: reporting corrections

[retrieval-m2.md](retrieval-m2.md) and the files in `eval/results/` stay as the historical M2 baseline. Their numbers are unchanged. This note corrects how those numbers were summarised in the M2 progress report, and adds one separately labelled hosted measurement.

## Corrections

| M2 report said                                                                                                  | Correct statement                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Abstention at 0.828: 100% precision, 40% recall on held-out unanswerable questions"                            | On the held-out split the calibrated cutoff abstained on **2 of 5** unanswerable questions and wrongly abstained on 0 of 20 answerable ones. Five negatives are far too few to report as a rate. Calibration split: 4 of 5. Pooled: 6 of 10. The cutoff was chosen on the calibration split of this same 5-paper corpus, so it is specific to this corpus and model. |
| "Latency (hosted under load): query embedding p50 98 ms / p95 838 ms; dense SQL 14/87 ms; keyword SQL 28/87 ms" | Those figures are **local**: Transformers.js on the maintainer's machine and SQL against local Postgres, on a machine that was also running builds. None of them were hosted measurements.                                                                                                                                                                           |
| "Hosted vs local Transformers.js parity: cosine 1.000000"                                                       | Six passages all scored cosine 1.000000 between the local model and the hosted function. That shows the two deployments are compatible on that sample; it doesn't prove they are equivalent across all inputs.                                                                                                                                                       |
| Dense "found evidence" summary                                                                                  | Dense missed the labelled evidence in its top 10 for **13 of 35** answerable questions (Recall@10 62.9%).                                                                                                                                                                                                                                                            |

## Measurements by environment

Each row names where it ran. Don't compare rows from different environments as if they were the same setup.

| Measurement                                           | Environment                                                                                                     | Samples |                       p50 |    p95 | Source            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------: | ------------------------: | -----: | ----------------- |
| Query embedding (warm model)                          | Local, Transformers.js CPU                                                                                      |      45 |                     98 ms | 838 ms | retrieval-m2.md   |
| Dense SQL round trip                                  | Local Postgres                                                                                                  |      45 |                     14 ms |  87 ms | retrieval-m2.md   |
| Keyword SQL round trip                                | Local Postgres                                                                                                  |      45 |                     28 ms |  87 ms | retrieval-m2.md   |
| Embedding function, one query, warm                   | Hosted Supabase Edge Function (ap-southeast-1), timed end to end from the maintainer's client, network included |      15 |                    291 ms | 636 ms | 2027-01-02, below |
| Embedding function, first call after about 3.5 h idle | Hosted, as above                                                                                                |       1 |                    763 ms |      — | 2027-01-02        |
| Embedding function, cold start after a long idle      | Hosted                                                                                                          |       1 | > 30 s (client timed out) |      — | M2 parity run     |

Notes:

- The hosted measurement on 2027-01-02 made 16 single-input calls, all HTTP 200 (warm p95 is the nearest-rank value out of 15). That used 16 of the organisation's 500,000 free monthly invocations.
- The first call was not a true cold start, because the platform had apparently kept the worker alive. Cold starts vary; the M2 parity run observed one longer than 30 s, which is why the app's embedding timeout is 60 s.
- Still unmeasured: hosted end-to-end search latency through the deployed app. The documents feature stays disabled in production until OAuth sign-in is verified. M3 will measure it on a preview or production deployment and label it as hosted end-to-end.
