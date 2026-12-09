# Requirements: Agrasandhani

**Defined:** 2026-12-08
**Core Value:** A researcher can read a PDF, extract evidence, connect ideas spatially, and export the resulting synthesis — without losing work and without a subscription.

## v1.1 Requirements

Improvement milestone. Each maps to exactly one roadmap phase.

### Backup, Restore & Export Fidelity

- [ ] **DATA-01**: User can export the entire library as one self-contained backup archive (workspaces, PDFs, layouts, export history)
- [ ] **DATA-02**: User can restore a backup archive with full validation; an invalid/corrupt archive never mutates existing data
- [ ] **DATA-03**: User can restore a backup into an empty/fresh library without duplicate sample projects or ID collisions
- [ ] **DATA-04**: PDF/Word project export includes idea cards, connections, workspace handwriting, and note handwriting
- [ ] **DATA-05**: Markdown project export includes ideas and connections as plain text, with no HTML markup in the file
- [ ] **DATA-06**: Storage write failures (quota exceeded) show an actionable message and preserve the open workspace state
- [ ] **DATA-07**: Uncaught render errors show a recovery screen with Reload and backup-download actions instead of a blank page

### Scanned-PDF OCR

- [ ] **OCR-01**: User can run OCR on a scanned PDF page or whole document fully offline
- [ ] **OCR-02**: OCR text persists per document/page and survives reload
- [ ] **OCR-03**: OCR text is searchable from in-document search, cross-document search, and library search
- [ ] **OCR-04**: OCR runs off the main thread with progress and cancel controls
- [ ] **OCR-05**: User can send OCR text to the Workspace as an excerpt card

### Performance & Bundle Budget

- [ ] **PERF-01**: Initial route JavaScript is at most 250 KB gzipped
- [ ] **PERF-02**: PDF Reader and PDF Studio load on demand, keeping pdfjs/pdf-lib out of the initial route chunk
- [ ] **PERF-03**: Reader page changes and canvas pan/zoom do not re-render unrelated cards/pages
- [ ] **PERF-04**: A repeatable bundle-budget check fails when the initial-route budget is exceeded

### Accessibility & Local Security

- [ ] **A11Y-01**: Every interactive control is keyboard-operable with a visible focus indicator
- [ ] **A11Y-02**: Modals trap focus, close on Escape, and restore focus to the trigger
- [ ] **A11Y-03**: Icon-only controls and toggles expose accessible names and state (`aria-label`, `aria-pressed`/`aria-selected`)
- [ ] **A11Y-04**: The app respects `prefers-reduced-motion` and all themes meet WCAG AA body-text contrast
- [ ] **SEC-01**: Passwords are stored with PBKDF2-SHA256 + per-user salt, with legacy hashes migrated on successful sign-in
- [ ] **SEC-02**: Corrupt or unreadable persisted user/session data is handled without crashing sign-in

## v2 Requirements

Deferred beyond v1.1. Tracked but not in the current roadmap.

### Sync & Collaboration

- **SYNC-01**: Automatic cross-device sync via a hosted backend
- **SYNC-02**: Real-time multi-user collaboration with presence

### Platform

- **NATV-01**: Native iOS VisionKit OCR fallback for very large scanned documents
- **EXP-01**: Export workspace as an editable vector/SVG file instead of a raster snapshot

## Out of Scope

| Feature | Reason |
|---------|--------|
| Real cloud sync backend | No server in repo; backup archive + OS share sheet is the supported path |
| Real-time collaboration | Local-only simulation markers; requires backend |
| Subscription/paywall | Contradicts core value |
| Analytics/telemetry | Privacy-first local app; no backend |
| Replacing pdfjs-dist/pdf-lib | Proven; improvements are packaging |
| Native OCR plugin | Platform-specific work; offline web OCR keeps one codebase |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| DATA-01 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| DATA-02 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| DATA-03 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| DATA-04 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| DATA-05 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| DATA-06 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| DATA-07 | Phase 1 — Backup, Restore & Export Fidelity | Pending |
| OCR-01 | Phase 2 — Scanned-PDF OCR | Pending |
| OCR-02 | Phase 2 — Scanned-PDF OCR | Pending |
| OCR-03 | Phase 2 — Scanned-PDF OCR | Pending |
| OCR-04 | Phase 2 — Scanned-PDF OCR | Pending |
| OCR-05 | Phase 2 — Scanned-PDF OCR | Pending |
| PERF-01 | Phase 3 — Performance & Bundle Budget | Pending |
| PERF-02 | Phase 3 — Performance & Bundle Budget | Pending |
| PERF-03 | Phase 3 — Performance & Bundle Budget | Pending |
| PERF-04 | Phase 3 — Performance & Bundle Budget | Pending |
| A11Y-01 | Phase 4 — Accessibility & Local Security | Pending |
| A11Y-02 | Phase 4 — Accessibility & Local Security | Pending |
| A11Y-03 | Phase 4 — Accessibility & Local Security | Pending |
| A11Y-04 | Phase 4 — Accessibility & Local Security | Pending |
| SEC-01 | Phase 4 — Accessibility & Local Security | Pending |
| SEC-02 | Phase 4 — Accessibility & Local Security | Pending |

**Coverage:**
- v1.1 requirements: 22 total
- Mapped to phases: 22
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-08*
*Last updated: 2026-12-08 after v1.1 bootstrap*
