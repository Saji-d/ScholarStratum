# Changelog

All notable changes are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Milestone 2: private PDF ingestion as a bounded, resumable pipeline (content-validated upload, private storage, per-user dedup, page-aware extraction, section-aware chunking, scanned-PDF detection, retries, cancellation, deletion).
- Embeddings with Supabase's built-in gte-small inside our own project (token-protected Edge Function, batch cap from measured CPU limits); pgvector storage with a recorded index version.
- Evidence search: semantic and keyword retrieval scoped by RLS to the caller's passages, page and section provenance, calibrated insufficient-evidence state. No generated answers.
- Document research workspace (/documents): upload with limits shown up front, live progress, evidence cards, passage inspection by page; disabled in production until live sign-in is verified.
- Reproducible retrieval evaluation on five CC BY 4.0 papers (377 passages, 45 questions incl. 10 negatives): dense Recall@10 62.9%, MRR@10 0.408; hosted/local embedding parity 1.000.
- Durable Postgres-backed rate limits for public discovery, library mutations, uploads, embeddings and evidence queries.

### Security

- Shared paper metadata is now written only by the trusted server from re-fetched OpenAlex/arXiv/Crossref records (prevents metadata poisoning).
- 53 pgTAP isolation tests (documents, passages, vector and keyword retrieval, storage, quotas) and local-stack integration tests in CI.

- Milestone 1: Supabase research workspace (papers, saved papers, collections, notes, tags, reading status) with row-level security and pgTAP cross-user isolation tests in CI.
- Google/GitHub OAuth sign-in flow (providers shown only when configured), safe post-login redirects, private no-store library responses.
- Research library UI, BibTeX/RIS export, browser-local guest reading list with idempotent import.
- Exact DOI/arXiv lookup with Crossref fallback; progressive per-source search streaming with a detail panel; redesigned homepage and /roadmap.
- Next.js 16 foundation with the ScholarStratum design system (light and dark themes).
- Paper discovery across OpenAlex and arXiv with duplicate merging and reciprocal rank fusion.
- Year and open-access filters, source attribution, citation provenance and per-source failure notices.
- `/status` page and `/api/health` endpoint that report configured services without exposing secrets.
- Unit tests for identifier parsing, source mapping and rank fusion; CI quality gates.
- Architecture decision record, competitive analysis, infrastructure cost register and community files.
