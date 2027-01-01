"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { documentsEnabled } from "./config";
import { EVIDENCE_MODES, searchEvidence, type EvidenceResult } from "./evidence";
import { advanceDocument, cancelDocument, deleteDocument, retryDocument, type StepResult } from "./pipeline";

const uuid = z.string().uuid();

async function owner(documentId: unknown) {
  if (!documentsEnabled() || !uuid.safeParse(documentId).success) return null;
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return null;
  // RLS: this only finds the document if it belongs to the caller.
  const { data } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId as string)
    .maybeSingle();
  return data ? { supabase, user, documentId: data.id as string } : null;
}

/** Runs one bounded processing step. The client calls this repeatedly while a document is processing. */
export async function processDocument(documentId: string): Promise<StepResult | null> {
  const o = await owner(documentId);
  if (!o) return null;
  const result = await advanceDocument(o.documentId, o.user.id, 15_000);
  if (result.status === "ready" || result.status === "failed" || result.status === "unsupported") {
    revalidatePath("/documents", "layout");
  }
  return result;
}

export async function retryProcessing(documentId: string): Promise<boolean> {
  const o = await owner(documentId);
  return o ? retryDocument(o.documentId, o.user.id) : false;
}

export async function cancelProcessing(documentId: string): Promise<boolean> {
  const o = await owner(documentId);
  const ok = o ? await cancelDocument(o.documentId, o.user.id) : false;
  if (ok) revalidatePath("/documents", "layout");
  return ok;
}

export async function removeDocument(documentId: string): Promise<boolean> {
  const o = await owner(documentId);
  const ok = o ? await deleteDocument(o.documentId, o.user.id) : false;
  if (ok) revalidatePath("/documents", "layout");
  return ok;
}

const searchInput = z.object({
  query: z.string().trim().min(3).max(500),
  documentIds: z.array(uuid).max(50).nullable(),
  mode: z.enum(EVIDENCE_MODES).default("semantic"),
});

export async function findEvidence(input: unknown): Promise<EvidenceResult> {
  if (!documentsEnabled()) return { ok: false, error: "unavailable" };
  const parsed = searchInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return { ok: false, error: "invalid" };
  return searchEvidence(supabase, user.id, parsed.data.query, parsed.data.documentIds, parsed.data.mode);
}
