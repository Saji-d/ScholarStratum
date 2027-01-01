import "server-only";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

const DAY = 86_400;

/** Durable fixed-window quota shared by all serverless instances. Fails closed if the DB is unreachable. */
export async function consumeQuota(key: string, bucket: string, limit: number, windowSeconds = DAY, cost = 1) {
  const admin = createSupabaseAdmin();
  if (!admin) return false;
  const { data, error } = await admin.rpc("consume_quota", {
    p_key: key,
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
    p_cost: cost,
  });
  return !error && data === true;
}

export type QuotaCheck = { key: string; bucket: string; limit: number; window: number; cost: number };

/**
 * All-or-nothing reservation across several buckets (for example per-user daily + global daily + global
 * monthly). Reserve before the expensive call; reservations are not refunded, so failures and retries
 * count. Fails closed.
 */
export async function reserveQuota(checks: QuotaCheck[]): Promise<boolean> {
  const admin = createSupabaseAdmin();
  if (!admin || checks.length === 0) return false;
  const { data, error } = await admin.rpc("reserve_quota", { p_checks: checks });
  return !error && data === true;
}

export type Capacity = { databaseBytes: number; storedBytes: number; passages: number };

/** Project-wide database/storage usage. Returns null (treated as "no capacity") if it cannot be read. */
export async function capacityStatus(): Promise<Capacity | null> {
  const admin = createSupabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.rpc("capacity_status");
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return null;
  return {
    databaseBytes: Number(row.database_bytes),
    storedBytes: Number(row.stored_bytes),
    passages: Number(row.passages),
  };
}
