import type { GuestItem } from "@/lib/guest/reading-list";
import type { Paper } from "@/lib/scholarly/types";

/** Rebuilds a minimal Paper from a guest item for import or export. Missing fields stay missing. */
export function guestItemToPaper(g: GuestItem): Paper {
  return {
    key: g.key,
    title: g.title,
    authors: g.authors.map((name) => ({ name })),
    year: g.year,
    venue: g.venue,
    doi: g.doi,
    arxivId: g.arxivId,
    openalexId: g.openalexId,
    openAccess: { isOpen: Boolean(g.pdfUrl), landingUrl: g.landingUrl, pdfUrl: g.pdfUrl },
    topics: [],
    sources: g.arxivId ? ["arxiv"] : g.openalexId ? ["openalex"] : [],
    fullTextAvailable: false,
  };
}
