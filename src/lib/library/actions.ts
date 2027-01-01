"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { allowMutation } from "@/lib/ratelimit";
import type { Paper } from "@/lib/scholarly/types";
import { clientIdentifiers, ensureTrustedPaper } from "./trusted-paper";

/**
 * Library mutations. Every action re-verifies the user server-side; RLS enforces ownership again
 * in the database, so a forged id only ever reaches the caller's own rows (or nothing).
 */
export type ActionResult<T = null> =
  { ok: true; data: T } | { ok: false; error: "auth" | "invalid" | "conflict" | "server" | "unverified" | "rate" };

const uuid = z.string().uuid();
const MAX_IMPORT_FETCHES = 40;
const name = z.string().trim().min(1).max(120);
const status = z.enum(["to_read", "reading", "read"]);

async function authed() {
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return null;
  if (!(await allowMutation(user.id))) return "limited" as const; // durable per-user ceiling
  return { supabase, user };
}

function fail(code: string | undefined): ActionResult<never> {
  return { ok: false, error: code === "23505" ? "conflict" : code === "42501" ? "auth" : "server" };
}

function done<T>(data: T): ActionResult<T> {
  revalidatePath("/library", "layout");
  return { ok: true, data };
}

export async function savePaper(paper: Paper): Promise<ActionResult<{ savedId: string }>> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  const ids = paper && typeof paper === "object" ? clientIdentifiers(paper) : null;
  if (!ids) return { ok: false, error: "invalid" };
  const trusted = await ensureTrustedPaper(s.supabase, ids);
  if ("error" in trusted) return { ok: false, error: trusted.error };
  const paperId = trusted.paperId;
  const { data, error } = await s.supabase
    .from("saved_papers")
    .upsert({ paper_id: paperId, user_id: s.user.id }, { onConflict: "user_id,paper_id", ignoreDuplicates: false })
    .select("id")
    .single();
  if (error) return fail(error.code);
  return done({ savedId: data.id as string });
}

export async function unsavePaper(savedId: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(savedId).success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase.from("saved_papers").delete().eq("id", savedId);
  return error ? fail(error.code) : done(null);
}

export async function setReadingStatus(savedId: string, value: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(savedId).success || !status.safeParse(value).success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase.from("saved_papers").update({ status: value }).eq("id", savedId);
  return error ? fail(error.code) : done(null);
}

export async function setBookmarked(savedId: string, value: boolean): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(savedId).success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase
    .from("saved_papers")
    .update({ bookmarked: Boolean(value) })
    .eq("id", savedId);
  return error ? fail(error.code) : done(null);
}

export async function createCollection(raw: string): Promise<ActionResult<{ id: string }>> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  const n = name.safeParse(raw);
  if (!n.success) return { ok: false, error: "invalid" };
  const { data, error } = await s.supabase.from("collections").insert({ name: n.data }).select("id").single();
  return error ? fail(error.code) : done({ id: data.id as string });
}

export async function renameCollection(id: string, raw: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  const n = name.safeParse(raw);
  if (!uuid.safeParse(id).success || !n.success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase.from("collections").update({ name: n.data }).eq("id", id);
  return error ? fail(error.code) : done(null);
}

export async function deleteCollection(id: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase.from("collections").delete().eq("id", id);
  return error ? fail(error.code) : done(null);
}

export async function setInCollection(collectionId: string, savedId: string, member: boolean): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(collectionId).success || !uuid.safeParse(savedId).success) return { ok: false, error: "invalid" };
  const q = s.supabase.from("collection_papers");
  const { error } = member
    ? await q.upsert({ collection_id: collectionId, saved_paper_id: savedId }, { ignoreDuplicates: true })
    : await q.delete().eq("collection_id", collectionId).eq("saved_paper_id", savedId);
  return error ? fail(error.code) : done(null);
}

export async function addNote(savedId: string, body: string): Promise<ActionResult<{ id: string }>> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  const b = z.string().trim().min(1).max(20000).safeParse(body);
  if (!uuid.safeParse(savedId).success || !b.success) return { ok: false, error: "invalid" };
  const { data, error } = await s.supabase
    .from("notes")
    .insert({ saved_paper_id: savedId, body: b.data })
    .select("id")
    .single();
  return error ? fail(error.code) : done({ id: data.id as string });
}

export async function deleteNote(id: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase.from("notes").delete().eq("id", id);
  return error ? fail(error.code) : done(null);
}

/** Assigns a tag by name, creating it if needed. */
export async function addTag(savedId: string, raw: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  const n = z.string().trim().min(1).max(60).safeParse(raw);
  if (!uuid.safeParse(savedId).success || !n.success) return { ok: false, error: "invalid" };
  const { data: tag, error: e1 } = await s.supabase
    .from("tags")
    .upsert({ name: n.data, user_id: s.user.id }, { onConflict: "user_id,name" })
    .select("id")
    .single();
  if (e1) return fail(e1.code);
  const { error } = await s.supabase
    .from("paper_tags")
    .upsert({ tag_id: tag.id, saved_paper_id: savedId }, { ignoreDuplicates: true });
  return error ? fail(error.code) : done(null);
}

export async function removeTag(savedId: string, tagId: string): Promise<ActionResult> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!uuid.safeParse(savedId).success || !uuid.safeParse(tagId).success) return { ok: false, error: "invalid" };
  const { error } = await s.supabase.from("paper_tags").delete().eq("tag_id", tagId).eq("saved_paper_id", savedId);
  return error ? fail(error.code) : done(null);
}

/** Idempotent import of the guest reading list; existing saves are left untouched. */
export async function importGuestPapers(papers: Paper[]): Promise<ActionResult<{ imported: number; skipped: number }>> {
  const s = await authed();
  if (!s || s === "limited") return { ok: false, error: s ? "rate" : "auth" };
  if (!Array.isArray(papers) || papers.length > 200) return { ok: false, error: "invalid" };
  let imported = 0;
  let skipped = 0;
  let fetches = 0;
  for (const p of papers) {
    const ids = p && typeof p === "object" ? clientIdentifiers(p) : null;
    if (!ids) {
      skipped++;
      continue;
    }
    // Bound external metadata lookups per import to respect scholarly API quotas.
    const trusted = await ensureTrustedPaper(s.supabase, ids, { allowFetch: fetches < MAX_IMPORT_FETCHES });
    if (trusted.fetched) fetches++;
    if ("error" in trusted) {
      skipped++;
      continue;
    }
    const paperId = trusted.paperId;
    const { data, error } = await s.supabase
      .from("saved_papers")
      .upsert({ paper_id: paperId, user_id: s.user.id }, { onConflict: "user_id,paper_id", ignoreDuplicates: true })
      .select("id");
    if (error) skipped++;
    else if (data && data.length > 0) imported++;
    else skipped++;
  }
  return done({ imported, skipped });
}
