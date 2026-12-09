# Roadmap: Agrasandhani

## Overview

v1.0 shipped a complete StudySpace-parity tablet app. v1.1 is an improvement milestone focused on the gaps the v1.0 audit and the LiquidText pain-point research identified: trustworthy data ownership (backup/restore, faithful exports, resilient storage), usable scanned PDFs (offline OCR), a lighter and faster app (code-splitting, bundle budget, render isolation), and accessibility/local-security hardening.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3, 4): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

- [ ] **Phase 1: Backup, Restore & Export Fidelity** — Whole-library backup/restore, faithful project exports with handwriting, storage-failure resilience
- [ ] **Phase 2: Scanned-PDF OCR** — Offline OCR for scanned documents, persisted searchable text, send-to-workspace
- [ ] **Phase 3: Performance & Bundle Budget** — Code-split Reader/Studio, enforce a 250 KB gzip entry budget, isolate render hotspots
- [ ] **Phase 4: Accessibility & Local Security** — Keyboard/focus/ARIA compliance across themes, PBKDF2 password storage with migration

## Phase Details

### Phase 1: Backup, Restore & Export Fidelity
**Goal**: Users can back up and restore their entire library safely, and exports faithfully capture ideas, connections, and handwriting.
**Depends on**: Nothing (first v1.1 phase; builds on shipped v1.0)
**Requirements**: [DATA-01, DATA-02, DATA-03, DATA-04, DATA-05, DATA-06, DATA-07]
**Success Criteria** (what must be TRUE):
  1. User can download one backup file from the Library and restore it into an empty library with every project, PDF, annotation, card, note, and ink stroke intact
  2. Restoring a corrupt or truncated archive leaves the existing library unchanged and shows a clear error
  3. PDF/Word exports show idea cards, connections, workspace handwriting, and note handwriting; Markdown exports contain no HTML tags and include ideas/connections
  4. When storage is full, saving shows an actionable message and the open workspace is not lost; an uncaught render error shows a recovery screen with Reload and Download Backup
**Plans**: TBD

Plans:
- [ ] 01-01: TBD
- [ ] 01-02: TBD
- [ ] 01-03: TBD

### Phase 2: Scanned-PDF OCR
**Goal**: Scanned PDFs become readable and searchable through fully offline OCR.
**Depends on**: Phase 1 (uses backup format/storage resilience for data safety)
**Requirements**: [OCR-01, OCR-02, OCR-03, OCR-04, OCR-05]
**Success Criteria** (what must be TRUE):
  1. With no network, OCR of a scanned page completes in a worker and yields text the user can read and copy
  2. OCR text persists across reload and is found by in-document, cross-document, and library search
  3. OCR can be cancelled mid-document without freezing the UI; progress is visible
  4. Any OCR text can be sent to the Workspace as an excerpt card linked to its page
**Plans**: TBD

Plans:
- [ ] 02-01: TBD
- [ ] 02-02: TBD

### Phase 3: Performance & Bundle Budget
**Goal**: The app starts fast and PDF tooling loads only when needed, guarded by a repeatable bundle budget.
**Depends on**: Phase 2 (reader changes must preserve OCR features)
**Requirements**: [PERF-01, PERF-02, PERF-03, PERF-04]
**Success Criteria** (what must be TRUE):
  1. Production build initial-route JS is ≤ 250 KB gzip
  2. PDF Reader and PDF Studio are separate chunks; pdfjs/pdf-lib are absent from the entry chunk
  3. Navigating reader pages or panning the canvas does not re-render unrelated cards/pages
  4. `npm run bundle:check` fails if the entry budget is exceeded and passes on the optimized build
**Plans**: TBD

Plans:
- [ ] 03-01: TBD
- [ ] 03-02: TBD

### Phase 4: Accessibility & Local Security
**Goal**: The app is keyboard- and screen-reader-usable across all themes, and local credentials are stored with modern password hashing.
**Depends on**: Phase 3 (audit against final component structure)
**Requirements**: [A11Y-01, A11Y-02, A11Y-03, A11Y-04, SEC-01, SEC-02]
**Success Criteria** (what must be TRUE):
  1. Every interactive control can be reached and activated by keyboard, with a visible focus ring, including modals (focus trap, Escape, focus restore)
  2. Icon-only controls and toggles expose accessible names/state; automated axe check reports no critical violations on Library, Reader, Workspace, and auth screens
  3. Reduced-motion users see no nonessential animation; body text meets 4.5:1 contrast in all five themes
  4. New sign-ups store PBKDF2-SHA256 hashes with unique salts; legacy accounts still sign in and are upgraded on successful login
**Plans**: TBD

Plans:
- [ ] 04-01: TBD
- [ ] 04-02: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Backup, Restore & Export Fidelity | 0/3 | Not started | - |
| 2. Scanned-PDF OCR | 0/2 | Not started | - |
| 3. Performance & Bundle Budget | 0/2 | Not started | - |
| 4. Accessibility & Local Security | 0/2 | Not started | - |
