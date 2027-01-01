"use client";

import { useEffect, useId, useRef, useState } from "react";
import { inspectDocument } from "@/app/documents/actions";
import { Button, InlineStatus } from "@/components/ui/controls";
import { Sheet } from "@/components/ui/sheet";
import type { PassageView } from "@/lib/ingest/queries";

export type Source = { id: string; title: string; page: number; pageCount?: number; match?: string };

export function pageCitation({
  pageStart,
  pageEnd,
  pageLabel,
}: Pick<PassageView, "pageStart" | "pageEnd" | "pageLabel">) {
  const pages = pageStart === pageEnd ? `p. ${pageStart + 1}` : `pp. ${pageStart + 1}–${pageEnd + 1}`;
  return pageLabel ? `PDF ${pages} · printed ${pageLabel}` : pages;
}

function SourcePage({ source, page, onCount }: { source: Source; page: number; onCount: (count: number) => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof inspectDocument>> | undefined>();

  useEffect(() => {
    let active = true;
    inspectDocument(source.id, page).then(
      (result) => {
        if (!active) return;
        setData(result);
        if (result) onCount(result.pageCount);
      },
      () => {
        if (active) setData(null);
      },
    );
    return () => {
      active = false;
    };
  }, [source.id, page, onCount]);

  if (data === undefined)
    return (
      <div role="status">
        <span className="sr-only">Loading passages</span>
        <div className="bg-paper-sunken h-24 rounded-lg motion-safe:animate-pulse" />
      </div>
    );
  if (!data)
    return <InlineStatus error>Couldn’t open this page. The document may no longer be available.</InlineStatus>;
  const pageUrl = data.pdfUrl ? `${data.pdfUrl}#page=${page + 1}` : null;

  return (
    <>
      {pageUrl ? (
        <div className="space-y-2">
          <a
            className="text-ochre-ink inline-block py-1 text-sm font-semibold underline underline-offset-4"
            href={pageUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open PDF page {page + 1} in a new tab
          </a>
          {navigator.pdfViewerEnabled && (
            <iframe
              title={`${source.title} — PDF page ${page + 1}`}
              src={pageUrl}
              referrerPolicy="no-referrer"
              className="border-rule bg-paper-sunken h-[min(55dvh,40rem)] w-full rounded-lg border"
            />
          )}
        </div>
      ) : (
        <InlineStatus error>The original PDF couldn’t be opened. Reopen the reader to try again.</InlineStatus>
      )}
      {data.passages.length === 0 && <InlineStatus>No text passages on this page.</InlineStatus>}
      <ol aria-label="Extracted passages" className="space-y-3">
        {data.passages.map((passage) => {
          const selected = passage.id === source.match;
          return (
            <li
              key={passage.id}
              className={`rounded-lg border p-3 ${selected ? "border-ochre bg-ochre/10" : "border-rule"}`}
            >
              <p className="text-ink-soft font-mono text-xs [overflow-wrap:anywhere]">
                {selected && <strong className="text-ochre-ink">Matched passage · </strong>}
                {pageCitation(passage)}
                {passage.section && ` · ${passage.section}`}
              </p>
              <p className="mt-2 text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                {passage.body}
              </p>
            </li>
          );
        })}
      </ol>
    </>
  );
}

export function PassageReader({ source, wide, onClose }: { source: Source; wide: boolean; onClose: () => void }) {
  const label = useId();
  const [page, setPage] = useState(source.page);
  const [pageCount, setPageCount] = useState(source.pageCount ?? 0);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    close.current?.focus({ preventScroll: !wide });
  }, [wide]);

  const content = (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <h2 id={label} className="font-serif text-2xl leading-tight [overflow-wrap:anywhere]">
          {source.title}
        </h2>
        <Button ref={close} onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={page === 0} onClick={() => setPage(page - 1)}>
          Previous page
        </Button>
        <Button disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>
          Next page
        </Button>
        <span className="text-ink-soft font-mono text-xs" role="status">
          PDF p. {page + 1}
          {pageCount > 0 && ` of ${pageCount}`}
        </span>
      </div>
      <SourcePage key={page} source={source} page={page} onCount={setPageCount} />
    </div>
  );
  return wide ? (
    <section
      aria-labelledby={label}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className="border-rule bg-paper-raised scroll-mt-20 rounded-xl border p-5"
    >
      {content}
    </section>
  ) : (
    <Sheet labelId={label} onClose={onClose}>
      {content}
    </Sheet>
  );
}
