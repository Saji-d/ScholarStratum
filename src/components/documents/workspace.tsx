"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { DocumentSummary } from "@/lib/ingest/queries";
import { documentTitle } from "./title";
import { DocumentLibrary } from "./library";
import { PassageReader, type Source } from "./reader";
import { DocumentSearch } from "./search";

const desktop = "(min-width: 1024px)";

function subscribe(callback: () => void) {
  const media = matchMedia(desktop);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function DocumentWorkspace({ initialDocuments }: { initialDocuments: DocumentSummary[] }) {
  const [documents, setDocuments] = useState(initialDocuments);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [source, setSource] = useState<Source>();
  const trigger = useRef<HTMLElement>(null);
  const wide = useSyncExternalStore(
    subscribe,
    () => matchMedia(desktop).matches,
    () => false,
  );
  const ready = documents.filter((doc) => doc.status === "ready");

  const update = useCallback((doc: DocumentSummary) => {
    setDocuments((previous) =>
      previous.some((item) => item.id === doc.id)
        ? previous.map((item) => (item.id === doc.id ? doc : item))
        : [doc, ...previous],
    );
  }, []);

  function close() {
    setSource(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function inspect(next: Source, origin: HTMLElement) {
    trigger.current = origin;
    setSource(next);
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-8">
      <div className="min-w-0 space-y-3">
        <button
          type="button"
          aria-expanded={libraryOpen}
          aria-controls="workspace-documents"
          onClick={() => setLibraryOpen(!libraryOpen)}
          className="border-rule bg-paper-raised flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-4 text-sm font-semibold lg:hidden"
        >
          Document library{" "}
          <span className="text-ink-soft text-xs">
            {documents.length} {documents.length === 1 ? "PDF" : "PDFs"} · {libraryOpen ? "Hide" : "Manage"}
          </span>
        </button>
        <div id="workspace-documents" className={libraryOpen ? "" : "hidden lg:block"}>
          <DocumentLibrary
            documents={documents}
            selected={selected}
            onSelect={setSelected}
            onChange={update}
            onDelete={(id) => {
              setDocuments((previous) => previous.filter((doc) => doc.id !== id));
              if (selected === id) setSelected(undefined);
              if (source?.id === id) setSource(undefined);
            }}
            onOpen={(doc, origin) =>
              inspect(
                {
                  id: doc.id,
                  title: documentTitle(doc),
                  page: 0,
                  pageCount: doc.pageCount ?? undefined,
                },
                origin,
              )
            }
          />
        </div>
      </div>
      <div className="min-w-0 space-y-5">
        <DocumentSearch
          ready={ready}
          onInspect={(passage, origin) =>
            inspect(
              {
                id: passage.documentId,
                title: passage.documentTitle,
                page: passage.pageStart,
                match: passage.id,
                pageCount: ready.find((doc) => doc.id === passage.documentId)?.pageCount ?? undefined,
              },
              origin,
            )
          }
        />
        {source && (
          <PassageReader
            key={`${source.id}:${source.page}:${source.match ?? ""}`}
            source={source}
            wide={wide}
            onClose={close}
          />
        )}
      </div>
    </div>
  );
}
