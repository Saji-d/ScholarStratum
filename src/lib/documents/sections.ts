const commonHeading =
  /^(?:abstract|introduction|related work|methods?|experiments|results|discussion|conclusions?|references)$/iu;
const numberedHeading = /^\d+(?:\.\d+)*\.?\s+\p{Lu}[\p{L}\p{M}\p{N} &'’():/,-]*(?<![,:-])$/u;

export function detectSectionHeading(line: string): string | undefined {
  const text = line.trim();
  if (text.includes("\n") || text.length > 100 || text.split(/\s+/u).length > 12) return undefined;
  return commonHeading.test(text) || numberedHeading.test(text) ? text : undefined;
}

export function isReferencesHeading(heading: string): boolean {
  return /^references$/iu.test(heading.replace(/^\d+(?:\.\d+)*\.?\s+/u, ""));
}
