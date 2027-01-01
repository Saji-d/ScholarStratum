"use client";

import { useState } from "react";
import { exportFilename, toBibtex, toRis } from "@/lib/export";
import type { Paper } from "@/lib/scholarly/types";
import { Button, buttonClass, InlineStatus } from "./ui/controls";

export function CiteActions({ paper }: { paper: Paper }) {
  const { source, pdf } = paperUrls(paper);
  const [status, setStatus] = useState<"copied" | "error">();
  return (
    <details className="relative">
      <summary className="text-ink-soft hover:text-ink min-h-9 cursor-pointer px-2 py-2 text-xs font-semibold underline-offset-3 hover:underline">
        Cite
      </summary>
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(toBibtex([paper]));
              setStatus("copied");
            } catch {
              setStatus("error");
            }
          }}
        >
          Copy BibTeX
        </Button>
        <a
          className={buttonClass}
          href={`data:application/x-research-info-systems;charset=utf-8,${encodeURIComponent(toRis([paper]))}`}
          download={exportFilename("ris", 1)}
        >
          Download RIS
        </a>
        {source && pdf && (
          <a className={buttonClass} href={source} target="_blank" rel="noreferrer">
            Open source ↗
          </a>
        )}
        {status && (
          <InlineStatus error={status === "error"}>
            {status === "copied" ? "BibTeX copied." : "Clipboard unavailable."}
          </InlineStatus>
        )}
      </div>
    </details>
  );
}

function webUrl(url?: string) {
  if (url && /^https?:\/\//i.test(url)) return url;
}

function paperUrls(paper: Paper) {
  const source =
    webUrl(paper.openAccess.landingUrl) ??
    (paper.doi
      ? `https://doi.org/${paper.doi}`
      : paper.openalexId
        ? `https://openalex.org/${paper.openalexId}`
        : undefined);
  return { source, pdf: webUrl(paper.openAccess.pdfUrl) };
}

export function PaperLinks({ paper }: { paper: Paper }) {
  const { pdf, source } = paperUrls(paper);
  const url = pdf ?? source;
  return url ? (
    <a className={`${buttonClass} border-slate text-slate`} href={url} target="_blank" rel="noreferrer">
      Read {pdf ? "PDF" : "source"} ↗
    </a>
  ) : null;
}
