# ADR-0001: Foundation architecture on free infrastructure

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

ScholarStratum must run in public with **no infrastructure spend**, without the owner's computer staying online, and must show real AI engineering (retrieval, evaluation, grounding) rather than a prompt wrapper. Free tiers change, so every choice needs a fallback.

## Decision

| Concern          | Choice                                                                                                | Why                                                                                                                   | Fallback                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Web app + API    | Next.js 16 (App Router, TypeScript) on Vercel Hobby                                                   | One deployable for UI and route handlers; Hobby allows non-commercial open-source projects; functions up to 300 s     | Self-host with `next start` / Docker                                                      |
| Database         | Supabase Free: Postgres + `pgvector`                                                                  | Relational data, full-text search (`tsvector`) and vectors in one database, so hybrid retrieval is a single SQL query | Local Postgres via Supabase CLI                                                           |
| Auth + isolation | Supabase Auth + row-level security                                                                    | Authorization enforced in the database, not only in app code                                                          | —                                                                                         |
| Files            | Supabase Storage (1 GB)                                                                               | User-authorised uploads with per-user policies                                                                        | Upload size caps; metadata-only mode                                                      |
| Embeddings       | Open model `gte-small` (384-d) run inside Supabase Edge Functions                                     | No third-party inference, so private documents stay inside our own infrastructure; no per-token cost                  | Transformers.js in a Node function, or a local batch job                                  |
| Generation       | Free-tier LLMs behind a provider interface (Groq, Gemini, OpenRouter free models) with a daily budget | No vendor lock-in; a budget keeps usage inside free quotas                                                            | Extractive answers (ranked passages, no generation); features pause — never a paid switch |
| Scholarly data   | OpenAlex (CC0) + arXiv API; Crossref for DOI resolution                                               | Open licences, legitimate access, good coverage                                                                       | Serve from cache; show which source failed                                                |
| Evaluation       | Python harness (`eval/`, uv) + deterministic TS checks in CI                                          | Python has the IR metric ecosystem; results are committed with dataset and method                                     | —                                                                                         |

**Not chosen:** a long-running FastAPI service (no free always-on host that meets the $0 rule without cold-start pauses), a dedicated graph database (Postgres recursive CTEs cover citation traversal at our scale), LangChain-style heavy frameworks in the request path (we keep retrieval logic explicit and testable).

## Consequences

- Supabase free projects pause after 7 days of inactivity; scheduled CI health checks keep the demo active, and the UI degrades to discovery-only if the database is unreachable.
- Gemini's free tier may use inputs to improve Google products, so **private uploads are never sent to it** unless the user opts in; public metadata and abstracts may be.
- With Cache Components on (Next 16 default), external calls are cached with `"use cache"` + `cacheLife`, which also protects API budgets.
