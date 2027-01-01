export function localSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (process.env.SS_LOCAL_SUPABASE !== "1" || url !== "http://127.0.0.1:54321") {
    throw new Error("Signed-in E2E requires SS_LOCAL_SUPABASE=1 and Supabase at http://127.0.0.1:54321.");
  }
  if (!publishableKey || !secretKey) {
    throw new Error("Export the publishable and secret keys from supabase status -o env before running signed-in E2E.");
  }
  return { url, publishableKey, secretKey };
}
