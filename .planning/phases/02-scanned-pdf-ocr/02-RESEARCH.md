# Phase 2 Research — Scanned-PDF OCR

**Researched:** 2026-12-08
**Status:** Ready for planning
**Sources:** tesseract.js/tesseract.js-core package inspection (npm), Vite/Capacitor URL behavior, codebase inspection, `02-CONTEXT.md`

## Engine Decision

| Component | Choice | Version | Facts |
|-----------|--------|---------|-------|
| OCR library | `tesseract.js` | `6.0.1` | Mature browser worker API; v7 exists but asset layout/API changed; pin 6.0.1 for a deterministic offline asset set |
| WASM core | `tesseract.js-core` | `6.1.2` | `tesseract-core-simd-lstm.wasm.js` + `.wasm` (SIMD+LSTM); `tesseract-core-lstm.wasm.js` + `.wasm` fallback |
| Language data | `eng.traineddata.gz` | `4.0.0` | 2.8 MB from `https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz`; `_best_int` is 10 MB and unnecessary for v1.1 |
| Worker script | `tesseract.js/dist/worker.min.js` | 6.0.1 | ~109 KB; spawned by tesseract.js itself (dedicated worker) |
| Build copy | `scripts/copy-ocr-assets.mjs` | — | Idempotent copy from `node_modules` into `public/ocr/`; run in `predev` and `prebuild` |

### Asset layout

```
public/ocr/
├── worker.min.js
├── tesseract-core-simd-lstm.wasm.js   (~3.95 MB)
├── tesseract-core-simd-lstm.wasm      (~2.87 MB)
├── tesseract-core-lstm.wasm.js        (~3.95 MB)
├── tesseract-core-lstm.wasm           (~2.87 MB)
└── lang/eng.traineddata.gz             (~2.8 MB, committed)
```

- `.wasm.js` glue **fetches the sibling `.wasm`** (Emscripten `locateFile`); copying only the JS file breaks OCR. Copy both.
- Do **not** copy the SIMD-only or non-LSTM cores; tesseract.js selects `${corePath}/tesseract-core-simd-lstm.wasm.js` then falls back to `${corePath}/tesseract-core-lstm.wasm.js`.
- Engine files are build artifacts: gitignore them under `public/ocr/` and let `predev`/`prebuild` copy. `eng.traineddata.gz` is not in `node_modules`; the executor downloads it once and commits it so the repo remains offline-capable.
- `public/` files are emitted at the dist root; root-relative URLs work on web and under Capacitor (`capacitor://localhost/ocr/...` on iOS, `https://localhost/ocr/...` on Android). Keep Vite `base` at default `/`.

### Worker configuration

```ts
import { createWorker } from 'tesseract.js';
const base = import.meta.env.BASE_URL; // '/'
const worker = await createWorker('eng', 1 /* OEM.LSTM_ONLY */, {
  workerPath: `${base}ocr/worker.min.js`,
  corePath: `${base}ocr`,
  langPath: `${base}ocr/lang`,
  workerBlobURL: false,        // critical: blob workers break relative core/wasm paths on WKWebView
  logger: (m) => onLog(m),     // { status, progress }
});
```

- `createWorker` already runs recognition in a dedicated Web Worker; the main thread only rasterizes pages and forwards canvases. This satisfies D-02 without hand-writing a second worker.
- `workerBlobURL: false` requires the worker script to be same-origin. `public/ocr/worker.min.js` is.
- `worker.terminate()` on cancel/end; recreate per run. Never keep a worker alive between documents (iPad memory).
- Cancel mid-page: set a cancel flag and call `worker.terminate()`; the pending `recognize` rejects, catch it and return the partial result set. Completed pages were saved incrementally.
- If `createWorker` throws (missing asset / wasm unsupported), surface `OcrEngineError` with the underlying message; reader remains functional.

### Page rasterization

```ts
async function renderPageToCanvas(pdfDoc: PDFDocumentProxy, pageNumber: number, scale = 2): Promise<HTMLCanvasElement>
```
- `const page = await pdfDoc.getPage(pageNumber); const viewport = page.getViewport({ scale });`
- create canvas, `await page.render({ canvasContext, viewport }).promise`.
- Cap the long edge at ~2400 px to bound memory (scale = min(2, 2400 / max(width, height))).
- After `recognize`, set `canvas.width = canvas.height = 0` to release memory.

## Data Model & Persistence

### Storage changes (`src/lib/storage.ts`)

```ts
export const DB_VERSION = 2;
export const OCR_STORE = 'ocr_text';

req.onupgradeneeded = () => {
  const db = req.result;
  if (!db.objectStoreNames.contains(PDF_STORE)) db.createObjectStore(PDF_STORE);
  if (!db.objectStoreNames.contains(OCR_STORE)) db.createObjectStore(OCR_STORE);
};
req.result.onversionchange = () => req.result.close();
```
- Export `closePdfDatabaseForTests()` that closes and nulls the cached `dbPromise` so tests can reopen at v2.
- `openPdfDatabase` must not reject when upgrading from a v1 DB that already had `pdf_files`.

### OCR record

```ts
export interface OcrPageRecord {
  documentId: string;
  pageNumber: number;
  text: string;
  engine: 'tesseract.js';
  engineVersion: '6.0.1';
  createdAt: string;
  updatedAt: string;
}
// key: `${documentId}::${pageNumber}`
```
- `saveOcrPage` (cap `text` at 100 000 chars), `loadOcrPage`, `loadOcrDocument(documentId)` (scan `getAll()` and filter), `loadAllOcrRecords()`, `deleteOcrDocument`.
- Text is never stored in localStorage.

### Synchronous search index

`searchAllProjects` is synchronous and called during render (`LibraryScreen` line ~114). IndexedDB is async, so:
- Module-level cache in `ocrStorage.ts`: `let cache: OcrPageRecord[] | null`, with `hydrateOcrCache()` (async `getAll`), `getCachedOcrRecords()` (sync), `upsertOcrCache(record)`, `__resetOcrCacheForTests()`.
- `saveOcrPage` updates the cache so a freshly OCR'd page is searchable immediately.
- `WorkspaceProvider` calls `void hydrateOcrCache()` in an effect on mount/user change.
- Pure matcher `findOcrMatches(records, query)` (lowercase, max 30 hits, 120-char snippet) lives in `src/lib/ocrSearch.ts` and is unit-tested.

## Reader Integration

`src/components/reader/PdfReader.tsx`:
- Remove `ocrResult` state (~line 160) and its panel (~1979–2025) — it is never set anywhere.
- Add `ocrPanel` state `{ pageNumber, text } | null`, `ocrRun` state `{ total, current, status, progress } | null`, `ocrError`.
- Toolbar (scanned docs only, `activeDoc.isScanned`): buttons “OCR page” and “OCR document”, plus a Cancel button while `ocrRun` is active; progress text “Page X of Y — recognizing 42%”.
- Run loop lives in `src/lib/ocrRunner.ts` so it is testable without React:

```ts
export interface OcrRunnerDeps {
  renderPage(pdfDoc, pageNumber): Promise<HTMLCanvasElement>;
  createWorker(onProgress): Promise<OcrWorkerLike>;
  recognize(worker, canvas): Promise<string>;
  terminate(worker): Promise<void>;
  savePage(record): Promise<void>;
  now(): Date;
}
export async function runOcrDocument(opts: {
  pdfDoc; documentId; pages: number[]; deps; onProgress; shouldCancel(): boolean;
}): Promise<{ completed: number; total: number; cancelled: boolean; errors: string[] }>;
```
- Sequential pages, concurrency 1; save after each page; check `shouldCancel()` before each page and after terminate; always terminate in `finally`.
- `OcrPanel.tsx`: renders text as a text node (`white-space: pre-wrap`, selectable), Copy (clipboard with `document.execCommand` fallback), Send to Workspace, Close, `role="status"` progress. No `dangerouslySetInnerHTML` (D-15).
- Send: `saveExcerpt({ documentId, pageNumber, text, color: activeColor, rects: [] })`; then `setDesktopRightTab('workspace')` / `setMobileTab('workspace')` exactly like the old dead panel did. `saveExcerpt` trims text and defaults canvas coordinates.
- Copy: `navigator.clipboard?.writeText(text)` with fallback hidden textarea; show “Copied” status.

## Search Integration

### Types (`src/types/agrasandhani.ts`)
- `GlobalSearchResult.kind` gains `'ocr'`; `documentId` + `pageNumber` already exist.

### In-document / cross-document (`PdfReader`)
Current effect (~537–631):
- `searchScope === 'doc'`: iterates `pageTextsRef` pages; add fallback: `const ocr = ocrByPage.get(p)` when native text is empty.
- `searchScope === 'all'`: extracts text via pdfjs for every doc; after the page loop, if the doc's extracted text is empty, search persisted OCR records for that doc (`loadOcrDocument(doc.id)`).
- `SearchMatch.source` gains `'ocr'`; chips show `[OCR]` prefix; `navigateToSearchMatch` already jumps by `documentId`/`pageNumber`.

Efficient approach: extract a pure helper in `src/lib/ocrSearch.ts`:
```ts
export function mergeOcrText(nativeText: string, ocrText: string | undefined): string;
export function findMatchesInText(text, query): Array<{ index: number; snippet: string }>;
```
Use it in both scopes; avoids duplicating snippet math.

### Library (`WorkspaceContext.searchAllProjects` + `LibraryScreen`)
- In the `for (const doc of ws.documents)` loop, after title/tag hits, query `findOcrMatches(getCachedOcrRecords(), q)` filtered by `record.documentId === doc.id`; push `{ kind: 'ocr', title: doc.title, snippet, documentId, pageNumber }`.
- `LibraryScreen` hit click currently only `openProject(hit.projectId)`. Change to:
  ```ts
  openProject(hit.projectId);
  if (hit.documentId) jumpToLocation(hit.documentId, hit.pageNumber ?? 1);
  ```
  (`openProject` clears `jumpTarget` first; calling `jumpToLocation` after in the same handler wins.)
- Badge label: map `'ocr'` → “OCR text” (keep other kinds as-is). Cap results at 30 (existing `slice(0, 30)`).

## Test Strategy

Extend `tests/setup.ts` fake IDB:
- `storeNames` initial set `['pdf_files', 'ocr_text']`.
- Add `getAll()` returning `Array.from(storeMap.values())` asynchronously via `queueMicrotask`.
- Keep `put/get/delete`.

Tests:
- `tests/ocrStorage.test.ts` — DB v2 upgrade creates `ocr_text`; save/load/overwrite `updatedAt`; 100 KB cap; cache hydration/upsert; document grouping.
- `tests/ocrRunner.test.ts` — fake deps: 3 pages, progress order, saves after each page, cancel after page 2 keeps 2 records and terminates worker, recognition error records error and continues, worker always terminated.
- `tests/ocrPanel.test.tsx` — text rendered as text (no HTML), copy calls clipboard, send calls `saveExcerpt` with expected payload, close.
- `tests/ocrSearch.test.ts` — matcher snippets; `searchAllProjects` includes `kind:'ocr'` with correct doc/page; library click navigates; reader merge helper prefers native text and falls back to OCR.
- Existing 24 tests must remain green: `npx vitest run`.

## Pitfalls

1. **`tesseract.js` is ESM-only in v6** (`tesseract.esm.min.js`); import `{ createWorker }` works with Vite. Do not import the UMD bundle.
2. **Worker asset path under Vitest**: never import `tesseract.js` in unit tests; mock `ocrEngine`. The package's Node path pulls `node-fetch`/worker_threads and is irrelevant to browser behavior.
3. **WASM MIME type**: Vite serves `.wasm` as `application/wasm`; Capacitor copies the file into the app bundle. Do not rename `.wasm`.
4. **`workerBlobURL: true` (default)** creates a blob worker whose `importScripts` resolves relative to `blob:` — breaks offline core loading. Set `false`.
5. **Language caching**: tesseract.js caches traineddata in IndexedDB (`tesseract.js` cache). First run loads 2.8 MB from `public/ocr/lang`; later runs are local. Offline guarantee still holds because the source is bundled.
6. **iOS memory**: terminate the worker after each run; cap raster scale; null canvases.
7. **Search effect dependency**: adding OCR loads inside the existing effect must keep the `cancelled` guard; async `loadOcrDocument` results must not set state after unmount.
8. **No `dangerouslySetInnerHTML`** for OCR text; export uses JSON escaping and the Phase 1 HTML sanitizer.

## Threat Notes

- OCR output is untrusted text (scanned documents can contain injection payloads). Render as text nodes; escape in exports.
- Large/scanned PDFs can exhaust memory → sequential pages, scale cap, worker termination, 100 KB text cap.
- Persisted OCR lives in IndexedDB only; no network calls. Missing assets fail closed with an inline error, never a CDN fallback.
- Zip/backup (Phase 1) includes OCR? D-01 backup format does not list OCR. Out of scope for v1.1; note: OCR reprocessable. Do not silently add fields.
