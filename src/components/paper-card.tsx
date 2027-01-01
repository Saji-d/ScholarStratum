"use client";

import { useId, useState } from "react";
import type { Paper } from "@/lib/scholarly/types";
import { CiteActions, PaperLinks } from "./paper-actions";
import { SaveButton } from "./save-button";
import { Chip } from "./ui/controls";

export const SOURCE_NAME = { openalex: "OpenAlex", arxiv: "arXiv", crossref: "Crossref" } as const;

export function PaperCard({
  paper,
  savedId,
  signedIn = false,
  onSelect,
  selected = false,
  source,
  preview = false,
}: {
  paper: Paper;
  savedId?: string;
  signedIn?: boolean;
  onSelect?: () => void;
  selected?: boolean;
  source?: keyof typeof SOURCE_NAME | null;
  preview?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const abstractId = useId();
  const sources = new Set([...paper.sources, ...(source ? [source] : [])]);
  return (
    <article
      className={`bg-paper-raised min-w-0 rounded-xl border p-4 [overflow-wrap:anywhere] sm:p-5 ${selected ? "border-ochre" : "border-rule"}`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {[...sources].map((name) => (
          <Chip key={name}>{SOURCE_NAME[name]}</Chip>
        ))}
        {paper.year && <Chip>{paper.year}</Chip>}
        {paper.openAccess.isOpen && <Chip tone="good">Open access</Chip>}
        <Chip>{paper.openAccess.pdfUrl ? "PDF link (not ingested)" : "Metadata only"}</Chip>
      </div>
      <h3 className="font-serif text-[1.55rem] leading-tight font-medium tracking-tight">
        {onSelect ? (
          <button
            type="button"
            aria-pressed={selected}
            onClick={onSelect}
            className="hover:text-ochre-ink text-left underline-offset-3 hover:underline"
          >
            {paper.title}
          </button>
        ) : (
          paper.title
        )}
      </h3>
      <p className="text-ink-soft mt-1.5 text-sm">
        {paper.authors
          .slice(0, 3)
          .map(({ name }) => name)
          .join(", ") || "Authors unavailable"}
        {paper.authors.length > 3 && ` + ${paper.authors.length - 3} more`}
        {paper.venue && (
          <>
            {" "}
            · <i>{paper.venue}</i>
          </>
        )}
      </p>
      {paper.abstract && (
        <>
          <p id={abstractId} className={`text-ink-soft mt-3 text-sm leading-relaxed ${expanded ? "" : "line-clamp-2"}`}>
            {paper.abstract}
          </p>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={abstractId}
            onClick={() => setExpanded(!expanded)}
            className="text-slate mt-1 py-1 text-xs font-semibold underline underline-offset-3"
          >
            {expanded ? "Show less" : "Expand abstract"}
          </button>
        </>
      )}
      {(paper.doi || paper.arxivId) && (
        <p className="text-ink-faint mt-2 font-mono text-xs">
          {paper.doi ? `DOI ${paper.doi}` : `arXiv ${paper.arxivId}`}
        </p>
      )}
      <div className="border-rule mt-4 flex flex-wrap items-start gap-2 border-t pt-3">
        {preview ? (
          <Chip tone="good">Saved · example</Chip>
        ) : (
          <SaveButton paper={paper} savedId={savedId} signedIn={signedIn} />
        )}
        <CiteActions paper={paper} />
        <PaperLinks paper={paper} />
      </div>
    </article>
  );
}
