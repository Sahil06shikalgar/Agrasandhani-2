# Phase 1: Backup, Restore & Export Fidelity - Context

**Gathered:** 2026-12-08
**Status:** Ready for planning
**Source:** v1.0 audit + v1.1 roadmap approval

<domain>
## Phase Boundary

Deliver trustworthy data ownership for the shipped app:

1. A single self-contained backup archive of the signed-in user's entire library, restorable on any device.
2. Project exports that faithfully include what the workspace actually contains — ideas, connections, and handwriting, not just notes and excerpts.
3. Resilience when persistence fails (quota) and when rendering crashes (error boundary).

Out of scope: cloud sync, real-time collaboration, changes to PDF annotation/studio capabilities.
</domain>

<decisions>
## Implementation Decisions

### Backup format & scope

- **D-01**: Backup is a single file named `<library>-agrasandhani-backup.zip` (or `.agrasandhani-backup` with ZIP mime) using a ZIP container. Layout:
  - `manifest.json` — `{ format: "agrasandhani-backup-v1", appVersion, exportedAt, sourceUserId, projects: [{ id, title, workspacePath, layoutPath?, pdfs: [{ docId, fileName, byteLength, sha256 }] }] }`
  - `projects/<projectId>/workspace.json` — raw `WorkspaceData` JSON
  - `projects/<projectId>/layout.json` — optional layout JSON (`splitLeftPercent`, `desktopRightTab`)
  - `projects/<projectId>/pdfs/<documentId>.pdf` — original PDF bytes for every document with `fileLocation` starting `indexeddb://`
- **D-02**: Backup includes all signed-in user projects (active + archived), their workspaces, PDFs, layouts, and workspace-embedded export history/notifications. It MUST NOT include stored credentials (`agrasandhani_users_v2`), session tokens, or theme/global settings.
- **D-03**: Use a small ESM-compatible ZIP library (`fflate` preferred; chosen by research) or a minimal stored-ZIP writer if research rejects the dependency. No server calls. Archive generation must stream/chunk base64 conversion to avoid one giant string for large libraries.

### Restore semantics

- **D-04**: Restore validates `manifest.json` (format string, project entries, per-file `byteLength` and `sha256`) BEFORE writing anything. Any validation failure aborts with a specific error and leaves localStorage/IndexedDB byte-for-byte unchanged.
- **D-05**: Restore is merge-only (no destructive replace): every entity ID is remapped (project, document, annotation, excerpt, idea, connection, note, notification, export history) and PDF bytes are written under new IndexedDB keys. `ownerId` becomes the current signed-in user. Restoring into an empty library works; restoring into a populated library adds projects without touching existing ones.
- **D-06**: After a successful restore, sample-project seeding must not create duplicates. If the user has projects (restored), `ensureUserProjectsSeeded` must leave them alone; if the backup included a sample project, it appears as a normal restorable project with remapped IDs.

### Export fidelity

- **D-07**: PDF/Word export (`buildHtmlReport`) includes, in this order: project header, Notes (rich text), note handwriting images, Idea cards (title, body, color), Connections (source label → target label with relationship label), Collected Excerpts, and a workspace snapshot image.
- **D-08**: The workspace snapshot is rendered from stored data (`workspaceInk`, cards, connections) onto an offscreen `<canvas>` — never a DOM screenshot. It must include card rectangles with titles, curved connections with labels, and ink strokes, scaled to fit content bounds at ≥1200 px wide. Render code lives in `src/lib/workspaceSnapshot.ts` and is unit-testable with the existing canvas-less test setup (guard `getContext`).
- **D-09**: Note handwriting (`NoteItem.inkStrokes`) is rendered per note to a PNG data URL with the same stroke-rendering helper and embedded above/below that note's text. Notes with no ink produce no image.
- **D-10**: Markdown export is pure plain text (no HTML tags): sections `# title`, `## Notes`, `## Ideas`, `## Connections`, `## Excerpts`. If a note/workspace contains handwriting, append a line `_Handwriting: N strokes (see PDF/Word export for the rendered image)._` rather than embedding markup.

### Resilience

- **D-11**: Storage write failures (QuotaExceededError or IndexedDB errors) must surface a visible, dismissible banner with concrete actions: "Export backup", "Manage PDFs/delete a project", and must NOT clear the in-memory workspace. `syncState: 'error'` alone is insufficient.
- **D-12**: A React error boundary wraps `AppRouter` (inside providers, outside screens). On crash it shows: project title if available, Reload button (`window.location.reload()`), and Download Backup button that calls the same backup generator with the persisted session user. No blank screen.

### UI placement

- **D-13**: Library screen gets a "Backup & Restore" area (or menu) with two actions: "Download full backup" and "Restore from backup" (file input accepting the backup extension/zip). Existing per-project export stays unchanged. Use existing CSS tokens/classes; no new visual language.
- **D-14**: The export modal gains a short note that PDF/Word now include handwriting and the workspace snapshot; export history records `Project Package (.json)` and the existing formats unchanged.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project rules
- `AGENTS.md` — branding, storage keys (`agrasandhani_db`, `agrasandhani_*_v2`), verification commands, never touch `app-debug.apk`
- `.specify/memory/constitution.md` — engineering constitution
- `.specify/specs/001-studyspace-tablet-app/spec.md` §2, §6 — library import/export and share/export behavior

### Implementation files
- `src/lib/storage.ts` — localStorage keys, IndexedDB helpers, `saveWorkspaceData`, `hashPassword`
- `src/lib/nativeExport.ts` — web `<a download>` + Capacitor Filesystem/Share bridge
- `src/context/WorkspaceContext.tsx` — `exportProjectPackage`, `importProjectPackage` (ID remapping pattern to mirror), `commitWorkspaceImmediate` (save error handling), `ensureUserProjectsSeeded`
- `src/components/library/LibraryScreen.tsx` — import/export UI, file inputs, banner pattern
- `src/components/workspace/WorkspaceShell.tsx` — `buildHtmlReport`, export modal, export history
- `src/components/notes/NoteEditor.tsx` — note ink overlay and `NoteItem.inkStrokes`
- `src/components/workspace/WorkspaceCanvas.tsx` — how workspace ink/cards/connections are drawn (for snapshot fidelity)
- `src/types/agrasandhani.ts` — `WorkspaceData`, `NoteItem`, `WorkspaceInkStroke`, `CardConnection`, `IdeaCard`, `ExcerptCard`
- `src/App.tsx` — router that needs the error boundary
- `tests/setup.ts` — jsdom canvas may be absent; guard rendering helpers
- `tests/pdfStudio.test.ts`, `tests/migration.test.ts` — test conventions for libs

### Platform
- `docs/BUILD_IPAD_AND_ANDROID.md` — native build/verification flow
- `capacitor.config.ts` — app id `com.agrasandhani`, webDir `dist`
</canonical_refs>

<specifics>
## Specific Ideas

- Whole-library backup is the feature the LiquidText pain-point research called out: "backup and syncing require a purchase or subscription." Our answer is a free, local, portable archive.
- Handwriting export is the other explicit pain point: "no good export of handwriting." The snapshot must visibly render ink — do not substitute a text description.
- Keep the existing `.agrasandhani.json` single-project package import path working unchanged (backward compatibility).
- Restore must be safe to run twice: second restore of the same archive adds a second remapped copy, never overwrites.
</specifics>

<deferred>
## Deferred Ideas

- Automatic cross-device sync (needs backend) — Out of Scope, see PROJECT.md
- Editable SVG/vector workspace export — v2 (EXP-01)
- Encryption/password protection for backup archives — not in v1.1; note as future if research surfaces a cheap option
</deferred>

---

*Phase: 01-backup-export-fidelity*
*Context gathered: 2026-12-08 via v1.0 audit + roadmap approval*
