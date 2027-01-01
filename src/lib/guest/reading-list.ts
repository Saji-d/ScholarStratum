import { z } from "zod";
import type { Paper } from "@/lib/scholarly/types";

export const GUEST_READING_LIST_KEY = "ss-guest-reading-list";
export const GUEST_READING_LIST_LIMIT = 200;

export interface GuestItem {
  key: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  doi?: string;
  arxivId?: string;
  openalexId?: string;
  landingUrl?: string;
  pdfUrl?: string;
  savedAt: string;
}

const guestItemSchema = z.object({
  key: z.string().min(1),
  title: z.string(),
  authors: z.array(z.string()).max(10),
  year: z.number().int().optional(),
  venue: z.string().optional(),
  doi: z.string().optional(),
  arxivId: z.string().optional(),
  openalexId: z.string().optional(),
  landingUrl: z.string().optional(),
  pdfUrl: z.string().optional(),
  savedAt: z.string(),
});

const storedListSchema = z.object({
  v: z.literal(1),
  items: z.array(guestItemSchema).max(GUEST_READING_LIST_LIMIT),
});

const EMPTY_ITEMS: GuestItem[] = [];

export function toGuestItem(paper: Paper): GuestItem {
  return {
    key: paper.key,
    title: paper.title,
    authors: paper.authors.slice(0, 10).map(({ name }) => name),
    ...(paper.year === undefined ? {} : { year: paper.year }),
    ...(paper.venue === undefined ? {} : { venue: paper.venue }),
    ...(paper.doi === undefined ? {} : { doi: paper.doi }),
    ...(paper.arxivId === undefined ? {} : { arxivId: paper.arxivId }),
    ...(paper.openalexId === undefined ? {} : { openalexId: paper.openalexId }),
    ...(paper.openAccess.landingUrl === undefined ? {} : { landingUrl: paper.openAccess.landingUrl }),
    ...(paper.openAccess.pdfUrl === undefined ? {} : { pdfUrl: paper.openAccess.pdfUrl }),
    savedAt: new Date().toISOString(),
  };
}

export type AddGuestResult = { ok: true; item: GuestItem } | { ok: false; reason: "duplicate" | "limit" };

export interface GuestStore {
  list(): GuestItem[];
  has(key: string): boolean;
  add(paper: Paper): AddGuestResult;
  remove(key: string): void;
  clear(): void;
  subscribe(callback: () => void): () => void;
}

function aliases(item: Pick<GuestItem, "key" | "doi" | "arxivId">): Set<string> {
  return new Set(
    [
      item.key,
      item.doi && `doi:${item.doi.toLowerCase()}`,
      item.arxivId && `arxiv:${item.arxivId.toLowerCase()}`,
    ].filter((value): value is string => Boolean(value)),
  );
}

export function createGuestStore(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): GuestStore {
  let items = readItems();
  const listeners = new Set<() => void>();

  function readItems(): GuestItem[] {
    try {
      const raw = storage.getItem(GUEST_READING_LIST_KEY);
      if (raw === null) return EMPTY_ITEMS;
      const parsed: unknown = JSON.parse(raw);
      const result = storedListSchema.safeParse(parsed);
      return result.success ? result.data.items : EMPTY_ITEMS;
    } catch {
      return EMPTY_ITEMS;
    }
  }

  function notify(): void {
    for (const callback of listeners) callback();
  }

  function persist(next: GuestItem[]): void {
    items = next;
    try {
      storage.setItem(GUEST_READING_LIST_KEY, JSON.stringify({ v: 1, items }));
    } catch {
      // Keep the in-memory state usable when storage is unavailable or full.
    }
    notify();
  }

  return {
    list: () => items,
    has: (key) => items.some((item) => item.key === key),
    add(paper) {
      const item = toGuestItem(paper);
      const itemAliases = aliases(item);
      if (items.some((saved) => [...aliases(saved)].some((alias) => itemAliases.has(alias)))) {
        return { ok: false, reason: "duplicate" };
      }
      if (items.length >= GUEST_READING_LIST_LIMIT) return { ok: false, reason: "limit" };
      persist([...items, item]);
      return { ok: true, item };
    },
    remove(key) {
      const next = items.filter((item) => item.key !== key);
      if (next.length !== items.length) persist(next);
    },
    clear() {
      if (items.length === 0) return;
      items = EMPTY_ITEMS;
      try {
        storage.removeItem(GUEST_READING_LIST_KEY);
      } catch {
        // Keep clear usable if storage is unavailable.
      }
      notify();
    },
    subscribe(callback) {
      listeners.add(callback);
      const onStorage = (event: StorageEvent) => {
        if (event.key !== GUEST_READING_LIST_KEY && event.key !== null) return;
        items = readItems();
        notify();
      };
      if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(callback);
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
  };
}
