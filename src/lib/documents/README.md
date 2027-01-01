# PDF extraction and passage chunking

The server-only library accepts PDF bytes in a Node.js 22+ runtime. It has no storage, network, OCR, or database integration.

## Parser

[unpdf](https://github.com/unjs/unpdf) is MIT licensed and bundles Apache-2.0 PDF.js. The `unpdf/pdfjs` entry includes a serverless build that can extract text without native canvas or a separately deployed PDF.js worker asset. The `pdfjs-dist` legacy build supports Node but has an optional native canvas dependency and a separate worker module. We use the bundled entry directly for access to loading-task cancellation, individual page items, and PDF-defined page labels.

`validatePdf(bytes, limits)` checks file size, the initial `%PDF-` signature, the page count, and encryption. It opens the document and reads metadata. Page content streams are read during extraction. Password-protected documents and encryption that permits an empty password are both rejected. `extractPdf(bytes, limits)` checks the same limits, then returns a SHA-256 fingerprint, metadata, normalized pages, and the scanned heuristic. On rejection it throws a `PdfError` with the same error code as validation.

Supply `maxBytes` and `maxPages`. The parse deadline defaults to five seconds and can be set with `timeoutMs`. An optional abort signal cancels the loading task. Timeouts, aborts, and parse failures map to `malformed`. The deadline is cooperative because PDF.js uses an in-process worker shim. A synchronous parser step can delay timeout delivery until it yields. The library disables dynamic evaluation, font-face loading, system fonts, XFA, WASM, and worker fetching. It reads text and metadata without opening annotations, attachments, links, or document scripts. PDF and metadata strings are untrusted.

## Offsets and sizing

Pass the extraction fingerprint and pages in physical order to `chunkDocument`. Indexes are zero-based physical pages. A label is included only when PDF.js reports an explicit PDF page-label scheme.

The source string for offsets is `pages.map(page => page.text).join("\n\n")`. Offsets are zero-based UTF-16 code units in that string, with an exclusive end. The source substring at the reported offsets equals the passage text, including any intervening page separators. Passage ordinals count retained passages from zero. The ID is the first 32 hex characters of SHA-256 over the colon-delimited fingerprint, ordinal, and SHA-256 of the exact passage text.

The default target is 350 estimated tokens and the maximum is 512 estimated tokens. The estimate adds two special tokens, counts each ASCII letter or digit run at one token per three characters rounded up, counts ASCII punctuation individually, and uses UTF-8 byte counts for other non-whitespace characters. It intentionally overcounts many ordinary English words and Unicode text. WordPiece tokenization can still differ for uncommon ASCII words, so this estimate cannot certify model input length. The embedding caller should enforce the model limit with its tokenizer where available. Chunking favors paragraph ends near the target and repeats up to roughly 15% of the previous chunk by whole sentences when they fit. A sentence exceeding the cap is split at word boundaries when possible. Repeated exact text keeps its first passage. Recognized References content is excluded by default.

## Extraction limits

PDF.js emits glyphs in a best-effort reading order. Multiple columns may interleave, and tables, equations, rotations, missing font mappings, and ligatures can produce garbled or out-of-order text. Line gaps estimate paragraph boundaries. Hyphen joining can remove a real compound-word hyphen. Running headers and footers are removed only when an identical edge line occurs on more than half the pages and at least twice. Variable page numbers and headers may remain. Numbered and common standalone headings are heuristic, so unusual headings may go unclassified. The scanned flag means that a majority of normalized pages contain fewer than 20 non-whitespace code points. Sparse born-digital pages can also meet that threshold.

Regenerate deterministic synthetic fixtures with `node src/lib/documents/fixtures/make-fixtures.mjs`. Set `SCHOLARSTRATUM_PDF_TIMING=1` when running the document tests to print the three-page extraction time.
