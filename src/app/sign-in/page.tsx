import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StrataMark } from "@/components/logo";
import { safeNext } from "@/lib/auth/safe-next";
import { enabledProviders } from "@/lib/supabase/env";
import { OAuthButtons } from "./oauth-buttons";

export const metadata: Metadata = { title: "Sign in" };

async function SignInBody({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  const failed = sp.error === "callback";
  const providers = enabledProviders();

  return (
    <>
      {failed && (
        <p role="alert" className="border-clay/40 bg-clay/5 text-ink-soft mb-5 rounded-lg border px-4 py-3 text-sm">
          Sign-in did not complete. Please try again.
        </p>
      )}
      {providers.length > 0 ? (
        <OAuthButtons providers={providers} next={next} />
      ) : (
        <p className="border-rule bg-paper-sunken text-ink-soft rounded-lg border px-4 py-3 text-sm">
          Account sign-in is being set up for this deployment. Discovery and the browser-only reading list work without
          an account.
        </p>
      )}
    </>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <div className="mx-auto grid min-h-[70vh] max-w-5xl items-center gap-12 px-5 py-14 md:grid-cols-2">
      <section>
        <StrataMark className="size-10" />
        <h1 className="mt-6 font-serif text-4xl leading-tight font-medium tracking-[-0.01em]">
          Keep your research in one place.
        </h1>
        <ul className="text-ink-soft mt-6 space-y-3 leading-relaxed">
          <li>Save papers from any search and sort them into collections.</li>
          <li>Private notes, tags and reading status, visible only to you.</li>
          <li>Export any selection as BibTeX or RIS.</li>
        </ul>
        <div className="text-ink-faint mt-6 space-y-2 text-sm leading-relaxed">
          <p>
            <strong className="text-ink-soft font-medium">Account:</strong> the name, email and profile picture link
            that Google or GitHub shares, kept by our authentication service to identify your account.
          </p>
          <p>
            <strong className="text-ink-soft font-medium">Workspace:</strong> the papers, collections, notes, tags and
            reading status you create, stored so you can use them across devices. Only your account can read them.
          </p>
          <p>
            Discovery searches are sent to OpenAlex, arXiv and Crossref to find papers. Your private notes and research
            workspace are never sent to AI model providers.
          </p>
        </div>
      </section>
      <section className="border-rule bg-paper-raised rounded-2xl border p-7 shadow-[0_1px_0_var(--rule)] sm:p-9">
        <h2 className="font-serif text-2xl font-medium">Sign in</h2>
        <p className="text-ink-soft mt-1 mb-6 text-sm">
          No password needed. New accounts are created on first sign-in.
        </p>
        <Suspense fallback={<div className="bg-paper-sunken h-12 animate-pulse rounded-xl" />}>
          <SignInBody searchParams={searchParams} />
        </Suspense>
        <p className="text-ink-faint mt-6 text-xs">
          Prefer not to sign in?{" "}
          <Link href="/search" className="hover:text-ink underline underline-offset-4">
            Keep exploring
          </Link>{" "}
          — papers you save stay in this browser.
        </p>
      </section>
    </div>
  );
}
