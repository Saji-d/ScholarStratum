/**
 * Single source of truth for what is live vs planned.
 * The landing page renders this; update it only when a capability is verified in production.
 */
export type LayerStatus = "live" | "building" | "planned";

export interface Layer {
  id: string;
  name: string;
  summary: string;
  status: LayerStatus;
}

export const LAYERS: Layer[] = [
  {
    id: "discovery",
    name: "Discovery",
    summary: "Search open scholarly metadata across OpenAlex and arXiv, with filters and identifiers.",
    status: "building",
  },
  {
    id: "library",
    name: "Library",
    summary: "Collections, notes, tags and reading status in a private workspace.",
    status: "planned",
  },
  {
    id: "documents",
    name: "Documents",
    summary: "Open-access and uploaded PDFs parsed into section- and page-aware passages.",
    status: "planned",
  },
  {
    id: "retrieval",
    name: "Retrieval",
    summary: "Hybrid keyword + vector search with reranking, benchmarked in the open.",
    status: "planned",
  },
  {
    id: "synthesis",
    name: "Synthesis",
    summary: "Answers, comparisons and review outlines where every claim cites a passage.",
    status: "planned",
  },
  {
    id: "graph",
    name: "Graph",
    summary: "Citation and concept relationships that take part in retrieval, not just decoration.",
    status: "planned",
  },
];
