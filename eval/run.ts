import { readFile, writeFile } from "node:fs/promises";
import { cpus, platform } from "node:os";
import { join } from "node:path";
import type { Client } from "pg";
import { normalize, outputDir, papers } from "./corpus";
import { authenticateEvalUser, evalUser, reportFailure, serializeVector, withLocalDb } from "./db";
import type { IngestTiming } from "./ingest";
import { loadEmbedder, model } from "./model";
import questions from "./questions.json";

interface Evidence {
  document_id: string;
  ordinal: number;
  body: string;
  page_start: number;
  page_end: number;
}

type Gold = NonNullable<(typeof questions)[number]["gold"]>;

function pageMatches(passage: Evidence, gold: Gold) {
  return gold.pages.some((page) => page >= passage.page_start && page <= passage.page_end);
}

function evidenceMatches(passage: Evidence, gold: Gold, document: string) {
  return (
    passage.document_id === document &&
    pageMatches(passage, gold) &&
    normalize(passage.body).includes(normalize(gold.snippet))
  );
}

const denseSql = "select * from public.match_passages($1::extensions.vector, null, 10)";
const lexicalSql = "select * from public.search_passages_lexical($1, null, 10)";

async function timedQuery<T extends Evidence>(db: Client, sql: string, value: string) {
  const started = performance.now();
  const { rows } = await db.query<T>(sql, [value]);
  return { rows, sqlMs: performance.now() - started };
}

function score(rows: Evidence[], gold: Gold | null, document: string | undefined, totalGold: number) {
  const hits = gold && document ? rows.map((row) => evidenceMatches(row, gold, document)) : [];
  const top = rows[0];
  const topInGoldDoc = !!gold && !!top && top.document_id === document;
  return {
    returned: rows.length,
    goldRank: hits.indexOf(true) + 1 || null,
    goldPassageCoverageAt10: totalGold ? hits.filter(Boolean).length / totalGold : null,
    topInGoldDoc,
    correctTopPage: !!gold && topInGoldDoc && pageMatches(top, gold),
    top: top ? { documentId: top.document_id, ordinal: top.ordinal, pages: [top.page_start, top.page_end] } : null,
  };
}

function quantile(sorted: number[], fraction: number) {
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function distribution(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    min: sorted[0] ?? null,
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    max: sorted.at(-1) ?? null,
  };
}

function abstention(negatives: boolean[], abstained: boolean[]) {
  const tp = negatives.filter((negative, index) => negative && abstained[index]).length;
  const fp = negatives.filter((negative, index) => !negative && abstained[index]).length;
  const fn = negatives.filter((negative, index) => negative && !abstained[index]).length;
  return {
    tp,
    fp,
    fn,
    tn: negatives.length - tp - fp - fn,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    f1: (2 * tp) / (2 * tp + fp + fn),
  };
}

async function collect(db: Client, embed: (text: string) => Promise<number[]>) {
  // A rebuild cannot change the corpus while per-question transactions are running.
  await db.query("select pg_advisory_lock_shared(hashtext($1))", [evalUser]);
  const ingestion: IngestTiming[] = JSON.parse(await readFile(join(outputDir, "ingestion.json"), "utf8"));
  const documents = new Map(ingestion.map((row) => [row.document, row.id]));
  const { rows: stored } = await db.query<
    Evidence & { index_version: string; sha256: string; filename: string; has_embedding: boolean }
  >(
    `select p.document_id, p.ordinal, p.body, p.page_start, p.page_end, p.index_version,
            p.embedding is not null as has_embedding, d.sha256, d.filename
     from public.passages p join public.documents d on d.id = p.document_id where p.user_id = $1`,
    [evalUser],
  );
  if (
    stored.some((p) => p.index_version !== model.indexVersion || !p.has_embedding) ||
    stored.length !== ingestion.reduce((sum, row) => sum + row.passageMs.length, 0) ||
    ingestion.length !== papers.length ||
    papers.some(
      (p) =>
        !stored.some(
          (row) => row.sha256 === p.sha256 && row.filename === p.file && row.document_id === documents.get(p.file),
        ),
    )
  ) {
    throw new Error("Corpus or timing data changed. Run pnpm eval:ingest.");
  }

  const samples = [];
  for (const question of questions) {
    const { gold, query } = question;
    const document = gold ? documents.get(gold.document) : undefined;
    const totalGold = gold && document ? stored.filter((row) => evidenceMatches(row, gold, document)).length : 0;
    if (gold && (!normalize(gold.snippet) || !totalGold)) throw new Error(`${question.id}: gold passage missing`);

    const started = performance.now();
    const embedding = await embed(query);
    const embeddingMs = performance.now() - started;
    await db.query("begin read only");
    try {
      await authenticateEvalUser(db);
      const dense = await timedQuery<Evidence & { similarity: number }>(db, denseSql, serializeVector(embedding));
      const lexical = await timedQuery<Evidence & { rank: number }>(db, lexicalSql, query);
      samples.push({
        id: question.id,
        category: question.category,
        split: question.split,
        negative: !gold,
        totalGold,
        embeddingMs,
        dense: {
          ...score(dense.rows, gold, document, totalGold),
          topScore: dense.rows[0]?.similarity ?? null,
          sqlMs: dense.sqlMs,
        },
        lexical: {
          ...score(lexical.rows, gold, document, totalGold),
          topScore: lexical.rows[0]?.rank ?? null,
          sqlMs: lexical.sqlMs,
        },
      });
    } finally {
      await db.query("rollback");
    }
  }
  return { ingestion, samples };
}

type Sample = Awaited<ReturnType<typeof collect>>["samples"][number];

function summarize(samples: Sample[], method: "dense" | "lexical") {
  const positives = samples.filter((s) => !s.negative).map((s) => s[method]);
  const negatives = samples.filter((s) => s.negative).map((s) => s[method]);
  const topInGoldDoc = positives.filter((s) => s.topInGoldDoc);
  const scores = (rows: typeof positives) => distribution(rows.flatMap((r) => r.topScore ?? []));
  return {
    recall: Object.fromEntries(
      [1, 3, 5, 10].map((k) => [
        k,
        positives.filter((r) => r.goldRank !== null && r.goldRank <= k).length / positives.length,
      ]),
    ),
    mrrAt10: positives.reduce((sum, r) => sum + (r.goldRank ? 1 / r.goldRank : 0), 0) / positives.length,
    meanGoldPassageCoverageAt10:
      positives.reduce((sum, r) => sum + (r.goldPassageCoverageAt10 ?? 0), 0) / positives.length,
    top1PageAttribution: {
      correct: topInGoldDoc.filter((r) => r.correctTopPage).length,
      sameDocument: topInGoldDoc.length,
    },
    sqlMs: distribution(samples.map((s) => s[method].sqlMs)),
    top1Score: { positives: scores(positives), negatives: scores(negatives) },
    noHit: {
      positives: positives.filter((r) => !r.returned).length,
      negatives: negatives.filter((r) => !r.returned).length,
    },
  };
}

function tune(samples: Sample[]) {
  const calibration = samples.filter((sample) => sample.split === "calibration");
  const holdout = samples.filter((sample) => sample.split === "holdout");
  const scores = [...new Set(calibration.flatMap((s) => s.dense.topScore ?? []))].sort((a, b) => a - b);
  const evaluate = (set: Sample[], threshold: number) =>
    abstention(
      set.map((s) => s.negative),
      set.map((s) => s.dense.topScore === null || s.dense.topScore < threshold),
    );
  const thresholds = scores.slice(1).map((score, i) => (score + scores[i]) / 2);
  const ranked = [scores[0], ...thresholds, 1.0001]
    .map((threshold) => ({
      threshold,
      calibration: evaluate(calibration, threshold),
    }))
    .sort((a, b) => b.calibration.f1 - a.calibration.f1 || a.threshold - b.threshold);
  const best = ranked[0];
  return { ...best, holdout: evaluate(holdout, best.threshold), all: evaluate(samples, best.threshold) };
}

async function main() {
  const embedder = await loadEmbedder();
  try {
    await embedder.embed("Warm up the local retrieval model");
    const { ingestion, samples } = await withLocalDb((db) => collect(db, embedder.embed));
    const dense = summarize(samples, "dense");
    const lexical = summarize(samples, "lexical");
    const result = {
      model,
      runtime: { node: process.version, platform: platform(), cpu: cpus()[0]?.model },
      counts: {
        positives: samples.filter((s) => !s.negative).length,
        negatives: samples.filter((s) => s.negative).length,
      },
      dense,
      lexical,
      denseAbstention: tune(samples),
      lexicalAbstention: abstention(
        samples.map((s) => s.negative),
        samples.map((s) => s.lexical.returned === 0),
      ),
      embeddingMs: distribution(samples.map((s) => s.embeddingMs)),
      ingestionMs: {
        document: distribution(ingestion.map((r) => r.elapsedMs)),
        passage: distribution(ingestion.flatMap((r) => r.passageMs)),
      },
      ingestion,
      samples,
    };

    const pct = (value: number) => (100 * value).toFixed(1) + "%";
    const table = [
      "| Method | R@1 | R@3 | R@5 | R@10 | MRR@10 | Top-1 page (gold doc) | SQL p50 / p95 (ms) |",
      "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
      ...Object.entries({ dense, lexical }).map(([method, metrics]) => {
        const { correct, sameDocument } = metrics.top1PageAttribution;
        return `| ${method} | ${[1, 3, 5, 10].map((k) => pct(metrics.recall[k])).join(" | ")} | ${metrics.mrrAt10.toFixed(3)} | ${correct}/${sameDocument} | ${metrics.sqlMs.p50?.toFixed(2)} / ${metrics.sqlMs.p95?.toFixed(2)} |`;
      }),
    ].join("\n");
    await writeFile(join(outputDir, "latest.json"), JSON.stringify(result, null, 2) + "\n");
    await writeFile(join(outputDir, "latest.md"), table + "\n");
    console.log(table);
  } finally {
    await embedder.dispose();
  }
}

main().catch(reportFailure);
