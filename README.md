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

> **Honest scope.** ScholarStratum is at **Milestone 0**. Paper discovery is live. Library, document ingestion, RAG, graph and synthesis features are designed but **not built yet**; the [roadmap](docs/roadmap/milestones.md) shows real status.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ What works today

<table width="100%">
<tr>
<td width="33%" valign="top">

**Unified discovery**<br/>
One query searches OpenAlex and arXiv in parallel. Each source has a timeout and a one-hour cache, and a failing source is reported without breaking the search.

</td>
<td width="33%" valign="top">

**Deduplication + fusion**<br/>
Records merge by DOI, arXiv ID or title fingerprint, then rank by reciprocal rank fusion, so papers both sources agree on rise.

</td>
<td width="33%" valign="top">

**Provenance on every card**<br/>
Each card shows which sources reported it, who supplied the citation count, open-access status, and a "metadata only" tag when there is no legitimate full text.

</td>
</tr>
</table>

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Preview

<p align="center"><img src="docs/screenshots/home.png" width="49%" alt="Home page"> <img src="docs/screenshots/search.png" width="49%" alt="Search results"></p>

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Architecture

Next.js 16 on Vercel serves the UI and route handlers. Planned data layers use Supabase Postgres with `pgvector` and full-text search, so hybrid retrieval is one SQL query, and open `gte-small` embeddings in Supabase Edge Functions, so private documents never go to a third-party model. See [architecture overview](docs/architecture/overview.md) and [ADR-0001](docs/decisions/ADR-0001-architecture.md).

```
src/app             pages and route handlers
src/components      UI
src/lib/scholarly   OpenAlex + arXiv clients, identifiers, merge + RRF   (live)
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
