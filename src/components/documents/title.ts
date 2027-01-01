import type { DocumentSummary } from "@/lib/ingest/queries";

export function documentTitle(document: Pick<DocumentSummary, "title" | "filename">) {
  return document.title.trim() || document.filename.trim() || "Untitled PDF";
}
