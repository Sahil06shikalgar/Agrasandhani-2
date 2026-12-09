# Phase 2: Scanned-PDF OCR - Context

**Gathered:** 2026-12-08
**Status:** Ready for planning
**Source:** v1.0 audit (dead OCR UI) + v1.1 roadmap approval

<domain>
## Phase Boundary

Make scanned PDFs usable offline:

1. Run OCR on a scanned page or a whole document without network access.
2. Persist OCR text so it survives reload.
3. Include OCR text in in-document, cross-document, and library search.
4. Let users send OCR text to the Workspace as an excerpt card.

Out of scope: OCR overlay on the PDF page (selectable text layer), handwriting OCR, native VisionKit integration, non-English languages beyond `eng` in v1.1.
</domain>

<decisions>
## Implementation Decisions

### Engine & offline packaging

- **D-01**: OCR must run fully offline. No CDN/runtime download. All engine assets (worker script, wasm core, `eng` traineddata) are served from `public/ocr/` or bundled as URL assets. Research must validate the library choice; `tesseract.js` v5/v6 is the default candidate.
- **D-02**: OCR runs inside a dedicated Web Worker. The main thread must stay responsive; a single document OCR processes pages sequentially (concurrency 1) to bound memory on iPad.
- **D-03**: If the engine cannot initialize (missing asset, wasm unsupported), show an actionable inline error in the OCR panel and keep all other reader functions working.

### Data model & persistence

- **D-04**: Add an IndexedDB object store `ocr_text` in `agrasandhani_db`. Bump `DB_VERSION` from 1 to 2 with an `onupgradeneeded` branch that creates the store if absent (existing `pdf_files` store preserved).
- **D-05**: Store key is `${documentId}::${pageNumber}`; value is `{ documentId, pageNumber, text, engine, engineVersion, createdAt, updatedAt }`. OCR text is never stored in localStorage (size).
- **D-06**: Results save incrementally after each page, so cancelling keeps completed pages. Re-running OCR overwrites that page's record with `updatedAt`.

### UI & interaction

- **D-07**: Replace the unreachable `ocrResult` state in `PdfReader` with a persisted OCR panel. The panel shows: page number, extracted text (selectable/copyable), Copy button, "Send to Workspace" button, and status/progress while running.
- **D-08**: Add OCR actions to the reader for scanned documents: "OCR this page" and "OCR whole document" with a progress indicator (page X of Y) and a Cancel button. Show a hint for documents where `isScanned` is true.
- **D-09**: Cancelling stops further pages, keeps completed pages, and returns the UI to idle with a message ("Stopped after N of M pages").
- **D-10**: "Send to Workspace" creates an `ExcerptCard` with `documentId`, `pageNumber`, `text = OCR text` (trimmed), color from user default, `annotationId` undefined, and `rects: []`. It must appear on the Workspace canvas immediately and be persisted.

### Search integration

- **D-11**: In-document search (`searchScope === 'doc'`) must include OCR text for pages whose native `pageTexts` entry is empty (fallback, not duplicate).
- **D-12**: Cross-document search (`searchScope === 'all'`) must include OCR text for documents where native extraction yields no text (scanned docs).
- **D-13**: Library search (`searchAllProjects` in `WorkspaceContext`) must include OCR text hits with a new result kind `'ocr'`, title = document title, snippet around the match, plus `documentId` and `pageNumber`. The Library UI renders an "OCR text" label for this kind.
- **D-14**: Search results from OCR must navigate to the exact page using the existing `jumpToLocation` mechanism.

### Safety

- **D-15**: OCR text is untrusted display content: render as text nodes (never `dangerouslySetInnerHTML`), and escape it in exported reports/packages as normal JSON strings.
- **D-16**: Opening/closing the OCR panel must not trigger re-render storms in `PdfPageView`; state lives in `PdfReader` and only the panel consumes OCR updates.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project rules
- `AGENTS.md` — branding, storage keys, verification commands
- `.specify/specs/001-studyspace-tablet-app/spec.md` §4 — reader behavior and scanned PDF handling (`isScanned`)

### Implementation files
- `src/lib/storage.ts` — `openPdfDatabase`, `DB_VERSION`, IndexedDB store creation pattern
- `src/context/WorkspaceContext.tsx` — `searchAllProjects`, `saveExcerpt`, `inspectPdfDocument` (sets `isScanned`), `importPdfToProject`
- `src/components/reader/PdfReader.tsx` — dead `ocrResult` state (~line 160), search effect (~lines 560–640), search UI (~1950–2110), toolbar
- `src/components/reader/PdfPageView.tsx` — `isScannedDoc`, `hasSelectableText` behavior
- `src/components/workspace/WorkspaceCanvas.tsx` — excerpt card rendering and `saveExcerpt` usage
- `src/components/library/LibraryScreen.tsx` — global search result rendering (add OCR kind)
- `src/types/agrasandhani.ts` — `GlobalSearchResult`, `ExcerptCard`, `ProjectDocument`
- `tests/setup.ts` — IndexedDB shim; extend for new store
- `tests/pdfStudio.test.ts`, `tests/projectSearch.test.ts` — lib test conventions

### Platform
- `docs/BUILD_IPAD_AND_ANDROID.md` — native build/verification flow
- `public/` — static assets served by Vite; place OCR assets here unless bundled
</canonical_refs>

<specifics>
## Specific Ideas

- The v1.0 code already detects `isScanned` during import; use that signal to surface OCR actions without new PDF analysis.
- `ocrResult` currently exists but is never set — do not leave two competing OCR states. Replace it.
- Keep the OCR panel visually consistent with existing reader tool panels; use existing CSS tokens, no new design language.
- Page text cache (`pageTextsRef`) is per-reader-session; OCR persistence is separate and must not be cleared on navigation.
- iOS WKWebView memory: terminate the worker between document runs, and cap stored text length per page if the engine returns pathological output (e.g., 100 KB).

</specifics>

<deferred>
## Deferred Ideas

- OCR text layer overlaid on the page for native text selection — v2 or later; panel-only in v1.1.
- Additional languages (`hin`, `fra`, etc.) — v2; v1.1 ships `eng` only.
- Native VisionKit OCR (NATV-01) — Out of Scope, see PROJECT.md.
</deferred>

---

*Phase: 02-scanned-pdf-ocr*
*Context gathered: 2026-12-08 via v1.0 audit + roadmap approval*
