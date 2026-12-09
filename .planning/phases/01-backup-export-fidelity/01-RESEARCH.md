# Phase 1 Research — Backup, Restore & Export Fidelity

**Researched:** 2026-12-08
**Status:** Ready for planning
**Sources:** codebase inspection, npm registry, GSD locked decisions `01-CONTEXT.md`

## Standard Stack

| Need | Choice | Version | Why |
|------|--------|---------|-----|
| ZIP container | `fflate` | `0.8.4` | ESM, tree-shakeable, ~8 KB + 3 KB ZIP code, sync + async APIs, no Node builtins, works in WKWebView/Android WebView |
| SHA-256 | WebCrypto `crypto.subtle.digest` primary, pure-JS fallback | — | `crypto.subtle` is **not guaranteed** under Capacitor iOS `capacitor://localhost` (custom scheme is not a secure context). A ~120-line fallback keeps backups working on iPad. |
| File save | existing `exportBinaryFile` (`src/lib/nativeExport.ts`) | — | Already writes to Capacitor cache + Share sheet, falls back to `<a download>` |
| Base64 | none for the archive | — | fflate accepts `Uint8Array` directly. Do **not** base64 whole PDFs (memory blowup). Base64 is only used inside per-project `.agrasandhani.json` export, which already exists. |

Rejected: `jszip` (larger, streams Node buffers), `adm-zip` (Node-only), custom ZIP writer (no need; fflate is small).

### Asset formats (locked by D-01)

```
<library-slug>-agrasandhani-backup.zip
├── manifest.json
├── projects/<projectId>/workspace.json
├── projects/<projectId>/layout.json        (optional)
└── projects/<projectId>/pdfs/<docId>.pdf
```

`manifest.json`:
```json
{
  "format": "agrasandhani-backup-v1",
  "appVersion": "1.1.0",
  "exportedAt": "2026-12-08T…",
  "sourceUserId": "usr_…",
  "projects": [{
    "id": "proj_…",
    "title": "…",
    "workspacePath": "projects/proj_…/workspace.json",
    "layoutPath": "projects/proj_…/layout.json",
    "pdfs": [{ "docId": "doc_…", "fileName": "doc_….pdf", "byteLength": 1234, "sha256": "…" }]
  }]
}
```

## Codebase Integration Points

| File | Relevant API | Notes |
|------|--------------|-------|
| `src/lib/storage.ts` | `loadUserProjects`, `loadWorkspaceData`, `loadPdfBytes`, `savePdfBytes`, `saveWorkspaceData`, `upsertProjectSummary`, `LAYOUT_PREFIX`, `DB_VERSION=1`, `PDF_STORE='pdf_files'` | Backup reads only. Restore writes PDFs + `saveWorkspaceData` + `upsertProjectSummary` + layout key. |
| `src/context/WorkspaceContext.tsx` | `exportProjectPackage` (line ~568), `importProjectPackage` (~615), `searchAllProjects` (~480), `commitWorkspaceImmediate` (~242), `refreshProjects` (~218) | Copy the remap pattern from `importProjectPackage`; do not refactor it in this phase. `importProjectPackage` does **not** remap comment/notification/export-history IDs — backup restore must. |
| `src/components/library/LibraryScreen.tsx` | header actions (~line 447–470), hidden file inputs, `banner` state, `refreshProjects` from context, `exportTextFile` | Add backup/restore actions using existing `.btn`, `.alert-banner.alert-error|info` styles. |
| `src/components/workspace/WorkspaceShell.tsx` | `buildHtmlReport` (~225), `handleExport` (~258), export modal (~588), `recordExport` (~663) | Replace inline builders with `src/lib/projectExport.ts`; make export async for snapshot images. |
| `src/components/workspace/WorkspaceCanvas.tsx` | stage 2400×1800 (~1458), connection SVG (~1463–1599), ink `<polyline>` (~1582), `getCardBox` (~440) default heights excerpt 150 / idea 125 | Snapshot uses stored geometry only, not DOM. Use `buildCurvedConnection` from `src/lib/connectionGeometry.ts`. |
| `src/components/notes/NoteEditor.tsx` | `inkStrokes` write (~1106–1147), render `<polyline>` (~1151) | Ink points are in the note editor's CSS-pixel coordinate space; render to a width-780 canvas using max point bounds. |
| `src/types/agrasandhani.ts` | `WorkspaceData`, `NoteItem.inkStrokes`, `WorkspaceInkStroke`, `ProjectComment`, `WorkspaceNotification`, `ExportHistoryItem`, `ExcerptCard`, `IdeaCard`, `CardConnection` | All have string `id`s except workspace ink; remap every `id` consistently. |
| `src/App.tsx` | `AppRouter` + provider composition | Error boundary must be **inside** `AuthProvider`/`WorkspaceProvider`, wrapping `AppRouter`. |
| `tests/setup.ts` | fake IndexedDB shim hardcodes `pdf_files`, no `getAll` | Backup tests only need `put/get/delete`. Restore tests need the same store. No shim change needed for Phase 1. |
| `tests/migration.test.ts`, `tests/projectSearch.test.ts` | localStorage seeding patterns | Use the same style for backup tests: seed `agrasandhani_projects_v2`, `agrasandhani_ws_v2_*`, `agrasandhani_layout_v2_*`, `pdf_files`. |

## Implementation Patterns

### 1. SHA-256 (`src/lib/sha256.ts`)

```ts
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const digest = await subtle.digest('SHA-256', bytes);
    return toHex(new Uint8Array(digest));
  }
  return sha256HexFallback(bytes); // pure JS, synchronous
}
export function sha256HexFallback(bytes: Uint8Array): string;
```
- Export the fallback so tests can run both implementations with NIST vectors:
  - `""` → `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`
  - `"abc"` → `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`
- Do **not** use `crypto.subtle` at module load; check at call time so jsdom/Node and WKWebView both work.

### 2. Archive generation (`src/lib/backupArchive.ts`)

```ts
export const BACKUP_FORMAT = 'agrasandhani-backup-v1';
export const BACKUP_APP_VERSION = '1.1.0';
export interface BackupManifest { … }             // mirrors D-01
export interface BackupResult { bytes: Uint8Array; fileName: string; manifest: BackupManifest; }

export async function buildLibraryBackup(
  userId: string,
  displayName?: string
): Promise<BackupResult>;
```
- Use `zip` (async) from `fflate`, not `zipSync`, so large libraries do not block the main thread. `zip` may fall back to sync internally on jsdom; that is fine.
- Sanitize every path segment: `sanitizeSegment(id) = id.replace(/[^a-zA-Z0-9_-]/g, '_')`. Never trust stored ids when building archive paths (zip-slip defense).
- Include **all** projects returned by `loadUserProjects(userId)` (archived included).
- For each document whose `fileLocation` starts with `indexeddb://`, load bytes; if missing/empty, fail fast with `BackupError("Cannot back up “<title>”: PDF bytes are missing. Re-import or delete the document, then retry.")`. Silent omission would produce a dishonest backup.
- Exclude `agrasandhani_users_v2`, `agrasandhani_session_v2`, `agrasandhani_theme_v2`, and the legacy `studyspace_*` keys (D-02).
- File name: `${slug(displayName || 'library')}-agrasandhani-backup.zip`.
- TextEncoder for JSON; `Uint8Array` for PDFs.

### 3. Restore (`src/lib/backupRestore.ts`)

```ts
export class BackupValidationError extends Error { code: string; entry?: string }
export interface ValidatedBackup { manifest: BackupManifest; workspaces: Map<string, WorkspaceData>; layouts: Map<string, string>; pdfs: Map<string, Uint8Array>; }
export async function validateBackupArchive(bytes: Uint8Array): Promise<ValidatedBackup>;
export async function restoreBackupArchive(v: ValidatedBackup, user: User): Promise<Project[]>;
```
Validation (before any write):
1. `unzip` from fflate; reject duplicate entry names and entries containing `..`, leading `/`, or backslash.
2. Caps: ≤ 10 000 entries, ≤ 512 MB per entry, ≤ 2 GB total uncompressed; reject otherwise (zip-bomb defense).
3. `manifest.json` exists, parses, `format === BACKUP_FORMAT`, `projects` is an array.
4. For each project: `workspacePath` exists, parses, `workspace.project` has `id` + `title`, arrays exist (`documents`, `annotations`, `excerpts`, `ideas`, `connections`, `notes`, `comments` at minimum).
5. For each manifest PDF: entry exists, `byteLength` matches, `sha256` matches (lowercase hex). Any mismatch → `BackupValidationError` naming the file. **No writes happen in `validateBackupArchive`.**
6. Optional `layout.json` parses; invalid layout is ignored (non-critical), but malformed workspace is fatal.

Restore (merge-only):
- New project id `makeId('proj')`; remap `documents`, `annotations`, `excerpts`, `ideas`, `connections`, `notes`, **`comments`**, **`notifications?.id`**, **`exportHistory?.id`**.
- Remap note HTML citation attributes (`data-excerpt-id`, `data-doc-id`) exactly like `importProjectPackage` (~730–750).
- Write PDFs with `savePdfBytes(newDocId, bytes)` and set `fileLocation = indexeddb://<newDocId>`, `fileSizeBytes`, `importStatus='ready'`.
- `project.ownerId = user.id`, `isSample = false`, `documentCount = newDocs.length`, fresh `createdAt/lastOpenedAt/updatedAt`; keep title/description.
- Layout: `localStorage.setItem(`${LAYOUT_PREFIX}${newProjId}`, rawJson)` inside try/catch.
- Persist with `saveWorkspaceData(workspace)` (it also calls `upsertProjectSummary`).
- **Rollback:** track new PDF keys; if any write or `saveWorkspaceData` throws, best-effort `deletePdfBytes` for the new keys, remove layout key, and rethrow. Never call `removeProjectRecord` (it would delete an existing project if ID collision, which remapping prevents).
- `ensureUserProjectsSeeded` already returns existing projects when `loadUserProjects` is non-empty, so restored libraries never get sample duplicates. No storage change needed (D-06).
- Restoring twice adds a second remapped copy (all ids new) — assert in tests.

### 4. Export fidelity (`src/lib/workspaceSnapshot.ts` + `src/lib/projectExport.ts`)

`workspaceSnapshot.ts`:
- `computeSnapshotLayout(workspace)`:
  - card box: `x=canvasX, y=canvasY, w=canvasWidth, h=canvasHeight ?? (excerpt ? 150 : 125)` (matches `getCardBox` defaults).
  - content bounds = union of card boxes + all ink points; padding 60.
  - `width = max(1200, ceil(contentW))`, `height = max(600, ceil(contentH))`; scale = width / contentW (≥1 allowed; cap at 2 to avoid blurry text).
  - Return `{ width, height, scale, offsetX, offsetY, cards }`.
- `drawWorkspaceSnapshot(workspace, canvas2d, opts)`: returns `false` if `getContext`/ctx null. Draw in order: background (`#ffffff`), dot grid, connections (`buildCurvedConnection` + arrowhead + label pill using the same relation colors: green `#16a34a`, red `#dc2626`, blue `#2563eb`), cards (rounded rect, 4 px color stripe by `color`, title line, wrapped body text clipped to card), ink strokes (round caps/joins).
- `renderWorkspaceSnapshotDataUrl(workspace): Promise<string | null>` creates an offscreen canvas, calls draw, returns `toDataURL('image/png')`; returns `null` when canvas unsupported (jsdom).
- `renderNoteInkDataUrl(note)`: width 780, height from point bounds + 24 (min 160), white bg, strokes scaled 1:1; `null` when no ink or no canvas.
- Tests use a **recording fake ctx** (object with methods pushing call names) so no canvas dependency.

`projectExport.ts`:
- `escapeHtml(value)` (all user text).
- `sanitizeNoteHtml(html)`: keep `<p>,<br>,<b>,<strong>,<i>,<em>,<u>,<ul>,<ol>,<li>,<h1>,<h2>,<h3>,<blockquote>,<span>,<a>`; strip `<script>/<style>/<iframe>/<object>`, `on*=` attributes, and `javascript:` URLs. This is essential: `buildHtmlReport` writes into a `window.open` document.
- `buildHtmlReport(workspace, media: { snapshotDataUrl?: string | null; noteInk: Map<string, string | null> })` with D-07 order:
  1 header, 2 Notes (sanitized rich text + per-note `<img alt="Handwriting for <title>">`), 3 Ideas (title, text, color), 4 Connections (`label(source) → label(target) — relationship`), 5 Excerpts, 6 workspace snapshot `<figure><img alt="Workspace snapshot"></figure>`.
  Card labels: excerpt `${documentTitle} · p. ${pageNumber}`, idea `title`, fallback `Card`.
- `buildMarkdownReport(workspace)`:
  - `# title`, `## Notes`, `## Ideas`, `## Connections`, `## Excerpts`.
  - Notes: strip tags, collapse whitespace, decode `&nbsp;`/`&amp;`/`&lt;`/`&gt;`.
  - If a note has ink: `_Handwriting: N strokes (see PDF/Word export for the rendered image)._`
  - Workspace ink: add `_Workspace handwriting: N strokes (see PDF/Word export for the rendered image)._` under Connections.
  - Assert no `<[a-z]` tag pattern in tests.

### 5. Resilience

- `commitWorkspaceImmediate` catches and currently only sets `syncState='error'`. Add `lastStorageError: string | null` + `clearStorageError()` to context. Do **not** clear `activeWorkspace`; the in-memory object is the source of truth until the next successful save.
- Detect quota: `err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22)`; fall back to `err.message`.
- WorkspaceShell banner (inside workspace body, above panes): `role="alert"`, message, buttons:
  - **Export backup now** → `buildLibraryBackup(user.id, user.name)` + `exportBinaryFile(bytes, fileName, 'application/zip')`.
  - **Manage PDFs & projects** → `closeProject()` (returns to Library where delete/archive lives).
  - Dismiss button → `clearStorageError()`.
- `AppErrorBoundary` (`src/components/common/AppErrorBoundary.tsx`): class component, `getDerivedStateFromError`, `componentDidCatch` (console.error only — no telemetry). Recovery card with app title, `role="alert"`, Reload (`window.location.reload()`), Download Backup (only when `loadSessionUser()` returns a user; calls backup + export, catches and shows inline error). Wrap `AppRouter` inside both providers in `App.tsx`.

## Search / navigation details for tests

- `localStorage` keys: projects `agrasandhani_projects_v2`, workspace `agrasandhani_ws_v2_<id>`, layout `agrasandhani_layout_v2_<id>`.
- `loadUserProjects` filters by `ownerId`; seed with `ownerId: 'usr_test'`.
- PDF bytes go through `savePdfBytes(id, bytes)` in the fake IDB (same store as production).
- Use `new TextEncoder().encode('%PDF-1.4 fake')` for fixture PDFs; backup only copies bytes, it never parses them.
- Backup archive assembly is deterministic if `exportedAt` is injected; accept an optional `{ now?: Date }` in `buildLibraryBackup` for test assertions.

## Pitfalls

1. **`fflate.zip` callback signature** is `(err, data, final)`; wrap in a Promise and reject on `err`.
2. **Unicode file names** in ZIP: fflate handles UTF-8; manifest is authoritative, so paths are ASCII ids.
3. **`atob` chunking**: existing `fromBase64` in `importProjectPackage` builds one byte at a time for PDFs (slow). Backup restore uses `Uint8Array` from the ZIP directly — no base64.
4. **jsdom canvas**: `canvas.getContext('2d')` returns null; every render helper must return null/false instead of throwing.
5. **Testing async zip**: `await buildLibraryBackup` inside `act()` is not needed (pure lib); assert via `unzipSync`.
6. **Error boundary tests**: React logs caught errors to console; spy on `console.error` to keep test output clean.
7. **`window.open` in tests**: not hit by lib tests; Shell export test only checks builder output.

## Verification Strategy

- `npx vitest run tests/sha256.test.ts tests/backupArchive.test.ts` — hashing vectors, manifest contents, excluded keys, missing-PDF failure, path sanitization.
- `npx vitest run tests/backupRestore.test.ts` — valid restore, corrupt hash/length abort with zero writes, double restore duplicates, empty-library seeding, citation rewrite, rollback on write failure.
- `npx vitest run tests/workspaceSnapshot.test.ts tests/projectExport.test.ts` — layout ≥1200 px, draw call order, ink present, HTML escaping/sanitization, Markdown has no tags and includes Ideas/Connections/handwriting note.
- `npx vitest run tests/resilience.test.tsx` — quota banner copy + workspace retained, error boundary recovery actions.
- Full gate: `npx tsc --noEmit && npx vitest run`.

## Threat Notes (feed into plan threat models)

- ZIP entry names are attacker-controlled on restore → path traversal and zip bombs. Validate names and caps before writing.
- Backup contains research content/PII → never include credentials/session/theme; user-initiated export only.
- Print/Word HTML is an injection sink → escape plain text, sanitize note HTML, never inject OCR/user text raw.
- Partial restore writes can corrupt state → validate first, rollback PDF/layout writes on failure.
