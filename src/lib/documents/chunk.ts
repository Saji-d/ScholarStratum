import "server-only";

import { createHash } from "node:crypto";

import type { DocumentPage } from "./extract";
import { detectSectionHeading, isReferencesHeading } from "./sections";

export interface ChunkOptions {
  fingerprint: string;
  targetTokens?: number;
  maxTokens?: number;
  overlapRatio?: number;
  minTokens?: number;
  includeReferences?: boolean;
}

export interface Passage {
  id: string;
  ordinal: number;
  text: string;
  pageStart: number;
  pageEnd: number;
  pageLabelStart?: string;
  section?: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
  contentHash: string;
}

interface Span {
  start: number;
  end: number;
}

interface Unit extends Span {
  tokens: number;
  paragraphEnd: boolean;
}

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

export function estimateTokens(text: string): number {
  let count = 2; // Embedding model's special tokens.
  for (const match of text.matchAll(/[A-Za-z]+|[0-9]+|[^\s]/gu)) {
    const part = match[0];
    count += /^[A-Za-z0-9]+$/u.test(part) ? Math.ceil(part.length / 3) : Buffer.byteLength(part);
  }
  return count;
}

function splitSentence(text: string, start: number, budget: number): Unit[] {
  const units: Unit[] = [];
  let first = -1;
  let end = 0;
  let tokens = 0;
  const flush = () => {
    if (first >= 0) {
      units.push({ start: start + first, end: start + end, tokens, paragraphEnd: false });
    }
    first = -1;
    tokens = 0;
  };
  for (const match of text.matchAll(/[A-Za-z]+|[0-9]+|[^\s]/gu)) {
    let part = match[0];
    let index = match.index;
    let cost = estimateTokens(part) - 2;
    if (tokens + cost > budget) flush();
    while (cost > budget) {
      // Only ASCII alphanumeric runs can exceed the minimum budget per token.
      const length = budget * 3;
      units.push({ start: start + index, end: start + index + length, tokens: budget, paragraphEnd: false });
      part = part.slice(length);
      index += length;
      cost = Math.ceil(part.length / 3);
    }
    if (first < 0) first = index;
    end = index + part.length;
    tokens += cost;
  }
  flush();
  return units;
}

function paragraphUnits(text: string, start: number, budget: number): Unit[] {
  const units: Unit[] = [];
  for (const { segment, index } of sentences.segment(text)) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const offset = start + index + segment.length - segment.trimStart().length;
    const tokens = estimateTokens(trimmed) - 2;
    if (tokens > budget) {
      for (const unit of splitSentence(trimmed, offset, budget)) units.push(unit);
    } else {
      units.push({ start: offset, end: offset + trimmed.length, tokens, paragraphEnd: false });
    }
  }
  const last = units.at(-1);
  if (last) last.paragraphEnd = true;
  return units;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function chunkDocument(pages: readonly DocumentPage[], opts: ChunkOptions): Passage[] {
  const {
    fingerprint,
    maxTokens = 512,
    targetTokens = Math.min(350, maxTokens),
    overlapRatio = 0.15,
    minTokens = Math.min(8, targetTokens),
    includeReferences = false,
  } = opts;
  if (
    !Number.isInteger(maxTokens) ||
    maxTokens < 6 ||
    maxTokens > 512 ||
    !Number.isInteger(targetTokens) ||
    targetTokens < 6 ||
    targetTokens > maxTokens ||
    !Number.isInteger(minTokens) ||
    minTokens < 0 ||
    minTokens > targetTokens ||
    !(overlapRatio >= 0 && overlapRatio < 1)
  )
    throw new RangeError("Invalid chunk sizing options");

  const source = pages.map((page) => page.text).join("\n\n");
  const positions = pages.map((page) => ({
    page,
    start: 0,
  }));
  let offset = 0;
  const groups: { section?: string; units: Unit[] }[] = [{ units: [] }];
  let group = groups[0];
  for (const position of positions) {
    position.start = offset;
    const { text } = position.page;
    for (const paragraph of text.matchAll(/\S[\s\S]*?(?=\n\n|$)/gu)) {
      const section = detectSectionHeading(paragraph[0]);
      if (section) {
        group = { section, units: [] };
        groups.push(group);
      }
      if (group.section && !includeReferences && isReferencesHeading(group.section)) continue;
      for (const unit of paragraphUnits(paragraph[0], offset + paragraph.index, maxTokens - 2)) group.units.push(unit);
    }
    offset += text.length + 2;
  }

  let pageCursor = 0;
  const pageAt = (position: number) => {
    while (pageCursor + 1 < positions.length && positions[pageCursor + 1].start <= position) pageCursor++;
    return positions[pageCursor].page;
  };

  const passages: Passage[] = [];
  const seen = new Set<string>();
  for (const { section, units } of groups) {
    let covered = 0;
    for (let start = 0; start < units.length;) {
      let end = start;
      let tokens = 2;
      let paragraphEnd = 0;
      while (end < units.length && tokens + units[end].tokens <= maxTokens) {
        if (end > covered && tokens >= targetTokens) break;
        tokens += units[end].tokens;
        end++;
        if (end > covered && units[end - 1].paragraphEnd && tokens >= targetTokens * 0.7) paragraphEnd = end;
      }
      if (end < units.length && paragraphEnd) end = paragraphEnd;

      const charStart = units[start].start;
      const charEnd = units[end - 1].end;
      const text = source.slice(charStart, charEnd);
      const tokenEstimate = estimateTokens(text);
      if (tokenEstimate >= minTokens && /[\p{L}\p{N}]/u.test(text)) {
        const contentHash = sha256(text);
        if (!seen.has(contentHash)) {
          seen.add(contentHash);
          const ordinal = passages.length;
          const first = pageAt(charStart);
          // Resolve the end without advancing the start cursor, since overlap can span pages.
          let last = pageCursor;
          while (last + 1 < positions.length && positions[last + 1].start < charEnd) last++;
          passages.push({
            id: sha256(`${fingerprint}:${ordinal}:${contentHash}`).slice(0, 32),
            ordinal,
            text,
            pageStart: first.index,
            pageEnd: positions[last].page.index,
            ...(first.label === undefined ? {} : { pageLabelStart: first.label }),
            ...(section && { section }),
            charStart,
            charEnd,
            tokenEstimate,
            contentHash,
          });
        }
      }
      if (end === units.length) break;
      covered = end;
      let next = end;
      let overlap = 0;
      const budget = Math.min(Math.round((tokenEstimate - 2) * overlapRatio), maxTokens - 2 - units[end].tokens);
      while (next > start + 1 && overlap + units[next - 1].tokens <= budget) {
        next--;
        overlap += units[next].tokens;
      }
      start = next;
    }
  }
  return passages;
}
