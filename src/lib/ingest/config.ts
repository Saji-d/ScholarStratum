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
  embeddedPassagesGlobalPerDay: 40_000,
  evidenceQueriesPerMinute: 20,
  evidenceQueriesPerDay: 300,
  parseTimeoutMs: 8_000,
} as const;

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
