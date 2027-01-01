"use client";

import { useId, useState, type MouseEvent } from "react";
import { Button, InlineStatus } from "@/components/ui/controls";
import { findEvidence } from "@/lib/ingest/actions";
import type { EvidencePassage, EvidenceResult } from "@/lib/ingest/evidence";
import type { DocumentSummary } from "@/lib/ingest/queries";
import { pageCitation } from "./reader";

type Mode = "semantic" | "lexical";
const errors = {
  quota: "Search quota reached. Try again later.",
  unavailable: "The embedding service is unavailable. You can switch to Keyword baseline and search again.",
  invalid: "Enter a query between 3 and 500 characters. If your session expired, sign in again.",
  server: "Couldn’t search your documents. Try again shortly.",
};

function highlightedQuote(body: string, query: string) {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu))].sort((a, b) => b.length - a.length);
  if (!terms.length) return body;
  const parts = body.split(new RegExp(`(${terms.join("|")})`, "giu"));
  return parts.map((part, index) =>
    index % 2 ? (
      <mark key={index} className="bg-ochre/20 text-ink">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function DocumentSearch({
  ready,
  onInspect,
}: {
  ready: DocumentSummary[];
  onInspect: (passage: EvidencePassage, trigger: HTMLElement) => void;
}) {
  const queryId = useId();
  const scoreHint = useId();
  const [mode, setMode] = useState<Mode>("semantic");
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [checked, setChecked] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ query: string; data: EvidenceResult }>();
  const selected = ready.filter((doc) => checked.includes(doc.id));
  const display = result?.data;
  const passages = display?.ok
    ? display.passages.filter((passage) => ready.some((doc) => doc.id === passage.documentId))
    : [];

  function inspect(event: MouseEvent<HTMLButtonElement>, passage: EvidencePassage) {
    onInspect(passage, event.currentTarget);
  }

  const cards = display?.ok && (
    <ol className="space-y-3">
      {passages.map((passage, index) => (
        <li
          key={passage.id}
          className="border-rule bg-paper-raised space-y-2 rounded-lg border p-4 [overflow-wrap:anywhere]"
        >
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <h3 className="min-w-0 font-serif text-lg leading-snug">{passage.documentTitle}</h3>
            <span
              className="text-ink-faint font-mono text-xs"
              title={
                display.mode === "semantic"
                  ? "Cosine similarity ranks matches. It is not a confidence score."
                  : undefined
              }
              aria-describedby={display.mode === "semantic" ? scoreHint : undefined}
            >
              {display.mode === "semantic" ? `similarity ${passage.score.toFixed(2)}` : `rank ${index + 1}`}
            </span>
          </div>
          <p className="text-ink-soft font-mono text-xs">
            {pageCitation(passage)}
            {passage.section && ` · ${passage.section}`}
          </p>
          <blockquote className="border-l-ochre/50 border-l-2 pl-3 text-sm leading-relaxed whitespace-pre-wrap">
            {display.mode === "lexical" && result ? highlightedQuote(passage.body, result.query) : passage.body}
          </blockquote>
          <Button
            onClick={(event) => inspect(event, passage)}
            aria-label={`Inspect passage in ${passage.documentTitle}, ${pageCitation(passage)}`}
          >
            Inspect passage
          </Button>
        </li>
      ))}
    </ol>
  );

  return (
    <section
      aria-labelledby="document-search"
      className="border-rule bg-paper-raised min-w-0 rounded-xl border p-4 sm:p-5"
    >
      <h2 id="document-search" className="font-serif text-2xl">
        Search your documents
      </h2>
      <p className="text-ink-soft mt-1 text-sm">
        Evidence search returns passages from your PDFs. It provides no AI-generated answers.
      </p>
      <form
        className="mt-4 space-y-4"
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
            setResult({ query, data });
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
            className="border-rule bg-paper placeholder:text-ink-faint w-full min-w-0 rounded-lg border px-3 py-2 text-base"
          />
        </div>
        <fieldset className="min-w-0">
          <legend className="text-sm font-semibold">Search mode</legend>
          <div className="text-ink-soft mt-1 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === "semantic"} onChange={() => setMode("semantic")} />{" "}
              Semantic
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === "lexical"} onChange={() => setMode("lexical")} />{" "}
              Keyword baseline
            </label>
          </div>
        </fieldset>
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold">Document scope</legend>
          <div className="text-ink-soft flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="scope" checked={scope === "all"} onChange={() => setScope("all")} /> All ready
              documents
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="scope" checked={scope === "selected"} onChange={() => setScope("selected")} />{" "}
              Selected documents
            </label>
          </div>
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
                  {doc.title}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <Button
          type="submit"
          disabled={pending || !ready.length || (scope === "selected" && !selected.length)}
          className="bg-slate text-paper hover:bg-slate/85"
        >
          {pending ? "Searching…" : "Find evidence"}
        </Button>
        {!ready.length && <InlineStatus>Upload a PDF and wait for its status to change to Ready.</InlineStatus>}
        {scope === "selected" && ready.length > 0 && !selected.length && (
          <InlineStatus>Select at least one document to search.</InlineStatus>
        )}
      </form>
      <span id={scoreHint} className="sr-only">
        Cosine similarity ranks matches. It is not a confidence score.
      </span>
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
            <InlineStatus error>{errors[display.error]}</InlineStatus>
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
