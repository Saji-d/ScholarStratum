import type { Metadata } from "next";
import { Suspense } from "react";
import { getLibrary, type ReadingStatus } from "@/lib/library/queries";
import { supabaseEnv } from "@/lib/supabase/env";
import { GuestLibrary } from "./guest-library";
import { LibraryWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Library" };

const STATUSES: ReadingStatus[] = ["to_read", "reading", "read"];

async function LibraryView({ searchParams }: Pick<PageProps<"/library">, "searchParams">) {
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 200) : undefined);
  const statusParam = str("status");
  const filter = {
    q: str("q"),
    status: STATUSES.includes(statusParam as ReadingStatus) ? (statusParam as ReadingStatus) : undefined,
    collectionId: str("collection"),
    tagId: str("tag"),
    bookmarked: str("view") === "bookmarked",
  };

  const data = supabaseEnv() ? await getLibrary(filter) : null;
  if (!data) return <GuestLibrary accountsAvailable={Boolean(supabaseEnv())} />;
  return <LibraryWorkspace data={data} filter={filter} />;
}

function LibrarySkeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 lg:grid-cols-[15rem_1fr]" aria-busy="true">
      <div className="hidden space-y-3 lg:block">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-paper-sunken h-7 animate-pulse rounded-md" />
        ))}
      </div>
      <div className="space-y-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-paper-sunken h-24 animate-pulse rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function LibraryPage({ searchParams }: PageProps<"/library">) {
  return (
    <Suspense fallback={<LibrarySkeleton />}>
      <LibraryView searchParams={searchParams} />
    </Suspense>
  );
}
