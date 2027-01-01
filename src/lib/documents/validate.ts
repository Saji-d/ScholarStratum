import "server-only";

import { getDocument, PasswordException, type PDFDocumentProxy } from "unpdf/pdfjs";

export interface PdfLimits {
  maxBytes: number;
  maxPages: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type PdfErrorCode = "not_pdf" | "too_large" | "encrypted" | "too_many_pages" | "malformed";

export class PdfError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
    this.name = "PdfError";
  }
}

const magic = [0x25, 0x50, 0x44, 0x46, 0x2d];

export async function readPdf<T>(
  bytes: Uint8Array,
  limits: PdfLimits,
  read: (doc: PDFDocumentProxy, info: Record<string, unknown>, checkDeadline: () => void) => T | Promise<T>,
): Promise<T> {
  if (bytes.length > limits.maxBytes) throw new PdfError("too_large");
  if (!magic.every((byte, index) => bytes[index] === byte)) throw new PdfError("not_pdf");

  const timeout = limits.timeoutMs ?? 5_000;
  const deadline = performance.now() + timeout;
  const checkDeadline = () => {
    if (limits.signal?.aborted || performance.now() >= deadline) throw new PdfError("malformed");
  };
  checkDeadline();

  const config = {
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    useWorkerFetch: false,
    useWasm: false,
    stopAtErrors: true,
    verbosity: 0,
  };
  const task = getDocument(config);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(new PdfError("malformed"));
    timer = setTimeout(abort, timeout);
    limits.signal?.addEventListener("abort", abort, { once: true });
  });

  try {
    const result = await Promise.race([
      cancelled,
      (async () => {
        const doc = await task.promise;
        checkDeadline();
        if (doc.numPages > limits.maxPages) throw new PdfError("too_many_pages");
        if (!Number.isSafeInteger(doc.numPages) || doc.numPages < 1) throw new PdfError("malformed");
        const metadata = await doc.getMetadata();
        const info = metadata.info as Record<string, unknown>;
        if (info.EncryptFilterName != null) throw new PdfError("encrypted");
        checkDeadline();
        return read(doc, info, checkDeadline);
      })(),
    ]);
    checkDeadline();
    return result;
  } catch (error) {
    if (error instanceof PdfError) throw error;
    throw new PdfError(error instanceof PasswordException ? "encrypted" : "malformed", { cause: error });
  } finally {
    clearTimeout(timer);
    if (abort) limits.signal?.removeEventListener("abort", abort);
    // Cleanup can wait for in-flight work. It must not extend the caller's deadline.
    void task.destroy().catch(() => {});
  }
}

export async function validatePdf(
  bytes: Uint8Array,
  limits: PdfLimits,
): Promise<{ ok: true } | { ok: false; error: PdfErrorCode }> {
  try {
    await readPdf(bytes, limits, () => {});
    return { ok: true };
  } catch (error) {
    if (error instanceof PdfError) return { ok: false, error: error.code };
    throw error;
  }
}
