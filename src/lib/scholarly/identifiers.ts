/** Identifier detection and normalisation (DOI, arXiv). Pure functions, fully unit-tested. */

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>]+)\b/i;
const ARXIV_NEW_RE = /^(?:arxiv:)?(\d{4}\.\d{4,5})(v\d+)?$/i;
const ARXIV_OLD_RE = /^(?:arxiv:)?([a-z-]+(?:\.[a-z]{2})?\/\d{7})(v\d+)?$/i;

export function normalizeDoi(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "");
  const m = cleaned.match(DOI_RE);
  if (!m) return undefined;
  return m[1].replace(/[.,;)\]]+$/, "").toLowerCase();
}

export function normalizeArxivId(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  const s = input
    .trim()
    .replace(/^https?:\/\/(export\.)?arxiv\.org\/(abs|pdf)\//i, "")
    .replace(/\.pdf$/i, "");
  const m = s.match(ARXIV_NEW_RE) ?? s.match(ARXIV_OLD_RE);
  return m ? m[1].toLowerCase() : undefined;
}

export type DetectedIdentifier = { kind: "doi"; value: string } | { kind: "arxiv"; value: string } | null;

/** If the whole query is an identifier, return it; free text returns null. */
export function detectIdentifier(query: string): DetectedIdentifier {
  const q = query.trim();
  if (!q || /\s/.test(q.replace(/^doi:\s*/i, ""))) return null;
  const arxiv = normalizeArxivId(q);
  if (arxiv) return { kind: "arxiv", value: arxiv };
  const doi = normalizeDoi(q);
  if (
    doi &&
    q
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
      .replace(/^doi:\s*/i, "")
      .toLowerCase()
      .startsWith(doi)
  )
    return { kind: "doi", value: doi };
  return null;
}

/** Title fingerprint for cross-source duplicate detection. */
export function titleFingerprint(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
