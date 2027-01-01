# Infrastructure cost register

**Verified: 2027-01-01.** Planned application usage is $0/month, assuming free allowances are respected and no paid upgrades or overages are enabled. Limits can change; enforce budgets in the application and provider dashboards. Where a dynamic figure could not be verified against an official page, it is marked unverified.

## Vercel Hobby

- **Purpose:** Host the Next.js application and deploy from Git.
- **Free allowance:** Hobby is $0; documented limits include 100 GB fast data transfer and 1,000,000 CDN requests in the current plan documentation.
- **Limits / expected use:** Function, build, bandwidth, and other caps apply; expected low-traffic demo and development deployment.
- **Plan check (2027-01-01):** the account is on Hobby, which has no paid overages.
- **Enforcement / fallback:** Monitor usage; Hobby projects are paused on included usage overages. Keep local development available and avoid paid team upgrades.
- **Monthly expenditure:** $0.
- **Official source:** [Hobby plan](https://vercel.com/docs/plans/hobby), [account plans](https://vercel.com/docs/plans).

## Supabase Free

- **Purpose:** Postgres (research workspace since M1; documents, passages and pgvector since M2), Auth (Google/GitHub OAuth; email provider disabled in production), RLS, private Storage bucket `documents` (4 MB per file), Edge Function `embed` (built-in gte-small).
- **Project:** `scholarstratum`, region ap-southeast-1, Free plan, created 2027-01-01.
- **Free allowance:** Pricing lists 500 MB database per project and 1 GB Storage. Free projects may pause after low activity over 7 days. Postgres extensions include pgvector; Edge Functions have a free allowance, but exact current invocation quota was not confirmed here. The requested built-in `gte-small` embedding model availability/quota was not independently verified; treat it as conditional on current platform support.
- **Limits / expected use:** Keep research metadata, vectors, and user files within published caps; avoid assuming a non-pausing production database.
- **Enforcement / fallback:** Track database/storage use, cap uploads and embedding batches in app, and retain local setup/export path. Resume paused projects; use local development when unavailable.
- **Plan check (2027-01-01):** the organisation is on the Free plan, which has no paid overages. Exceeding a quota starts a grace period and then restricts the service; it never creates a charge. The three other projects in the organisation are paused, so they use none of the shared quota.
- **Free allowances (per organisation unless noted):** 500,000 Edge Function invocations/month, counted whatever the response status (including 401s); 500 MB database per project; 1 GB storage; 5 GB egress.
- **App budgets (enforced atomically in Postgres before each call, never refunded, so failures and retries count):**

  | Budget                                     |   Limit | Why                                |
  | ------------------------------------------ | ------: | ---------------------------------- |
  | Ingestion invocations per day (global)     |   5,000 | 10,000 passages; about 200 papers  |
  | Ingestion invocations per 30 days (global) | 120,000 |                                    |
  | Search invocations per day (global)        |   1,500 | one per semantic query             |
  | Search invocations per 30 days (global)    |  36,000 |                                    |
  | Embedded passages per user per day         |   2,000 |                                    |
  | Database size before uploads stop          |  350 MB | 70% of 500 MB                      |
  | Stored PDFs before uploads stop            |  600 MB | 60% of 1 GB                        |
  | Passages (global)                          |  40,000 | ~6.7 KB each with indexes, ~270 MB |

  Daily caps bound any billing cycle to 31 × 6,500 = **201,500 invocations (40% of the allowance)**, even when the 30-day windows don't line up with the billing cycle. The remaining 60% is headroom.

- **Graceful degradation:** indexing pauses with an explanation when a budget is spent, and resumes later. Semantic search falls back to keyword search (no invocation) when its budget is spent or the embedding service fails. Uploads stop with a capacity message before the database or storage nears its limit.
- **Remaining risk, stated honestly:** the Edge Function URL can be derived (project URL plus a public function name), and rejected requests still count as invocations. A sustained flood from outside the app could use up the organisation's monthly invocations. On the Free plan the result is a temporary restriction of Edge Functions, **not a charge**. Keyword search, the library and discovery keep working. The free plan offers no firewall for this; it is watched through the Supabase usage page.
- **Measured use (M2):** ~50 invocations per typical 20-page paper (2 passages per request, ~285 ms CPU each).
- **Monthly expenditure:** $0.
- **Official source:** [Pricing](https://supabase.com/pricing), [free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [pgvector](https://supabase.com/docs/guides/database/extensions/pgvector), [Edge Functions](https://supabase.com/docs/guides/functions).

## GitHub and GitHub Actions (public repository)

- **Purpose:** Source hosting, issues, and CI.
- **Free allowance:** Public repositories can use standard GitHub-hosted runners without consuming the private-repository minutes allowance; artifact/storage limits still apply. Exact current public-repository limits were not independently confirmed.
- **Limits / expected use:** CI runs lint, typecheck, tests, and build on pull requests and main.
- **Enforcement / fallback:** Keep workflows lean; cache dependencies; rerun locally with pnpm if CI is unavailable.
- **Monthly expenditure:** $0.
- **Official source:** [GitHub Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/about-billing-for-github-actions).

## OpenAlex

- **Purpose:** Open scholarly metadata, work search, and citation graph.
- **Free allowance:** Observed in the API's own response notice on 2027-01-01: keyless requests share one $0.10/day budget per IP address; a free key gets its own $1/day budget. Budgets reset at UTC midnight.
- **Limits / expected use:** Low-volume lookup and batched metadata requests; follow API rate and usage terms.
- **Enforcement / fallback:** Responses cached for one hour per query (`use cache`); HTTP 429 is reported in the UI and arXiv results are still shown.
- **Monthly expenditure:** $0.
- **Official source:** [API documentation](https://docs.openalex.org/how-to-use-the-api), [API pricing](https://openalex.org/pricing).

## arXiv API

- **Purpose:** Search and retrieve arXiv metadata and abstracts.
- **Free allowance:** Public API; no numeric free quota confirmed in current official documentation.
- **Limits / expected use:** Small, paced searches; avoid bulk polling.
- **Enforcement / fallback:** Rate-limit requests and cache; use Crossref/OpenAlex metadata if temporarily unavailable.
- **Monthly expenditure:** $0.
- **Official source:** [arXiv API user manual](https://info.arxiv.org/help/api/user-manual.html).

## Crossref REST API

- **Purpose:** DOI and publication metadata lookup.
- **Free allowance:** Public REST API; service pools and rate limits depend on request identification and current policy. No fixed numeric quota is asserted here.
- **Limits / expected use:** Identified, polite requests at low volume.
- **Enforcement / fallback:** Send contact identification where appropriate, throttle, cache, and fall back to OpenAlex/arXiv.
- **Monthly expenditure:** $0.
- **Official source:** [REST API documentation](https://www.crossref.org/documentation/retrieve-metadata/rest-api/), [polite pool](https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/).

## Semantic Scholar API (optional)

- **Purpose:** Optional paper metadata and citation lookups.
- **Free allowance:** API access is subject to key-specific rate limits; exact current quota is not verified here.
- **Limits / expected use:** Optional enrichment at low volume only.
- **Enforcement / fallback:** Disable or defer enrichment on 429/5xx; use OpenAlex, Crossref, and arXiv.
- **Monthly expenditure:** $0.
- **Official source:** [API overview](https://www.semanticscholar.org/product/api), [API documentation](https://api.semanticscholar.org/api-docs/).

## Groq free tier

- **Purpose:** Optional hosted inference.
- **Free allowance:** Free access and per-model rate limits may vary; exact current limits were not verified here.
- **Limits / expected use:** Public metadata only; private material is never sent (ADR-0002), subject to current provider terms.
- **Enforcement / fallback:** Per-user and global token/request budgets; stop on quota errors and fall back to local or extractive features.
- **Monthly expenditure:** $0.
- **Official source:** [Rate limits](https://console.groq.com/docs/rate-limits), [pricing](https://groq.com/pricing/).

## Google Gemini API free tier

- **Purpose:** Optional hosted inference.
- **Free allowance:** Model-specific free tier and rate limits; current exact limits are not verified here.
- **Limits / expected use:** Public scholarly metadata and abstracts only. Google states free-tier inputs and outputs may be used to improve products, so private uploads, private notes and user research queries are never sent (see [privacy policy for AI](../decisions/ADR-0002-auth-privacy.md)). There is no opt-in path in the current design.
- **Enforcement / fallback:** Budget and quota checks; provider adapter refuses payloads tagged private; fall back to local or extractive behavior.
- **Monthly expenditure:** $0.
- **Official source:** [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing), [terms](https://ai.google.dev/gemini-api/terms).

## OpenRouter free models

- **Purpose:** Optional model routing and free-model access.
- **Free allowance:** Model availability, request limits, and terms vary; no stable numeric allowance verified here.
- **Limits / expected use:** Experimental, low-volume public-content use only.
- **Enforcement / fallback:** Model allowlist, request/token budgets, and provider error handling; fall back to local/extractive features.
- **Monthly expenditure:** $0.
- **Official source:** [Free models](https://openrouter.ai/models?pricing=free), [FAQ and limits](https://openrouter.ai/docs/faq).

## Transformers.js local models

- **Purpose:** Optional in-browser/local embeddings or inference without hosted API charges.
- **Free allowance:** Open-source software; no hosted quota. Runtime depends on user device, browser, model size, and download bandwidth.
- **Limits / expected use:** Optional small models; first download may require network and local storage.
- **Enforcement / fallback:** Feature-detect runtime and memory; allow disablement and retain non-model search.
- **Monthly expenditure:** $0.
- **Official source:** [Transformers.js documentation](https://huggingface.co/docs/transformers.js/index).
