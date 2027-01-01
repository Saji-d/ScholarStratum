import "server-only";
import { getCurrentUser } from "@/lib/supabase/server";
import type { Paper } from "@/lib/scholarly/types";
import { rowToPaper, type PaperRow } from "./mapping";

/** Session-dependent reads. Never wrap these in "use cache". */

export type ReadingStatus = "to_read" | "reading" | "read";

export interface SavedItem {
  savedId: string;
  status: ReadingStatus;
  bookmarked: boolean;
  savedAt: string;
  paper: Paper;
  collectionIds: string[];
  tags: { id: string; name: string }[];
  notes: { id: string; body: string; createdAt: string }[];
}

export interface LibraryData {
  items: SavedItem[];
  collections: { id: string; name: string; count: number }[];
  tags: { id: string; name: string; count: number }[];
  counts: Record<ReadingStatus | "all" | "bookmarked", number>;
}

export interface LibraryFilter {
  q?: string;
  status?: ReadingStatus;
  collectionId?: string;
  tagId?: string;
  bookmarked?: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- nested select payloads from PostgREST */
export async function getLibrary(filter: LibraryFilter = {}): Promise<LibraryData | null> {
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return null;

  const [{ data: saved, error }, { data: cols }, { data: tags }] = await Promise.all([
    supabase
      .from("saved_papers")
      .select(
        "id,status,bookmarked,saved_at,papers(*),collection_papers(collection_id),paper_tags(tags(id,name)),notes(id,body,created_at)",
      )
      .order("saved_at", { ascending: false })
      .limit(1000),
    supabase.from("collections").select("id,name").order("name"),
    supabase.from("tags").select("id,name").order("name"),
  ]);
  if (error) throw new Error("Could not load library");

  const all: SavedItem[] = (saved ?? []).map((s: any) => ({
    savedId: s.id,
    status: s.status,
    bookmarked: s.bookmarked,
    savedAt: s.saved_at,
    paper: rowToPaper(s.papers as PaperRow),
    collectionIds: (s.collection_papers ?? []).map((c: any) => c.collection_id),
    tags: (s.paper_tags ?? []).map((t: any) => t.tags).filter(Boolean),
    notes: (s.notes ?? [])
      .map((n: any) => ({ id: n.id, body: n.body, createdAt: n.created_at }))
      .sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)),
  }));

  const q = filter.q?.trim().toLowerCase();
  const items = all.filter(
    (i) =>
      (!filter.status || i.status === filter.status) &&
      (!filter.collectionId || i.collectionIds.includes(filter.collectionId)) &&
      (!filter.tagId || i.tags.some((t) => t.id === filter.tagId)) &&
      (!filter.bookmarked || i.bookmarked) &&
      (!q ||
        [
          i.paper.title,
          i.paper.abstract,
          i.paper.venue,
          i.paper.doi,
          ...i.paper.authors.map((a) => a.name),
          ...i.notes.map((n) => n.body),
          ...i.tags.map((t) => t.name),
        ]
          .filter(Boolean)
          .some((f) => f!.toLowerCase().includes(q))),
  );

  return {
    items,
    collections: (cols ?? []).map((c: any) => ({
      id: c.id,
      name: c.name,
      count: all.filter((i) => i.collectionIds.includes(c.id)).length,
    })),
    tags: (tags ?? []).map((t: any) => ({
      id: t.id,
      name: t.name,
      count: all.filter((i) => i.tags.some((x) => x.id === t.id)).length,
    })),
    counts: {
      all: all.length,
      to_read: all.filter((i) => i.status === "to_read").length,
      reading: all.filter((i) => i.status === "reading").length,
      read: all.filter((i) => i.status === "read").length,
      bookmarked: all.filter((i) => i.bookmarked).length,
    },
  };
}

/** Map of paper key → saved id, so discovery can show which results are already saved. */
export async function getSavedKeyMap(): Promise<Record<string, string> | null> {
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return null;
  const { data } = await supabase.from("saved_papers").select("id,papers(key)").limit(1000);
  return Object.fromEntries((data ?? []).map((s: any) => [s.papers?.key, s.id]).filter(([k]) => k));
}
/* eslint-enable @typescript-eslint/no-explicit-any */
