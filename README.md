<div align="center">

<img src="assets/banner.svg" alt="ScholarStratum banner" width="100%">

<p><code>An open-source AI research intelligence platform for evidence-grounded paper discovery, hybrid retrieval, citation graphs and research synthesis</code></p>

<p>
<a href="https://scholar-stratum.vercel.app"><img src="https://img.shields.io/badge/LIVE-scholar--stratum.vercel.app-d89a52?style=for-the-badge&labelColor=121417" alt="Live: scholar-stratum.vercel.app"></a>
<a href="https://github.com/Saji-d/ScholarStratum"><img src="https://img.shields.io/badge/SOURCE-GitHub-8f7656?style=for-the-badge&logo=github&logoColor=ebe7de&labelColor=121417" alt="Source"></a>
<a href="https://github.com/Saji-d/ScholarStratum/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Saji-d/ScholarStratum/ci.yml?branch=main&style=for-the-badge&label=CI&labelColor=121417" alt="CI status"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-7fb3b8?style=for-the-badge&labelColor=121417" alt="MIT licence"></a>
<img src="https://img.shields.io/badge/INFRA%20SPEND-%240-9cbf85?style=for-the-badge&labelColor=121417" alt="Infrastructure spend: $0">
</p>

<p>
<img src="https://img.shields.io/badge/Next.js%2016-121417?style=flat-square&logo=nextdotjs&logoColor=d89a52" alt="Next.js 16">
<img src="https://img.shields.io/badge/React%2019-121417?style=flat-square&logo=react&logoColor=d89a52" alt="React 19">
<img src="https://img.shields.io/badge/TypeScript-121417?style=flat-square&logo=typescript&logoColor=d89a52" alt="TypeScript">
<img src="https://img.shields.io/badge/Tailwind%20CSS%204-121417?style=flat-square&logo=tailwindcss&logoColor=d89a52" alt="Tailwind CSS 4">
<img src="https://img.shields.io/badge/Vitest-121417?style=flat-square&logo=vitest&logoColor=d89a52" alt="Vitest">
<img src="https://img.shields.io/badge/Vercel-121417?style=flat-square&logo=vercel&logoColor=d89a52" alt="Vercel">
</p>

<p>
<a href="#-overview">Overview</a> · <a href="#-what-works-today">What works today</a> · <a href="#-preview">Preview</a> · <a href="#-architecture">Architecture</a> · <a href="#-free-infrastructure">Free infrastructure</a> · <a href="#-getting-started">Getting started</a> · <a href="#-roadmap">Roadmap</a> · <a href="#-contributing">Contributing</a> · <a href="#-author">Author</a>
</p>

</div>

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Overview

Research tools either find papers or answer questions, and the answers are often hard to check. ScholarStratum aims to do both in one workspace, with every generated claim tied to the passage, section and page it came from, and with coverage limits shown instead of hidden.

It runs entirely on free infrastructure. When free AI quotas run out, discovery and collections keep working and generative features pause. They are never switched to a paid provider.

> **Honest scope.** Public today: discovery, exact DOI/arXiv lookup, citation export and a browser-only reading list. **Built and tested, opening after live sign-in is verified:** the account-backed research library and private PDF evidence search (ingestion, gte-small embeddings, vector and keyword retrieval with page citations). Generated answers (RAG), hybrid retrieval and graph features are **not built yet**. The [roadmap](docs/roadmap/milestones.md) shows real status.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ What works today

<table width="100%">
<tr>
<td width="33%" valign="top">

**Progressive discovery**<br/>
OpenAlex and arXiv stream in separately, each with its own status and timing, then merge into one deduplicated list ranked by reciprocal rank fusion.

</td>
<td width="33%" valign="top">

**Exact identifier lookup**<br/>
Paste a DOI, DOI URL, arXiv ID or arXiv URL to get the exact record (OpenAlex, Crossref fallback), shown separately from fuzzy matches.

</td>
<td width="33%" valign="top">

**Provenance on every card**<br/>
Sources, citation-count provider, open-access status, and a clear "PDF link (not ingested)" or "Metadata only" label. A PDF link never implies the document is indexed.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Research library**<br/>
Collections, private notes, tags, reading status, bookmarks and library search, isolated per user by Postgres row-level security with 24 pgTAP isolation tests in CI.

</td>
<td width="33%" valign="top">

**Citation export**<br/>
Valid BibTeX and RIS for one paper or any selection. Missing fields are left out, never invented.

</td>
<td width="33%" valign="top">

**Guest reading list**<br/>
Save without an account; the list stays in your browser and can be imported into your library after signing in.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Private PDF ingestion** <sub>opening soon</sub><br/>
Content-validated uploads, private storage, page-aware extraction and section-aware passages. Scanned PDFs are detected and explained, not guessed at.

</td>
<td width="33%" valign="top">

**Evidence search** <sub>opening soon</sub><br/>
Semantic (gte-small, run inside our own Supabase project) and keyword retrieval over your own PDFs, with page and section citations. Returns source passages, never generated text.

</td>
<td width="33%" valign="top">

**Measured, not assumed**<br/>
Reproducible retrieval benchmark, 53 database isolation tests, local-stack integration tests and browser tests run in CI on every push.

</td>
</tr>
</table>

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Evidence retrieval results

Measured on five CC BY 4.0 papers (377 passages) with 35 answerable and 10 unanswerable questions. Full method, commands and limitations: [docs/evaluation/retrieval-m2.md](docs/evaluation/retrieval-m2.md).

| Method                       | Recall@1 | Recall@5 | Recall@10 | MRR@10 |
| ---------------------------- | -------: | -------: | --------: | -----: |
| Dense (gte-small, pgvector)  |    28.6% |    54.3% |     62.9% |  0.408 |
| Keyword (Postgres full text) |    11.4% |    42.9% |     62.9% |  0.268 |

Questions were written by an agent that had read the passages, so treat these as a small, biased first benchmark rather than a general claim.

## ◈ Preview

<p align="center"><img src="docs/screenshots/home.png" width="49%" alt="Home page"> <img src="docs/screenshots/search.png" width="49%" alt="Search results"></p>

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Architecture

Next.js 16 on Vercel serves the UI and route handlers. Planned data layers use Supabase Postgres with `pgvector` and full-text search, so hybrid retrieval is one SQL query, and open `gte-small` embeddings in Supabase Edge Functions, so private documents never go to a third-party model. See [architecture overview](docs/architecture/overview.md) and [ADR-0001](docs/decisions/ADR-0001-architecture.md).

```
src/app             pages and route handlers
src/components      UI
src/lib/scholarly   OpenAlex + arXiv + Crossref clients, lookup, RRF    (live)
src/lib/library     server actions + queries for the research library   (live)
src/lib/export      BibTeX + RIS                                        (live)
src/lib/guest       browser-local reading list                          (live)
supabase/           migrations, RLS, pgTAP isolation tests              (live)
src/lib/retrieval   hybrid search, reranking                             (planned)
src/lib/ingestion   PDF parsing, chunking, embeddings                    (planned)
src/lib/ai          provider abstraction, prompts, budgets               (planned)
eval/               retrieval + answer evaluation harness                (planned)
```

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Free infrastructure

Every service, its free allowance, limits, quota enforcement and fallback are listed in the [infrastructure cost register](docs/infrastructure/cost-register.md). Current monthly spend: **$0**.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Getting started

```bash
git clone https://github.com/Saji-d/ScholarStratum.git
cd ScholarStratum
pnpm install
cp .env.example .env.local   # every key is optional for discovery
pnpm dev                     # http://localhost:3000
```

Quality gates: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Roadmap

Milestones 0–6 run from foundation to public release: workspace and auth, document ingestion and cited RAG, hybrid retrieval with published benchmarks, citation-graph retrieval, hardening, and release. See [docs/roadmap/milestones.md](docs/roadmap/milestones.md). A competitive analysis is in [docs/research](docs/research/competitive-analysis.md).

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Author

**Sajidur Rahman Sajid** · [GitHub @Saji-d](https://github.com/Saji-d)

Scholarly metadata from [OpenAlex](https://openalex.org) (CC0) and [arXiv](https://arxiv.org). Thank you to arXiv for use of its open access interoperability. Released under the [MIT License](LICENSE).
