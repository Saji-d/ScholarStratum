/**
 * Conservative limits sized for the Supabase and Vercel free plans (see docs/infrastructure/cost-register.md
 * and docs/research/embedding-feasibility.md). Shown to users before they upload.
 */
export const LIMITS = {
  maxBytes: 4 * 1024 * 1024, // below Vercel's 4.5 MB request body limit
  maxPages: 60,
  maxDocumentsPerUser: 20,
  maxPassagesPerDocument: 400,
  uploadsPerDay: 10,
  embeddedPassagesPerUserPerDay: 2_000,
  evidenceQueriesPerMinute: 20,
  evidenceQueriesPerDay: 300,
  parseTimeoutMs: 8_000,
} as const;

/**
 * Project-wide budgets that keep ScholarStratum inside the Supabase Free plan with a wide margin.
 * The plan cannot bill (no paid overages), so exceeding it would mean a service restriction, not a charge;
 * these budgets exist so that never happens.
 *
 * Edge Function invocations: 500,000 per month per organisation, counted whatever the response
 * status (including 401s). Budgets are in invocations (one embed call = one invocation).
 * Daily caps bound any billing cycle to 31 x (5,000 + 1,500) = 201,500 invocations, about 40% of the
 * allowance, even when the 30-day windows do not line up with Supabase's billing cycle. The remaining
 * ~60% absorbs probes of the public function URL, smoke tests and evaluation runs.
 *
 * Capacity: Free plan has 500 MB database per project and 1 GB storage per organisation.
 * Measured ~6.7 KB per passage row including indexes; 40,000 passages is about 270 MB.
 */
export const BUDGETS = {
  ingestInvocationsPerDay: 5_000,
  ingestInvocationsPerMonth: 120_000,
  searchInvocationsPerDay: 1_500,
  searchInvocationsPerMonth: 36_000,
  maxDatabaseBytes: 350 * 1024 * 1024,
  maxStoredBytes: 600 * 1024 * 1024,
  maxPassagesGlobal: 40_000,
} as const;

export const DAY_SECONDS = 86_400;
export const MONTH_SECONDS = 30 * DAY_SECONDS;

export const INDEX_VERSION = "gte-small/384/mean/l2/v1";
export const EMBED_BATCH = 2; // enforced by the Edge Function as well
export const MAX_ATTEMPTS = 5;

/**
 * Private-document features stay off in production until live OAuth and authorization are verified.
 * Enable with DOCUMENTS_ENABLED=1 (local development, tests, or after verification).
 */
export function documentsEnabled(): boolean {
  return process.env.DOCUMENTS_ENABLED === "1";
}
