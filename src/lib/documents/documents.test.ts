import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { chunkDocument, estimateTokens } from "./chunk";
import { extractPdf } from "./extract";
import { detectSectionHeading } from "./sections";
import { validatePdf } from "./validate";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.pdf`, import.meta.url));
const limits = { maxBytes: 100_000, maxPages: 10 };
const paper = fixture("paper");

describe("PDF validation and extraction", () => {
  it("accepts PDF bytes without a filename or MIME type", async () => {
    expect(await validatePdf(paper, limits)).toEqual({ ok: true });
  });

  it.each([
    ["renamed", limits, "not_pdf"],
    ["corrupt", limits, "malformed"],
    ["paper", { ...limits, maxBytes: paper.length - 1 }, "too_large"],
    ["paper", { ...limits, maxPages: 2 }, "too_many_pages"],
    ["paper", { ...limits, timeoutMs: 0 }, "malformed"],
    ["paper", { ...limits, signal: AbortSignal.abort() }, "malformed"],
  ] as const)("rejects %s with the specified limits as %s", async (name, options, error) => {
    expect(await validatePdf(fixture(name), options)).toEqual({ ok: false, error });
  });

  it("extracts physical indexes, explicit page labels, metadata, and normalized text", async () => {
    const start = performance.now();
    const result = await extractPdf(paper, limits);
    if (process.env.SCHOLARSTRATUM_PDF_TIMING)
      console.info(`3-page extraction: ${(performance.now() - start).toFixed(2)} ms`);
    const { pages } = result;
    expect(result).toMatchObject({
      pageCount: 3,
      scanned: false,
      fingerprint: createHash("sha256").update(paper).digest("hex"),
      info: { title: "Synthetic PDF paper", author: "Fixture Author" },
    });
    expect(pages.map(({ index, label }) => [index, label])).toEqual([
      [0, "iv"],
      [1, "10"],
      [2, "11"],
    ]);
    expect(pages[0].text).toContain("page offsets and document boundaries");
    expect(pages[0].text).toContain("plain text.\n\nA second sample");
    expect(pages[1].text).toContain("This note sits in the right column.");
    for (const { text } of pages) {
      expect(text).not.toContain("Synthetic Workshop Proceedings");
      expect(text).not.toContain("Fixture for extraction testing");
    }
  });

  it("detects sparse pages and omits labels for a PDF without PageLabels", async () => {
    const result = await extractPdf(fixture("blank"), limits);
    expect(result.scanned).toBe(true);
    expect(result.pages).toEqual([{ index: 0, text: "" }]);
  });

  it("releases the parser when the caller aborts in flight", async () => {
    const controller = new AbortController();
    const result = extractPdf(paper, { ...limits, signal: controller.signal });
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: "malformed" });
    expect(await validatePdf(paper, limits)).toEqual({ ok: true });
  });
});

describe("section detection", () => {
  it.each(["Abstract", "1 Introduction", "2.3 Method", "CONCLUSIONS", "5. References"])(
    "recognizes %s as its own heading",
    (heading) => expect(detectSectionHeading(heading)).toBe(heading),
  );

  it.each([
    "Our results are promising.",
    "3 examples shown",
    "Results\nWe found a trend.",
    "2025 Results were published.",
  ])("leaves %s unlabeled", (body) => expect(detectSectionHeading(body)).toBeUndefined());
});

describe("page-aware chunking", () => {
  it("keeps section and physical page boundaries traceable across runs", async () => {
    const { pages, fingerprint } = await extractPdf(paper, limits);
    const passages = chunkDocument(pages, { fingerprint });
    expect(passages).toEqual(chunkDocument(pages, { fingerprint }));
    expect(passages.map(({ section }) => section)).toEqual(["Abstract", "1 Introduction", "2.3 Method", "Results"]);
    expect(passages[1]).toMatchObject({ pageStart: 0, pageEnd: 1, pageLabelStart: "iv" });
    expect(passages[2]).toMatchObject({ pageStart: 1, pageEnd: 1, pageLabelStart: "10" });
    const source = pages.map(({ text }) => text).join("\n\n");
    for (const [ordinal, passage] of passages.entries()) {
      expect(passage.ordinal).toBe(ordinal);
      expect(passage.id).toMatch(/^[a-f0-9]{32}$/);
      expect(passage.text).toBe(source.slice(passage.charStart, passage.charEnd));
      expect(passage.text.startsWith(passage.section!)).toBe(true);
      expect(passage.text.includes("bibliography")).toBe(false);
      expect(passage.contentHash).toBe(createHash("sha256").update(passage.text).digest("hex"));
    }
    const withReferences = chunkDocument(pages, { fingerprint, includeReferences: true });
    expect(withReferences.at(-1)).toMatchObject({ section: "References", pageStart: 2 });
  });

  it("overlaps by whole sentences and observes the configured token limit", () => {
    const text = Array.from({ length: 140 }, (_, index) => `Sample ${index} tracks a page.`).join(" ");
    const passages = chunkDocument([{ index: 0, text }], { fingerprint: "fixture" });
    expect(passages.length).toBeGreaterThan(2);
    for (const [index, passage] of passages.entries()) {
      expect(passage.tokenEstimate).toBeLessThanOrEqual(512);
      expect(passage.tokenEstimate).toBe(estimateTokens(passage.text));
      expect(passage.text).toBe(text.slice(passage.charStart, passage.charEnd));
      expect(passage.text).toMatch(/^Sample \d+ tracks a page\./);
      if (index) {
        expect(passage.charStart).toBeLessThan(passages[index - 1].charEnd);
        expect(passage.charEnd).toBeGreaterThan(passages[index - 1].charEnd);
      }
    }
  });

  it("hard-splits long sentences, drops tiny fragments, and deduplicates exact text", () => {
    const text = "a".repeat(180) + "😀".repeat(20) + ".";
    const passages = chunkDocument([{ index: 0, text }], {
      fingerprint: "fixture",
      maxTokens: 30,
      targetTokens: 25,
      minTokens: 0,
    });
    expect(passages.length).toBeGreaterThan(1);
    expect(new Set(passages.map(({ text }) => text)).size).toBe(passages.length);
    for (const passage of passages) {
      expect(passage.text).toBe(text.slice(passage.charStart, passage.charEnd));
      expect(passage.tokenEstimate).toBeLessThanOrEqual(30);
    }
    const repeated = "This standalone paragraph is long enough to keep.";
    const duplicates = chunkDocument(
      [
        { index: 0, text: repeated },
        { index: 1, text: repeated },
        { index: 2, text: "Hi" },
      ],
      { fingerprint: "fixture", maxTokens: estimateTokens(repeated), overlapRatio: 0 },
    );
    expect(duplicates.map(({ text }) => text)).toEqual([repeated]);
  });
});
