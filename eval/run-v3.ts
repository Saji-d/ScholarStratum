import { readFile, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { normalize, outputDir, papers } from "./corpus";
import { authenticateEvalUser, evalUser, reportFailure, serializeVector, withLocalDb } from "./db";
import { loadEmbedder, model } from "./model";

type Gold = { document: string; pages: number[]; snippet: string };
type Question = {
  id: string;
  query: string;
  split: "dev" | "calibration" | "holdout";
  kind?: "answerable" | "unanswerable" | "hard-negative";
  gold: Gold | Gold[] | null;
};
type Passage = {
  id: string;
  document_id: string;
  body: string;
  page_start: number;
  page_end: number;
  rank: number;
};
type Sample = {
  id: string;
  split: Question["split"];
  kind: NonNullable<Question["kind"]>;
  negative: boolean;
  abstained: boolean;
  recall: number[];
  mrr: number;
  ndcg: number;
  ms: number;
};
const pools = [20, 50, 100];
const methods = ["keyword", "dense", "hybrid", "hybrid-rerank"] as const;
const cutoffs = [1, 5, 10];
const bootstrapDraws = 2000;
const scoped = "p.user_id = (select auth.uid())";

// Mirror the shipped any-term keyword and unit-vector dense baselines, but allow pools above 50.
const keywordSql = `with terms as (
  select string_agg(quote_literal(term), ' | ') as expr
  from unnest(tsvector_to_array(to_tsvector('english', left($1, 500)))) term
), query as (select to_tsquery('simple', expr) as tsq from terms where expr is not null)
select p.id, p.document_id, p.body, p.page_start, p.page_end, ts_rank_cd(p.fts, query.tsq) as rank
from public.passages p, query where ${scoped} and p.fts @@ query.tsq
order by rank desc, p.ordinal, p.document_id limit $2`;
const denseSql = `select p.id, p.document_id, p.body, p.page_start, p.page_end,
  -(p.embedding operator(extensions.<#>) $1::extensions.vector) as rank
from public.passages p where ${scoped} and p.embedding is not null
order by rank desc, p.document_id, p.ordinal limit $2`;
const hybridSql = "select * from public.search_passages_hybrid($1, $2::extensions.vector, null, $3, $4)";

function rerank(rows: Passage[], query: string) {
  const tokenize = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const tokens = tokenize(query);
  // Exact long terms and acronyms favor scientific names without a separate model or corpus tuning.
  const acronyms = (query.match(/\b[A-Z]{2,}[0-9]*\b/g) ?? []).map((term) => term.toLowerCase());
  const terms = [...new Set([...tokens.filter((term) => term.length >= 7), ...acronyms])];
  const phrase = tokens.join(" ");
  return rows
    .map((row, index) => {
      const words = tokenize(row.body);
      const vocabulary = new Set(words);
      const coverage = terms.filter((term) => vocabulary.has(term)).length / Math.max(1, terms.length);
      const phraseMatch = tokens.length > 1 && ` ${words.join(" ")} `.includes(` ${phrase} `);
      return { row, index, score: row.rank * (1 + 0.25 * coverage + 0.25 * Number(phraseMatch)) };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ row }) => row);
}

function dcg(hits: boolean[]) {
  return hits.reduce((sum, hit, rank) => sum + Number(hit) / Math.log2(rank + 2), 0);
}

function score(rows: Passage[], labels: Set<string>[], ideal: number, dense: boolean) {
  const top = rows.slice(0, 10);
  const hits = top.map((row) => labels.some((label) => label.has(row.id)));
  const first = hits.indexOf(true) + 1;
  return {
    recall: cutoffs.map(
      (k) =>
        labels.filter((label) => top.slice(0, k).some((row) => label.has(row.id))).length / Math.max(1, labels.length),
    ),
    mrr: first ? 1 / first : 0,
    ndcg: ideal ? dcg(hits) / dcg(Array<boolean>(Math.min(10, ideal)).fill(true)) : 0,
    abstained: !top.length || (dense && top[0].rank < 0.828),
  };
}

function quantile(values: number[], fraction: number) {
  return [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * fraction) - 1)] ?? null;
}

function summarize(samples: Sample[]) {
  const positives = samples.filter((sample) => !sample.negative);
  const negatives = samples.filter((sample) => sample.negative);
  function metrics(set: Sample[]) {
    const answers = set.filter((sample) => !sample.negative);
    const mean = (value: (sample: Sample) => number) =>
      answers.length ? answers.reduce((sum, sample) => sum + value(sample), 0) / answers.length : null;
    const tp = set.filter((sample) => sample.negative && sample.abstained).length;
    const predicted = set.filter((sample) => sample.abstained).length;
    const negativeCount = set.length - answers.length;
    return {
      recallAt1: mean((sample) => sample.recall[0]),
      recallAt5: mean((sample) => sample.recall[1]),
      recallAt10: mean((sample) => sample.recall[2]),
      mrrAt10: mean((sample) => sample.mrr),
      ndcgAt10: mean((sample) => sample.ndcg),
      abstentionPrecision: predicted ? tp / predicted : null,
      abstentionRecall: negativeCount ? tp / negativeCount : null,
    };
  }
  let seed = 391;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const resample = (group: Sample[]) => group.map(() => group[Math.floor(random() * group.length)]);
  const draws = Array.from({ length: bootstrapDraws }, () => metrics([...resample(positives), ...resample(negatives)]));
  const estimates = metrics(samples);
  return {
    n: samples.length,
    answerable: positives.length,
    negatives: negatives.length,
    abstentions: samples.filter((sample) => sample.abstained).length,
    metrics: Object.fromEntries(
      (Object.keys(estimates) as (keyof typeof estimates)[]).map((key) => {
        const defined = draws.flatMap((draw) => draw[key] ?? []);
        return [
          key,
          {
            estimate: estimates[key],
            ci95: [quantile(defined, 0.025), quantile(defined, 0.975)],
            definedDraws: defined.length,
          },
        ];
      }),
    ),
  };
}

async function main() {
  const { values } = parseArgs({ options: { questions: { type: "string", default: "eval/questions.json" } } });
  const questions: Question[] = JSON.parse(await readFile(values.questions, "utf8"));
  if (!questions.length) throw new Error("No evaluation questions");
  const started = performance.now();
  const embedder = await loadEmbedder();
  const modelLoadMs = performance.now() - started;
  try {
    const coldStarted = performance.now();
    await embedder.embed(questions[0].query);
    const firstEmbeddingMs = performance.now() - coldStarted;
    const result = await withLocalDb(async (db) => {
      await db.query("select pg_advisory_lock_shared(hashtext($1))", [evalUser]);
      const { rows: stored } = await db.query<
        Passage & {
          filename: string;
          sha256: string;
          index_version: string;
          has_embedding: boolean;
        }
      >(
        `select p.id, p.document_id, p.body, p.page_start, p.page_end, p.index_version,
          p.embedding is not null as has_embedding, d.filename, d.sha256
        from public.passages p join public.documents d on d.id = p.document_id where p.user_id = $1`,
        [evalUser],
      );
      if (
        stored.some(
          (row) =>
            !row.has_embedding ||
            row.index_version !== model.indexVersion ||
            !papers.some((paper) => paper.file === row.filename && paper.sha256 === row.sha256),
        ) ||
        papers.some((paper) => !stored.some((row) => row.filename === paper.file))
      ) {
        throw new Error("Local corpus is incomplete or mismatched. Run pnpm eval:ingest.");
      }

      const configurations = pools.flatMap((pool) =>
        methods.map((method) => ({ method, pool, samples: [] as Sample[], firstRequestMs: 0 })),
      );
      const embeddingMs: number[] = [];
      for (const [index, question] of questions.entries()) {
        const gold = Array.isArray(question.gold) ? question.gold : question.gold ? [question.gold] : [];
        const kind = question.kind ?? (gold.length ? "answerable" : "unanswerable");
        const negative = kind !== "answerable";
        if (negative === Boolean(gold.length)) throw new Error(`${question.id}: inconsistent kind and gold`);
        if (!["dev", "calibration", "holdout"].includes(question.split))
          throw new Error(`${question.id}: unknown split`);
        const labels = gold.map(
          (label) =>
            new Set(
              stored
                .filter(
                  (row) =>
                    row.filename === label.document &&
                    label.pages.some((page) => page >= row.page_start && page <= row.page_end) &&
                    normalize(label.snippet) &&
                    normalize(row.body).includes(normalize(label.snippet)),
                )
                .map((row) => row.id),
            ),
        );
        if (labels.some((label) => !label.size)) throw new Error(`${question.id}: gold passage missing`);
        const ideal = new Set(labels.flatMap((label) => [...label])).size;
        const start = performance.now();
        const vector = serializeVector(await embedder.embed(question.query));
        const embedMs = performance.now() - start;
        embeddingMs.push(embedMs);
        await db.query("begin read only");
        try {
          await authenticateEvalUser(db);
          for (let offset = 0; offset < configurations.length; offset++) {
            const config = configurations[(index + offset) % configurations.length];
            const { method, pool } = config;
            const run = async () => {
              const start = performance.now();
              const { rows } =
                method === "keyword"
                  ? await db.query<Passage>(keywordSql, [question.query, pool])
                  : method === "dense"
                    ? await db.query<Passage>(denseSql, [vector, pool])
                    : await db.query<Passage>(hybridSql, [
                        question.query,
                        vector,
                        method === "hybrid" ? 10 : pool,
                        pool,
                      ]);
              const ranked = method === "hybrid-rerank" ? rerank(rows, question.query) : rows;
              return { ranked, ms: performance.now() - start };
            };
            if (index === 0) config.firstRequestMs = (await run()).ms;
            const { ranked, ms } = await run();
            config.samples.push({
              id: question.id,
              split: question.split,
              kind,
              negative,
              ms,
              ...score(ranked, labels, ideal, method === "dense"),
            });
          }
        } finally {
          await db.query("rollback");
        }
      }
      const latency = (values: number[]) => ({
        n: values.length,
        p50: quantile(values, 0.5),
        p95: quantile(values, 0.95),
      });
      return {
        passages: stored.length,
        configurations: configurations.map(({ method, pool, samples, firstRequestMs }) => ({
          method,
          pool,
          devCalibration: summarize(samples.filter((sample) => sample.split !== "holdout")),
          holdout: summarize(samples.filter((sample) => sample.split === "holdout")),
          pooled: summarize(samples),
          latencyLocal: {
            coldFirstRequestMs: firstRequestMs,
            warmRequestMs: latency(samples.map((sample) => sample.ms)),
          },
        })),
        embeddingLocal: { modelLoadMs, firstEmbeddingMs, warmEmbeddingMs: latency(embeddingMs) },
      };
    });
    const report = {
      questions: values.questions,
      model,
      bootstrapDraws,
      node: process.version,
      cpu: cpus()[0]?.model,
      ...result,
    };
    const label = values.questions === "eval/questions.json" ? "m2" : "custom";
    await writeFile(join(outputDir, `m3-${label}.json`), JSON.stringify(report, null, 2) + "\n");
    console.table(
      result.configurations.map(({ method, pool, holdout }) => ({
        method,
        pool,
        ...Object.fromEntries(Object.entries(holdout.metrics).map(([key, value]) => [key, value.estimate])),
      })),
    );
  } finally {
    await embedder.dispose();
  }
}

main().catch(reportFailure);
