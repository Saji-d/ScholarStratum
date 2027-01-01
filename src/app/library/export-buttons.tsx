"use client";

import { exportFilename, toBibtex, toRis } from "@/lib/export";
import type { Paper } from "@/lib/scholarly/types";

function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportButtons({ papers, label = "Export" }: { papers: Paper[]; label?: string }) {
  const disabled = papers.length === 0;
  const cls =
    "border-rule hover:bg-paper-sunken rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40";
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      <span className="text-ink-faint text-xs">{label}</span>
      <button
        type="button"
        className={cls}
        disabled={disabled}
        onClick={() =>
          download(toBibtex(papers), exportFilename("bibtex", papers.length), "application/x-bibtex;charset=utf-8")
        }
      >
        BibTeX
      </button>
      <button
        type="button"
        className={cls}
        disabled={disabled}
        onClick={() =>
          download(toRis(papers), exportFilename("ris", papers.length), "application/x-research-info-systems")
        }
      >
        RIS
      </button>
    </div>
  );
}
