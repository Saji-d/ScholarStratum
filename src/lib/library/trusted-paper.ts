import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { normalizeArxivId, normalizeDoi } from "@/lib/scholarly/identifiers";
import { lookupIdentifier, lookupOpenAlexWork } from "@/lib/scholarly/lookup";
import type { Paper } from "@/lib/scholarly/types";
import { paperInputSchema, paperToRow } from "./mapping";

export type Identifiers = { doi?: string; arxivId?: string; openalexId?: string };

/** Only identifiers are taken from the client; every bibliographic field is re-fetched. */
export function clientIdentifiers(input: Pick<Paper, "doi" | "arxivId" | "openalexId">): Identifiers | null {
  const doi = normalizeDoi(input.doi) ?? undefined;
  const arxivId = normalizeArxivId(input.arxivId) ?? undefined;
  const openalexId =
    typeof input.openalexId === "string" && /^W\d{4,12}$/.test(input.openalexId) ? input.openalexId : undefined;
  return doi || arxivId || openalexId ? { doi, arxivId, openalexId } : null;
}

async function existingPaperId(supabase: SupabaseClient, ids: Identifiers): Promise<string | null> {
  const checks: [string, string | undefined][] = [
    ["doi", ids.doi],
    ["arxiv_id", ids.arxivId],
    ["openalex_id", ids.openalexId],
  ];
  for (const [column, value] of checks) {
    if (!value) continue;
    const { data } = await supabase.from("papers").select("id").eq(column, value).limit(1).maybeSingle();
    if (data?.id) return data.id as string;
  }
  return null;
}

async function fetchVerified(ids: Identifiers): Promise<Paper | null> {
  if (ids.doi) {
    const r = await lookupIdentifier(ids.doi);
    if (r.paper) return r.paper;
  }
  if (ids.arxivId) {
    const r = await lookupIdentifier(`arXiv:${ids.arxivId}`);
    if (r.paper) return r.paper;
  }
  if (ids.openalexId) return lookupOpenAlexWork(ids.openalexId);
  return null;
}

export type TrustedResult = ({ paperId: string } | { error: "invalid" | "unverified" | "server" }) & {
  fetched: boolean;
};

/**
 * Returns the canonical paper id for the given identifiers. Existing records are reused; new ones are
 * written only with metadata fetched server-side from OpenAlex, arXiv or Crossref.
 */
export async function ensureTrustedPaper(
  supabase: SupabaseClient,
  ids: Identifiers,
  opts: { allowFetch: boolean } = { allowFetch: true },
): Promise<TrustedResult> {
  const existing = await existingPaperId(supabase, ids);
  if (existing) return { paperId: existing, fetched: false };
  if (!opts.allowFetch) return { error: "unverified", fetched: false };
  const admin = createSupabaseAdmin();
  if (!admin) return { error: "server", fetched: false };
  const verified = await fetchVerified(ids);
  if (!verified) return { error: "unverified", fetched: true };
  const parsed = paperInputSchema.safeParse(verified);
  if (!parsed.success) return { error: "invalid", fetched: true };
  const { data, error } = await admin.rpc("upsert_paper", { p: paperToRow(parsed.data) });
  return error || !data ? { error: "server", fetched: true } : { paperId: data as string, fetched: true };
}
