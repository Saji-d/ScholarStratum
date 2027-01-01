/** Normalised paper metadata shared by every scholarly source. */
export type SourceId = "openalex" | "arxiv";

export interface Author {
  name: string;
  orcid?: string;
}

export interface Paper {
  /** Stable key: `doi:<doi>` when known, otherwise `<source>:<id>`. */
  key: string;
  title: string;
  authors: Author[];
  year?: number;
  venue?: string;
  doi?: string;
  arxivId?: string;
  openalexId?: string;
  abstract?: string;
  /** Citation count and who reported it (counts differ across sources). */
  citations?: { count: number; source: SourceId };
  openAccess: { isOpen: boolean; landingUrl?: string; pdfUrl?: string; license?: string };
  topics: string[];
  /** Every source that returned this paper, for attribution and provenance. */
  sources: SourceId[];
  /** Full text is never assumed: metadata only unless a permitted PDF exists. */
  fullTextAvailable: boolean;
}

export interface SearchQuery {
  q: string;
  fromYear?: number;
  toYear?: number;
  openAccessOnly?: boolean;
  limit?: number;
}

export interface SourceResult {
  source: SourceId;
  papers: Paper[];
  total?: number;
  error?: string;
  ms: number;
}

export interface SearchResponse {
  query: SearchQuery;
  papers: Paper[];
  perSource: (Omit<SourceResult, "papers"> & { returned: number })[];
}
