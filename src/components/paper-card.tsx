import type { Paper } from "@/lib/scholarly/types";

const SOURCE_NAME = { openalex: "OpenAlex", arxiv: "arXiv" } as const;

function authorLine(p: Paper) {
  if (p.authors.length === 0) return "Unknown authors";
  const names = p.authors.slice(0, 3).map((a) => a.name);
  return p.authors.length > 3 ? `${names.join(", ")} + ${p.authors.length - 3} more` : names.join(", ");
}

export function PaperCard({ paper: p }: { paper: Paper }) {
  const href = p.doi ? `https://doi.org/${p.doi}` : p.openAccess.landingUrl;
  return (
    <article className="py-5">
      <h2 className="font-serif text-[1.2rem] leading-snug font-medium text-balance">
        {href ? (
          <a href={href} className="decoration-ochre/60 underline-offset-4 hover:underline" rel="noreferrer">
            {p.title}
          </a>
        ) : (
          p.title
        )}
      </h2>
      <p className="text-ink-soft mt-1 text-sm">
        {authorLine(p)}
        {p.year && <> · {p.year}</>}
        {p.venue && (
          <>
            {" "}
            · <span className="italic">{p.venue}</span>
          </>
        )}
      </p>
      {p.abstract && <p className="text-ink-soft mt-2 line-clamp-3 text-[0.95rem] leading-relaxed">{p.abstract}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        {p.openAccess.isOpen ? (
          <span className="bg-moss/12 text-moss rounded px-1.5 py-0.5 font-medium">Open access</span>
        ) : (
          <span className="bg-paper-sunken text-ink-faint rounded px-1.5 py-0.5">Metadata only</span>
        )}
        {p.citations && (
          <span className="text-ink-faint" title={`Citation count reported by ${SOURCE_NAME[p.citations.source]}`}>
            {p.citations.count.toLocaleString("en")} citations ({SOURCE_NAME[p.citations.source]})
          </span>
        )}
        {p.openAccess.pdfUrl && (
          <a href={p.openAccess.pdfUrl} className="text-slate underline-offset-4 hover:underline" rel="noreferrer">
            PDF
          </a>
        )}
        {p.doi && <span className="text-ink-faint font-mono">doi:{p.doi}</span>}
        {p.arxivId && <span className="text-ink-faint font-mono">arXiv:{p.arxivId}</span>}
        <span className="text-ink-faint ml-auto">via {p.sources.map((s) => SOURCE_NAME[s]).join(" + ")}</span>
      </div>
    </article>
  );
}
