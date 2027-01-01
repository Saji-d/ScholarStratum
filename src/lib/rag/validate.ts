import type { PromptEvidence } from "./context";
import type { ModelClaim } from "./schema";

const stop = new Set(
  "a an the of on in to for at by with from as is are was were be been being this that these those it its".split(" "),
);
const negation = /\b(?:no|not|never|neither|nor|without)\b|n['’]t\b/iu;
const quantities =
  /(?<![\p{L}\p{N}])[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[+−-]?\d+)?(?:\s?[%×]|[\p{L}]+)?(?![\p{L}\p{N}])/giu;
const tokens = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const content = (text: string) => tokens(text).filter((word) => !stop.has(word));
const normalise = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const numbers = (text: string) =>
  [...text.matchAll(quantities)].map(([value]) =>
    value.toLowerCase().replace(/[,\s]/g, "").replace("−", "-").replace(/^\+/, ""),
  );
const quotes = (text: string) =>
  [...text.matchAll(/["“]([^"”]+)["”]|(?<![\p{L}\p{N}])['‘]([^'’]+)['’](?![\p{L}\p{N}])/gu)].map((match) =>
    normalise(match[1] ?? match[2]),
  );

function sentences(text: string) {
  return text.split(/(?<=[.!?;])\s+/u).filter(Boolean);
}

export type Support = "supported" | "weak" | "unsupported";
export interface ClaimAssessment {
  status: Support;
  reason?: string;
}

export function assessClaim(claim: ModelClaim, allowed: ReadonlyMap<string, PromptEvidence>): ClaimAssessment {
  const cited = claim.citations.map((id) => allowed.get(id));
  if (!cited.length || cited.some((source) => !source)) {
    return { status: "unsupported", reason: "Missing or unknown evidence ID" };
  }
  const units = cited.flatMap((source) => (source ? sentences(source.text) : []));
  function assessUnit(unit: string): Support {
    const contentWords = content(unit);
    const terms = new Set(contentWords);
    if (!terms.size) return "unsupported";

    const claimNumbers = numbers(unit);
    const claimQuotes = quotes(unit);
    const claimPolarity = negation.test(unit);
    let best = 0;
    let orderedSupport = false;
    for (const source of units) {
      const value = normalise(source);
      const sourceNumbers = numbers(value);
      if (claimPolarity !== negation.test(source)) continue;
      let numberIndex = 0;
      if (
        !claimNumbers.every((number) => {
          const match = sourceNumbers.indexOf(number, numberIndex);
          numberIndex = match + 1;
          return match !== -1;
        })
      )
        continue;
      if (!claimQuotes.every((quote) => value.includes(quote))) continue;

      // Preserve the order and spelling of factual terms in near-extractive claims.
      const sourceTerms = new Set(content(source));
      const shared = [...terms].filter((word) => sourceTerms.has(word)).length;
      if (normalise(unit).replace(/[.!?;]+$/, "") === value.replace(/[.!?;]+$/, "")) return "supported";
      const coverage = Math.min(shared / terms.size, shared / sourceTerms.size);
      best = Math.max(best, coverage);
      if (coverage >= 0.85) {
        const sourceWords = content(source);
        let index = 0;
        for (const word of sourceWords) {
          if (word === contentWords[index]) index++;
        }
        orderedSupport ||= index === contentWords.length;
      }
    }
    if (orderedSupport && claim.type === "supported") return "supported";
    return best >= 0.5 ? "weak" : "unsupported";
  }
  const outcomes = sentences(claim.text).map(assessUnit);
  if (outcomes.includes("unsupported")) return { status: "unsupported", reason: "No matching cited statement found" };
  if (outcomes.includes("weak")) return { status: "weak", reason: "Limited lexical support" };
  return { status: "supported" };
}

export interface NumericConflict {
  citations: [string, string];
  values: [string, string];
}

/** Only compare matching statement frames with one numeric slot and matching units. */
export function findNumericConflicts(evidence: readonly PromptEvidence[]): NumericConflict[] {
  const frames = new Map<string, Map<string, string>>();
  const conflicts: NumericConflict[] = [];
  const seen = new Set<string>();
  for (const passage of evidence) {
    for (const sentence of sentences(passage.text)) {
      const [value, ...rest] = numbers(sentence);
      if (!value || rest.length) continue;
      const suffix = value.match(/[%×\p{L}]+$/u)?.[0] ?? "";
      const frame = tokens(sentence.replace(quantities, " number ")).join(" ") + `:${suffix}`;
      if (frame.split(" ").length < 3) continue;
      const previous = frames.get(frame) ?? new Map<string, string>();
      for (const [id, other] of previous) {
        if (id === passage.id || other === value) continue;
        const key = JSON.stringify([id, passage.id, other, value]);
        if (seen.has(key)) continue;
        seen.add(key);
        conflicts.push({ citations: [id, passage.id], values: [other, value] });
      }
      previous.set(passage.id, value);
      frames.set(frame, previous);
    }
  }
  return conflicts;
}
