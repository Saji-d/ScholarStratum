import { readFile } from "node:fs/promises";
import { z } from "zod";

import { extractPdf } from "../../src/lib/documents/extract";
import manifest from "../corpus/MANIFEST.json";

const goldSchema = z.strictObject({
  document: z.string().min(1),
  pages: z.array(z.number().int().nonnegative()).min(1),
  snippet: z.string().refine((snippet) => snippet.trim().length > 0),
});
const questionSchema = z.strictObject({
  id: z.string().regex(/^v3-\d{3}$/u),
  category: z.enum([
    "factual",
    "technical",
    "paraphrase",
    "numerical",
    "multi-document",
    "methodology-comparison",
    "conflicting-findings",
    "unanswerable",
    "hard-negative",
  ]),
  split: z.enum(["dev", "calibration", "holdout"]),
  query: z.string().trim().min(1),
  gold: z.union([goldSchema, z.array(goldSchema).min(2), z.null()]),
  kind: z.enum(["answerable", "unanswerable", "hard-negative"]),
});

const papers = [...manifest.papers, ...manifest.v3Additions];
const parseLimits = { maxBytes: 8 * 1024 * 1024, maxPages: 40, timeoutMs: 30_000 };

async function validate() {
  const questions = z
    .array(questionSchema)
    .min(100)
    .parse(JSON.parse(await readFile(new URL("./questions.json", import.meta.url), "utf8")));
  const corpus = new Map<
    string,
    { pdf: Awaited<ReturnType<typeof extractPdf>>; split?: (typeof questions)[number]["split"] }
  >();
  for (const paper of papers) {
    const bytes = await readFile(new URL(`../corpus/${paper.file}`, import.meta.url));
    const pdf = await extractPdf(bytes, parseLimits).catch((error: unknown) => {
      throw new Error(`${paper.file}: extraction failed`, { cause: error });
    });
    if (pdf.scanned || pdf.fingerprint !== paper.sha256) {
      throw new Error(`${paper.file}: expected the original text PDF from the manifest`);
    }
    corpus.set(paper.file, { pdf });
  }

  const errors: string[] = [];
  const ids = new Set<string>();
  const queries = new Set<string>();
  const splitCounts = { dev: 0, calibration: 0, holdout: 0 };
  let negatives = 0;
  let pageChecks = 0;

  for (const { id, category, split, query, gold, kind } of questions) {
    if (ids.has(id)) errors.push(`${id}: duplicate ID`);
    ids.add(id);
    const normalizedQuery = query.toLowerCase().replace(/\s+/gu, " ");
    if (queries.has(normalizedQuery)) errors.push(`${id}: duplicate query`);
    queries.add(normalizedQuery);
    splitCounts[split]++;

    if (kind !== "answerable") {
      negatives++;
      if (gold !== null || category !== kind) errors.push(`${id}: invalid negative label`);
    } else if (gold === null || category === "unanswerable" || category === "hard-negative") {
      errors.push(`${id}: invalid answerable label`);
    }
    if (gold === null) continue;

    const labels = Array.isArray(gold) ? gold : [gold];
    const multiDocument = category === "multi-document" || category === "methodology-comparison";
    if (multiDocument !== Array.isArray(gold)) errors.push(`${id}: invalid gold shape`);
    if (multiDocument && new Set(labels.map(({ document }) => document)).size < 2) {
      errors.push(`${id}: expected gold from at least two distinct documents`);
    }

    for (const { document, pages, snippet } of labels) {
      const entry = corpus.get(document);
      if (!entry) {
        errors.push(`${id}: unknown document ${document}`);
        continue;
      }
      if (entry.split && entry.split !== split) {
        errors.push(`${id}: ${document} also has gold in ${entry.split}`);
      }
      entry.split ??= split;
      if (new Set(pages).size !== pages.length) errors.push(`${id}: duplicate gold page index`);
      for (const index of pages) {
        const page = entry.pdf.pages.find((page) => page.index === index);
        if (!page?.text.includes(snippet)) {
          errors.push(`${id}: exact snippet missing from ${document} page index ${index}`);
        }
        pageChecks++;
      }
    }
  }

  if (negatives < 25) errors.push("Expected at least 25 negative labels");
  for (const [split, count] of Object.entries(splitCounts)) {
    if (!count) errors.push(`Empty split: ${split}`);
  }
  for (const [document, entry] of corpus) {
    if (!entry.split) errors.push(`No gold labels for ${document}`);
  }
  if (errors.length) throw new Error(errors.join("\n"));

  console.log(
    `Validated ${questions.length} questions, ${pageChecks} exact gold page checks, and ${corpus.size} original PDFs.`,
  );
}

validate().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
