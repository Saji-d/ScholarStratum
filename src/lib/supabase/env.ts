/** Public Supabase settings. The publishable key is safe in the browser; RLS protects data. */
export function supabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

/** OAuth providers are only shown when the deployment says they are configured in Supabase. */
export type OAuthProvider = "google" | "github";
export function enabledProviders(): OAuthProvider[] {
  const raw = process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is OAuthProvider => s === "google" || s === "github");
}
