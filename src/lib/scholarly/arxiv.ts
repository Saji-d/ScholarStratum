import "server-only";
import { cacheLife } from "next/cache";
import { XMLParser } from "fast-xml-parser";
import { normalizeArxivId, normalizeDoi } from "./identifiers";
import type { Paper, SearchQuery, SourceResult } from "./types";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Build an arXiv query: quoted phrase tokens are ANDed across title+abstract. */
export function buildArxivQuery(q: string): string {
  const terms = q
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 8);
  return terms.map((t) => `all:${t}`).join(" AND ");
}

/* eslint-disable @typescript-eslint/no-explicit-any -- Atom feed payload */
export function parseArxivFeed(xml: string): { papers: Paper[]; total?: number } {
  const doc = parser.parse(xml);
  const feed = doc.feed ?? {};
  const papers: Paper[] = asArray<any>(feed.entry)
    .map((e): Paper | null => {
      const arxivId = normalizeArxivId(clean(e.id));
      const title = clean(e.title);
      if (!arxivId || !title) return null;
      const links = asArray<any>(e.link);
      const pdf = links.find((l) => l["@title"] === "pdf")?.["@href"];
      const doi = normalizeDoi(clean(e["arxiv:doi"]?.["#text"] ?? e["arxiv:doi"]));
      const published = clean(e.published);
      return {
        key: doi ? `doi:${doi}` : `arxiv:${arxivId}`,
        title,
        authors: asArray<any>(e.author).map((a) => ({ name: clean(a.name) })),
        year: published ? Number(published.slice(0, 4)) : undefined,
        venue: "arXiv",
        doi,
        arxivId,
        abstract: clean(e.summary) || undefined,
        openAccess: {
          isOpen: true,
          landingUrl: `https://arxiv.org/abs/${arxivId}`,
          pdfUrl: pdf ? String(pdf).replace(/^http:/, "https:") : `https://arxiv.org/pdf/${arxivId}`,
        },
        topics: asArray<any>(e.category)
          .map((c) => c["@term"])
          .filter(Boolean)
          .slice(0, 3),
        sources: ["arxiv"],
        fullTextAvailable: true,
      };
    })
    .filter((p): p is Paper => p !== null);
  const total = Number(feed["opensearch:totalResults"]?.["#text"] ?? feed["opensearch:totalResults"]);
  return { papers, total: Number.isFinite(total) ? total : undefined };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

async function fetchArxivFeed(url: string): Promise<string> {
  "use cache";
  cacheLife("hours");
  if (process.env.SS_FIXTURES === "1" && !process.env.VERCEL) {
    if (url.includes("zzfailarxivzz")) throw new Error("arXiv fixture failure");
    const { topicFeed, ragasFeed } = await import("./fixtures/arxiv");
    return url.includes("id_list=") ? ragasFeed : topicFeed;
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  return res.text();
}

export async function searchArxiv(query: SearchQuery): Promise<SourceResult> {
  const t0 = Date.now();
  const sq = buildArxivQuery(query.q);
  if (!sq) return { source: "arxiv", papers: [], ms: 0 };
  try {
    const params = new URLSearchParams({
      search_query: sq,
      start: "0",
      max_results: String(Math.min(query.limit ?? 10, 25)),
      sortBy: "relevance",
    });
    const parsed = parseArxivFeed(await fetchArxivFeed(`https://export.arxiv.org/api/query?${params}`));
    const { total } = parsed;
    let { papers } = parsed;
    if (query.fromYear) papers = papers.filter((p) => !p.year || p.year >= query.fromYear!);
    if (query.toYear) papers = papers.filter((p) => !p.year || p.year <= query.toYear!);
    return { source: "arxiv", papers, total, ms: Date.now() - t0 };
  } catch (e) {
    return { source: "arxiv", papers: [], error: (e as Error).message, ms: Date.now() - t0 };
  }
}
