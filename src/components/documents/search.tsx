"use client";

import { useId, useState } from "react";
import { Button, InlineStatus } from "@/components/ui/controls";
import { findEvidence } from "@/lib/ingest/actions";
import type { EvidencePassage, EvidenceResult } from "@/lib/ingest/evidence";
import type { DocumentSummary } from "@/lib/ingest/queries";
import { documentTitle } from "./title";
import { pageCitation } from "./reader";

const searchModes = [
  { value: "semantic", label: "Semantic", hint: "Find passages with related meaning." },
  { value: "lexical", label: "Keyword", hint: "Find passages that use your search terms." },
  { value: "hybrid", label: "Hybrid", hint: "Combine matching terms with related meaning." },
] as const;

const defaultMode: (typeof searchModes)[number]["value"] = searchModes[0].value;
const errors = {
  quota: "Search quota reached. Try again later.",
  unavailable: "The embedding service is unavailable. You can switch to Keyword and search again.",
  invalid: "Enter a query between 3 and 500 characters. If your session expired, sign in again.",
  server: "Couldn’t search your documents. Try again shortly.",
};

function queryPattern(query: string) {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu))]
    .filter((term) => term.length > 1)
    .sort((a, b) => b.length - a.length);
  return terms.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${terms.join("|")})(?![\\p{L}\\p{N}])`, "giu") : null;
}

function highlightedQuote(body: string, pattern: RegExp | null) {
  return pattern
    ? body.split(pattern).map((part, index) =>
        index % 2 ? (
          <mark key={index} className="bg-ochre/25 text-ink">
            {part}
          </mark>
        ) : (
          part
        ),
      )
    : body;
}

function excerpt(body: string, pattern: RegExp | null) {
  const text = body.replace(/\s+/g, " ").trim();
  const sentences = Array.from(new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text));
  const scores = sentences.map(({ segment }) => (pattern ? new Set(segment.toLowerCase().match(pattern)).size : 0));
  const best = scores.indexOf(Math.max(...scores));
  const sentence = sentences[best];
  const matchOffset = sentence && pattern ? sentence.segment.search(pattern) : -1;
  const start = (sentence?.index ?? 0) + (matchOffset > 260 ? matchOffset - 100 : 0);
  const end = Math.min(sentences[best + 3]?.index ?? text.length, start + 420);
  const preview = text.slice(start, end).trim();
  return {
    preview: `${start ? "…" : ""}${preview}${end < text.length ? "…" : ""}`,
    truncated: start > 0 || end < text.length,
  };
}

export function DocumentSearch({
  ready,
  onInspect,
}: {
  ready: DocumentSummary[];
  onInspect: (passage: EvidencePassage, trigger: HTMLElement) => void;
}) {
  const queryId = useId();
  const scopeId = useId();
  const [mode, setMode] = useState<(typeof searchModes)[number]["value"]>(defaultMode);
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [checked, setChecked] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ query: string; data: EvidenceResult; hybridRejected?: boolean }>();
  const selected = ready.filter((doc) => checked.includes(doc.id));
  const display = result?.data;
  const passages = display?.ok
    ? display.passages.filter((passage) => ready.some((doc) => doc.id === passage.documentId))
    : [];

  const pattern = result ? queryPattern(result.query) : null;
  const cards = (
    <ol className="space-y-3">
      {passages.map((passage) => {
        const document = ready.find((doc) => doc.id === passage.documentId);
        const title = document ? documentTitle(document) : passage.documentTitle;
        const { preview, truncated } = excerpt(passage.body, pattern);
        return (
          <li
            key={passage.id}
            className="border-rule bg-paper-raised space-y-3 rounded-xl border p-4 [overflow-wrap:anywhere] sm:p-5"
          >
            <h3 className="font-serif text-lg leading-snug">
              <button
                type="button"
                className="text-ochre-ink decoration-ochre/50 text-left underline underline-offset-4 hover:decoration-current"
                onClick={(event) => onInspect({ ...passage, documentTitle: title }, event.currentTarget)}
                aria-label={`Open ${title}, ${pageCitation(passage)}`}
              >
                {title} <span className="ml-1 font-sans text-xs whitespace-nowrap">{pageCitation(passage)}</span>
              </button>
            </h3>
            {passage.section && <p className="text-ink-soft text-xs">{passage.section}</p>}
            <blockquote className="border-l-ochre/50 border-l-2 pl-3 text-sm leading-relaxed">
              {highlightedQuote(preview, pattern)}
            </blockquote>
            {truncated && (
              <details className="space-y-2">
                <summary className="text-ochre-ink w-fit cursor-pointer py-1 text-sm font-semibold">
                  Show full passage
                </summary>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{highlightedQuote(passage.body, pattern)}</p>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );

  return (
    <section aria-labelledby="document-search" className="min-w-0">
      <h2 id="document-search" className="font-serif text-3xl tracking-tight">
        Search your documents
      </h2>
      <p className="text-ink-soft mt-1 text-sm">Find passages in your PDFs and open the cited pages.</p>
      <form
        className="border-rule bg-paper-raised mt-4 space-y-4 rounded-xl border p-4 sm:p-6"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          const query = String(new FormData(event.currentTarget).get("query") ?? "").trim();
          if (query.length < 3) {
            setResult({ query, data: { ok: false, error: "invalid" } });
            return;
          }
          setPending(true);
          setResult(undefined);
          try {
            const data = await findEvidence({
              query,
              mode,
              documentIds: scope === "all" ? null : selected.map((doc) => doc.id),
            });
            setResult({ query, data, hybridRejected: mode === "hybrid" && !data.ok && data.error === "invalid" });
          } catch {
            setResult({ query, data: { ok: false, error: "server" } });
          } finally {
            setPending(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <label htmlFor={queryId} className="block text-sm font-semibold">
            Search query
          </label>
          <input
            id={queryId}
            type="search"
            name="query"
            minLength={3}
            maxLength={500}
            required
            placeholder="Enter a question or keywords"
            className="border-rule bg-paper placeholder:text-ink-soft w-full min-w-0 rounded-lg border px-4 py-4 text-base"
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label htmlFor={scopeId} className="text-sm font-semibold">
            Search in
          </label>
          <select
            id={scopeId}
            value={scope}
            onChange={(event) => setScope(event.target.value === "selected" ? "selected" : "all")}
            className="border-rule bg-paper min-h-10 rounded-md border px-2 text-sm"
          >
            <option value="all">All documents</option>
            <option value="selected">Selected documents</option>
          </select>
        </div>
        <fieldset className="min-w-0 space-y-2" hidden={scope !== "selected" || !ready.length}>
          <legend className="text-ink-soft text-sm">{selected.length} selected</legend>
          {scope === "selected" && ready.length > 0 && (
            <div className="border-rule bg-paper max-h-44 space-y-2 overflow-y-auto rounded-lg border p-3">
              {ready.map((doc) => (
                <label key={doc.id} className="flex items-start gap-2 text-sm [overflow-wrap:anywhere]">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked.includes(doc.id)}
                    onChange={(event) => {
                      setChecked(event.target.checked ? [...checked, doc.id] : checked.filter((id) => id !== doc.id));
                    }}
                  />
                  {documentTitle(doc)}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <details className="min-w-0">
            <summary className="text-ink-soft w-fit cursor-pointer py-2 text-sm font-semibold">Search settings</summary>
            <fieldset className="border-rule bg-paper mt-1 space-y-2 rounded-lg border px-3 pb-3">
              <legend className="px-1 text-sm font-semibold">Search mode</legend>
              {searchModes.map(({ value, label, hint }) => (
                <label key={value} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                  <input
                    type="radio"
                    name="mode"
                    className="mt-1"
                    checked={mode === value}
                    onChange={() => setMode(value)}
                  />
                  <span>
                    {label}
                    <span className="text-ink-soft block text-xs">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </details>
          <Button
            type="submit"
            disabled={pending || !ready.length || (scope === "selected" && !selected.length)}
            className="bg-slate text-paper hover:bg-slate/85 min-h-10 px-4"
          >
            {pending ? "Searching…" : "Find evidence"}
          </Button>
        </div>
        {!ready.length && <InlineStatus>Upload a PDF and wait for its status to change to Ready.</InlineStatus>}
        {scope === "selected" && ready.length > 0 && !selected.length && (
          <InlineStatus>Select at least one document to search.</InlineStatus>
        )}
      </form>
      {pending && (
        <div role="status" className="mt-4">
          <span className="sr-only">Searching your documents</span>
          <div className="bg-paper-sunken h-24 rounded-lg motion-safe:animate-pulse" />
        </div>
      )}
      {display && (
        <div className="border-rule mt-5 space-y-3 border-t pt-4">
          {display.ok && display.degraded && (
            <InlineStatus>
              Semantic search isn’t available right now, so these results come from keyword search.
            </InlineStatus>
          )}
          {!display.ok ? (
            <InlineStatus error>
              {result?.hybridRejected
                ? "Hybrid search is currently unavailable. Choose Semantic or Keyword in Search settings."
                : errors[display.error]}
            </InlineStatus>
          ) : display.insufficient || !passages.length ? (
            <>
              <h3 role="status" className="font-serif text-xl">
                Not enough evidence in your documents
              </h3>
              {passages.length > 0 && (
                <details className="space-y-3">
                  <summary className="text-ink-soft cursor-pointer text-sm font-semibold">
                    Closest passages (weak match)
                  </summary>
                  {cards}
                </details>
              )}
            </>
          ) : (
            <>
              <p role="status" className="text-ink-soft text-sm">
                {passages.length} {passages.length === 1 ? "passage" : "passages"} found
              </p>
              {cards}
            </>
          )}
        </div>
      )}
    </section>
  );
}
