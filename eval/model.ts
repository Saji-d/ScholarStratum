import { env, pipeline } from "@huggingface/transformers";
import { homedir } from "node:os";
import { resolve } from "node:path";

export const model = {
  id: "Supabase/gte-small",
  revision: "93b36ff09519291b77d6000d2e86bd8565378086",
  dtype: "fp32",
  dimensions: 384,
  pooling: "mean",
  normalize: true,
  indexVersion: "gte-small/384/mean/l2/v1",
} as const;

export async function loadEmbedder() {
  env.cacheDir = resolve(process.env.XDG_CACHE_HOME ?? resolve(homedir(), ".cache"), "scholarstratum-eval");
  const extractor = await pipeline("feature-extraction", model.id, {
    revision: model.revision,
    dtype: model.dtype,
    device: "cpu",
    local_files_only: process.env.EVAL_OFFLINE === "1",
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  });
  async function embed(text: string): Promise<number[]> {
    const tensor = await extractor(text, { pooling: model.pooling, normalize: model.normalize });
    const vector = Array.from(tensor.data as Float32Array);
    if (
      vector.length !== model.dimensions ||
      vector.some((value) => !Number.isFinite(value)) ||
      Math.abs(Math.hypot(...vector) - 1) > 0.0001
    )
      throw new Error("Expected a finite unit-length 384-dimensional embedding");
    return vector;
  }
  return { embed, dispose: () => extractor.dispose() };
}
