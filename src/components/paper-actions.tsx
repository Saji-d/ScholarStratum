"use client";

import { useState } from "react";
import { exportFilename, toBibtex, toRis } from "@/lib/export";
import type { Paper } from "@/lib/scholarly/types";
import { Button, buttonClass, InlineStatus } from "./ui/controls";

export function CiteActions({ paper }: { paper: Paper }) {
  const [status, setStatus] = useState<"copied" | "error">();
  return (
    <div className="flex flex-wrap items-center gap-2">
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
      {status && (
        <InlineStatus error={status === "error"}>
          {status === "copied" ? "BibTeX copied." : "Clipboard unavailable."}
        </InlineStatus>
      )}
    </div>
  );
}

function webUrl(url?: string) {
  if (url && /^https?:\/\//i.test(url)) return url;
}

export function PaperLinks({ paper }: { paper: Paper }) {
  const source =
    webUrl(paper.openAccess.landingUrl) ??
    (paper.doi
      ? `https://doi.org/${paper.doi}`
      : paper.openalexId
        ? `https://openalex.org/${paper.openalexId}`
        : undefined);
  const pdf = webUrl(paper.openAccess.pdfUrl);
  return (
    <>
      {source && (
        <a className={buttonClass} href={source} target="_blank" rel="noreferrer">
          Open source ↗
        </a>
      )}
      {pdf && (
        <a className={buttonClass} href={pdf} target="_blank" rel="noreferrer">
          Open PDF ↗
        </a>
      )}
    </>
  );
}
