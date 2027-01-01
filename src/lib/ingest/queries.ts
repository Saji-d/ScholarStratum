import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type DocumentSummary = {
  id: string;
  title: string;
  filename: string;
  byteSize: number;
  pageCount: number | null;
  status: "uploaded" | "extracting" | "embedding" | "ready" | "failed" | "unsupported";
  error: string | null;
  passageCount: number;
  embeddedCount: number;
  createdAt: string;
};

/** The caller's documents (RLS-scoped). Never cached: per-request private data. */
export async function listDocuments(supabase: SupabaseClient): Promise<DocumentSummary[]> {
  const { data } = await supabase
    .from("documents")
    .select("id, title, filename, byte_size, page_count, status, error, passage_count, embedded_count, created_at")
    .order("created_at", { ascending: false });
  return (data ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    filename: d.filename,
    byteSize: d.byte_size,
    pageCount: d.page_count,
    status: d.status,
    error: d.error,
    passageCount: d.passage_count,
    embeddedCount: d.embedded_count,
    createdAt: d.created_at,
  }));
}

export type PassageView = {
  id: string;
  ordinal: number;
  body: string;
  pageStart: number;
  pageEnd: number;
  pageLabel: string | null;
  section: string | null;
};

/** Passages of one of the caller's documents, in reading order, optionally for one physical page. */
export async function listPassages(
  supabase: SupabaseClient,
  documentId: string,
  page?: number,
): Promise<PassageView[]> {
  let q = supabase
    .from("passages")
    .select("id, ordinal, body, page_start, page_end, page_label, section")
    .eq("document_id", documentId)
    .order("ordinal")
    .limit(400);
  if (page !== undefined) q = q.lte("page_start", page).gte("page_end", page);
  const { data } = await q;
  return (data ?? []).map((p) => ({
    id: p.id,
    ordinal: p.ordinal,
    body: p.body,
    pageStart: p.page_start,
    pageEnd: p.page_end,
    pageLabel: p.page_label,
    section: p.section,
  }));
}
