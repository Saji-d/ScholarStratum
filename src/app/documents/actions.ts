"use server";

import { z } from "zod";
import { documentsEnabled } from "@/lib/ingest/config";
import { listDocuments, listPassages } from "@/lib/ingest/queries";
import { getCurrentUser } from "@/lib/supabase/server";

async function documentClient() {
  if (!documentsEnabled()) return null;
  const { supabase, user } = await getCurrentUser();
  return user ? supabase : null;
}

export async function refreshDocuments() {
  const supabase = await documentClient();
  return supabase ? listDocuments(supabase) : null;
}

export async function inspectDocument(id: string, page: number) {
  if (!z.string().uuid().safeParse(id).success || !Number.isInteger(page) || page < 0) return null;
  const supabase = await documentClient();
  if (!supabase) return null;
  const { data } = await supabase.from("documents").select("page_count, storage_path").eq("id", id).maybeSingle();
  if (!data?.page_count || page >= data.page_count) return null;
  // Both the document lookup and Storage signing use the caller's RLS-scoped client.
  const [passages, pdf] = await Promise.all([
    listPassages(supabase, id, page),
    supabase.storage.from("documents").createSignedUrl(data.storage_path, 300),
  ]);
  return { pageCount: data.page_count as number, passages, pdfUrl: pdf.data?.signedUrl ?? null };
}
