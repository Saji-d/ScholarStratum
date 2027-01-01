import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { answerQuestion } from "../../src/lib/rag/answer";
import type { EvidencePassage } from "../../src/lib/rag/context";
import {
  createDeterministicProvider,
  createOllamaProvider,
  createTransformersProvider,
} from "../../src/lib/rag/provider";
import { chunkDocument, type Passage } from "../../src/lib/documents/chunk";
import { extractPdf } from "../../src/lib/documents/extract";
import { limits, normalize, papers } from "../corpus";
import { cases } from "./cases";

const matchText = (text: string) => normalize(text.normalize("NFKC")).toLowerCase();

export async function runGenerationEval(mode = process.env.RAG_EVAL_PROVIDER ?? "deterministic") {
  const corpus = new Map<string, Passage[]>();
  for (const paper of papers) {
    const bytes = await readFile(resolve("eval/corpus", paper.file));
    const pdf = await extractPdf(bytes, { ...limits, timeoutMs: 30_000 });
    if (pdf.scanned || pdf.fingerprint !== paper.sha256) throw new Error(`Unexpected corpus PDF ${paper.file}`);
    corpus.set(paper.file, chunkDocument(pdf.pages, { fingerprint: pdf.fingerprint }));
  }
  let modelLoadMs: number | undefined;
  let localProvider;
  if (mode === "transformers") {
    const { env, pipeline, InterruptableStoppingCriteria } = await import("@huggingface/transformers");
    env.allowRemoteModels = false;
    env.localModelPath = resolve("eval/results/raw/models");
    const started = performance.now();
    const generate = await pipeline("text-generation", "HuggingFaceTB/SmolLM2-360M-Instruct", {
      device: "cpu",
      dtype: "q4",
      session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
    });
    modelLoadMs = Math.round(performance.now() - started);
    localProvider = createTransformersProvider(async (prompt, { maxTokens, signal }) => {
      const stoppingCriteria = new InterruptableStoppingCriteria();
      const abort = () => stoppingCriteria.interrupt();
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const generationOptions = {
          max_new_tokens: maxTokens,
          do_sample: false,
          return_full_text: false,
          stopping_criteria: stoppingCriteria,
        } as const;
        const output = await generate([{ role: "user", content: prompt }], generationOptions);
        const first = output[0];
        const value = Array.isArray(first) ? first[0]?.generated_text : first?.generated_text;
        if (typeof value === "string") return value;
        const last = value?.at(-1);
        if (last?.role !== "assistant" || typeof last.content !== "string") {
          throw new Error("Expected generated assistant text");
        }
        return last.content;
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    });
  } else if (mode === "ollama") {
    if (process.env.OLLAMA_NO_CLOUD !== "1") throw new Error("Run the local daemon with OLLAMA_NO_CLOUD=1.");
    localProvider = createOllamaProvider(
      process.env.RAG_OLLAMA_URL ?? "http://127.0.0.1:11434",
      process.env.RAG_OLLAMA_MODEL ?? "",
    );
  } else if (mode !== "deterministic") {
    throw new Error("Unknown generation eval provider");
  }

  const distractors: EvidencePassage[] = [...corpus].map(([documentId, passages]) => ({
    documentId,
    page: passages[0].pageStart,
    text: passages[0].text,
  }));
  const rows: {
    id: string;
    answerable: boolean;
    abstained: boolean;
    reason: Awaited<ReturnType<typeof answerQuestion>>["reason"];
    claims: number;
    removedClaims: number;
    unsupportedClaims: number;
    citations: number;
    correctCitations: number;
    goldSnippetMatches: boolean;
    latencyMs: number;
  }[] = [];
  for (const [index, entry] of cases.entries()) {
    const gold = entry.gold;
    let reference: EvidencePassage | undefined;
    if (gold) {
      const hit = corpus
        .get(gold.document)
        ?.find(
          (passage) =>
            gold.pages.includes(passage.pageStart) && matchText(passage.text).includes(matchText(gold.snippet)),
        );
      if (!hit) throw new Error(`No gold passage for ${entry.id}`);
      reference = { documentId: gold.document, page: hit.pageStart, text: hit.text };
    }
    const evidence = [distractors[index % distractors.length]];
    if (reference) evidence.push(reference);
    const provider =
      localProvider ??
      createDeterministicProvider(() => {
        if (!reference || !gold) return JSON.stringify({ claims: [], abstain: true });
        const extract =
          normalize(reference.text)
            .split(/(?<=[.!?;])\s+/u)
            .find((unit) => matchText(unit).includes(matchText(gold.snippet))) ?? gold.snippet;
        return JSON.stringify({ claims: [{ text: extract, citations: ["E2"], type: "supported" }], abstain: false });
      });
    const started = performance.now();
    const result = await answerQuestion(entry.query, evidence, provider, { maxTokens: 180 });
    const citations = result.claims.flatMap((claim) => claim.citations);
    rows.push({
      id: entry.id,
      answerable: Boolean(gold),
      abstained: result.abstain,
      reason: result.reason,
      claims: result.claims.length,
      removedClaims: result.removedClaims.length,
      unsupportedClaims: result.removedClaims.filter(({ assessment }) => assessment.status !== "supported").length,
      citations: citations.length,
      correctCitations: citations.filter(
        ({ documentId, page }) => documentId === gold?.document && gold.pages.includes(page),
      ).length,
      goldSnippetMatches: Boolean(
        gold && result.claims.some(({ text }) => matchText(text).includes(matchText(gold.snippet))),
      ),
      latencyMs: Math.round(performance.now() - started),
    });
  }

  const sum = (key: "citations" | "correctCitations" | "claims" | "removedClaims" | "unsupportedClaims") =>
    rows.reduce((total, row) => total + row[key], 0);
  const proposed = sum("claims") + sum("removedClaims");
  const latencies = rows.map((row) => row.latencyMs).sort((a, b) => a - b);
  return {
    mode,
    modelLoadMs,
    peakRssKiB: modelLoadMs === undefined ? undefined : process.resourceUsage().maxRSS,
    cases: rows.length,
    citationCorrectness: sum("citations") ? sum("correctCitations") / sum("citations") : null,
    unsupportedClaimRate: proposed ? sum("unsupportedClaims") / proposed : null,
    abstention: rows.filter((row) => row.abstained).length / rows.length,
    correctAbstentions: rows.filter((row) => row.abstained && !row.answerable).length,
    falseAbstentions: rows.filter((row) => row.abstained && row.answerable).length,
    invalidOutputs: rows.filter((row) => row.reason === "invalid-output").length,
    goldSnippetMatches: rows.filter((row) => row.goldSnippetMatches).length,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)],
    rows,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runGenerationEval()
    .then((report) => console.log(JSON.stringify(report, null, 2)))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
