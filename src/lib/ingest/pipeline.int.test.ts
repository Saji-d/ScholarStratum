/**
 * Integration test against the LOCAL Supabase stack (never production).
 * Run: SS_LOCAL_SUPABASE=1 SS_FIXTURES=1 with the local API URL and keys in the environment
 * (see `pnpm test:int`). Skipped otherwise.
 */
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const enabled = process.env.SS_LOCAL_SUPABASE === "1";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(url);

describe.skipIf(!enabled)("document ingestion pipeline (local stack)", () => {
  let admin: SupabaseClient;
  const users: { id: string; client: SupabaseClient }[] = [];
  const pdf = new Uint8Array(readFileSync(new URL("../documents/fixtures/paper.pdf", import.meta.url)));
  let pipeline: typeof import("./pipeline");
  let evidence: typeof import("./evidence");

  async function makeUser(label: string) {
    const email = `${label}-${crypto.randomUUID()}@test.local`;
    const password = crypto.randomUUID();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw error ?? new Error("createUser failed");
    const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    if (signIn.error) throw signIn.error;
    const u = { id: data.user.id, client };
    users.push(u);
    return u;
  }

  async function runToCompletion(documentId: string, userId: string) {
    for (let i = 0; i < 40; i++) {
      const r = await pipeline.advanceDocument(documentId, userId, 5_000);
      if (!["uploaded", "extracting", "embedding"].includes(r.status)) return r;
    }
    throw new Error("pipeline did not finish");
  }

  beforeAll(async () => {
    if (!isLocal) throw new Error(`refusing to run against non-local Supabase: ${url}`);
    admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
    pipeline = await import("./pipeline");
    evidence = await import("./evidence");
  });

  afterAll(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it("ingests a text PDF into passages with embeddings and page provenance", async () => {
    const alice = await makeUser("alice");
    const reg = await pipeline.registerUpload(alice.id, "paper.pdf", pdf);
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const done = await runToCompletion(reg.documentId, alice.id);
    expect(done.status).toBe("ready");
    expect(done.total).toBeGreaterThan(0);
    expect(done.embedded).toBe(done.total);

    const { data: passages } = await alice.client
      .from("passages")
      .select("page_start, page_end, body, index_version")
      .eq("document_id", reg.documentId);
    expect(passages?.length).toBe(done.total);
    expect(passages?.every((p) => p.page_start >= 0 && p.page_end >= p.page_start && p.body.length > 0)).toBe(true);

    // duplicate upload returns the existing document instead of re-processing
    const dup = await pipeline.registerUpload(alice.id, "copy.pdf", pdf);
    expect(dup).toEqual({ ok: true, documentId: reg.documentId, duplicate: true });

    // retrying a finished document is idempotent: nothing to claim
    const again = await pipeline.advanceDocument(reg.documentId, alice.id, 1_000);
    expect(again.status).toBe("ready");
    expect(again.embedded).toBe(done.total);

    // semantic + lexical evidence for the owner, with the first passage's own words as the query
    const words = passages![0].body.split(/\s+/).slice(0, 12).join(" ");
    const sem = await evidence.searchEvidence(alice.client, alice.id, words, null, "semantic");
    expect(sem.ok && sem.passages.length).toBeGreaterThan(0);
    const lex = await evidence.searchEvidence(alice.client, alice.id, words, null, "lexical");
    expect(lex.ok && lex.passages.length).toBeGreaterThan(0);

    const hybrid = await evidence.searchEvidence(alice.client, alice.id, words, [reg.documentId], "hybrid");
    expect(hybrid).toMatchObject({ ok: true, mode: "hybrid", degraded: false });
    expect(hybrid.ok && hybrid.passages.length).toBeGreaterThan(0);

    // another user: no documents, no passages, no evidence, cannot delete or process
    const bob = await makeUser("bob");
    const bobDocs = await bob.client.from("documents").select("id");
    expect(bobDocs.data).toEqual([]);
    const bobSem = await evidence.searchEvidence(bob.client, bob.id, words, [reg.documentId], "semantic");
    expect(bobSem.ok && bobSem.passages).toEqual([]);
    const bobFile = await bob.client.storage.from("documents").download(`${alice.id}/${reg.documentId}.pdf`);
    expect(bobFile.data).toBeNull();
    expect(await pipeline.deleteDocument(reg.documentId, bob.id)).toBe(false);
    expect(await pipeline.retryDocument(reg.documentId, bob.id)).toBe(false);

    // owner can read their stored file
    const own = await alice.client.storage.from("documents").download(`${alice.id}/${reg.documentId}.pdf`);
    expect(own.data).not.toBeNull();

    // deletion removes the file, passages and vectors
    expect(await pipeline.deleteDocument(reg.documentId, alice.id)).toBe(true);
    const left = await admin
      .from("passages")
      .select("id", { count: "exact", head: true })
      .eq("document_id", reg.documentId);
    expect(left.count).toBe(0);
    const gone = await admin.storage.from("documents").download(`${alice.id}/${reg.documentId}.pdf`);
    expect(gone.data).toBeNull();
  });

  it("rejects non-PDFs, scanned PDFs and corrupted files with clear states", async () => {
    const carol = await makeUser("carol");
    const renamed = new Uint8Array(readFileSync(new URL("../documents/fixtures/renamed.pdf", import.meta.url)));
    expect(await pipeline.registerUpload(carol.id, "x.pdf", renamed)).toEqual({ ok: false, error: "not_pdf" });

    const corrupt = new Uint8Array(readFileSync(new URL("../documents/fixtures/corrupt.pdf", import.meta.url)));
    const bad = await pipeline.registerUpload(carol.id, "bad.pdf", corrupt);
    expect(bad.ok).toBe(false);

    const blank = new Uint8Array(readFileSync(new URL("../documents/fixtures/blank.pdf", import.meta.url)));
    const reg = await pipeline.registerUpload(carol.id, "scan.pdf", blank);
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const r = await runToCompletion(reg.documentId, carol.id);
    expect(r.status).toBe("unsupported");

    const big = new Uint8Array(5 * 1024 * 1024);
    big.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(await pipeline.registerUpload(carol.id, "big.pdf", big)).toEqual({ ok: false, error: "too_large" });
  });

  it("enforces the durable daily upload quota", async () => {
    const dave = await makeUser("dave");
    const quota = await import("./quota");
    // exhaust the upload bucket directly, then a real upload is refused
    for (let i = 0; i < 10; i++) await quota.consumeQuota(`user:${dave.id}`, "upload", 10);
    const r = await pipeline.registerUpload(dave.id, "paper.pdf", pdf);
    expect(r).toEqual({ ok: false, error: "quota_uploads" });
  });
  it("pauses indexing and degrades to keyword search when project-wide budgets are spent", async () => {
    const erin = await makeUser("erin");
    const { BUDGETS, DAY_SECONDS } = await import("./config");
    const windowStart = new Date(Math.floor(Date.now() / 1000 / DAY_SECONDS) * DAY_SECONDS * 1000).toISOString();
    const saved = new Map<string, number | null>();
    async function fill(bucket: string, limit: number) {
      const { data } = await admin
        .from("rate_limits")
        .select("count")
        .eq("key", "global")
        .eq("bucket", bucket)
        .eq("window_start", windowStart)
        .maybeSingle();
      if (!saved.has(bucket)) saved.set(bucket, (data?.count as number | undefined) ?? null);
      await admin.from("rate_limits").upsert({ key: "global", bucket, window_start: windowStart, count: limit });
    }
    async function restore(bucket: string) {
      const before = saved.get(bucket);
      const match = admin.from("rate_limits");
      if (before === null || before === undefined)
        await match.delete().eq("key", "global").eq("bucket", bucket).eq("window_start", windowStart);
      else
        await match.update({ count: before }).eq("key", "global").eq("bucket", bucket).eq("window_start", windowStart);
    }
    try {
      const reg = await pipeline.registerUpload(erin.id, "paper.pdf", pdf);
      if (!reg.ok) throw new Error(reg.error);

      await fill("ingest-inv-day", BUDGETS.ingestInvocationsPerDay);
      let step = await pipeline.advanceDocument(reg.documentId, erin.id, 5_000);
      for (let i = 0; i < 5 && !step.quota; i++) step = await pipeline.advanceDocument(reg.documentId, erin.id, 5_000);
      expect(step.quota).toBe(true);
      expect(step.status).toBe("embedding");
      const { data: paused } = await admin.from("documents").select("embedded_count").eq("id", reg.documentId).single();
      expect(paused?.embedded_count).toBe(0);
      // the user's own daily allowance was not charged for the refused batch
      const { data: userRow } = await admin
        .from("rate_limits")
        .select("count")
        .eq("key", `user:${erin.id}`)
        .eq("bucket", "embed")
        .maybeSingle();
      expect(userRow?.count ?? 0).toBe(0);

      await restore("ingest-inv-day");
      expect((await runToCompletion(reg.documentId, erin.id)).status).toBe("ready");

      // an embedding-service failure also falls back to keyword search instead of failing the request
      const failed = await evidence.searchEvidence(erin.client, erin.id, "zzfailembedzz retrieval", null, "semantic");
      expect(failed.ok && failed.degraded && failed.mode === "lexical").toBe(true);

      const failedHybrid = await evidence.searchEvidence(
        erin.client,
        erin.id,
        'zzfailembedzz OR "page attribution"',
        null,
        "hybrid",
      );
      expect(failedHybrid).toMatchObject({ ok: true, mode: "lexical", degraded: true, insufficient: false });

      await fill("search-inv-day", BUDGETS.searchInvocationsPerDay);
      const r = await evidence.searchEvidence(erin.client, erin.id, "retrieval evaluation passages", null, "semantic");
      expect(r.ok).toBe(true);
      const spentHybrid = await evidence.searchEvidence(erin.client, erin.id, '"page attribution"', null, "hybrid");
      expect(spentHybrid).toMatchObject({ ok: true, mode: "lexical", degraded: true });
      expect(spentHybrid.ok && spentHybrid.passages.length).toBeGreaterThan(0);
      if (r.ok) {
        expect(r.degraded).toBe(true);
        expect(r.mode).toBe("lexical");
      }
    } finally {
      for (const bucket of saved.keys()) await restore(bucket);
    }
  });
});
