import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DocumentWorkspace } from "@/components/documents/workspace";
import { buttonClass } from "@/components/ui/controls";
import { documentsEnabled } from "@/lib/ingest/config";
import { listDocuments } from "@/lib/ingest/queries";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents" };

async function PrivateWorkspace() {
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) {
    return (
      <section className="border-rule bg-paper-raised space-y-4 rounded-xl border p-5">
        <h2 className="font-serif text-2xl">Sign in to research your PDFs</h2>
        <p className="text-ink-soft text-sm">
          Upload papers to your private document library and search for passages you can trace back to the page.
        </p>
        <Link className={buttonClass} href="/sign-in?next=/documents">
          Sign in
        </Link>
      </section>
    );
  }
  return <DocumentWorkspace initialDocuments={await listDocuments(supabase)} />;
}

function WorkspaceSkeleton() {
  return (
    <div role="status" className="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <span className="sr-only">Loading your document workspace</span>
      <div className="bg-paper-sunken h-40 rounded-xl motion-safe:animate-pulse" />
      <div className="bg-paper-sunken h-56 rounded-xl motion-safe:animate-pulse" />
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="mb-5 font-serif text-4xl tracking-tight sm:text-5xl">Documents</h1>
      {documentsEnabled() ? (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <PrivateWorkspace />
        </Suspense>
      ) : (
        <section className="border-rule bg-paper-raised max-w-2xl space-y-4 rounded-xl border p-5">
          <h2 className="font-serif text-2xl">Document research is coming</h2>
          <p className="text-ink-soft text-sm">
            We’re verifying the document research workspace before opening it. You can still find papers in Discover.
          </p>
          <Link className={buttonClass} href="/search">
            Discover papers
          </Link>
        </section>
      )}
    </div>
  );
}
