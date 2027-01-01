# Changelog

All notable changes are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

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
