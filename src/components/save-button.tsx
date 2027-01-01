"use client";

import Link from "next/link";
import { createContext, useContext, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { useGuestReadingList } from "@/lib/guest/use-guest-reading-list";
import { savePaper, unsavePaper } from "@/lib/library/actions";
import type { Paper } from "@/lib/scholarly/types";
import { Button, InlineStatus } from "./ui/controls";

const SavedChanges = createContext<{
  changes: Record<string, string | null>;
  update: (paper: Paper, id: string | null) => void;
} | null>(null);

function paperKeys(paper: Paper) {
  return [paper.key, paper.doi && `doi:${paper.doi}`, paper.arxivId && `arxiv:${paper.arxivId}`].filter(
    (key): key is string => Boolean(key),
  );
}

export function SaveStateProvider({ children }: { children: ReactNode }) {
  const [changes, setChanges] = useState<Record<string, string | null>>({});
  return (
    <SavedChanges.Provider
      value={{
        changes,
        update: (paper, id) => {
          setChanges((previous) => ({ ...previous, ...Object.fromEntries(paperKeys(paper).map((key) => [key, id])) }));
        },
      }}
    >
      {children}
    </SavedChanges.Provider>
  );
}

export function SaveButton({ paper, savedId, signedIn }: { paper: Paper; savedId?: string; signedIn: boolean }) {
  return signedIn ? <AccountSave key={savedId ?? ""} paper={paper} savedId={savedId} /> : <GuestSave paper={paper} />;
}

function AccountSave({ paper, savedId }: { paper: Paper; savedId?: string }) {
  const state = useContext(SavedChanges);
  const [localId, setLocalId] = useState(savedId);
  const changedKey = state && paperKeys(paper).find((key) => Object.hasOwn(state.changes, key));
  const id = state && changedKey ? (state.changes[changedKey] ?? undefined) : localId;
  function setId(nextId?: string) {
    if (state) state.update(paper, nextId ?? null);
    else setLocalId(nextId);
  }
  const [saved, setSaved] = useOptimistic(Boolean(id));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<boolean | "unverified">(false);
  return (
    <div className="space-y-1">
      <Button
        aria-pressed={saved}
        disabled={pending}
        onClick={() => {
          setError(false);
          startTransition(async () => {
            setSaved(!id);
            try {
              if (id) {
                const result = await unsavePaper(id);
                if (result.ok) setId(undefined);
                else setError(true);
              } else {
                const result = await savePaper(paper);
                if (result.ok) setId(result.data.savedId);
                else setError(result.error === "unverified" ? "unverified" : true);
              }
            } catch {
              setError(true);
            }
          });
        }}
      >
        {saved ? "Saved" : "Save"}
      </Button>
      {error && (
        <InlineStatus error>
          {error === "unverified"
            ? "Couldn’t verify this record with a scholarly source, so it wasn’t saved."
            : "Couldn’t update your library. Try again."}
        </InlineStatus>
      )}
    </div>
  );
}

function GuestSave({ paper }: { paper: Paper }) {
  const { items, add, remove, ready } = useGuestReadingList();
  const [error, setError] = useState("");
  const item = items.find(
    (item) =>
      item.key === paper.key ||
      (paper.doi && item.doi === paper.doi) ||
      (paper.arxivId && item.arxivId === paper.arxivId),
  );
  return (
    <div className="space-y-1">
      <Button
        disabled={!ready}
        aria-pressed={Boolean(item)}
        onClick={() => {
          setError("");
          if (item) remove(item.key);
          else {
            const result = add(paper);
            if (!result.ok)
              setError(
                result.reason === "limit" ? "This browser’s reading list is full." : "Couldn’t save in this browser.",
              );
          }
        }}
      >
        {item ? "Saved" : "Save"}
      </Button>
      {item && (
        <InlineStatus>
          Saved in this browser only ·{" "}
          <Link className="underline underline-offset-2" href="/sign-in">
            Sign in to sync
          </Link>
        </InlineStatus>
      )}
      {error && <InlineStatus error>{error}</InlineStatus>}
    </div>
  );
}
