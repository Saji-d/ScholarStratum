import "server-only";

import { createHash } from "node:crypto";
import type { TextItem } from "unpdf/pdfjs";

import { detectSectionHeading } from "./sections";
import { readPdf, type PdfLimits } from "./validate";

export interface DocumentPage {
  index: number;
  label?: string;
  text: string;
}

interface Line {
  text: string;
  y: number;
  height: number;
}

function clean(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Cf}]/gu, (character) => (/\s/u.test(character) ? " " : ""))
    .replace(/\s+/gu, " ")
    .trim()
    .normalize("NFC");
}

function toLines(items: TextItem[]): Line[] {
  const lines: Line[] = [];
  let line: Line | undefined;
  const finish = () => {
    if (line) {
      const text = clean(line.text);
      if (text) lines.push({ ...line, text });
    }
    line = undefined;
  };

  for (const item of items) {
    const y = item.transform[5];
    const height = item.height || Math.hypot(item.transform[2], item.transform[3]) || 1;
    if (item.str) {
      if (line && Math.abs(line.y - y) > Math.max(2, Math.min(line.height, height) * 0.45)) finish();
      line ??= { text: "", y, height };
      line.text += item.str;
    }
    if (item.hasEOL) finish();
  }
  finish();
  return lines;
}

function edgeLine(page: { lines: Line[]; view: number[] }, edge: "top" | "bottom") {
  const { lines, view } = page;
  const margin = (view[3] - view[1]) * 0.15;
  const line = edge === "top" ? lines[0] : lines.at(-1);
  if (!line) return;
  if (edge === "top" ? line.y >= view[3] - margin : line.y <= view[1] + margin) return line.text;
}

function repeatedEdge(pages: { lines: Line[]; view: number[] }[], edge: "top" | "bottom") {
  const counts = new Map<string, number>();
  for (const page of pages) {
    const text = edgeLine(page, edge);
    if (text) counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= 2 && count > pages.length / 2).map(([text]) => text));
}

function normalizeLines(lines: Line[]): string {
  const paragraphs: string[] = [];
  let previous: Line | undefined;
  let paragraph = "";
  for (const line of lines) {
    const heading = detectSectionHeading(line.text);
    const gap = previous && (previous.y - line.y > previous.height * 1.65 || previous.y < line.y - 3);
    if ((heading || gap) && paragraph) {
      paragraphs.push(paragraph);
      paragraph = "";
    }
    if (heading) {
      paragraphs.push(heading);
    } else if (/\p{L}[-‐]$/u.test(paragraph) && /^\p{Ll}/u.test(line.text)) {
      paragraph = paragraph.slice(0, -1) + line.text;
    } else {
      paragraph += (paragraph ? " " : "") + line.text;
    }
    previous = line;
  }
  if (paragraph) paragraphs.push(paragraph);
  return paragraphs.join("\n\n").normalize("NFC");
}

export async function extractPdf(bytes: Uint8Array, limits: PdfLimits) {
  // PDF.js owns its own byte copy. Hash the caller's bytes before yielding.
  const fingerprint = bytes.length <= limits.maxBytes ? createHash("sha256").update(bytes).digest("hex") : "";
  return readPdf(bytes, limits, async (doc, info, checkDeadline) => {
    const labels = await doc.getPageLabels();
    const rawPages = [];
    for (let index = 0; index < doc.numPages; index++) {
      checkDeadline();
      const page = await doc.getPage(index + 1);
      const { items } = await page.getTextContent();
      rawPages.push({
        lines: toLines(items.filter((item): item is TextItem => "str" in item)),
        view: page.view,
      });
      page.cleanup();
    }
    const headers = repeatedEdge(rawPages, "top");
    const footers = repeatedEdge(rawPages, "bottom");
    const pages: DocumentPage[] = rawPages.map((page, index) => {
      const header = edgeLine(page, "top");
      const footer = edgeLine(page, "bottom");
      const lines = page.lines.slice(
        header && headers.has(header) ? 1 : 0,
        footer && footers.has(footer) ? -1 : undefined,
      );
      const label = labels?.[index];
      return { index, ...(label === undefined ? {} : { label }), text: normalizeLines(lines) };
    });
    const title = typeof info.Title === "string" ? clean(info.Title) : "";
    const author = typeof info.Author === "string" ? clean(info.Author) : "";
    return {
      pageCount: doc.numPages,
      pages,
      info: { ...(title && { title }), ...(author && { author }) },
      fingerprint,
      scanned: pages.filter(({ text }) => [...text.replace(/\s/gu, "")].length < 20).length > pages.length / 2,
    };
  });
}
