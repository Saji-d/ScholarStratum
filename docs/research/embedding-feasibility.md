# Embedding feasibility: Supabase built-in gte-small

- **Status:** measured locally and on the hosted Free-plan project, 2027-01-01.
- **Decision:** use gte-small in a Supabase Edge Function (`supabase/functions/embed`) as the only embedding provider for documents and queries.

## Model

| Property                | Value                                                      | Source                                                                    |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Model                   | `gte-small` (Supabase.ai built-in)                         | [Running AI models](https://supabase.com/docs/guides/functions/ai-models) |
| Dimensions              | 384                                                        | measured                                                                  |
| Pooling / normalisation | mean pooling, L2-normalised (norm = 1.0000)                | measured                                                                  |
| Input limit             | 512 tokens; longer input is truncated                      | Supabase docs                                                             |
| Language                | English-focused                                            | Supabase docs                                                             |
| Licence                 | MIT (thenlper/gte-small)                                   | model card                                                                |
| Data handling           | runs inside our Supabase project; no third-party inference | architecture                                                              |

Because vectors are unit length, cosine similarity equals the dot product, and pgvector's inner-product or cosine operators give the same ranking.

## Free-plan limits that matter

From [Edge Functions limits](https://supabase.com/docs/guides/functions/limits): 2 s CPU time per request, 256 MB memory, 150 s wall clock, and 500,000 invocations per month on the Free plan with no overage (quota exhaustion means a grace period, then restriction).

## Measurements (local Supabase edge runtime 1.83.0, one worker)

| Batch                             | Function time                   | Per passage |
| --------------------------------- | ------------------------------- | ----------- |
| 1 passage (~350 estimated tokens) | 194 ms                          | 194 ms      |
| 2 passages                        | 391 ms                          | 196 ms      |
| 4 passages (3 runs)               | 759–793 ms                      | 190–198 ms  |
| 8 passages                        | **killed: CPU time hard limit** | n/a         |

- Hosted (ScholarStratum project, Free plan): 277–290 ms per ~350-token passage (1 = 277 ms, 2 = 558 ms, 4 = 1,126–1,160 ms); **3 × 512-token passages = 1,853–1,871 ms**, within 7% of the 2 s CPU limit. First request right after deploy: 365 ms wall (model already cached by the platform); a cold start after long idle has not been measured yet.
- Time per passage is linear in batch size, so batching saves invocations but not time.
- Hosted check: requests without the token get 401; more than the batch cap get 400.
- First request after a worker restart took ~110 s locally while the model loaded. Hosted cold start must be measured separately.
- Sanity check: "How is retrieval evaluated?" vs "Metrics for evaluating retrieval quality" = 0.897; vs "Recipe for banana bread" = 0.682. Similarities sit in a compressed range, so an "insufficient evidence" threshold must be calibrated on the evaluation set, and scores are never shown as probabilities.

## Consequences for the design

- **Batch cap 2 passages per request** (enforced in the function), because 3 maximum-length passages came within 7% of the CPU limit on hosted hardware. Callers send sequential or lightly parallel batches.
- Throughput is roughly 3.5 passages/s per worker on hosted hardware. A 20-page paper (~60–100 passages) needs ~30–50 requests and ~20–35 s, so ingestion runs as a resumable job, not inside one upload request.
- Budget: ~50 invocations per typical paper ⇒ the 500k monthly allowance is far above expected use, but per-user and global daily caps are still enforced in the app.
- Query embedding is one short input (~20–50 ms of CPU).
- Index version: `gte-small/384/mean/l2/v1` is stored with every embedding so a future model change never mixes vectors.

## Fallback

If the hosted function proves unsuitable, the same model is available as `Supabase/gte-small` for Transformers.js (ONNX), producing compatible vectors locally or in the browser. It is not needed so far.
