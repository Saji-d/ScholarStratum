import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chunkDocument } from "../src/lib/documents/chunk";
import { extractPdf } from "../src/lib/documents/extract";
import { validatePdf } from "../src/lib/documents/validate";
import manifest from "./corpus/MANIFEST.json";

export const limits = { maxBytes: 4 * 1024 * 1024, maxPages: 40 };
export const outputDir = resolve("eval/results");
export const normalize = (text: string) => text.replace(/\s+/gu, " ").trim();
export const papers = manifest.papers;

export async function readPaper(paper: (typeof papers)[number]) {
  const bytes = await readFile(resolve("eval/corpus", paper.file));
  const validation = await validatePdf(bytes, limits);
  if (!validation.ok) throw new Error(`${paper.file}: ${validation.error}`);
  const pdf = await extractPdf(bytes, limits);
  if (pdf.scanned || pdf.fingerprint !== paper.sha256) {
    throw new Error(`${paper.file}: expected the original text PDF from the manifest`);
  }
  const passages = chunkDocument(pdf.pages, { fingerprint: pdf.fingerprint });
  if (!passages.length) throw new Error(`${paper.file}: no passages`);
  return { byteSize: bytes.length, pdf, passages };
}
