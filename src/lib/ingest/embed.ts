import "server-only";
import { createHash } from "node:crypto";
import { EMBED_BATCH, INDEX_VERSION } from "./config";

export interface EmbeddingProvider {
  indexVersion: string;
  dims: number;
  embed(texts: string[]): Promise<number[][]>;
}

export class EmbeddingError extends Error {}

/** Supabase Edge Function running the built-in gte-small model inside our own project. */
function supabaseProvider(url: string, token: string): EmbeddingProvider {
  return {
    indexVersion: INDEX_VERSION,
    dims: 384,
    async embed(texts) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH) {
        const res = await fetch(`${url}/functions/v1/embed`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-embed-token": token },
          body: JSON.stringify({ inputs: texts.slice(i, i + EMBED_BATCH) }),
          signal: AbortSignal.timeout(60_000), // hosted cold start after idle can exceed 30 s
        });
        if (!res.ok) throw new EmbeddingError(`embedding service returned ${res.status}`);
        const data = (await res.json()) as { embeddings?: number[][]; dims?: number };
        if (!Array.isArray(data.embeddings) || data.dims !== 384)
          throw new EmbeddingError("unexpected embedding response");
        out.push(...data.embeddings);
      }
      return out;
    },
  };
}

/**
 * Deterministic offline vectors for automated tests only (SS_FIXTURES=1, never on Vercel). They are
 * bag-of-words hashes, so overlapping wording scores higher, which keeps E2E results stable.
 */
function fixtureProvider(): EmbeddingProvider {
  return {
    indexVersion: "fixture-hash/384/v1",
    dims: 384,
    async embed(texts) {
      if (texts.some((t) => t.includes("zzfailembedzz"))) throw new EmbeddingError("fixture embedding failure");
      return texts.map((text) => {
        const v = new Array<number>(384).fill(0);
        for (const word of text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []) {
          v[createHash("sha256").update(word).digest().readUInt16BE(0) % 384] += 1;
        }
        const norm = Math.hypot(...v) || 1;
        return v.map((x) => x / norm);
      });
    },
  };
}

export function embeddingProvider(): EmbeddingProvider | null {
  if (process.env.SS_FIXTURES === "1" && !process.env.VERCEL) return fixtureProvider();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const token = process.env.EMBED_TOKEN;
  return url && token ? supabaseProvider(url, token) : null;
}

/** pgvector text literal */
export function toVectorLiteral(v: number[]): string {
  return `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(7) : "0")).join(",")}]`;
}
