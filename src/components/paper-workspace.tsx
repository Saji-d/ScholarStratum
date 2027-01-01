"use client";

import { createContext, useContext, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Paper } from "@/lib/scholarly/types";
import { CiteActions, PaperLinks } from "./paper-actions";
import { PaperCard, SOURCE_NAME } from "./paper-card";
import { Button, Chip } from "./ui/controls";
import { SaveStateProvider } from "./save-button";
import { Sheet } from "./ui/sheet";

const Selection = createContext<{ selected?: Paper; select: (paper: Paper) => void } | null>(null);
const desktop = "(min-width: 1024px)";

function subscribe(callback: () => void) {
  const media = matchMedia(desktop);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function PaperWorkspace({ children }: { children: ReactNode }) {
  const [selected, select] = useState<Paper>();
  const trigger = useRef<HTMLElement | null>(null);
  const id = useId();
  const wide = useSyncExternalStore(
    subscribe,
    () => matchMedia(desktop).matches,
    () => false,
  );

  function close() {
    select(undefined);
    requestAnimationFrame(() => {
      const origin = trigger.current;
      const target = origin?.getClientRects().length
        ? origin
        : document.querySelector<HTMLElement>("[data-final-results] button");
      target?.focus();
    });
  }

  const detail = selected && <PaperDetail key={selected.key} paper={selected} labelId={id} close={close} />;
  return (
    <SaveStateProvider>
      <Selection.Provider
        value={{
          selected,
          select: (paper) => {
            trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            select(paper);
          },
        }}
      >
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="min-w-0">{children}</div>
          <aside
            aria-label="Paper details"
            className="bg-paper-raised border-rule sticky top-20 hidden max-h-[calc(100dvh-6rem)] min-w-0 overflow-y-auto rounded-xl border p-5 lg:block"
          >
            {wide && detail ? (
              detail
            ) : (
              <>
                <h2 className="font-serif text-2xl">Paper details</h2>
                <p className="text-ink-soft mt-2 text-sm leading-relaxed">
                  Select a paper’s title to read its abstract and see its authors, identifiers and citation exports.
                </p>
              </>
            )}
          </aside>
          {!wide && detail && (
            <Sheet labelId={id} onClose={close}>
              {detail}
            </Sheet>
          )}
        </div>
      </Selection.Provider>
    </SaveStateProvider>
  );
}

export function WorkspaceCard({
  paper,
  saved,
  source,
}: {
  paper: Paper;
  saved: Record<string, string> | null;
  source?: keyof typeof SOURCE_NAME | null;
}) {
  const selection = useContext(Selection);
  const savedId =
    saved?.[paper.key] ??
    (paper.doi ? saved?.[`doi:${paper.doi}`] : undefined) ??
    (paper.arxivId ? saved?.[`arxiv:${paper.arxivId}`] : undefined);
  return (
    <PaperCard
      paper={paper}
      savedId={savedId}
      signedIn={saved !== null}
      source={source}
      selected={selection?.selected?.key === paper.key}
      onSelect={() => selection?.select(paper)}
    />
  );
}

function PaperDetail({ paper, labelId, close }: { paper: Paper; labelId: string; close: () => void }) {
  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-ink-faint font-mono text-xs">Paper details</span>
        <Button onClick={close}>Close</Button>
      </div>
      <h2 id={labelId} className="font-serif text-3xl leading-tight">
        {paper.title}
      </h2>
      <p className="text-ink-soft text-sm">
        {paper.authors.map(({ name }) => name).join(", ") || "Authors unavailable"}
      </p>
      <dl className="text-ink-faint grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-xs">
        {(
          [
            ["Year", paper.year],
            ["Venue", paper.venue],
            ["DOI", paper.doi],
            ["arXiv", paper.arxivId],
            ["OpenAlex", paper.openalexId],
            ["License", paper.openAccess.license],
          ] as const
        )
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name} className="contents">
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <section>
        <h3 className="mb-1 font-serif text-xl">Abstract</h3>
        <p className="text-ink-soft text-sm leading-relaxed">
          {paper.abstract ?? "No abstract was provided by the source."}
        </p>
      </section>
      {paper.topics.length > 0 && (
        <section>
          <h3 className="mb-2 font-serif text-xl">Topics</h3>
          <div className="flex flex-wrap gap-1.5">
            {paper.topics.map((topic) => (
              <Chip key={topic}>{topic}</Chip>
            ))}
          </div>
        </section>
      )}
      <div className="border-rule flex flex-wrap gap-2 border-t pt-4">
        <PaperLinks paper={paper} />
        <CiteActions paper={paper} />
      </div>
    </div>
  );
}
