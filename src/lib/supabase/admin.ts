import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Trusted server client (secret key). Used only for operations users must not perform directly,
 * such as writing verified shared paper metadata. Never import from client components.
 */
let cached: SupabaseClient | null | undefined;
export function createSupabaseAdmin(): SupabaseClient | null {
  if (cached !== undefined) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  cached = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return cached;
}
