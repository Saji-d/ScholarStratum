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
