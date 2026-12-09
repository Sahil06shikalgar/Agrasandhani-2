# Phase 3: Performance & Bundle Budget - Context

**Gathered:** 2026-12-08
**Status:** Ready for planning
**Source:** v1.0 build audit + v1.1 roadmap approval

<domain>
## Phase Boundary

Make the app start faster and keep interactive surfaces smooth:

1. Code-split the PDF Reader and PDF Studio so pdfjs/pdf-lib leave the entry chunk.
2. Enforce a repeatable 250 KB gzip initial-route budget.
3. Stop unrelated re-renders during reader page changes and canvas pan/zoom.

Out of scope: changing visual design, replacing libraries, native build-size reductions (icons/assets), server-side rendering.
</domain>

<decisions>
## Implementation Decisions

### Code splitting

- **D-01**: `PdfReader` and `PdfStudioModal` are loaded with `React.lazy` + `Suspense` at their usage sites (`WorkspaceShell`). Fallbacks reuse existing spinner/loading styles and reserve layout space (no layout shift).
- **D-02**: `vite.config.ts` uses `build.rollupOptions.output.manualChunks` to place `pdfjs-dist` and `pdf-lib` in named vendor chunks (`pdfjs`, `pdf-lib`). The PDF worker stays a separate asset via the existing `?url` import.
- **D-03**: Entry budget is measured on the built entry JS file (`dist/assets/index-*.js`) as gzip size. Current baseline: 1,166,094 bytes raw / 394,177 bytes gzip. Target: **≤ 250 KB gzip** (≤ 256,000 bytes).
- **D-04**: No behavior or feature removal. All existing tests must pass unchanged; new tests cover chunk boundaries only through static/build assertions (do not import heavy libs in test).

### Bundle budget check

- **D-05**: Add `scripts/check-bundle.mjs` that: finds `dist/assets/index-*.js`, gzips it with Node's `zlib.gzipSync`, prints raw/gzip KB, and exits non-zero if gzip > 256,000 bytes. Add `"bundle:check": "node scripts/check-bundle.mjs"` to `package.json`. CI/verification runs `npm run build && npm run bundle:check`.
- **D-06**: The check is deterministic and dependency-free (Node builtins only). It must fail with an actionable message naming the budget and the offending size.

### Render isolation

- **D-07**: Reader: `PdfPageView` is wrapped in `React.memo`. Page-change handlers in `PdfReader` must not recreate per-page props for non-visible pages; visible page props may change. No page component may re-render when the active page changes unless its `pageNumber` is the new/old active page.
- **D-08**: Canvas: `ExcerptCard` and `IdeaCard` are extracted as `React.memo` components with stable callbacks (refs/`useCallback`) so pan/zoom and pointer-move updates do not re-render every card. Pan/zoom must update transform via refs/rAF (the existing rAF approach is extended, not replaced).
- **D-09**: Verify isolation with a render-count harness test: instrument card/page components via a test wrapper or `React.Profiler`; simulate a pan and a page change; assert unrelated components do not render. If a harness proves brittle, assert the memo wrappers and stable-prop shapes via unit tests plus a manual profiler checklist — but do not skip PERF-03 verification.

### Compatibility

- **D-10**: Code splitting must work under Capacitor (`capacitor://localhost` / `https://localhost`): Vite relative base handling and worker URL must remain valid in the native build. Verify with `npm run build` and `npx cap sync` after changes.
- **D-11**: No new runtime dependencies. No changes to `target: 'es2022'`.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project rules
- `AGENTS.md` — verification commands, native targets
- `.specify/specs/001-studyspace-tablet-app/plan.md` — worker bundling decision and architecture constraints

### Implementation files
- `src/App.tsx` — screen router (Library is initial route; Reader/Studio must not be in it)
- `src/components/workspace/WorkspaceShell.tsx` — imports `PdfReader`, `PdfStudioModal`
- `src/components/reader/PdfReader.tsx` — pdfjs imports, worker URL, page rendering
- `src/components/reader/PdfPageView.tsx` — page component to memoize
- `src/components/workspace/WorkspaceCanvas.tsx` — cards, pan/zoom handlers, rAF transforms
- `vite.config.ts` — build config (`target: 'es2022'`)
- `package.json` — scripts (`build`, `test`) to extend with `bundle:check`
- `dist/assets/` — baseline measurements (index JS 1,166,094 raw / 394,177 gzip; worker 1,375,838 raw / 403,451 gzip)
- `tests/` — Vitest + Testing Library conventions; `tests/setup.ts`

### Platform
- `docs/BUILD_IPAD_AND_ANDROID.md` — native build/verification flow
- `capacitor.config.ts` — `webDir: 'dist'`, app id `com.agrasandhani`
</canonical_refs>

<specifics>
## Specific Ideas

- Vite `manualChunks` must not put React itself in the pdfjs chunk; keep React + app shell in the entry, pdfjs/pdf-lib in their own chunks.
- `pdf.worker.min.mjs` is already emitted as an asset (1.37 MB raw); do not inline it into JS.
- Use `React.lazy(() => import('./PdfReader'))` — the component files export named components; add `export default` or map the named export in the lazy factory.
- Existing loading fallback classes: reuse `loading-screen`/spinner classes from `app.css` if present; otherwise a minimal placeholder with the same surface color to avoid flash.
- The bundle check should ignore the worker and CSS; only the entry JS file(s) count toward PERF-01.
</specifics>

<deferred>
## Deferred Ideas

- Reducing the 403 KB gzip pdf.worker asset (e.g., custom build) — deferred; worker is loaded on demand and cached.
- Virtualizing the page list for 1000+ page PDFs — not needed for v1.1; revisit with real-world profiles.
- Preact/compat or React compiler migration — out of scope.
</deferred>

---

*Phase: 03-performance-bundle*
*Context gathered: 2026-12-08 via v1.0 build audit + roadmap approval*
