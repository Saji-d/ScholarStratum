import { z } from "zod";

const claimSchema = z.strictObject({
  text: z.string().trim().min(1).max(1000),
  citations: z.array(z.string().trim().min(1).max(40)).max(12),
  type: z.enum(["supported", "inference"]),
});

const answerSchema = z.strictObject({
  claims: z.array(claimSchema).max(24),
  abstain: z.boolean(),
  reason: z.string().trim().min(1).max(500).optional(),
});

export type ModelClaim = z.infer<typeof claimSchema>;

export function parseAnswer(raw: string): z.infer<typeof answerSchema> | null {
  if (raw.length > 32_768) return null;
  const trimmed = raw.trim();
  const candidate = trimmed.match(/^```(?:json)?\s*\n([\s\S]*?)\n?```$/i)?.[1] ?? trimmed;
  // Remove trailing commas outside strings. Never repair meanings or salvage a partial object.
  const repaired = candidate.replace(/"(?:[^"\\]|\\[\s\S])*"|,(?=\s*[}\]])/g, (match) => (match === "," ? "" : match));
  try {
    const result = answerSchema.safeParse(JSON.parse(repaired));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
