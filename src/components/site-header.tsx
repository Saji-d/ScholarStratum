import Link from "next/link";
import { Suspense } from "react";
import { AccountSlot } from "./account-slot";
import { Wordmark } from "./logo";
import { ThemeToggle } from "./theme-toggle";

const NAV = [
  { href: "/search", label: "Discover" },
  { href: "/library", label: "Library" },
  { href: "/status", label: "Status", wide: true },
];

export function SiteHeader() {
  return (
    <header className="border-rule bg-paper/85 sticky top-0 z-30 border-b backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <Link href="/" aria-label="ScholarStratum home" className="rounded">
          <Wordmark />
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-0.5 sm:gap-1">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`text-ink-soft hover:bg-paper-sunken hover:text-ink rounded-md px-2.5 py-1.5 text-sm transition-colors sm:px-3 ${n.wide ? "hidden sm:block" : ""}`}
            >
              {n.label}
            </Link>
          ))}
          <a
            href="https://github.com/Saji-d/ScholarStratum"
            className="text-ink-soft hover:bg-paper-sunken hover:text-ink hidden rounded-md px-3 py-1.5 text-sm transition-colors sm:block"
          >
            GitHub
          </a>
          <ThemeToggle />
          <Suspense fallback={<span className="ml-1 inline-block w-8" />}>
            <AccountSlot />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
