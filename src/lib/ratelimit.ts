import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { consumeQuota } from "@/lib/ingest/quota";

/** Public discovery limits: protect the shared scholarly API quotas from floods of distinct queries. */
export const PUBLIC_LIMITS = { searchesPerMinute: 20, searchesPerDay: 400, globalSearchesPerDay: 5_000 } as const;
export const MUTATIONS_PER_MINUTE = 120;

/** Salted hash of the client IP; raw addresses are never stored. */
async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
  const salt = process.env.RATE_LIMIT_SALT ?? "";
  return `ip:${createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32)}`;
}

/**
 * True when this visitor may run another public search. If the limiter is not configured
 * (no trusted server key, e.g. local fixtures or CI), discovery stays available.
 */
export async function allowPublicSearch(): Promise<boolean> {
  if (!createSupabaseAdmin()) return true;
  const key = await clientKey();
  return (
    (await consumeQuota(key, "search-min", PUBLIC_LIMITS.searchesPerMinute, 60)) &&
    (await consumeQuota(key, "search-day", PUBLIC_LIMITS.searchesPerDay)) &&
    (await consumeQuota("global", "search-day", PUBLIC_LIMITS.globalSearchesPerDay))
  );
}

/** Per-user ceiling on library mutations (server actions). */
export async function allowMutation(userId: string): Promise<boolean> {
  if (!createSupabaseAdmin()) return true;
  return consumeQuota(`user:${userId}`, "mutation-min", MUTATIONS_PER_MINUTE, 60);
}

export const RATE_LIMITED_MESSAGE = "Rate limited: too many searches from this network. Wait a minute and try again.";
