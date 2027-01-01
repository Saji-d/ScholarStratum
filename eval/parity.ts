import { papers, readPaper } from "./corpus";
import { reportFailure } from "./db";
import { loadEmbedder, model } from "./model";

const endpoint = "https://qhddiqvtpwndkwlppyqk.supabase.co/functions/v1/embed";
const minimum = 0.99;

async function main() {
  const token = process.env.EMBED_TOKEN;
  if (!token) {
    console.log("Hosted parity skipped (EMBED_TOKEN is unset).");
    return;
  }

  // Sample strictly from the checksummed public corpus, never from uploaded documents.
  const samples = [];
  for (const [index, paper] of papers.entries()) {
    const { passages } = await readPaper(paper);
    for (const p of index === 0
      ? [passages[1], passages[Math.floor(passages.length / 2)]]
      : [passages[Math.floor(passages.length / 3)]]) {
      samples.push({ text: p.text, key: `${paper.file}#${p.ordinal}` });
    }
  }
  const embedder = await loadEmbedder();
  try {
    let passed = true;
    for (let i = 0; i < samples.length; i += 2) {
      const batch = samples.slice(i, i + 2);
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "application/json", "x-embed-token": token },
        body: JSON.stringify({ inputs: batch.map((p) => p.text) }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!response.ok) throw new Error(`Hosted embedding returned HTTP ${response.status}`);
      const hosted = await response.json();
      if (
        hosted.model !== "gte-small" ||
        hosted.dims !== model.dimensions ||
        hosted.normalized !== true ||
        !Array.isArray(hosted.embeddings) ||
        hosted.embeddings.length !== batch.length
      )
        throw new Error("Unexpected hosted embedding response");
      for (const [index, sample] of batch.entries()) {
        const remote: unknown = hosted.embeddings[index];
        if (
          !Array.isArray(remote) ||
          remote.length !== model.dimensions ||
          !remote.every((value: unknown) => typeof value === "number" && Number.isFinite(value)) ||
          Math.hypot(...remote) === 0
        )
          throw new Error("Invalid hosted vector");
        const local = await embedder.embed(sample.text);
        const similarity =
          local.reduce((dot, value, d) => dot + value * remote[d], 0) / (Math.hypot(...local) * Math.hypot(...remote));
        passed &&= similarity >= minimum;
        console.log(`${sample.key}: cosine ${similarity.toFixed(6)} (${similarity >= minimum ? "pass" : "fail"})`);
      }
    }
    if (!passed) throw new Error(`Hosted parity failed (minimum cosine ${minimum})`);
  } finally {
    await embedder.dispose();
  }
}

main().catch(reportFailure);
