import { describe, expect, it } from "vitest";
import { detectIdentifier, normalizeArxivId, normalizeDoi, titleFingerprint } from "./identifiers";
import { fuseRankedLists } from "./merge";
import { buildOpenAlexUrl, mapOpenAlexWork, reconstructAbstract } from "./openalex";
import { buildArxivQuery, parseArxivFeed } from "./arxiv";
import type { Paper } from "./types";

const paper = (over: Partial<Paper>): Paper => ({
  key: "x",
  title: "A sufficiently long paper title for matching",
  authors: [],
  openAccess: { isOpen: false },
  topics: [],
  sources: ["openalex"],
  fullTextAvailable: false,
  ...over,
});

describe("identifiers", () => {
  it("normalises DOIs from URLs and prefixes", () => {
    expect(normalizeDoi("https://doi.org/10.1145/3397271.3401075")).toBe("10.1145/3397271.3401075");
    expect(normalizeDoi("doi: 10.48550/ARXIV.2005.11401.")).toBe("10.48550/arxiv.2005.11401");
    expect(normalizeDoi("not a doi")).toBeUndefined();
  });
  it("normalises arXiv ids, new and old style, dropping versions", () => {
    expect(normalizeArxivId("https://arxiv.org/abs/2005.11401v4")).toBe("2005.11401");
    expect(normalizeArxivId("arXiv:hep-th/9901001")).toBe("hep-th/9901001");
    expect(normalizeArxivId("retrieval")).toBeUndefined();
  });
  it("detects identifier-only queries but not free text", () => {
    expect(detectIdentifier("10.1038/nature14539")).toEqual({ kind: "doi", value: "10.1038/nature14539" });
    expect(detectIdentifier("2005.11401")).toEqual({ kind: "arxiv", value: "2005.11401" });
    expect(detectIdentifier("deep learning 10.1038/nature14539")).toBeNull();
  });
  it("fingerprints titles ignoring case, accents and markup", () => {
    expect(titleFingerprint("Réseaux <i>Neuronaux</i>: A Study!")).toBe("reseaux neuronaux a study");
  });
});

describe("OpenAlex mapping", () => {
  it("reconstructs inverted-index abstracts in order", () => {
    expect(reconstructAbstract({ retrieval: [1], Dense: [0], works: [2] })).toBe("Dense retrieval works");
    expect(reconstructAbstract(null)).toBeUndefined();
  });
  it("maps a work and keeps citation provenance", () => {
    const p = mapOpenAlexWork({
      id: "https://openalex.org/W1",
      doi: "https://doi.org/10.1234/ABC",
      title: "Title",
      publication_year: 2020,
      cited_by_count: 42,
      authorships: [{ author: { display_name: "Ada" } }],
      open_access: { is_oa: true },
      best_oa_location: { pdf_url: "https://x/p.pdf" },
    })!;
    expect(p.key).toBe("doi:10.1234/abc");
    expect(p.citations).toEqual({ count: 42, source: "openalex" });
    expect(p.fullTextAvailable).toBe(true);
  });
  it("never leaks a missing key into the URL and encodes filters", () => {
    const url = buildOpenAlexUrl({ q: "rag", fromYear: 2020, openAccessOnly: true });
    expect(url).not.toContain("api_key");
    expect(decodeURIComponent(url)).toContain("from_publication_date:2020-01-01,is_oa:true");
  });
});

describe("arXiv parsing", () => {
  it("builds an AND query of sanitised terms", () => {
    expect(buildArxivQuery('graph "RAG" (survey)')).toBe("all:graph AND all:RAG AND all:survey");
  });
  it("parses an Atom feed", () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">
      <opensearch:totalResults>1</opensearch:totalResults>
      <entry><id>http://arxiv.org/abs/2005.11401v4</id><published>2020-05-22T00:00:00Z</published>
      <title>Retrieval-Augmented Generation
        for NLP</title><summary> Abstract text. </summary>
      <author><name>Patrick Lewis</name></author><link title="pdf" href="http://arxiv.org/pdf/2005.11401v4"/>
      <category term="cs.CL"/></entry></feed>`;
    const { papers, total } = parseArxivFeed(xml);
    expect(total).toBe(1);
    expect(papers[0]).toMatchObject({
      arxivId: "2005.11401",
      title: "Retrieval-Augmented Generation for NLP",
      year: 2020,
      abstract: "Abstract text.",
      topics: ["cs.CL"],
    });
    expect(papers[0].openAccess.pdfUrl).toMatch(/^https:/);
  });
});

describe("reciprocal rank fusion", () => {
  it("merges duplicates across sources and boosts agreement", () => {
    const shared = paper({ key: "doi:10.1/a", doi: "10.1/a", title: "Shared work appearing in both sources" });
    const arxivCopy = paper({
      key: "arxiv:1",
      arxivId: "2001.00001",
      doi: "10.1/a",
      title: "Shared work appearing in both sources",
      sources: ["arxiv"],
      openAccess: { isOpen: true, pdfUrl: "https://arxiv.org/pdf/2001.00001" },
    });
    const onlyA = paper({ key: "doi:10.1/b", doi: "10.1/b", title: "Only in OpenAlex but ranked first" });
    const fused = fuseRankedLists([[onlyA, shared], [arxivCopy]]);
    expect(fused).toHaveLength(2);
    expect(fused[0].doi).toBe("10.1/a");
    expect(fused[0].sources).toEqual(["openalex", "arxiv"]);
    expect(fused[0].openAccess.pdfUrl).toContain("arxiv");
  });
});
