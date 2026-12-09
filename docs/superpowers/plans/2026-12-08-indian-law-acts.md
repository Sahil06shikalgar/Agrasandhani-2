# Indian Law Bare Acts in Notes & Workspace

**Goal:** A bottom-left Acts button inside every open project lets the user search Indian bare acts, download act bundles on demand, and insert a whole act or individual sections into a note or as a workspace card.

**Architecture:** A manifest-driven build pipeline pulls official bare-act PDFs from India Code, extracts text with `pdftotext`, splits it into sections/articles, and emits per-act JSON packs plus a small catalogue. The app ships the catalogue, downloads packs into IndexedDB on demand, and inserts content through the existing note/card mechanisms.

**Stack:** Vite + React 18 + TypeScript, Capacitor (iPad/Android), IndexedDB via the existing `agrasandhani_db`, Node build script using `curl`/`pdftotext`.

## Decisions (locked with the user)

1. Core list (~28 acts): Constitution; BNS/BNSS/BSA 2023; IPC/CrPC/Evidence Act; CPC; Contract; Transfer of Property; Specific Relief; Limitation; Arbitration; Companies 2013; Income-tax; CGST; IGST; Customs; FEMA; NDPS; Prevention of Corruption; PMLA; RTI; Consumer Protection; IT Act 2000; NI Act; Motor Vehicles; UAPA.
2. Whole-act insertion is supported (with an oversized-content safeguard).
3. The button is available anywhere inside an open project (notes folder, note editor, canvas, reader).
4. Act bundles are downloadable on demand, not baked into the app binary; the catalogue is bundled.
5. Bare act text only — no commentary.

## Global Constraints

- Do not change shipped StudySpace-parity behavior of existing screens; this is an additive feature (the branding exception allows Agrasandhani-specific additions).
- Persistence keys stay `agrasandhani_*`; the IndexedDB name stays `agrasandhani_db` (bump `DB_VERSION` to add an `act_packs` store, preserving existing data).
- All new UI must be touch/pen friendly (44pt targets), respect safe-area insets, and work offline for already-downloaded acts.
- Every verification ends with `npx tsc --noEmit`, `npm run build`, `npx vitest run`.

## File Map

- `scripts/acts/manifest.json` — act list: id, title, short title, year, search query, parser type, optional source URL.
- `scripts/acts/build-acts.mjs` — discover/download PDFs, extract, split, write packs + catalogue.
- `src/types/acts.ts` — `ActSection`, `ActPack`, `ActCatalogueEntry`, `ActCatalogue`.
- `src/lib/acts.ts` — IndexedDB pack store, catalogue fetch, download/delete, search helpers.
- `src/lib/actContent.ts` — plain-text and HTML rendering, size thresholds, `actref:` markers.
- `src/components/acts/ActsPanel.tsx` — floating button + panel (search, act detail, section list, insertion controls).
- `src/components/acts/ActViewerModal.tsx` — full bare-act viewer for oversized/reference inserts.
- `src/context/WorkspaceContext.tsx` — add `noteInsertRequest` queue consumed by the note editor.
- `src/components/notes/NoteEditor.tsx` — insert queued act content at the last caret; render act reference pills.
- `src/components/workspace/WorkspaceShell.tsx` — mount the Acts panel.
- `src/components/workspace/WorkspaceCanvas.tsx` (idea card render sites) — render act references inside cards.
- `public/acts/catalogue.json` + `public/acts/packs/*.json` (dev only; packs are deployed separately).
- `tests/acts.test.ts` + `tests/actContent.test.ts` — unit tests.

## Tasks

### Task 1: Content pipeline
- Add manifest with the 28 acts (verified India Code URL for BNS: `https://www.indiacode.nic.in/bitstream/123456789/20062/1/a2023-45.pdf`; others discovered via India Code search).
- Script: download PDF → `pdftotext -layout` → clean footers → split sections/articles → pack JSON.
- Run for at least BNS; write catalogue.

### Task 2: Act data layer
- Types; IndexedDB `act_packs` store (DB_VERSION 2); catalogue load; download (`fetch` relative to `import.meta.env.BASE_URL` or `VITE_ACTS_BASE_URL`), list, delete; catalogue/section search.

### Task 3: Content rendering + safeguards
- `renderActText(pack, unit)`, `renderActHtml(...)`, size thresholds (note 150 KB, card 60 KB) → reference marker fallback.

### Task 4: WorkspaceContext + note insertion
- `noteInsertRequest: { html: string; noteId?: string } | null`, `requestNoteInsert`, `clearNoteInsertRequest`.
- NoteEditor: track last caret range; consume request; append/insert; act reference pill click → viewer; viewer state.

### Task 5: Acts panel UI
- Bottom-left floating button in WorkspaceShell (safe-area aware), panel with catalogue search, act detail (download/update/delete), section search, unit selector, destination selector (current note / new note / workspace card), size warning.

### Task 6: Workspace card insertion
- Use `addIdeaCard`; oversized acts insert `actref:` marker; card render site resolves marker → viewer.

### Task 7: Verification
- Unit tests for splitting, search, rendering/thresholds.
- `npx tsc --noEmit`, `npm run build`, `npx vitest run`, `npx cap sync`.
