# Architecture overview

Status key: **live** = deployed and verified · **planned** = designed, not built.

```mermaid
flowchart LR
  U[Browser] --> N[Next.js on Vercel]
  subgraph App [Next.js app]
    P[Presentation<br/>src/app, src/components]
    S[Scholarly clients<br/>src/lib/scholarly]
    R[Retrieval<br/>src/lib/retrieval · planned]
    I[Ingestion<br/>src/lib/ingestion · planned]
    A[AI orchestration<br/>src/lib/ai · planned]
  end
  N --> P
  P --> S
  S --> OA[(OpenAlex)]
  S --> AX[(arXiv)]
  P --> R --> DB[(Supabase Postgres<br/>pgvector + tsvector · planned)]
  I --> EF[Edge Function<br/>gte-small embeddings · planned] --> DB
  A --> LLM[Free-tier LLMs · planned]
  E[eval/ harness · planned] --> R
```

## Discovery (live)

1. `/search` validates query parameters with zod (`parseSearchParams`).
2. `searchPapers` queries OpenAlex and arXiv in parallel. Each fetch is cached for an hour with `"use cache"` and has an 8 s timeout. A failing source is reported in the UI and never fails the whole search.
3. Records are normalised to one `Paper` type and merged by DOI, arXiv ID or title fingerprint + year.
4. Lists are fused with **reciprocal rank fusion** (k = 60), so papers found by both sources rise.
5. Each result shows its sources, citation count with provenance, open-access status, and "metadata only" when no legitimate full text exists.

## Planned layers

See `docs/roadmap/milestones.md` and `docs/decisions/`.

## Research workspace (live, Milestone 1)

```mermaid
erDiagram
  papers ||--o{ saved_papers : "saved as"
  saved_papers ||--o{ collection_papers : "filed in"
  collections ||--o{ collection_papers : contains
  saved_papers ||--o{ notes : has
  saved_papers ||--o{ paper_tags : has
  tags ||--o{ paper_tags : labels
```

`papers` is shared, read-only to clients, and written through `upsert_paper()`. Everything else is private and protected by RLS plus composite `(id, user_id)` foreign keys. Details: [ADR-0002](../decisions/ADR-0002-auth-privacy.md).

Mutations are Next.js server actions (`src/lib/library/actions.ts`) that validate input with zod and re-verify the user. Reads (`src/lib/library/queries.ts`) run per request and are never cached.

## Document ingestion and evidence retrieval (Milestone 2)

```mermaid
flowchart LR
  U[Upload /api/documents] -->|magic bytes, size, pages, encryption| V[validate]
  V --> S[(private Storage bucket)]
  V --> D[(documents + ingestion_jobs)]
  D --> X[extract: pages, headers removed, sections]
  X --> C[chunk: paragraph/section aware, page + offsets]
  C --> P[(passages)]
  P -->|2 per request| E[Edge Function embed: gte-small]
  E --> P
  Q[evidence query] --> E2[embed query] --> M[match_passages: RLS + auth.uid filter]
  Q --> L[search_passages_lexical]
  M --> R[evidence cards with page citations]
  L --> R
```

- **Trust boundary.** Users can read and delete their own documents; only the server (service role) writes documents, passages and embeddings after validating the PDF itself. Retrieval functions are `security invoker` and filter on `auth.uid()`, so another user's vectors are never scanned or scored.
- **Bounded, resumable.** Each `processDocument` call does at most ~15 s of work. A job row lock (`locked_until`) prevents concurrent workers; only passages without an embedding are embedded, so retries never duplicate work. Failed jobs can be retried or cancelled.
- **Limits.** 4 MB, 60 pages, 20 documents per user, 10 uploads/day, 400 passages/document, daily per-user and global embedding budgets, evidence queries per minute and day. All counters live in Postgres (`consume_quota`) so every serverless instance shares them.
- **No ANN index yet.** Searches are restricted to one user's passages, where an exact scan is fast and never loses recall. Revisit when per-user corpora grow.
- **Feature flag.** `DOCUMENTS_ENABLED=1` turns the workspace on. It is off in production until live OAuth sign-in is verified.

Details: [ADR-0003](../decisions/ADR-0003-evidence-retrieval.md), [embedding feasibility](../research/embedding-feasibility.md), [evaluation](../evaluation/retrieval-m2.md).
