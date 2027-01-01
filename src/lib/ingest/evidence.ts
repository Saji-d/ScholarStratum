import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUDGETS, DAY_SECONDS, LIMITS, MONTH_SECONDS } from "./config";
import { embeddingProvider, toVectorLiteral } from "./embed";
import { reserveQuota } from "./quota";

/**
 * Evidence retrieval. Returns source passages, never generated text.
 * Retrieval runs with the signed-in user's client, so RLS and the auth.uid() filter inside the SQL
 * functions restrict the search to the caller's own passages before anything is ranked.
 */

/**
 * Below this cosine similarity the best passage is treated as insufficient evidence. gte-small scores
 * sit in a compressed range (unrelated text often scores ~0.7). Calibrated on the
 * M2 evaluation set (100% precision, 40% recall on held-out negatives); see docs/evaluation/retrieval-m2.md.
 */
export const INSUFFICIENT_EVIDENCE_BELOW = 0.828; // calibrated: abstention F1 on the M2 eval calibration split

export type EvidencePassage = {
  id: string;
  documentId: string;
  documentTitle: string;
  ordinal: number;
  body: string;
  pageStart: number;
  pageEnd: number;
  pageLabel: string | null;
  section: string | null;
  score: number;
};

export const EVIDENCE_MODES = ["semantic", "lexical", "hybrid"] as const;
export type EvidenceMode = (typeof EVIDENCE_MODES)[number];

export type EvidenceResult =
  | {
      ok: true;
      mode: EvidenceMode;
      passages: EvidencePassage[];
      insufficient: boolean;
      /** The embedding budget was spent or the embedding service failed, so keyword search ran. */
      degraded: boolean;
      ms: number;
    }
  | { ok: false; error: "quota" | "unavailable" | "invalid" | "server" };

type Row = {
  id: string;
  document_id: string;
  ordinal: number;
  body: string;
  page_start: number;
  page_end: number;
  page_label: string | null;
  section: string | null;
  similarity?: number;
  rank?: number;
};

export async function searchEvidence(
  supabase: SupabaseClient,
  userId: string,
  query: string,
  documentIds: string[] | null,
  mode: EvidenceMode = "semantic",
): Promise<EvidenceResult> {
  const q = query.trim();
  if (q.length < 3 || q.length > 500) return { ok: false, error: "invalid" };
  const userOk = await reserveQuota([
    { key: `user:${userId}`, bucket: "evidence-min", limit: LIMITS.evidenceQueriesPerMinute, window: 60, cost: 1 },
    {
      key: `user:${userId}`,
      bucket: "evidence-day",
      limit: LIMITS.evidenceQueriesPerDay,
      window: DAY_SECONDS,
      cost: 1,
    },
  ]);
  if (!userOk) return { ok: false, error: "quota" };

  // Embedding the query costs one Edge Function invocation from the project-wide search budget. When that
  // budget is spent, degrade to keyword search (no invocation) instead of failing.
  let degraded = false;
  const hybridRequested = mode === "hybrid";
  if (mode !== "lexical") {
    const budgetOk = await reserveQuota([
      { key: "global", bucket: "search-inv-day", limit: BUDGETS.searchInvocationsPerDay, window: DAY_SECONDS, cost: 1 },
      {
        key: "global",
        bucket: "search-inv-month",
        limit: BUDGETS.searchInvocationsPerMonth,
        window: MONTH_SECONDS,
        cost: 1,
      },
    ]);
    if (!budgetOk) {
      mode = "lexical";
      degraded = true;
    }
  }

  const started = Date.now();
  let rows: Row[];
  // If the embedding service is unconfigured, restricted or failing, keyword search still works.
  let vector: number[] | null = null;
  if (mode !== "lexical") {
    const provider = embeddingProvider();
    try {
      if (provider) [vector] = await provider.embed([q]);
    } catch {
      vector = null;
    }
    if (!vector) {
      mode = "lexical";
      degraded = true;
    }
  }
  if (hybridRequested) {
    const { data, error } = await supabase.rpc("search_passages_hybrid", {
      q,
      query_embedding: vector ? toVectorLiteral(vector) : null,
      p_document_ids: documentIds,
      p_limit: 8,
    });
    if (error) return { ok: false, error: "server" };
    rows = data as Row[];
  } else if (mode === "semantic" && vector) {
    const { data, error } = await supabase.rpc("match_passages", {
      query_embedding: toVectorLiteral(vector),
      p_document_ids: documentIds,
      p_limit: 8,
    });
    if (error) return { ok: false, error: "server" };
    rows = data as Row[];
  } else {
    const { data, error } = await supabase.rpc("search_passages_lexical", {
      q,
      p_document_ids: documentIds,
      p_limit: 8,
    });
    if (error) return { ok: false, error: "server" };
    rows = data as Row[];
  }

  const ids = [...new Set(rows.map((r) => r.document_id))];
  const titles = new Map<string, string>();
  if (ids.length) {
    const { data } = await supabase.from("documents").select("id, title").in("id", ids);
    for (const d of data ?? []) titles.set(d.id as string, d.title as string);
  }
  const passages = rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    documentTitle: titles.get(r.document_id) ?? "Untitled document",
    ordinal: r.ordinal,
    body: r.body,
    pageStart: r.page_start,
    pageEnd: r.page_end,
    pageLabel: r.page_label,
    section: r.section,
    score: mode === "semantic" ? (r.similarity ?? 0) : (r.rank ?? 0),
  }));
  const insufficient =
    passages.length === 0 || (mode === "semantic" && passages[0].score < INSUFFICIENT_EVIDENCE_BELOW);
  return { ok: true, mode, passages, insufficient, degraded, ms: Date.now() - started };
}
