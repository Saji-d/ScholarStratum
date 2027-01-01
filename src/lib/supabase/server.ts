import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabaseEnv } from "./env";

/**
 * Per-request Supabase client bound to the user's session cookies.
 * Never call this inside a "use cache" scope: session-dependent data must not be cached.
 */
export async function createSupabaseServer() {
  const env = supabaseEnv();
  if (!env) return null;
  // Session reads are request-time work; make that explicit before auth-js touches the clock.
  await connection();
  const store = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

/** Verified user (getUser validates the JWT with Supabase Auth; getSession alone is not trusted). */
export async function getCurrentUser() {
  const supabase = await createSupabaseServer();
  if (!supabase) return { supabase: null, user: null };
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user ?? null };
}
