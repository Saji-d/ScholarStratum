import "server-only";
import { createHash } from "node:crypto";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { chunkDocument } from "@/lib/documents/chunk";
import { extractPdf } from "@/lib/documents/extract";
import { PdfError, validatePdf, type PdfErrorCode } from "@/lib/documents/validate";
import { BUDGETS, DAY_SECONDS, EMBED_BATCH, LIMITS, MAX_ATTEMPTS, MONTH_SECONDS } from "./config";
import { EmbeddingError, embeddingProvider, toVectorLiteral } from "./embed";
import { capacityStatus, consumeQuota, reserveQuota } from "./quota";
import { normalizeArxivId, normalizeDoi } from "@/lib/scholarly/identifiers";
import { lookupIdentifier } from "@/lib/scholarly/lookup";

/**
 * Document ingestion as a bounded, resumable workflow:
 *   register (validate + store) → extract (text + passages) → embed (small batches, many calls) → ready.
 * Every step is idempotent: passages are keyed by (document, ordinal), only passages without an
 * embedding are embedded, and a row lock on the job prevents two workers embedding the same document.
 */

export type RegisterError = PdfErrorCode | "quota_uploads" | "quota_documents" | "unavailable" | "storage" | "capacity";
export type RegisterResult = { ok: true; documentId: string; duplicate: boolean } | { ok: false; error: RegisterError };

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "document.pdf";
  const safe = base
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .slice(0, 200)
    .trim();
  return safe || "document.pdf";
}

/**
 * When the PDF has no title metadata, resolve an arXiv id or DOI from the filename or first page
 * against the scholarly sources. Only an exact identifier match is used; otherwise null.
 */
async function resolvedTitle(filename: string, firstPage: string): Promise<string | null> {
  const arxiv = normalizeArxivId(filename) ?? firstPage.match(/arXiv:\s*(\d{4}\.\d{4,5})(v\d+)?/i)?.[1]?.toLowerCase();
  const doi = normalizeDoi(firstPage.slice(0, 4000));
  for (const id of [arxiv && `arXiv:${arxiv}`, doi].filter(Boolean) as string[]) {
    try {
      const r = await lookupIdentifier(id);
      if (r.paper?.title) return r.paper.title.slice(0, 500);
    } catch {
      // metadata lookup is best-effort
    }
  }
  return null;
}

function titleFrom(filename: string, info: { title?: string }): string {
  const fromMeta = info.title?.trim();
  if (fromMeta && fromMeta.length >= 4) return fromMeta.slice(0, 500);
  return (
    filename
      .replace(/\.pdf$/i, "")
      .replace(/[_-]+/g, " ")
      .trim()
      .slice(0, 500) || "Untitled document"
  );
}

export async function registerUpload(userId: string, filename: string, bytes: Uint8Array): Promise<RegisterResult> {
  const admin = createSupabaseAdmin();
  if (!admin) return { ok: false, error: "unavailable" };
  if (bytes.length > LIMITS.maxBytes) return { ok: false, error: "too_large" };
  if (!PDF_MAGIC.every((b, i) => bytes[i] === b)) return { ok: false, error: "not_pdf" };

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { data: existing } = await admin
    .from("documents")
    .select("id")
    .eq("user_id", userId)
    .eq("sha256", sha256)
    .maybeSingle();
  if (existing) return { ok: true, documentId: existing.id as string, duplicate: true };

  const { count } = await admin.from("documents").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) >= LIMITS.maxDocumentsPerUser) return { ok: false, error: "quota_documents" };

  // Project-wide capacity: stop accepting documents well below the free plan's database and storage
  // limits. Unknown capacity is treated as full.
  const capacity = await capacityStatus();
  if (
    !capacity ||
    capacity.databaseBytes >= BUDGETS.maxDatabaseBytes ||
    capacity.storedBytes + bytes.length > BUDGETS.maxStoredBytes ||
    capacity.passages + LIMITS.maxPassagesPerDocument > BUDGETS.maxPassagesGlobal
  )
    return { ok: false, error: "capacity" };

  const valid = await validatePdf(bytes, {
    maxBytes: LIMITS.maxBytes,
    maxPages: LIMITS.maxPages,
    timeoutMs: LIMITS.parseTimeoutMs,
  });
  if (!valid.ok) return { ok: false, error: valid.error };
  if (!(await consumeQuota(`user:${userId}`, "upload", LIMITS.uploadsPerDay)))
    return { ok: false, error: "quota_uploads" };

  const documentId = crypto.randomUUID();
  const storagePath = `${userId}/${documentId}.pdf`;
  const safeName = cleanFilename(filename);
  const up = await admin.storage
    .from("documents")
    .upload(storagePath, bytes, { contentType: "application/pdf", upsert: false });
  if (up.error) return { ok: false, error: "storage" };

  const { error } = await admin.from("documents").insert({
    id: documentId,
    user_id: userId,
    title: titleFrom(safeName, {}),
    filename: safeName,
    byte_size: bytes.length,
    sha256,
    storage_path: storagePath,
    status: "uploaded",
  });
  if (error) {
    await admin.storage.from("documents").remove([storagePath]);
    return { ok: false, error: error.code === "23505" ? "quota_documents" : "storage" };
  }
  await admin.from("ingestion_jobs").insert({ document_id: documentId, user_id: userId, phase: "queued" });
  return { ok: true, documentId, duplicate: false };
}

type Admin = NonNullable<ReturnType<typeof createSupabaseAdmin>>;

async function fail(admin: Admin, documentId: string, status: "failed" | "unsupported", message: string) {
  await admin
    .from("documents")
    .update({ status, error: message.slice(0, 500) })
    .eq("id", documentId);
  await admin
    .from("ingestion_jobs")
    .update({ phase: "failed", error: message.slice(0, 500), locked_until: null })
    .eq("document_id", documentId)
    .in("phase", ["queued", "extracting", "embedding"]);
}

/** Claims the active job for this document for `seconds`. Returns null if another worker holds it. */
async function claimJob(admin: Admin, documentId: string, seconds: number) {
  const now = new Date();
  const { data } = await admin
    .from("ingestion_jobs")
    .update({ locked_until: new Date(now.getTime() + seconds * 1000).toISOString() })
    .eq("document_id", documentId)
    .in("phase", ["queued", "extracting", "embedding"])
    .or(`locked_until.is.null,locked_until.lt."${now.toISOString()}"`)
    .select("id, phase, attempts")
    .maybeSingle();
  return data as { id: string; phase: "queued" | "extracting" | "embedding"; attempts: number } | null;
}

const PDF_MESSAGES: Record<PdfErrorCode, string> = {
  not_pdf: "This file is not a PDF.",
  too_large: "This PDF is larger than the upload limit.",
  encrypted: "Password-protected or encrypted PDFs are not supported.",
  too_many_pages: "This PDF has more pages than the current limit.",
  malformed: "We couldn't read this PDF. It may be damaged or too complex.",
};

async function extract(admin: Admin, documentId: string, userId: string, jobId: string) {
  await admin.from("ingestion_jobs").update({ phase: "extracting" }).eq("id", jobId);
  await admin.from("documents").update({ status: "extracting", error: null }).eq("id", documentId);
  const { data: doc } = await admin.from("documents").select("storage_path, filename").eq("id", documentId).single();
  if (!doc) return fail(admin, documentId, "failed", "Document record is missing.");
  const file = await admin.storage.from("documents").download(doc.storage_path as string);
  if (file.error || !file.data) return fail(admin, documentId, "failed", "Stored file could not be read.");
  const bytes = new Uint8Array(await file.data.arrayBuffer());

  let extracted: Awaited<ReturnType<typeof extractPdf>>;
  try {
    extracted = await extractPdf(bytes, {
      maxBytes: LIMITS.maxBytes,
      maxPages: LIMITS.maxPages,
      timeoutMs: LIMITS.parseTimeoutMs,
    });
  } catch (error) {
    const code = error instanceof PdfError ? error.code : "malformed";
    return fail(admin, documentId, code === "encrypted" ? "unsupported" : "failed", PDF_MESSAGES[code]);
  }
  if (extracted.scanned) {
    await admin.from("documents").update({ page_count: extracted.pageCount, scanned: true }).eq("id", documentId);
    return fail(
      admin,
      documentId,
      "unsupported",
      "This looks like a scanned or image-only PDF. Text recognition (OCR) isn't supported yet.",
    );
  }

  const passages = chunkDocument(extracted.pages, { fingerprint: extracted.fingerprint });
  if (passages.length === 0) return fail(admin, documentId, "unsupported", "No readable text was found in this PDF.");
  if (passages.length > LIMITS.maxPassagesPerDocument) {
    return fail(admin, documentId, "unsupported", "This document is longer than the current indexing limit.");
  }

  const rows = passages.map((p) => ({
    document_id: documentId,
    user_id: userId,
    passage_key: p.id,
    ordinal: p.ordinal,
    body: p.text,
    page_start: p.pageStart,
    page_end: p.pageEnd,
    page_label: p.pageLabelStart ?? null,
    section: p.section ?? null,
    char_start: p.charStart,
    char_end: p.charEnd,
    token_estimate: p.tokenEstimate,
    content_hash: p.contentHash,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin
      .from("passages")
      .upsert(rows.slice(i, i + 200), { onConflict: "document_id,ordinal", ignoreDuplicates: true });
    if (error) return fail(admin, documentId, "failed", "Passages could not be saved.");
  }
  await admin
    .from("documents")
    .update({
      status: "embedding",
      page_count: extracted.pageCount,
      passage_count: passages.length,
      title:
        (extracted.info.title?.trim().length ?? 0) >= 4
          ? titleFrom(doc.filename as string, extracted.info)
          : ((await resolvedTitle(doc.filename as string, extracted.pages[0]?.text ?? "")) ??
            titleFrom(doc.filename as string, extracted.info)),
    })
    .eq("id", documentId);
  await admin.from("ingestion_jobs").update({ phase: "embedding" }).eq("id", jobId);
}

export type StepResult = {
  status: "uploaded" | "extracting" | "embedding" | "ready" | "failed" | "unsupported";
  embedded: number;
  total: number;
  busy?: boolean;
  quota?: boolean;
};

async function snapshot(admin: Admin, documentId: string): Promise<StepResult> {
  const { data } = await admin
    .from("documents")
    .select("status, passage_count, embedded_count")
    .eq("id", documentId)
    .single();
  return {
    status: (data?.status as StepResult["status"]) ?? "failed",
    embedded: (data?.embedded_count as number) ?? 0,
    total: (data?.passage_count as number) ?? 0,
  };
}

/**
 * Advances one document for at most `budgetMs`. Safe to call repeatedly and concurrently:
 * a second caller finds the job locked and just reports progress.
 */
export async function advanceDocument(documentId: string, userId: string, budgetMs = 20_000): Promise<StepResult> {
  const admin = createSupabaseAdmin();
  if (!admin) return { status: "failed", embedded: 0, total: 0 };
  const started = Date.now();
  const job = await claimJob(admin, documentId, Math.ceil(budgetMs / 1000) + 30);
  if (!job) return { ...(await snapshot(admin, documentId)), busy: true };

  try {
    if (job.phase === "queued" || job.phase === "extracting") {
      await extract(admin, documentId, userId, job.id);
      const s = await snapshot(admin, documentId);
      if (s.status !== "embedding") return s;
    }

    const provider = embeddingProvider();
    if (!provider) {
      await fail(admin, documentId, "failed", "The embedding service is not configured.");
      return snapshot(admin, documentId);
    }

    while (Date.now() - started < budgetMs) {
      const { data: pending } = await admin
        .from("passages")
        .select("id, body")
        .eq("document_id", documentId)
        .is("embedding", null)
        .order("ordinal")
        .limit(EMBED_BATCH * 4);
      if (!pending || pending.length === 0) break;

      // Reserve before calling: passages against the user's daily allowance, invocations (what the
      // provider bills) against the project-wide daily and monthly ingestion budgets. All or nothing.
      const invocations = Math.ceil(pending.length / EMBED_BATCH);
      const reserved = await reserveQuota([
        {
          key: `user:${userId}`,
          bucket: "embed",
          limit: LIMITS.embeddedPassagesPerUserPerDay,
          window: DAY_SECONDS,
          cost: pending.length,
        },
        {
          key: "global",
          bucket: "ingest-inv-day",
          limit: BUDGETS.ingestInvocationsPerDay,
          window: DAY_SECONDS,
          cost: invocations,
        },
        {
          key: "global",
          bucket: "ingest-inv-month",
          limit: BUDGETS.ingestInvocationsPerMonth,
          window: MONTH_SECONDS,
          cost: invocations,
        },
      ]);
      if (!reserved) {
        await admin.from("ingestion_jobs").update({ locked_until: null }).eq("id", job.id);
        return { ...(await snapshot(admin, documentId)), quota: true };
      }

      let vectors: number[][];
      try {
        vectors = await provider.embed(pending.map((p) => p.body as string));
      } catch (error) {
        const attempts = job.attempts + 1;
        job.attempts = attempts;
        const message = error instanceof EmbeddingError ? error.message : "embedding failed";
        await admin.from("ingestion_jobs").update({ attempts, error: message, locked_until: null }).eq("id", job.id);
        if (attempts >= MAX_ATTEMPTS) {
          await fail(admin, documentId, "failed", "Indexing failed repeatedly. You can retry later.");
        }
        return snapshot(admin, documentId);
      }
      for (let i = 0; i < pending.length; i++) {
        await admin
          .from("passages")
          .update({ embedding: toVectorLiteral(vectors[i]), index_version: provider.indexVersion })
          .eq("id", pending[i].id)
          .is("embedding", null);
      }
      const { count } = await admin
        .from("passages")
        .select("id", { count: "exact", head: true })
        .eq("document_id", documentId)
        .not("embedding", "is", null);
      await admin
        .from("documents")
        .update({ embedded_count: count ?? 0 })
        .eq("id", documentId);
    }

    const { count: remaining } = await admin
      .from("passages")
      .select("id", { count: "exact", head: true })
      .eq("document_id", documentId)
      .is("embedding", null);
    if ((remaining ?? 0) === 0) {
      await admin
        .from("documents")
        .update({ status: "ready", index_version: provider.indexVersion, error: null })
        .eq("id", documentId);
      await admin.from("ingestion_jobs").update({ phase: "done", locked_until: null, error: null }).eq("id", job.id);
    } else {
      await admin.from("ingestion_jobs").update({ locked_until: null }).eq("id", job.id);
    }
    return snapshot(admin, documentId);
  } catch {
    await admin.from("ingestion_jobs").update({ locked_until: null }).eq("id", job.id);
    return snapshot(admin, documentId);
  }
}

/** Starts a fresh job for a failed document; passages already extracted and embedded are kept. */
export async function retryDocument(documentId: string, userId: string): Promise<boolean> {
  const admin = createSupabaseAdmin();
  if (!admin) return false;
  const { data: doc } = await admin
    .from("documents")
    .select("status, passage_count")
    .eq("id", documentId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!doc || doc.status !== "failed") return false;
  const phase = (doc.passage_count as number) > 0 ? "embedding" : "queued";
  await admin
    .from("documents")
    .update({ status: phase === "embedding" ? "embedding" : "uploaded", error: null })
    .eq("id", documentId);
  const { error } = await admin.from("ingestion_jobs").insert({ document_id: documentId, user_id: userId, phase });
  return !error;
}

export async function cancelDocument(documentId: string, userId: string): Promise<boolean> {
  const admin = createSupabaseAdmin();
  if (!admin) return false;
  const { data } = await admin
    .from("ingestion_jobs")
    .update({ phase: "cancelled", locked_until: null })
    .eq("document_id", documentId)
    .eq("user_id", userId)
    .in("phase", ["queued", "extracting", "embedding"])
    .select("id");
  if (!data?.length) return false;
  await admin
    .from("documents")
    .update({ status: "failed", error: "Processing was cancelled." })
    .eq("id", documentId)
    .eq("user_id", userId);
  return true;
}

/** Removes the stored file and the document (passages, vectors and jobs cascade). */
export async function deleteDocument(documentId: string, userId: string): Promise<boolean> {
  const admin = createSupabaseAdmin();
  if (!admin) return false;
  const { data: doc } = await admin
    .from("documents")
    .select("storage_path")
    .eq("id", documentId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!doc) return false;
  await admin.storage.from("documents").remove([doc.storage_path as string]);
  const { error } = await admin.from("documents").delete().eq("id", documentId).eq("user_id", userId);
  return !error;
}
