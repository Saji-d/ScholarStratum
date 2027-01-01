import { describe, expect, it } from "vitest";
import type { Paper } from "@/lib/scholarly/types";
import { planGuestImport } from "./import";
import { createGuestStore, GUEST_READING_LIST_KEY, toGuestItem, type GuestItem } from "./reading-list";

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}

const paper = (overrides: Partial<Paper> = {}): Paper => ({
  key: "doi:10.1234/example",
  title: "Example paper",
  authors: Array.from({ length: 12 }, (_, index) => ({ name: `Author ${index + 1}`, orcid: "sensitive" })),
  year: 2024,
  venue: "Journal",
  doi: "10.1234/example",
  abstract: "This must never be stored",
  openAccess: { isOpen: true, landingUrl: "https://example.test/paper", pdfUrl: "https://example.test/paper.pdf" },
  topics: ["private topic metadata"],
  sources: ["openalex"],
  fullTextAvailable: true,
  ...overrides,
});

const item = (overrides: Partial<GuestItem> = {}): GuestItem => ({
  key: "doi:10.1/a",
  title: "A paper",
  authors: ["Ada"],
  doi: "10.1/a",
  savedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("guest reading list", () => {
  it("returns an empty list for corrupt or unknown stored data", () => {
    const storage = new MemoryStorage();
    storage.setItem(GUEST_READING_LIST_KEY, "not json");
    expect(createGuestStore(storage).list()).toEqual([]);
    storage.setItem(GUEST_READING_LIST_KEY, JSON.stringify({ v: 2, items: [item()] }));
    expect(createGuestStore(storage).list()).toEqual([]);
    storage.setItem(GUEST_READING_LIST_KEY, JSON.stringify({ v: 1, items: [{ ...item(), authors: [1] }] }));
    expect(createGuestStore(storage).list()).toEqual([]);
  });

  it("strips papers to allowed metadata and caps authors at ten", () => {
    const guest = toGuestItem(paper());
    expect(guest.authors).toHaveLength(10);
    expect(guest.authors[0]).toBe("Author 1");
    expect(JSON.stringify(guest)).not.toContain("abstract");
    expect(JSON.stringify(guest)).not.toContain("sensitive");
    const storage = new MemoryStorage();
    createGuestStore(storage).add(paper());
    const stored = storage.getItem(GUEST_READING_LIST_KEY)!;
    expect(stored).not.toContain("This must never be stored");
    expect(stored).not.toContain("topics");
  });

  it("rejects additions beyond the 200 item limit", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      GUEST_READING_LIST_KEY,
      JSON.stringify({
        v: 1,
        items: Array.from({ length: 200 }, (_, index) => item({ key: `key:${index}`, doi: undefined })),
      }),
    );
    const store = createGuestStore(storage);
    expect(store.add(paper({ key: "new", doi: undefined }))).toEqual({ ok: false, reason: "limit" });
    expect(store.list()).toHaveLength(200);
  });

  it("deduplicates additions by key and scholarly aliases", () => {
    const store = createGuestStore(new MemoryStorage());
    expect(store.add(paper()).ok).toBe(true);
    expect(store.add(paper()).ok).toBe(false);
    expect(store.add(paper({ key: "openalex:W1", doi: "10.1234/example" }))).toEqual({
      ok: false,
      reason: "duplicate",
    });
    expect(store.list()).toHaveLength(1);
  });

  it("removes and clears items", () => {
    const storage = new MemoryStorage();
    const store = createGuestStore(storage);
    store.add(paper());
    store.remove("doi:10.1234/example");
    expect(store.list()).toEqual([]);
    store.add(paper());
    store.clear();
    expect(store.list()).toEqual([]);
    expect(storage.getItem(GUEST_READING_LIST_KEY)).toBeNull();
  });

  it("plans idempotent imports and deduplicates DOI and arXiv aliases", () => {
    const guest = [
      item({ key: "doi:10.2/shared", doi: "10.2/shared" }),
      item({ key: "openalex:W1", doi: "10.2/shared" }),
      item({ key: "arxiv:2401.00001", doi: undefined, arxivId: "2401.00001" }),
      item({ key: "openalex:W2", doi: undefined, arxivId: "2401.00001" }),
      item({ key: "doi:10.3/saved", doi: "10.3/saved" }),
    ];
    const plan = planGuestImport(guest, new Set(["doi:10.3/saved"]));
    expect(plan.toImport.map(({ key }) => key)).toEqual(["doi:10.2/shared", "arxiv:2401.00001"]);
    expect(plan.alreadySaved.map(({ key }) => key)).toEqual(["openalex:W1", "openalex:W2", "doi:10.3/saved"]);
    expect(planGuestImport(plan.toImport, new Set(plan.toImport.map(({ key }) => key))).toImport).toEqual([]);
  });

  it("notifies subscribers after changes", () => {
    const store = createGuestStore(new MemoryStorage());
    let notifications = 0;
    const unsubscribe = store.subscribe(() => {
      notifications += 1;
    });
    store.add(paper());
    store.remove("doi:10.1234/example");
    store.add(paper());
    store.clear();
    unsubscribe();
    store.add(paper());
    expect(notifications).toBe(4);
  });
});
