import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Library" };

export default function LibraryPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <p className="text-ochre font-mono text-xs">Planned · Milestone 1</p>
      <h1 className="mt-2 font-serif text-3xl font-medium">Your research library</h1>
      <p className="text-ink-soft mt-3 max-w-xl leading-relaxed">
        Collections, notes, tags and reading status, private to your account, are in development and not yet available.
        Paper discovery already works.
      </p>
      <Link
        href="/search"
        className="bg-ink text-paper mt-8 inline-block rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90"
      >
        Discover papers
      </Link>
    </div>
  );
}
