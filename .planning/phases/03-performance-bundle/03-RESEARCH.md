# Phase 3 Research — Performance & Bundle Budget

**Researched:** 2026-12-08
**Status:** Ready for planning
**Sources:** current `dist/` measurements, codebase import graph, Vite 5 docs, `03-CONTEXT.md`

## Baseline (measured on current working tree)

| Asset | Raw | Gzip |
|-------|-----|------|
| `dist/assets/index-*.js` (entry) | ~1.17 MB | **~394–401 KB** |
| `dist/assets/pdf.worker.min-*.mjs` | ~1.38 MB | ~403 KB |
| CSS | — | small |

Budget: entry ≤ **256,000 bytes gzip** (250 KB); target ~150–200 KB after splitting.

## Critical Finding: pdfjs/pdf-lib enter through two paths

`React.lazy` on `PdfReader` is **not sufficient**:

1. `WorkspaceShell` statically imports `PdfReader` and `PdfStudioModal` (`src/components/workspace/WorkspaceShell.tsx:22,26`).
2. `WorkspaceContext` statically imports `../lib/pdfStudio` (`src/context/WorkspaceContext.tsx:47`), and `pdfStudio.ts` imports **both** `pdf-lib` and `pdfjs-dist`. So pdfjs/pdf-lib stay in the entry chunk even if the reader/studio components are lazy.

Required changes:
- `WorkspaceShell`: `React.lazy` both components (named-export mapping).
- `WorkspaceContext`: replace the static `pdfStudio` import with dynamic imports inside `importPdfToProject` (lines ~784, ~789, ~942):
  ```ts
  const { imageFileToPdfBytes, inspectPdfDocument } = await import('../lib/pdfStudio');
  ```
  `buildTextPdfBytes` from `sampleData` is dependency-free; keep static.
- Grep gate: `grep -rn "from 'pdfjs-dist'\|from 'pdf-lib'" src` must only match files inside `src/lib/pdfStudio.ts`, `src/components/reader/*`, `src/components/studio/*` (all dynamically reachable).

## Code Splitting

### `WorkspaceShell`

```tsx
const PdfReader = React.lazy(() =>
  import('../reader/PdfReader').then((m) => ({ default: m.PdfReader }))
);
const PdfStudioModal = React.lazy(() =>
  import('../studio/PdfStudioModal').then((m) => ({ default: m.PdfStudioModal }))
);
```
- Wrap each `PdfReader` usage (three layout branches: phone, compact tablet, desktop split) in one shared `<Suspense fallback={<ReaderLoading />}>`. The fallback must reserve the pane height (`min-height: 320px`, `flex: 1`) to avoid layout shift.
- `PdfStudioModal` renders only when `studioOpenRequest` is set; wrap in `<Suspense fallback={null}>`.
- Reuse existing spinner classes: `.spinner` and `.empty-state` exist in `app.css`; do not add new visual language.
- `React.lazy` requires default export mapping — both components are named exports.

### `vite.config.ts`

```ts
build: {
  target: 'es2022',
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (id.includes('node_modules/pdfjs-dist')) return 'pdfjs';
        if (id.includes('node_modules/pdf-lib')) return 'pdf-lib';
      },
    },
  },
},
```
- React and app code stay in the entry; do not return `'vendor'` for generic node_modules (would just move bytes, not remove them).
- The pdf worker is referenced with `?url` and stays a separate emitted asset; `manualChunks` does not affect it.
- Keep `base` default (`/`) for Capacitor; tested root-relative worker URL already works on iOS/Android.

### Capacitor compatibility
- Relative dynamic-import chunks are loaded from `capacitor://localhost/assets/*.js` (iOS) and `https://localhost/assets/*.js` (Android), same as the current entry. `npx cap sync` copies `dist/` wholesale.
- Verify after split: `npm run build && npx cap sync`, then confirm `dist/assets` contains `pdfjs-*.js`, `pdf-lib-*.js`, and the worker `.mjs`.

## Bundle Budget Check (`scripts/check-bundle.mjs`)

Requirements (D-05/D-06):
- Node builtins only (`node:fs`, `node:path`, `node:zlib`, `node:url`).
- Find `dist/assets/index-*.js` (exactly one after Vite hashing); if zero or >1, exit non-zero with a clear message.
- `gzipSync(readFileSync(file)).length`; print raw KB and gzip KB; threshold 256,000.
- Export pure helpers for tests:
  ```js
  export const BUDGET_BYTES = 256_000;
  export function gzipSizeOfFile(filePath): number;
  export function findEntryAsset(distDir = 'dist'): string;
  export function checkBudget(distDir = 'dist'): { file, rawBytes, gzipBytes, ok };
  ```
- CLI guard:
  ```js
  if (import.meta.url === pathToFileURL(process.argv[1]).href) { ... process.exit(ok ? 0 : 1); }
  ```
- Failure message example: `Bundle budget exceeded: dist/assets/index-abc.js is 301.4 KB gzip (budget 250.0 KB / 256000 bytes). Split more code or raise the budget deliberately.`
- `package.json`: `"bundle:check": "node scripts/check-bundle.mjs"`.
- Do not gzip the worker or CSS; only the entry JS counts.

## Render Isolation

### Reader (`PdfPageView`)
- `PdfPageView` is a named `React.FC` (`src/components/reader/PdfPageView.tsx:204`). Wrap:
  ```ts
  export const PdfPageView = React.memo(function PdfPageView(props: PdfPageViewProps) { ... });
  ```
  Keep the props interface unchanged; no `React.memo` custom comparator unless profiling proves prop churn.
- `PdfReader` maps `pageCount` pages and passes:
  - `annotations={docAnnotations.filter(...)}` — **new array every render**. This defeats memo for every page on any reader state change. Fix: build `annotationsByPage` with `useMemo` keyed on `activeWorkspace.annotations` + `activeDoc.id`.
  - Callbacks: many inline arrows (`onFinishInkStroke`, `onPageTextExtracted`, `onSelectText`, …). Extract with `useCallback` where they don't depend on per-page values; where a page number is needed, pass the page number to the callback instead of currying.
  - `pageText` comes from `pageTextsRef` (stable string per page after extraction) — okay.
  - `searchQuery` changes only while searching — acceptable.
- Page changes (`goToPage`) must not change identity of any of the above props for non-visible pages. `activeSearchPage`/`pulsingAnnotationId` are per-page booleans; only two pages change. That is allowed by D-07.

### Canvas (`WorkspaceCanvas`)
- Cards are rendered inline twice (canvas + list view). Extract the **canvas** card markup into `src/components/workspace/WorkspaceCard.tsx`:
  - `export const ExcerptCardNode = React.memo<ExcerptCardNodeProps>(...)`
  - `export const IdeaCardNode = React.memo<IdeaCardNodeProps>(...)`
- Props must be primitives + stable references: `card` object, `indexLabel`, `isSelected`, `isConnectTarget`, `isConnectable`, `isFocused`, `isConnectArmed`, `onPointerDown`, `onConnectPick`, `onPortPointerDown`, `onDelete`, `onComment`, `onJump`, `onAudioChange`, `setCardRef`.
- In `WorkspaceCanvas`, wrap handlers in `useCallback` and use the existing `cardRefs` map; do not pass `zoom` into card components (cards scale via the parent CSS `transform`), so pan/zoom state changes do not invalidate card props.
- Zoom currently calls `setZoom(nextZoom)` (`WorkspaceCanvas.tsx:252`), re-rendering the Canvas. Memoized cards with unchanged props will bail out; the stage transform still updates. This meets PERF-03 without a risky ref rewrite.
- List view can stay inline (it is not the pan/zoom surface).

### Verification harness (D-09)
- `React.Profiler` harness in `tests/renderIsolation.test.tsx`:
  - Render 3 memoized card nodes with a parent that changes `zoom`-like state (not passed to cards). Assert `onRender` counts for cards stay at 1.
  - Change one card object; assert only that card increments.
  - Assert `PdfPageView` is memoized: `expect((PdfPageView as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'))`.
  - Static assertions on `PdfReader.tsx` source: contains `React.memo`, `useMemo` for `annotationsByPage`, and `WorkspaceShell.tsx` contains `React.lazy` + `Suspense` (read file text; no heavy imports).
- Do not import `pdfjs-dist` in tests.

## Pitfalls

1. **`manualChunks` ordering**: match `pdfjs-dist` before `pdf-lib`; ids contain `node_modules/pdfjs-dist/...` and `node_modules/pdf-lib/...` — no overlap.
2. **Lazy fallback layout shift**: reserve `flex: 1` / `min-height` on the reader pane; otherwise the split layout jumps while loading.
3. **Studio modal unmount**: `PdfStudioModal` is conditionally rendered; `Suspense` around it must be inside the same condition so the chunk loads only when opened.
4. **Dynamic import in Context**: `importPdfToProject` is async already; add `await import(...)` at each call site, not at module scope. Do not convert `buildTextPdfBytes`.
5. **Vitest**: importing `vite.config.ts` to test `manualChunks` works (plain object), but avoid importing components in bundle tests.
6. **Hash naming**: entry file name changes every build; the checker must glob `index-*.js`, not hardcode.
7. **Existing tests**: `tests/ui.test.tsx` renders `App` and opens a workspace; lazy Reader means the PDF pane may suspend. Keep the fallback synchronous and assert on non-reader UI (existing tests do). If a test needs the reader, use `await screen.findBy…`.

## Expected Outcome

- Entry chunk drops to ~120–180 KB gzip (React + shell + library/canvas/notes).
- `pdfjs` chunk ~250–300 KB gzip; `pdf-lib` chunk ~50–80 KB gzip; both loaded on demand.
- `npm run bundle:check` prints sizes and exits 0; CI can gate on it.

## Threat Notes

- Dynamic chunk URLs are same-origin app assets; no remote code loading. Keep all chunks under `assets/` in `dist`.
- No new dependencies, no CDN, no `integrity` changes.
- Budget script is read-only; it must not follow symlinks outside `dist` (resolve and prefix-check).
