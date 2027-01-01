# ADR-0003: Evidence retrieval before generation

- **Status:** Accepted
- **Date:** 2027-01-01

## Decision

Milestone 2 ships semantic and keyword **evidence retrieval** over a user's own PDFs, returning source passages with page and section provenance. It does not generate answers. Generation (RAG) comes after retrieval quality is measured and acceptable.

## Embeddings

Supabase's built-in `gte-small` (384 dimensions, mean pooled, L2-normalised), run in a token-protected Edge Function inside our project. Private text never reaches a third-party model. Measured on the hosted Free plan at ~285 ms per passage with a 2 s CPU limit per request, so requests carry at most 2 passages. Local Transformers.js `Supabase/gte-small` produces identical vectors (cosine 1.000 on six passages), which keeps evaluation reproducible offline. Every vector records `index_version = gte-small/384/mean/l2/v1`.

## Retrieval

- Dense: pgvector inner product (equal to cosine for unit vectors), exact scan per user.
- Keyword baseline: Postgres full text with any-term matching and cover-density ranking. The first version required every term and matched almost nothing for natural-language questions.
- Insufficient evidence: below a top similarity of 0.828 the UI says there is not enough evidence. The cutoff was calibrated on the evaluation set (100% precision, 40% recall of held-out unanswerable questions) and is specific to this model and corpus. Scores are shown as similarities, never as probabilities or confidence.

## Consequences

- Dense and keyword tie at Recall@10 (62.9%) but dense ranks evidence higher (MRR 0.408 vs 0.268). Hybrid fusion is the first Milestone 3 experiment.
- Extraction is heuristic: multi-column layouts, tables and equations can be out of order. No OCR yet; scanned PDFs are rejected with an explanation.
