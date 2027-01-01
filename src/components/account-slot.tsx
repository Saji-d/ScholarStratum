import Link from "next/link";
import { signOut } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** Session-dependent header slot. Rendered inside <Suspense>; never cached. */
export async function AccountSlot() {
  if (!supabaseEnv()) return null;
  const { user } = await getCurrentUser();
  if (!user) {
    return (
      <Link
        href="/sign-in"
        className="bg-ink text-paper ml-1 rounded-md px-3 py-1.5 text-sm font-medium transition-opacity hover:opacity-90"
      >
        Sign in
      </Link>
    );
  }
  const name = (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "Account";
  return (
    <details className="relative ml-1">
      <summary
        aria-label="Account menu"
        className="bg-ochre/15 text-ochre-ink grid size-8 cursor-pointer list-none place-items-center rounded-full text-sm font-semibold [&::-webkit-details-marker]:hidden"
      >
        {name.trim().charAt(0).toUpperCase()}
      </summary>
      <div className="border-rule bg-paper-raised absolute right-0 mt-2 w-56 rounded-xl border p-1.5 shadow-lg">
        <p className="text-ink-faint truncate px-3 py-2 text-xs">{name}</p>
        <Link href="/library" className="hover:bg-paper-sunken block rounded-md px-3 py-2 text-sm">
          My library
        </Link>
        <form action={signOut}>
          <button type="submit" className="hover:bg-paper-sunken w-full rounded-md px-3 py-2 text-left text-sm">
            Sign out
          </button>
        </form>
      </div>
    </details>
  );
}
