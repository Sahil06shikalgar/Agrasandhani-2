# Agrasandhani

## What This Is

Agrasandhani is a tablet-first (iPadOS + Android tablet) research reading workspace rebuilt from StudySpace: PDF reading and annotation, PDF Studio tools, a spatial Workspace canvas with excerpt/idea cards and connections, and linked notes. It runs fully client-side (React + Vite + Capacitor) with local IndexedDB/localStorage persistence and no backend.

## Core Value

A researcher can read a PDF, extract evidence, connect ideas spatially, and export the resulting synthesis — without losing work and without a subscription.

## Requirements

### Validated

<!-- Shipped and confirmed valuable in v1.0 (all 24 tests green, tsc clean, production build + native sync verified). -->

- ✓ Email/password + demo/local-Gmail sign-in, profile settings, 5 reading themes — v1.0
- ✓ Project library: create/rename/duplicate/archive/delete, sample project, global search, JSON project package import/export — v1.0
- ✓ PDF Studio: organize/rotate/split/merge/watermark/image+text→PDF — v1.0
- ✓ PDF Reader: pdfjs rendering, zoom/pinch, in-PDF search, highlight/underline/ink/shapes/redaction, Pencil vs finger input isolation, undo/redo, annotated PDF export — v1.0
- ✓ Workspace canvas: excerpt + idea cards, curved labeled connections, freehand ink/eraser, auto-arrange, drag-drop from PDF, Workspace search — v1.0
- ✓ Notes with rich text, citations, ink overlay — v1.0
- ✓ Native iPad + Android tablet targets (Capacitor, share/filesystem, document open-in, icons, orientations) — v1.0
- ✓ v1.0 verification: `npx tsc --noEmit`, `npm run build`, `npx vitest run` (8 files / 24 tests), `cap sync` iOS+Android, `xcodebuild` — v1.0

### Active

<!-- v1.1 improvement milestone. Each requirement is mapped to a roadmap phase. -->

- [ ] **DATA-01**: User can export the entire library as one self-contained backup archive (workspaces, PDFs, layouts, export history)
- [ ] **DATA-02**: User can restore a backup archive with full validation; an invalid/corrupt archive never mutates existing data
- [ ] **DATA-03**: User can restore a backup into an empty/fresh library without duplicate sample projects or ID collisions
- [ ] **DATA-04**: PDF/Word project export includes idea cards, connections, workspace handwriting, and note handwriting
- [ ] **DATA-05**: Markdown project export includes ideas and connections as plain text, with no HTML markup in the file
- [ ] **DATA-06**: Storage write failures (quota exceeded) show an actionable message and preserve the open workspace state
- [ ] **DATA-07**: Uncaught render errors show a recovery screen with Reload and backup-download actions instead of a blank page
- [ ] **OCR-01**: User can run OCR on a scanned PDF page or whole document fully offline
- [ ] **OCR-02**: OCR text persists per document/page and survives reload
- [ ] **OCR-03**: OCR text is searchable from in-document search, cross-document search, and library search
- [ ] **OCR-04**: OCR runs off the main thread with progress and cancel controls
- [ ] **OCR-05**: User can send OCR text to the Workspace as an excerpt card
- [ ] **PERF-01**: Initial route JavaScript is at most 250 KB gzipped
- [ ] **PERF-02**: PDF Reader and PDF Studio load on demand, keeping pdfjs/pdf-lib out of the initial route chunk
- [ ] **PERF-03**: Reader page changes and canvas pan/zoom do not re-render unrelated cards/pages
- [ ] **PERF-04**: A repeatable bundle-budget check fails when the initial-route budget is exceeded
- [ ] **A11Y-01**: Every interactive control is keyboard-operable with a visible focus indicator
- [ ] **A11Y-02**: Modals trap focus, close on Escape, and restore focus to the trigger
- [ ] **A11Y-03**: Icon-only controls and toggles expose accessible names and state (`aria-label`, `aria-pressed`/`aria-selected`)
- [ ] **A11Y-04**: The app respects `prefers-reduced-motion` and all themes meet WCAG AA body-text contrast
- [ ] **SEC-01**: Passwords are stored with PBKDF2-SHA256 + per-user salt, with legacy hashes migrated on successful sign-in
- [ ] **SEC-02**: Corrupt or unreadable persisted user/session data is handled without crashing sign-in

### Out of Scope

<!-- Explicit boundaries with reasoning — prevents re-adding. -->

- Real cloud sync backend — no server in this repo; backup archive + OS share sheet (iCloud Drive/Google Drive) is the supported cross-device path
- Real-time multi-user collaboration — collaborators/share links remain local simulation markers; a backend would be required
- Subscriptions/paywalls — contradicts the product's core value
- In-app purchases / analytics / telemetry — no backend and privacy-first local app
- Replacing pdfjs-dist or pdf-lib — proven in v1.0; improvements are packaging, not replacement
- Native OCR (Vision/VisionKit) integration — would require platform-specific plugin work; offline web OCR keeps one codebase

## Context

- Brownfield codebase: complete v1.0 parity app (16.4k LOC across `src/`), 24 tests, single commit history.
- Source-of-truth docs: `.specify/specs/001-studyspace-tablet-app/spec.md` (functional parity), `AGENTS.md` (non-negotiables), `.specify/memory/constitution.md`.
- User research in parent folder (`MVP.docx`, `Pain points and use cases.docx`) identifies LiquidText pain points: handwriting export limitations, subscription-gated backup/sync, sluggish open/close, Markdown-only export, better-UI demand.
- Audit findings driving v1.1: export reports omit ideas/connections/handwriting (`buildHtmlReport` in `WorkspaceShell.tsx`); whole-library backup absent; quota errors swallowed (`commitWorkspaceImmediate`); dead OCR UI (`ocrResult` never populated); 1.16 MB JS entry (394 KB gzip); weak non-salted password hash (`hashPassword` in `storage.ts`); no error boundary.
- Existing patterns: context providers (`AuthContext`, `WorkspaceContext`), localStorage/IndexedDB helpers (`src/lib/storage.ts`), native export bridge (`src/lib/nativeExport.ts`), Vitest + Testing Library (`tests/`).

## Constraints

- **Tech stack**: React 18, TypeScript 5, Vite 5, Capacitor 6, pdfjs-dist 4.10.38, pdf-lib 1.17 — no framework change.
- **Platform**: iPadOS WKWebView + Android WebView + desktop web from one bundle; no Node APIs in app code.
- **Storage**: localStorage for workspace JSON/session, IndexedDB for PDF bytes; must stay functional offline and within iOS storage limits.
- **Branding**: shipped app is Agrasandhani; never reintroduce `studyspace_*` storage keys (`AGENTS.md`).
- **Verification**: every phase ends with `npx tsc --noEmit`, `npm run build`, `npx vitest run`; native-affecting phases also `npx cap sync`.
- **No backend**: features must work fully client-side.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Keep local-first architecture; no server | No backend exists; privacy and offline use are core | ✓ Good (v1.0) |
| PDF Studio uses pdf-lib + pdfjs-dist | Proven in v1.0; covers organize/split/merge/watermark | ✓ Good (v1.0) |
| Project packages are `.agrasandhani.json` with base64 PDFs | Simple, portable, no deps | ⚠️ Revisit — large files, no compression |
| Google OAuth is a config check only | No backend/secret; local Gmail mode suffices | ✓ Good (v1.0) |
| OCR left as dead UI in v1.0 | Scanned PDFs unsearchable; user-visible gap | ⚠️ Revisit — Phase 2 |
| Password hash is a fast non-salted hash | Acceptable for local demo only; weak at rest | ⚠️ Revisit — Phase 4 |

---
*Last updated: 2026-12-08 after v1.1 milestone bootstrap*
