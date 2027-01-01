import { z } from "zod";
import type { Paper } from "@/lib/scholarly/types";

/** Validates a client-supplied Paper before it reaches upsert_paper. Bounded sizes, https-only URLs. */
const httpsUrl = z
  .string()
  .url()
  .max(2000)
  .refine((u) => u.startsWith("https://"), "https only")
  .optional();

export const paperInputSchema = z.object({
  key: z
    .string()
    .max(300)
    .regex(/^(doi|arxiv|openalex):.+$/),
  title: z.string().trim().min(1).max(1000),
  authors: z.array(z.object({ name: z.string().max(300), orcid: z.string().max(100).optional() })).max(100),
  year: z.number().int().min(1600).max(2100).optional(),
  venue: z.string().max(500).optional(),
  doi: z
    .string()
    .regex(/^10\.\d{4,9}\/\S+$/)
    .max(300)
    .optional(),
  arxivId: z.string().max(40).optional(),
  openalexId: z
    .string()
    .regex(/^W\d+$/)
    .optional(),
  abstract: z.string().max(20000).optional(),
  openAccess: z.object({
    isOpen: z.boolean(),
    landingUrl: httpsUrl.or(z.string().url().max(2000).optional()),
    pdfUrl: httpsUrl,
    license: z.string().max(100).optional(),
  }),
  topics: z.array(z.string().max(200)).max(10),
  sources: z.array(z.enum(["openalex", "arxiv"])).max(5),
});

export type PaperInput = z.infer<typeof paperInputSchema>;

/** Row payload for public.upsert_paper(jsonb). */
export function paperToRow(p: PaperInput) {
  return {
    key: p.key,
    doi: p.doi ?? null,
    arxiv_id: p.arxivId ?? null,
    openalex_id: p.openalexId ?? null,
    title: p.title,
    authors: p.authors,
    year: p.year ?? null,
    venue: p.venue ?? null,
    abstract: p.abstract ?? null,
    open_access: { isOpen: p.openAccess.isOpen, landingUrl: p.openAccess.landingUrl, license: p.openAccess.license },
    topics: p.topics,
    sources: p.sources,
    pdf_url: p.openAccess.pdfUrl ?? null,
  };
}

export interface PaperRow {
  id: string;
  key: string;
  doi: string | null;
  arxiv_id: string | null;
  openalex_id: string | null;
  title: string;
  authors: { name: string; orcid?: string }[];
  year: number | null;
  venue: string | null;
  abstract: string | null;
  open_access: { isOpen?: boolean; landingUrl?: string; license?: string };
  topics: string[];
  sources: string[];
  pdf_url: string | null;
}

/** Database row back to the shared Paper shape used by the UI and exporters. */
export function rowToPaper(r: PaperRow): Paper {
  return {
    key: r.key,
    title: r.title,
    authors: r.authors ?? [],
    year: r.year ?? undefined,
    venue: r.venue ?? undefined,
    doi: r.doi ?? undefined,
    arxivId: r.arxiv_id ?? undefined,
    openalexId: r.openalex_id ?? undefined,
    abstract: r.abstract ?? undefined,
    openAccess: {
      isOpen: Boolean(r.open_access?.isOpen),
      landingUrl: r.open_access?.landingUrl,
      pdfUrl: r.pdf_url ?? undefined,
      license: r.open_access?.license,
    },
    topics: r.topics ?? [],
    sources: (r.sources ?? []).filter((s): s is Paper["sources"][number] => s === "openalex" || s === "arxiv"),
    fullTextAvailable: Boolean(r.pdf_url),
  };
}
