import { titleFingerprint } from "./identifiers";
import type { Paper } from "./types";

/** Keys under which two records are considered the same work. */
function identityKeys(p: Paper): string[] {
  const keys: string[] = [];
  if (p.doi) keys.push(`doi:${p.doi}`);
  if (p.arxivId) keys.push(`arxiv:${p.arxivId}`);
  const fp = titleFingerprint(p.title);
  if (fp.length > 20) keys.push(`title:${fp}:${p.year ?? ""}`);
  return keys;
}

/** Merge two records of the same work, keeping the richest field from either. */
export function mergePapers(a: Paper, b: Paper): Paper {
  return {
    ...a,
    key: a.doi || b.doi ? `doi:${a.doi ?? b.doi}` : a.key,
    doi: a.doi ?? b.doi,
    arxivId: a.arxivId ?? b.arxivId,
    openalexId: a.openalexId ?? b.openalexId,
    abstract: (a.abstract?.length ?? 0) >= (b.abstract?.length ?? 0) ? a.abstract : b.abstract,
    authors: a.authors.length >= b.authors.length ? a.authors : b.authors,
    year: a.year ?? b.year,
    venue: a.venue && a.venue !== "arXiv" ? a.venue : (b.venue ?? a.venue),
    citations: a.citations ?? b.citations,
    openAccess: {
      isOpen: a.openAccess.isOpen || b.openAccess.isOpen,
      landingUrl: a.openAccess.landingUrl ?? b.openAccess.landingUrl,
      pdfUrl: a.openAccess.pdfUrl ?? b.openAccess.pdfUrl,
      license: a.openAccess.license ?? b.openAccess.license,
    },
    topics: [...new Set([...a.topics, ...b.topics])].slice(0, 4),
    sources: [...new Set([...a.sources, ...b.sources])],
    fullTextAvailable: a.fullTextAvailable || b.fullTextAvailable,
  };
}

/**
 * Reciprocal Rank Fusion over per-source ranked lists, with duplicate merging.
 * score(d) = Σ 1 / (k + rank_s(d)). k=60 is the standard constant (Cormack et al., 2009).
 */
export function fuseRankedLists(lists: Paper[][], k = 60): Paper[] {
  const byKey = new Map<string, { paper: Paper; score: number }>();
  const alias = new Map<string, string>(); // identity key → canonical key

  for (const list of lists) {
    list.forEach((paper, rank) => {
      const ids = identityKeys(paper);
      const canonical = ids.map((id) => alias.get(id)).find(Boolean);
      const contribution = 1 / (k + rank + 1);
      if (canonical) {
        const entry = byKey.get(canonical)!;
        entry.paper = mergePapers(entry.paper, paper);
        entry.score += contribution;
        for (const id of identityKeys(entry.paper)) alias.set(id, canonical);
      } else {
        const key = ids[0] ?? paper.key;
        byKey.set(key, { paper, score: contribution });
        for (const id of ids) alias.set(id, key);
      }
    });
  }
  return [...byKey.values()].sort((x, y) => y.score - x.score).map((e) => e.paper);
}
