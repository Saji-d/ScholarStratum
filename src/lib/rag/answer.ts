import { buildContext, type ContextOptions, type EvidencePassage } from "./context";
import type { GenerationProvider } from "./provider";
import { parseAnswer, type ModelClaim } from "./schema";
import { assessClaim, findNumericConflicts, type ClaimAssessment, type NumericConflict } from "./validate";

type Citation = Pick<EvidencePassage, "documentId" | "page"> & { id: string };

export interface RagAnswer {
  claims: (Omit<ModelClaim, "citations"> & { citations: Citation[] })[];
  removedClaims: { claim: ModelClaim; assessment: ClaimAssessment }[];
  conflicts: NumericConflict[];
  abstain: boolean;
  reason?: "no-evidence" | "invalid-output" | "model-abstained" | "no-supported-claims";
}

export async function answerQuestion(
  question: string,
  passages: readonly EvidencePassage[],
  provider: GenerationProvider,
  options: ContextOptions & { signal?: AbortSignal; maxTokens?: number } = {},
): Promise<RagAnswer> {
  if (provider.isLocal !== true) throw new Error("Private RAG requires a local provider.");
  const { signal, maxTokens = 512 } = options;
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) throw new RangeError("Invalid generation limit.");
  signal?.throwIfAborted();
  const { prompt, evidence } = buildContext(question, passages, options);
  const result: RagAnswer = { claims: [], removedClaims: [], conflicts: [], abstain: true };
  if (!evidence.length) return { ...result, reason: "no-evidence" };
  const raw = await provider.generate(prompt, { signal, maxTokens });
  signal?.throwIfAborted();
  const parsed = parseAnswer(raw);
  if (!parsed) return { ...result, reason: "invalid-output" };

  const allowed = new Map(evidence.map((source) => [source.id, source]));
  const cited = new Set(parsed.claims.flatMap((claim) => claim.citations));
  result.conflicts = findNumericConflicts(evidence.filter(({ id }) => cited.has(id)));
  for (const claim of parsed.claims) {
    const assessment = assessClaim(claim, allowed);
    if (assessment.status !== "supported" || parsed.abstain) {
      result.removedClaims.push({
        claim,
        assessment: assessment.status === "supported" ? { ...assessment, reason: "Model abstained" } : assessment,
      });
      continue;
    }
    const citations = [...new Set(claim.citations)].map((id) => {
      const { documentId, page } = allowed.get(id)!;
      return { id, documentId, page };
    });
    result.claims.push({ ...claim, citations });
  }
  if (parsed.abstain) return { ...result, reason: "model-abstained" };
  if (!result.claims.length) return { ...result, reason: "no-supported-claims" };
  return { ...result, abstain: false };
}
