"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { useGuestReadingList } from "@/lib/guest/use-guest-reading-list";
import { planGuestImport } from "@/lib/guest/import";
import { guestItemToPaper } from "@/lib/library/guest-to-paper";
import {
  addNote,
  addTag,
  createCollection,
  deleteCollection,
  deleteNote,
  importGuestPapers,
  removeTag,
  renameCollection,
  setBookmarked,
  setInCollection,
  setReadingStatus,
  unsavePaper,
  type ActionResult,
} from "@/lib/library/actions";
import type { LibraryData, LibraryFilter, ReadingStatus, SavedItem } from "@/lib/library/queries";
import { ExportButtons } from "./export-buttons";

const STATUS_LABEL: Record<ReadingStatus, string> = { to_read: "To read", reading: "Reading", read: "Read" };
const ERROR_TEXT = {
  auth: "Your session expired. Sign in again.",
  invalid: "That input is not valid.",
  conflict: "That name is already in use.",
  server: "Something went wrong. Please try again.",
  rate: "You’re making changes very quickly. Wait a minute and try again.",
  unverified: "We couldn’t verify this paper with OpenAlex, arXiv or Crossref, so it wasn’t saved.",
};

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run<T>(fn: () => Promise<ActionResult<T>>, after?: (r: ActionResult<T>) => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(ERROR_TEXT[r.error]);
      after?.(r);
      router.refresh();
    });
  }
  return { run, pending, error, setError };
}

function NavLink({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center justify-between rounded-md px-3 py-1.5 text-sm transition-colors ${
        active ? "bg-paper-sunken text-ink font-medium" : "text-ink-soft hover:bg-paper-sunken hover:text-ink"
      }`}
    >
      <span className="truncate">{label}</span>
      {count !== undefined && <span className="text-ink-faint font-mono text-xs">{count}</span>}
    </Link>
  );
}

function GuestImportBanner({ existingKeys }: { existingKeys: Set<string> }) {
  const guest = useGuestReadingList();
  const { run, pending, error } = useAction();
  const [result, setResult] = useState<string | null>(null);
  const plan = useMemo(() => planGuestImport(guest.items, existingKeys), [guest.items, existingKeys]);
  if (!guest.ready || guest.items.length === 0) return null;
  return (
    <div className="border-ochre/40 bg-ochre/5 mb-6 rounded-xl border px-5 py-4">
      <p className="text-sm">
        This browser has <strong>{guest.items.length}</strong> paper{guest.items.length === 1 ? "" : "s"} saved while
        signed out{plan.alreadySaved.length > 0 ? ` (${plan.alreadySaved.length} already in your library)` : ""}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || plan.toImport.length === 0}
          onClick={() =>
            run(
              () => importGuestPapers(plan.toImport.map(guestItemToPaper)),
              (r) => r.ok && setResult(`Imported ${r.data.imported}; ${r.data.skipped} skipped.`),
            )
          }
          className="bg-ink text-paper rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {pending ? "Importing…" : `Import ${plan.toImport.length} into my library`}
        </button>
        <button
          type="button"
          onClick={() => guest.clear()}
          className="border-rule hover:bg-paper-sunken rounded-md border px-3 py-1.5 text-sm"
        >
          Clear browser list
        </button>
      </div>
      {(result || error) && <p className="text-ink-soft mt-2 text-sm">{result ?? error}</p>}
    </div>
  );
}

function CollectionsPanel({ data, activeId }: { data: LibraryData; activeId?: string }) {
  const { run, pending, error } = useAction();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const router = useRouter();

  return (
    <div>
      <h2 className="text-ink-faint px-3 pb-1 font-mono text-[0.7rem] tracking-wide">Collections</h2>
      {data.collections.map((c) =>
        editing === c.id ? (
          <form
            key={c.id}
            className="flex gap-1 px-1 py-1"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => renameCollection(c.id, editName),
                (r) => r.ok && setEditing(null),
              );
            }}
          >
            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              maxLength={120}
              aria-label="Collection name"
              autoFocus
              className="border-rule bg-paper-raised min-w-0 flex-1 rounded border px-2 py-1 text-sm"
            />
            <button type="submit" className="text-slate px-1 text-xs">
              Save
            </button>
          </form>
        ) : (
          <div key={c.id} className="group relative">
            <NavLink href={`/library?collection=${c.id}`} active={activeId === c.id} label={c.name} count={c.count} />
            <div className="absolute top-1 right-8 hidden gap-1 group-focus-within:flex group-hover:flex">
              <button
                type="button"
                className="text-ink-faint hover:text-ink bg-paper-sunken rounded px-1 text-xs"
                onClick={() => {
                  setEditing(c.id);
                  setEditName(c.name);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="text-ink-faint hover:text-clay bg-paper-sunken rounded px-1 text-xs"
                onClick={() => {
                  if (window.confirm(`Delete the collection “${c.name}”? Papers stay in your library.`))
                    run(
                      () => deleteCollection(c.id),
                      () => activeId === c.id && router.push("/library"),
                    );
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ),
      )}
      <form
        className="mt-1 flex gap-1 px-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim())
            run(
              () => createCollection(name),
              (r) => r.ok && setName(""),
            );
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New collection"
          maxLength={120}
          aria-label="New collection name"
          className="border-rule bg-paper-raised placeholder:text-ink-faint min-w-0 flex-1 rounded-md border px-2 py-1 text-sm"
        />
        <button type="submit" disabled={pending} className="text-slate px-2 text-sm font-medium disabled:opacity-50">
          Add
        </button>
      </form>
      {error && <p className="text-clay px-3 pt-1 text-xs">{error}</p>}
    </div>
  );
}

function Detail({ item, data, onClose }: { item: SavedItem; data: LibraryData; onClose: () => void }) {
  const { run, pending, error } = useAction();
  const [note, setNote] = useState("");
  const [tag, setTag] = useState("");
  const p = item.paper;
  const href = p.doi ? `https://doi.org/${p.doi}` : p.openAccess.landingUrl;

  return (
    <aside
      aria-label="Paper details"
      className="border-rule bg-paper-raised rounded-2xl border p-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-serif text-xl leading-snug font-medium [overflow-wrap:anywhere]">{p.title}</h2>
        <button type="button" onClick={onClose} className="text-ink-faint hover:text-ink text-sm" aria-label="Close">
          ✕
        </button>
      </div>
      <p className="text-ink-soft mt-1 text-sm">
        {p.authors.map((a) => a.name).join(", ") || "Unknown authors"}
        {p.year ? ` · ${p.year}` : ""}
        {p.venue ? ` · ${p.venue}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {href && (
          <a href={href} rel="noreferrer" className="text-slate underline underline-offset-4">
            Source
          </a>
        )}
        {p.openAccess.pdfUrl && (
          <a href={p.openAccess.pdfUrl} rel="noreferrer" className="text-slate underline underline-offset-4">
            PDF link (not ingested)
          </a>
        )}
        {p.doi && <span className="text-ink-faint font-mono [overflow-wrap:anywhere]">doi:{p.doi}</span>}
        {p.arxivId && <span className="text-ink-faint font-mono">arXiv:{p.arxivId}</span>}
      </div>

      <div className="mt-5 grid gap-4">
        <fieldset>
          <legend className="text-ink-faint mb-1.5 font-mono text-[0.7rem]">Reading status</legend>
          <div className="bg-paper-sunken inline-flex rounded-lg p-0.5">
            {(Object.keys(STATUS_LABEL) as ReadingStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={item.status === s}
                disabled={pending}
                onClick={() => run(() => setReadingStatus(item.savedId, s))}
                className={`rounded-md px-3 py-1 text-sm transition-colors ${
                  item.status === s ? "bg-paper-raised text-ink shadow-sm" : "text-ink-soft hover:text-ink"
                }`}
              >
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </fieldset>

        {data.collections.length > 0 && (
          <fieldset>
            <legend className="text-ink-faint mb-1.5 font-mono text-[0.7rem]">Collections</legend>
            <div className="flex flex-wrap gap-1.5">
              {data.collections.map((c) => {
                const member = item.collectionIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={member}
                    disabled={pending}
                    onClick={() => run(() => setInCollection(c.id, item.savedId, !member))}
                    className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                      member
                        ? "border-slate bg-slate/10 text-slate"
                        : "border-rule text-ink-soft hover:border-ink-faint"
                    }`}
                  >
                    {member ? "✓ " : "+ "}
                    {c.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="text-ink-faint mb-1.5 font-mono text-[0.7rem]">Tags</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {item.tags.map((t) => (
              <span
                key={t.id}
                className="bg-paper-sunken inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs"
              >
                {t.name}
                <button
                  type="button"
                  aria-label={`Remove tag ${t.name}`}
                  onClick={() => run(() => removeTag(item.savedId, t.id))}
                  className="text-ink-faint hover:text-clay"
                >
                  ×
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (tag.trim())
                  run(
                    () => addTag(item.savedId, tag),
                    (r) => r.ok && setTag(""),
                  );
              }}
            >
              <input
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                list="tag-suggestions"
                placeholder="Add tag"
                maxLength={60}
                aria-label="Add tag"
                className="border-rule bg-paper placeholder:text-ink-faint w-28 rounded-full border px-2.5 py-0.5 text-xs"
              />
              <datalist id="tag-suggestions">
                {data.tags.map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </form>
          </div>
        </fieldset>

        <div>
          <h3 className="text-ink-faint mb-1.5 font-mono text-[0.7rem]">Private notes</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim())
                run(
                  () => addNote(item.savedId, note),
                  (r) => r.ok && setNote(""),
                );
            }}
          >
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={20000}
              placeholder="What matters in this paper for your work?"
              aria-label="New note"
              className="border-rule bg-paper placeholder:text-ink-faint w-full rounded-lg border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={pending || !note.trim()}
              className="bg-ink text-paper mt-1.5 rounded-md px-3 py-1 text-sm font-medium disabled:opacity-40"
            >
              Add note
            </button>
          </form>
          <ul className="mt-3 space-y-2">
            {item.notes.map((n) => (
              <li key={n.id} className="bg-paper-sunken rounded-lg px-3 py-2 text-sm">
                <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{n.body}</p>
                <div className="text-ink-faint mt-1 flex justify-between text-xs">
                  <time dateTime={n.createdAt}>{new Date(n.createdAt).toLocaleString("en")}</time>
                  <button
                    type="button"
                    className="hover:text-clay"
                    onClick={() => window.confirm("Delete this note?") && run(() => deleteNote(n.id))}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {p.abstract && (
          <details>
            <summary className="text-ink-faint cursor-pointer font-mono text-[0.7rem]">Abstract</summary>
            <p className="text-ink-soft mt-2 text-sm leading-relaxed">{p.abstract}</p>
          </details>
        )}

        <div className="border-rule flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <ExportButtons papers={[p]} label="Cite" />
          <button
            type="button"
            className="text-ink-faint hover:text-clay text-sm"
            onClick={() =>
              window.confirm("Remove this paper from your library? Its notes and tags are deleted too.") &&
              run(
                () => unsavePaper(item.savedId),
                (r) => r.ok && onClose(),
              )
            }
          >
            Remove from library
          </button>
        </div>
        {error && (
          <p role="alert" className="text-clay text-sm">
            {error}
          </p>
        )}
      </div>
    </aside>
  );
}

export function LibraryWorkspace({ data, filter }: { data: LibraryData; filter: LibraryFilter }) {
  const router = useRouter();
  const params = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const { run } = useAction();
  const selected = data.items.find((i) => i.savedId === selectedId) ?? null;
  const existingKeys = useMemo(() => new Set(data.items.map((i) => i.paper.key)), [data.items]);
  const exportPapers = data.items.filter((i) => checked.has(i.savedId)).map((i) => i.paper);

  const heading = filter.collectionId
    ? (data.collections.find((c) => c.id === filter.collectionId)?.name ?? "Collection")
    : filter.tagId
      ? `#${data.tags.find((t) => t.id === filter.tagId)?.name ?? "tag"}`
      : filter.status
        ? STATUS_LABEL[filter.status]
        : filter.bookmarked
          ? "Bookmarked"
          : "All papers";

  const isAll = !filter.collectionId && !filter.tagId && !filter.status && !filter.bookmarked;

  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-5 py-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Library" className="space-y-5 lg:sticky lg:top-20 lg:self-start">
        <div>
          <NavLink href="/library" active={isAll} label="All papers" count={data.counts.all} />
          <NavLink
            href="/library?view=bookmarked"
            active={Boolean(filter.bookmarked)}
            label="Bookmarked"
            count={data.counts.bookmarked}
          />
        </div>
        <div>
          <h2 className="text-ink-faint px-3 pb-1 font-mono text-[0.7rem] tracking-wide">Reading status</h2>
          {(Object.keys(STATUS_LABEL) as ReadingStatus[]).map((s) => (
            <NavLink
              key={s}
              href={`/library?status=${s}`}
              active={filter.status === s}
              label={STATUS_LABEL[s]}
              count={data.counts[s]}
            />
          ))}
        </div>
        <CollectionsPanel data={data} activeId={filter.collectionId} />
        {data.tags.length > 0 && (
          <div>
            <h2 className="text-ink-faint px-3 pb-1 font-mono text-[0.7rem] tracking-wide">Tags</h2>
            {data.tags.map((t) => (
              <NavLink
                key={t.id}
                href={`/library?tag=${t.id}`}
                active={filter.tagId === t.id}
                label={`#${t.name}`}
                count={t.count}
              />
            ))}
          </div>
        )}
      </nav>

      <div className="min-w-0">
        <GuestImportBanner existingKeys={existingKeys} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl font-medium [overflow-wrap:anywhere]">{heading}</h1>
            <p className="text-ink-faint mt-1 text-sm">
              {data.items.length} paper{data.items.length === 1 ? "" : "s"}
              {filter.q ? ` matching “${filter.q}”` : ""}
            </p>
          </div>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get("q")?.toString() ?? "";
              const next = new URLSearchParams(params.toString());
              if (q) next.set("q", q);
              else next.delete("q");
              router.push(`/library?${next}`);
            }}
          >
            <label htmlFor="lib-q" className="sr-only">
              Search your library
            </label>
            <input
              id="lib-q"
              name="q"
              type="search"
              defaultValue={filter.q}
              placeholder="Search titles, authors, notes, tags"
              className="border-rule bg-paper-raised placeholder:text-ink-faint focus:border-slate h-10 w-full rounded-lg border px-3 text-sm sm:w-80"
            />
          </form>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="text-ink-soft flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-[var(--slate)]"
              checked={data.items.length > 0 && checked.size === data.items.length}
              onChange={(e) => setChecked(e.target.checked ? new Set(data.items.map((i) => i.savedId)) : new Set())}
            />
            Select all
          </label>
          <ExportButtons papers={exportPapers} label={`Export ${exportPapers.length || ""} selected`} />
        </div>

        <div className={`mt-4 grid gap-6 ${selected ? "xl:grid-cols-[minmax(0,1fr)_26rem]" : ""}`}>
          {data.items.length === 0 ? (
            <div className="border-rule rounded-2xl border border-dashed px-6 py-14 text-center">
              <p className="font-serif text-2xl">
                {data.counts.all === 0 ? "Your library is empty" : "No papers here"}
              </p>
              <p className="text-ink-soft mx-auto mt-2 max-w-md">
                {data.counts.all === 0
                  ? "Save papers from Discover and they will appear here, ready for notes, tags and collections."
                  : "Nothing matches this view. Try another filter or search."}
              </p>
              <Link href="/search" className="text-slate mt-5 inline-block text-sm underline underline-offset-4">
                Discover papers
              </Link>
            </div>
          ) : (
            <ul className="divide-rule border-rule bg-paper-raised divide-y self-start rounded-2xl border">
              {data.items.map((i) => (
                <li
                  key={i.savedId}
                  className={`flex gap-3 px-4 py-4 transition-colors ${selectedId === i.savedId ? "bg-paper-sunken" : ""}`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${i.paper.title}`}
                    className="mt-1.5 accent-[var(--slate)]"
                    checked={checked.has(i.savedId)}
                    onChange={(e) => {
                      const next = new Set(checked);
                      if (e.target.checked) next.add(i.savedId);
                      else next.delete(i.savedId);
                      setChecked(next);
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setSelectedId(i.savedId === selectedId ? null : i.savedId)}
                      aria-expanded={selectedId === i.savedId}
                      className="text-left font-serif text-lg leading-snug font-medium [overflow-wrap:anywhere] hover:underline"
                    >
                      {i.paper.title}
                    </button>
                    <p className="text-ink-soft mt-0.5 truncate text-sm">
                      {i.paper.authors
                        .slice(0, 3)
                        .map((a) => a.name)
                        .join(", ")}
                      {i.paper.authors.length > 3 ? ` + ${i.paper.authors.length - 3}` : ""}
                      {i.paper.year ? ` · ${i.paper.year}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={`rounded px-1.5 py-0.5 font-medium ${
                          i.status === "read"
                            ? "bg-moss/12 text-moss"
                            : i.status === "reading"
                              ? "bg-ochre/12 text-ochre-ink"
                              : "bg-paper-sunken text-ink-soft"
                        }`}
                      >
                        {STATUS_LABEL[i.status]}
                      </span>
                      {i.tags.map((t) => (
                        <span key={t.id} className="text-ink-faint">
                          #{t.name}
                        </span>
                      ))}
                      {i.notes.length > 0 && (
                        <span className="text-ink-faint">
                          {i.notes.length} note{i.notes.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-pressed={i.bookmarked}
                    aria-label={i.bookmarked ? "Remove bookmark" : "Bookmark"}
                    onClick={() => run(() => setBookmarked(i.savedId, !i.bookmarked))}
                    className={`self-start rounded p-1 ${i.bookmarked ? "text-ochre" : "text-ink-faint hover:text-ink"}`}
                  >
                    <svg
                      viewBox="0 0 20 20"
                      className="size-5"
                      fill={i.bookmarked ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden
                    >
                      <path d="M5 3h10v14l-5-3.5L5 17V3Z" strokeLinejoin="round" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && <Detail item={selected} data={data} onClose={() => setSelectedId(null)} />}
        </div>
      </div>
    </div>
  );
}
