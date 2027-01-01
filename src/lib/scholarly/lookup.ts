import "server-only";
import { cacheLife } from "next/cache";
import { parseArxivFeed } from "./arxiv";
import { detectIdentifier, normalizeArxivId, normalizeDoi } from "./identifiers";
import { mapOpenAlexWork } from "./openalex";
import type { Paper, SourceId } from "./types";

export type LookupResult = {
  kind: "doi" | "arxiv";
  id: string;
  paper: Paper | null;
  source: SourceId | "crossref" | null;
  error?: string;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- Crossref is an external JSON API. */
export function mapCrossrefWork(input: any): Paper | null {
  const w = input?.message ?? input;
  const doi = normalizeDoi(w?.DOI);
  const title = Array.isArray(w?.title) ? w.title[0] : w?.title;
  if (!doi || typeof title !== "string" || !title.trim()) return null;
  const dateParts = w?.published?.["date-parts"]?.[0] ?? w?.issued?.["date-parts"]?.[0];
  const year = typeof dateParts?.[0] === "number" ? dateParts[0] : undefined;
  const container = Array.isArray(w?.["container-title"]) ? w["container-title"][0] : undefined;
  const authors = Array.isArray(w?.author)
    ? w.author
        .map((a: any) => ({
          name: [a?.given, a?.family].filter((part) => typeof part === "string" && part.trim()).join(" "),
        }))
        .filter((a: { name: string }) => a.name)
    : [];
  const abstract =
    typeof w?.abstract === "string"
      ? w.abstract
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      : undefined;
  return {
    key: `doi:${doi}`,
    title: title.trim(),
    authors,
    year,
    venue: typeof container === "string" ? container : undefined,
    doi,
    abstract: abstract || undefined,
    openAccess: { isOpen: false, landingUrl: `https://doi.org/${doi}` },
    topics: [],
    sources: [],
    fullTextAvailable: false,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* eslint-disable @typescript-eslint/no-explicit-any -- callers map untrusted API payloads. */
async function fetchLookupJson(url: string): Promise<any> {
  "use cache";
  cacheLife("hours");
  if (process.env.SS_FIXTURES === "1" && !process.env.VERCEL) {
    const [{ ragasWork }, { ragasCrossref }] = await Promise.all([
      import("./fixtures/openalex"),
      import("./fixtures/crossref"),
    ]);
    return url.includes("api.crossref.org") ? ragasCrossref : ragasWork;
  }
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { "User-Agent": "ScholarStratum (+https://github.com/Saji-d/ScholarStratum)" },
  });
  if (!response.ok) throw new Error(`${response.status === 404 ? "Not found" : `HTTP ${response.status}`}`);
  return response.json();
}
/* eslint-enable @typescript-eslint/no-explicit-any */

async function fetchLookupText(url: string): Promise<string> {
  "use cache";
  cacheLife("hours");
  if (process.env.SS_FIXTURES === "1" && !process.env.VERCEL) {
    const { ragasFeed } = await import("./fixtures/arxiv");
    return ragasFeed;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${response.status === 404 ? "Not found" : `HTTP ${response.status}`}`);
  return response.text();
}

function openAlexUrl(doi: string): string {
  const params = new URLSearchParams();
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
  return `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}${params.size ? `?${params}` : ""}`;
}

function exactDoi(paper: Paper | null, doi: string): paper is Paper {
  return Boolean(paper && normalizeDoi(paper.doi) === doi);
}

function exactArxiv(paper: Paper | null, id: string): paper is Paper {
  return Boolean(paper && normalizeArxivId(paper.arxivId) === id);
}

export async function lookupIdentifier(input: string): Promise<LookupResult> {
  const detected = detectIdentifier(input);
  if (!detected)
    return {
      kind: "doi",
      id: input.trim(),
      paper: null,
      source: null,
      error: "Input is not a supported DOI or arXiv identifier",
    };
  const { kind, value: id } = detected;
  if (kind === "doi") {
    const errors: string[] = [];
    try {
      const paper = mapOpenAlexWork(await fetchLookupJson(openAlexUrl(id)));
      if (exactDoi(paper, id)) return { kind, id, paper, source: "openalex" };
      errors.push("OpenAlex returned no exact DOI match");
    } catch (error) {
      errors.push(`OpenAlex: ${(error as Error).message}`);
    }
    try {
      const data = await fetchLookupJson(`https://api.crossref.org/works/${encodeURIComponent(id)}`);
      const paper = mapCrossrefWork(data);
      if (exactDoi(paper, id)) return { kind, id, paper, source: "crossref" };
      errors.push("Crossref returned no exact DOI match");
    } catch (error) {
      errors.push(`Crossref: ${(error as Error).message}`);
    }
    return { kind, id, paper: null, source: null, error: errors.join("; ") };
  }

  try {
    const params = new URLSearchParams({ id_list: id });
    const parsed = parseArxivFeed(await fetchLookupText(`https://export.arxiv.org/api/query?${params}`));
    const paper = parsed.papers.find((candidate) => exactArxiv(candidate, id)) ?? null;
    if (!paper) return { kind, id, paper: null, source: null, error: "arXiv returned no exact identifier match" };
    if (paper.doi) {
      try {
        const enriched = mapOpenAlexWork(await fetchLookupJson(openAlexUrl(paper.doi)));
        if (exactDoi(enriched, paper.doi) && exactArxiv(enriched, id)) {
          return {
            kind,
            id,
            paper: { ...enriched, sources: [...new Set<SourceId>([...enriched.sources, "arxiv"])] },
            source: "openalex",
          };
        }
      } catch {
        /* arXiv metadata is still a valid exact result. */
      }
    }
    return { kind, id, paper, source: "arxiv" };
  } catch (error) {
    return { kind, id, paper: null, source: null, error: `arXiv: ${(error as Error).message}` };
  }
}

/** Exact OpenAlex work by its id (e.g. W4387156782). Used to verify metadata before it is stored. */
export async function lookupOpenAlexWork(id: string): Promise<Paper | null> {
  if (!/^W\d{4,12}$/.test(id)) return null;
  const params = new URLSearchParams();
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
  try {
    const paper = mapOpenAlexWork(
      await fetchLookupJson(`https://api.openalex.org/works/${id}${params.size ? `?${params}` : ""}`),
    );
    return paper && paper.openalexId === id ? paper : null;
  } catch {
    return null;
  }
}
