"use client";

import Link from "next/link";
import { useGuestReadingList } from "@/lib/guest/use-guest-reading-list";
import { guestItemToPaper } from "@/lib/library/guest-to-paper";
import { ExportButtons } from "./export-buttons";

export function GuestLibrary({ accountsAvailable }: { accountsAvailable: boolean }) {
  const { items, remove, clear, ready } = useGuestReadingList();

  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-ink-faint font-mono text-xs">Stored in this browser only</p>
          <h1 className="mt-1 font-serif text-3xl font-medium">Reading list</h1>
        </div>
        {items.length > 0 && <ExportButtons papers={items.map(guestItemToPaper)} />}
      </div>

      {accountsAvailable && (
        <div className="border-rule bg-paper-raised mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-4">
          <p className="text-ink-soft text-sm">
            Sign in to keep papers across devices and add collections, notes, tags and reading status.
          </p>
          <Link
            href="/sign-in?next=/library"
            className="bg-ink text-paper rounded-md px-3 py-1.5 text-sm font-medium hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      )}

      {!ready ? (
        <div className="mt-8 space-y-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-paper-sunken h-16 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="border-rule mt-10 rounded-2xl border border-dashed px-6 py-14 text-center">
          <p className="font-serif text-2xl">Nothing saved yet</p>
          <p className="text-ink-soft mx-auto mt-2 max-w-md">
            Use Save on any search result. Papers you save without an account are kept in this browser only.
          </p>
          <Link href="/search" className="text-slate mt-5 inline-block text-sm underline underline-offset-4">
            Find papers
          </Link>
        </div>
      ) : (
        <>
          <ul className="divide-rule border-rule mt-8 divide-y rounded-xl border">
            {items.map((g) => (
              <li key={g.key} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <a
                    href={g.doi ? `https://doi.org/${g.doi}` : g.landingUrl}
                    className="font-serif text-lg leading-snug [overflow-wrap:anywhere] hover:underline"
                  >
                    {g.title}
                  </a>
                  <p className="text-ink-soft mt-0.5 truncate text-sm">
                    {g.authors.slice(0, 3).join(", ")}
                    {g.year ? ` · ${g.year}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => remove(g.key)}
                  className="text-ink-faint hover:text-clay shrink-0 text-sm"
                  aria-label={`Remove ${g.title}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => clear()} className="text-ink-faint hover:text-clay mt-4 text-sm">
            Clear reading list
          </button>
        </>
      )}
    </div>
  );
}
