"use client";

import { useEffect, useRef, useState } from "react";
import { refreshDocuments } from "@/app/documents/actions";
import { Button, Chip, InlineStatus } from "@/components/ui/controls";
import { cancelProcessing, processDocument, removeDocument, retryProcessing } from "@/lib/ingest/actions";
import { LIMITS } from "@/lib/ingest/config";
import type { DocumentSummary } from "@/lib/ingest/queries";
import { documentTitle } from "./title";

const uploadErrors: Record<string, string> = {
  not_pdf: "Choose a PDF file.",
  too_large: "The PDF exceeds the 4 MB file limit.",
  encrypted: "This PDF is password-protected. Upload an unlocked copy.",
  too_many_pages: "The PDF exceeds the 60-page limit.",
  malformed: "This PDF couldn’t be read. Try exporting it again.",
  quota_uploads: "You’ve reached the daily limit of 10 uploads.",
  quota_documents: "Your library holds up to 20 documents. Delete one to make room.",
  capacity: "ScholarStratum has reached its document capacity for now. Try again later.",
  unavailable: "Document uploads are temporarily unavailable.",
  storage: "The PDF couldn’t be stored. Try uploading it again.",
  auth: "Your session expired. Sign in again to upload.",
  disabled: "Document uploads are currently closed.",
  invalid: "No valid file was received. Choose a PDF and try again.",
};

const statusLabels = {
  uploaded: "Queued",
  extracting: "Extracting text",
  embedding: "Embedding passages",
  ready: "Ready",
  failed: "Failed",
  unsupported: "Unsupported",
};

function isProcessing(status: DocumentSummary["status"]) {
  return status === "uploaded" || status === "extracting" || status === "embedding";
}

type Row = DocumentSummary & { paused?: string; budgetPaused?: boolean };

export function DocumentLibrary({
  documents,
  selected,
  onChange,
  onDelete,
  onSelect,
  onOpen,
}: {
  documents: Row[];
  selected?: string;
  onChange: (doc: Row) => void;
  onDelete: (id: string) => void;
  onSelect: (id: string) => void;
  onOpen: (doc: DocumentSummary, trigger: HTMLElement) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [mutating, setMutating] = useState<string>();
  const activeMutation = useRef<string>(undefined);
  const polling = useRef(false);
  const lastPoll = useRef<string>(undefined);

  useEffect(() => {
    const queue = documents.filter((doc) => isProcessing(doc.status) && !doc.paused && doc.id !== mutating);
    if (!queue.length) return;
    const lastIndex = queue.findIndex((doc) => doc.id === lastPoll.current);
    const doc = queue[(lastIndex + 1) % queue.length];
    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    async function tick() {
      if (!active || document.hidden) return;
      if (polling.current || activeMutation.current === doc.id) {
        schedule();
        return;
      }
      polling.current = true;
      lastPoll.current = doc.id;
      try {
        const step = await processDocument(doc.id);
        if (!active || activeMutation.current === doc.id) return;
        if (!step) {
          onChange({ ...doc, paused: "Processing couldn’t be checked. Resume to try again." });
          return;
        }
        const updated = { ...doc, status: step.status, embeddedCount: step.embedded, passageCount: step.total };
        if (step.quota) {
          onChange({
            ...updated,
            budgetPaused: true,
            paused: "Indexing is paused because a daily indexing limit was reached. Resume later.",
          });
          return;
        }
        if (!isProcessing(step.status) || (!doc.pageCount && step.total > 0)) {
          const latest = await refreshDocuments().catch(() => null);
          if (!active || activeMutation.current === doc.id) return;
          onChange(latest?.find((item) => item.id === doc.id) ?? updated);
          return;
        }
        onChange(updated);
      } catch {
        if (active && activeMutation.current !== doc.id) {
          onChange({ ...doc, paused: "Processing is temporarily unavailable. Resume to try again." });
        }
      } finally {
        polling.current = false;
      }
    }

    function schedule() {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => void tick(), 1500);
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [documents, mutating, onChange]);

  async function upload(file: File) {
    if (uploading.current) return;
    if (file.size > LIMITS.maxBytes) {
      setNotice({ text: uploadErrors.too_large, error: true });
      return;
    }
    uploading.current = true;
    setPending(true);
    setNotice(undefined);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/documents", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ text: uploadErrors[result.error] ?? "Upload failed. Try again.", error: true });
        return;
      }
      const latest = await refreshDocuments();
      const doc = latest?.find((item) => item.id === result.documentId);
      if (!doc) {
        setNotice({ text: "The PDF was uploaded. Reload the page to see it in your library.", error: true });
        return;
      }
      onChange(doc);
      onSelect(doc.id);
      setNotice({
        text: result.duplicate
          ? "This PDF is already in your library. Its entry is selected."
          : "PDF added to your library.",
      });
    } catch {
      setNotice({ text: "Couldn’t complete the upload. Try again.", error: true });
    } finally {
      uploading.current = false;
      setPending(false);
    }
  }

  async function mutate(doc: Row, action: "retry" | "cancel" | "delete") {
    if (activeMutation.current) return;
    if (action === "delete" && !window.confirm(`Delete “${documentTitle(doc)}” and its indexed passages?`)) return;
    activeMutation.current = doc.id;
    setMutating(doc.id);
    setNotice(undefined);
    try {
      const operations = { retry: retryProcessing, cancel: cancelProcessing, delete: removeDocument };
      if (!(await operations[action](doc.id))) {
        setNotice({ text: `Couldn’t ${action} this document. Try again shortly.`, error: true });
        return;
      }
      if (action === "delete") onDelete(doc.id);
      else if (action === "cancel")
        onChange({ ...doc, status: "failed", error: "Processing was cancelled.", paused: undefined });
      else onChange({ ...doc, status: doc.passageCount ? "embedding" : "uploaded", error: null, paused: undefined });
      setNotice({
        text: { retry: "Processing resumed.", cancel: "Processing cancelled.", delete: "Document deleted." }[action],
      });
    } catch {
      setNotice({ text: `Couldn’t ${action} this document. Try again shortly.`, error: true });
    } finally {
      activeMutation.current = undefined;
      setMutating(undefined);
    }
  }

  return (
    <section
      aria-labelledby="document-library"
      className="border-rule bg-paper-raised min-w-0 rounded-xl border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="document-library" className="font-serif text-2xl">
          Document library
        </h2>
        <span className="text-ink-faint font-mono text-xs">
          {documents.length} / {LIMITS.maxDocumentsPerUser}
        </span>
      </div>
      <div
        className={`mt-4 rounded-lg border border-dashed p-3 ${dragging ? "border-ochre bg-ochre/10" : "border-rule bg-paper"}`}
        onDragOver={(event) => {
          event.preventDefault();
          if (!uploading.current) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files.length > 1) setNotice({ text: "Upload one PDF at a time.", error: true });
          else if (event.dataTransfer.files[0]) void upload(event.dataTransfer.files[0]);
        }}
      >
        <p id="upload-limits" className="text-ink-soft text-xs leading-relaxed">
          Text-based PDFs only. Up to 4 MB and {LIMITS.maxPages} pages per file, {LIMITS.maxDocumentsPerUser} documents
          in your library and {LIMITS.uploadsPerDay} uploads per day. Scanned PDFs aren’t supported yet.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void upload(file);
            }}
          />
          <Button aria-describedby="upload-limits" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? "Uploading PDF…" : "Upload PDF"}
          </Button>
          <span className="text-ink-faint hidden text-xs sm:inline">or drop it here</span>
        </div>
      </div>
      <div className="mt-2">
        {pending ? (
          <InlineStatus>Uploading and checking your PDF…</InlineStatus>
        ) : (
          notice && <InlineStatus error={notice.error}>{notice.text}</InlineStatus>
        )}
      </div>
      {documents.length ? (
        <ul className="divide-rule mt-3 divide-y">
          {documents.map((doc) => {
            const processing = isProcessing(doc.status);
            const failed = doc.status === "failed" || doc.status === "unsupported";
            const chosen = selected === doc.id;
            const title = documentTitle(doc);
            return (
              <li key={doc.id} className={`space-y-2 px-2 py-3 ${chosen ? "bg-ochre/10" : ""}`}>
                <h3 className="font-serif text-lg leading-tight [overflow-wrap:anywhere]">
                  {doc.status === "ready" ? (
                    <button
                      type="button"
                      className="text-left underline-offset-3 hover:underline"
                      onClick={(event) => onOpen(doc, event.currentTarget)}
                    >
                      {title}
                    </button>
                  ) : (
                    title
                  )}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
                  <Chip tone={doc.status === "ready" ? "good" : failed || doc.paused ? "warn" : "neutral"}>
                    {doc.budgetPaused ? "Paused by budget" : doc.paused ? "Paused" : statusLabels[doc.status]}
                  </Chip>
                  {doc.pageCount !== null && (
                    <span className="text-ink-faint">
                      {doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"}
                    </span>
                  )}
                  {chosen && <span className="text-ochre-ink">Selected</span>}
                  {doc.status === "embedding" && !doc.paused && (
                    <div className="w-full space-y-1">
                      <progress
                        aria-label={`Indexed passages for ${title}`}
                        className="document-progress block h-1.5 w-full overflow-hidden rounded-full"
                        max={doc.passageCount || 1}
                        value={doc.passageCount ? doc.embeddedCount : undefined}
                      />
                      <p className="text-ink-faint">
                        {doc.passageCount
                          ? `${doc.embeddedCount} / ${doc.passageCount} passages indexed`
                          : "Waiting for passage count"}
                      </p>
                    </div>
                  )}
                </div>
                {doc.paused && <InlineStatus error>{doc.paused}</InlineStatus>}
                {failed && (
                  <InlineStatus error>
                    {doc.error ||
                      (doc.status === "unsupported"
                        ? "No usable text found. Scanned PDFs aren’t supported yet."
                        : "Processing failed. Try again.")}
                  </InlineStatus>
                )}
                <div className="flex flex-wrap gap-2">
                  {doc.paused && (
                    <Button
                      disabled={Boolean(mutating)}
                      onClick={() => onChange({ ...doc, paused: undefined, budgetPaused: undefined })}
                    >
                      Resume
                    </Button>
                  )}
                  {failed && (
                    <Button
                      disabled={Boolean(mutating)}
                      aria-label={`Retry ${title}`}
                      onClick={() => void mutate(doc, "retry")}
                    >
                      Retry
                    </Button>
                  )}
                  {processing && (
                    <Button
                      disabled={Boolean(mutating)}
                      aria-label={`Cancel processing ${title}`}
                      onClick={() => void mutate(doc, "cancel")}
                    >
                      Cancel
                    </Button>
                  )}
                  {!processing && (
                    <Button
                      disabled={Boolean(mutating)}
                      aria-label={`Delete ${title}`}
                      onClick={() => void mutate(doc, "delete")}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-ink-soft mt-4 text-sm">Your library is empty. Upload a PDF to get started.</p>
      )}
    </section>
  );
}
