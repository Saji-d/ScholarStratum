import "server-only";
import { z } from "zod";
import { searchArxiv } from "./arxiv";
import { fuseRankedLists } from "./merge";
import { searchOpenAlex } from "./openalex";
import type { SearchQuery, SearchResponse } from "./types";

const year = z.coerce.number().int().min(1600).max(2100).optional().catch(undefined);

export const searchParamsSchema = z.object({
  q: z.string().trim().max(300).default(""),
  from: year,
  to: year,
  oa: z
    .string()
    .optional()
    .transform((v) => v === "1" || v === "true"),
});

export function parseSearchParams(raw: Record<string, string | string[] | undefined>): SearchQuery {
  const flat = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const p = searchParamsSchema.parse(flat);
  return { q: p.q, fromYear: p.from, toYear: p.to, openAccessOnly: p.oa };
}

/** Query every source in parallel with a hard timeout; a failing source never fails the search. */
export async function searchPapers(query: SearchQuery): Promise<SearchResponse> {
  const results = await Promise.all([searchOpenAlex({ ...query, limit: 20 }), searchArxiv({ ...query, limit: 10 })]);
  let papers = fuseRankedLists(results.map((r) => r.papers));
  if (query.openAccessOnly) papers = papers.filter((p) => p.openAccess.isOpen);
  return {
    query,
    papers: papers.slice(0, 30),
    perSource: results.map(({ papers: list, ...rest }) => ({ ...rest, returned: list.length })),
  };
}
