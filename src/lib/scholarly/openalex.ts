import "server-only";
import { cacheLife } from "next/cache";
import { normalizeArxivId, normalizeDoi } from "./identifiers";
import type { Paper, SearchQuery, SourceResult } from "./types";

const BASE = "https://api.openalex.org";
const SELECT = [
  "id",
  "doi",
  "title",
  "publication_year",
  "authorships",
  "primary_location",
  "best_oa_location",
  "open_access",
  "cited_by_count",
  "abstract_inverted_index",
  "topics",
  "ids",
].join(",");

/** OpenAlex ships abstracts as an inverted index (word → positions). */
export function reconstructAbstract(index: Record<string, number[]> | null | undefined): string | undefined {
  if (!index) return undefined;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const p of positions) words[p] = word;
  const text = words.filter(Boolean).join(" ").trim();
  return text || undefined;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- external API payload, narrowed field by field */
export function mapOpenAlexWork(w: any): Paper | null {
  if (!w?.title) return null;
  const doi = normalizeDoi(w.doi ?? w.ids?.doi);
  const arxivId = normalizeArxivId(w.ids?.arxiv ?? undefined);
  const oa = w.best_oa_location ?? null;
  const openalexId = typeof w.id === "string" ? w.id.replace("https://openalex.org/", "") : undefined;
  return {
    key: doi ? `doi:${doi}` : `openalex:${openalexId}`,
    title: String(w.title).replace(/<[^>]+>/g, ""),
    authors: (w.authorships ?? []).slice(0, 25).map((a: any) => ({
      name: a?.author?.display_name ?? "Unknown",
      orcid: a?.author?.orcid ?? undefined,
    })),
    year: w.publication_year ?? undefined,
    venue: w.primary_location?.source?.display_name ?? undefined,
    doi,
    arxivId,
    openalexId,
    abstract: reconstructAbstract(w.abstract_inverted_index),
    citations: typeof w.cited_by_count === "number" ? { count: w.cited_by_count, source: "openalex" } : undefined,
    openAccess: {
      isOpen: Boolean(w.open_access?.is_oa),
      landingUrl: oa?.landing_page_url ?? w.open_access?.oa_url ?? undefined,
      pdfUrl: oa?.pdf_url ?? undefined,
      license: oa?.license ?? undefined,
    },
    topics: (w.topics ?? [])
      .slice(0, 3)
      .map((t: any) => t.display_name)
      .filter(Boolean),
    sources: ["openalex"],
    fullTextAvailable: Boolean(oa?.pdf_url),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function buildOpenAlexUrl(query: SearchQuery, apiKey?: string): string {
  const params = new URLSearchParams({
    search: query.q,
    "per-page": String(Math.min(query.limit ?? 20, 50)),
    select: SELECT,
  });
  const filters: string[] = [];
  if (query.fromYear) filters.push(`from_publication_date:${query.fromYear}-01-01`);
  if (query.toYear) filters.push(`to_publication_date:${query.toYear}-12-31`);
  if (query.openAccessOnly) filters.push("is_oa:true");
  if (filters.length) params.set("filter", filters.join(","));
  if (apiKey) params.set("api_key", apiKey);
  return `${BASE}/works?${params}`;
}

/** Cached for an hour per URL: repeated searches cost no API budget. */
async function fetchOpenAlexJson(url: string) {
  "use cache";
  cacheLife("hours");
  if (process.env.SS_FIXTURES === "1" && !process.env.VERCEL) {
    const { topicWorks, ragasWork } = await import("./fixtures/openalex");
    return url.includes("/works/doi:") ? ragasWork : { meta: { count: topicWorks.length }, results: topicWorks };
  }
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { "User-Agent": "ScholarStratum (+https://github.com/Saji-d/ScholarStratum)" },
  });
  if (!res.ok) throw new Error(res.status === 429 ? "OpenAlex rate limit reached" : `OpenAlex HTTP ${res.status}`);
  return res.json();
}

export async function searchOpenAlex(query: SearchQuery): Promise<SourceResult> {
  const t0 = Date.now();
  try {
    const data = await fetchOpenAlexJson(buildOpenAlexUrl(query, process.env.OPENALEX_API_KEY));
    const papers = (data.results ?? []).map(mapOpenAlexWork).filter(Boolean) as Paper[];
    return { source: "openalex", papers, total: data.meta?.count, ms: Date.now() - t0 };
  } catch (e) {
    return { source: "openalex", papers: [], error: (e as Error).message, ms: Date.now() - t0 };
  }
}
