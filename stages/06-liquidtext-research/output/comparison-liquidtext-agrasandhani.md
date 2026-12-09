# LiquidText vs Agrasandhani — Feature Comparison
*Generated: 2026-12-09 | LiquidText catalogue: [liquidtext-features.md](liquidtext-features.md)*
*Evidence rule: Agrasandhani counts as Implemented/Partial only with a spec or source path; “no evidence” means searched `src/` and found none.*

## How to Read
- ✅ **Implemented** — equivalent working exists in Agrasandhani today.
- 🟡 **Partial** — working equivalent with a material gap (gesture, scope, sync, or format).
- ❌ **Not implemented** — no equivalent found in spec or source.
- ➕ **Agrasandhani-only** — Agrasandhani capability LiquidText does not claim.
- LiquidText tiers: **B** Basic · **P** Pro 2023 · **L** LIVE · **U** Unlimited · **U+** Unlimited Plus · **β** AI Suite beta.

## Summary Counts (43 LiquidText rows)
| Status | Count | Rows |
|---|---|---|
| ✅ Implemented | 19 | 1, 2, 3, 4, 6, 9, 10, 13, 17, 19, 21, 23, 26, 27, 32, 33, 36, 38, 43 |
| 🟡 Partial | 14 | 8, 11, 12, 14, 15, 16, 20, 28, 29, 34, 39, 40, 41, 42 |
| ❌ Not implemented | 10 | 5, 7, 18, 22, 24, 25, 30, 31, 35, 37 |
| ➕ Agrasandhani-only | 2 groups | 44, 45 (+ data models throughout) |

## Matrix

### Workspace & Excerpting
| # | LiquidText feature (tier) | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 1 | Unified workspace parallel to document (B) | ✅ Implemented | Split PDF pane \| Workspace/Notes, resizable separator, mobile tabs — spec §4–6, `src/components/workspace/WorkspaceShell.tsx` |
| 2 | Fluid infinite workspace, drag to rearrange/group (B) | ✅ Implemented | Infinite canvas, drag cards, Auto-Arrange masonry, thought-train magnetic snap instead of drag-over grouping — spec §5, `src/lib/thoughtTrain.ts`, `WorkspaceCanvas.tsx` |
| 3 | Drag excerpts to workspace, linked to source, tap back (B) | ✅ Implemented | `ExcerptCard` keeps `documentId/pageNumber/sourcePosition/annotationId`; jump-to-PDF link; Reader→Canvas drag-drop — `src/types/agrasandhani.ts`, spec §5 |
| 4 | Freeform excerpt by circling/boxing a region (P) | ✅ Implemented | Area capture/crop tool + drag area to canvas (`text/studyspace-area`) — spec §4, `PdfReader.tsx` |
| 5 | Multiple workspaces: child workspaces, links, moves, cross-search (P, newest) | ❌ Not implemented | One canvas per project + Notes tab only; no workspace list/child boards anywhere in `src/` |
| 6 | Type/ink notes anywhere: doc, excerpts, workspace (B/P) | ✅ Implemented | Rich-text `NoteEditor`, PDF ink, workspace ink layer — spec §4–5 |
| 7 | Parallel document panes, up to 3 (5 on PC) (P) | ❌ Not implemented | Single `activeDoc` switcher/tabs; only pinned *passages* sit side-by-side (see #16) — `PdfReader.tsx` |

### Ink & Connections
| # | LiquidText feature (tier) | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 8 | Ink Links: draw any-point→any-point, live, end-buttons (P) | 🟡 Partial | Curved labelled card↔card connections exist; no draw-a-line link creation to arbitrary points/documents, no live follow/fade/end-buttons — `CardConnection`, `connectionGeometry.ts`, spec §5 |
| 9 | Mind maps across notes/excerpts/documents (B) | ✅ Implemented | Connection network over excerpt+idea cards from all project documents on one canvas — `WorkspaceCanvas.tsx` |
| 10 | FingerDraw: finger acts as stylus (P) | ✅ Implemented | Finger Draw toggle (Reader + Settings default): touch draws/highlights like a stylus, overriding Pencil Only; palms still rejected — `pencilInput.ts` (`effectivePencilOnly`), `PdfPageView.tsx`, `PdfReader.tsx`, `SettingsScreen.tsx` |
| 11 | InkBoxes: empty ink comment bubbles (P) | 🟡 Partial | Idea cards + text-note annotations approximate; no dedicated empty ink bubble |
| 12 | 32-colour palette + favourites (P) | 🟡 Partial | 4 highlight colours (`yellow/blue/green/pink`) + fixed ink sets; no custom/favourite palette — `agrasandhani.ts`, spec §4 |
| 13 | Eraser for ink and links (P) | ✅ Implemented | Workspace point-to-segment eraser + ink undo; link removal via card tools — spec §5 |

### Compare & Search
| # | LiquidText feature (tier) | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 14 | Pinch-collapse to highlights, variable context (B) | 🟡 Partial | “Consolidated Highlights & Passage Compare” drawer, context slider 40–280 chars, pin ≤3 side-by-side, jump — no pinch gesture — `PdfReader.tsx` |
| 15 | Pinch-collapse to search results (B) | 🟡 Partial | In-PDF + project search with jump-to-result; no collapsed-document search view |
| 16 | Distant parts together / simultaneous linked view (B/P) | 🟡 Partial | Pinned passages + PDF Studio two-PDF sentence compare; not live linked distant doc panes — `PdfStudioModal.tsx` |
| 17 | Global + project-wide search (P) | ✅ Implemented | Library search across projects/docs/tags/excerpts/ideas/notes (≤30, jump); project search panel — `projectSearch.ts`, spec §2/§6 |
| 18 | iOS Spotlight / home-screen search (P) | ❌ Not implemented | No evidence in `src/` or native config |
| 19 | Scrollbar indicators for highlights/comments/results (B) | ✅ Implemented | Sticky scrollbar markers for highlights/comments/search/bookmarks; tap marker jumps to page — `scrollIndicators.ts`, `PdfReader.tsx` |
| 20 | Type-to-navigate/search/tag keyboard flow (P) | 🟡 Partial | Shortcuts exist (e.g. Cmd/Ctrl+F); no verified type-ahead home navigation/tag-by-typing |

### Import & Export
| # | LiquidText feature (tier) | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 21 | Import PDF (B) | ✅ Implemented | pdfjs reader, file picker + drag-drop — spec §2/§4 |
| 22 | Import Word/PowerPoint/Office (B) | ❌ Not implemented | Accepts PDF + png/jpg/webp only (+ txt/md/html in Reader); `.docx/.pptx` rejected — `LibraryScreen.tsx` |
| 23 | Web page import → PDF (B) | ✅ Implemented | In-app browser + Reader “Import URL as PDF” — spec §2, `inAppBrowser.ts` |
| 24 | Dropbox/Box/OneDrive/iCloud/email import-export (B) | ❌ Not implemented | Local/native pickers + share sheet only; no cloud provider code in `src/` |
| 25 | Zotero/Mendeley metadata import (P) | ❌ Not implemented | No evidence in `src/` |
| 26 | Notes export; Word linear export (B/P) | ✅ Implemented | Word `.doc` export, Markdown/HTML reports with provenance, `.agrasandhani.json` packages — `WorkspaceShell.tsx`, `SettingsScreen.tsx` |
| 27 | Combined/annotated PDF export (P) | ✅ Implemented | `pdf-lib` bake annotations/redactions; Studio merge of multiple PDFs — `pdfStudio.ts`, spec §3–4. Composition differs (per-doc bake + merge vs LT chosen-docs combine) |
| 28 | Send LiquidText file via email/cloud (B) | 🟡 Partial | Capacitor share/download of own exports works (`nativeExport.ts`); no LiquidText file format or cloud send |

### Collaboration, Sync & Advanced Tiers
| # | LiquidText feature (tier) | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 29 | Real-time collaboration, shared+private workspaces, @mentions (L, 2025) | 🟡 Partial | Collaborator roles, comments, notifications, read-only `shareToken` data model — all local; `SyncState` is `'offline-demo'`; no server co-editing — `agrasandhani.ts`, `storage.ts` |
| 30 | Real-time sync + continuous cloud backup (L) | ❌ Not implemented | LocalStorage/IndexedDB autosave journal + manual package export/import only — `storage.ts` |
| 31 | Multi-device simultaneous displays (L) | ❌ Not implemented | No evidence in `src/` |
| 32 | Document Replace keeping annotations (U) | ✅ Implemented | Pre-existing (audit correction): doc-menu “Replace PDF” keeps annotations, updates page count/scan flag — `WorkspaceContext.tsx` (`replaceDocumentPdf`), `PdfReader.tsx` |
| 33 | Enhanced search bulk actions: tag/extract (U) | ✅ Implemented | Project-search multi-select: bulk extract to a new note + bulk-tag excerpt/idea cards — `ProjectSearchPanel.tsx`, `tagCards` in `WorkspaceContext.tsx` |
| 34 | Unlimited collaborators + per-item privacy (U+) | 🟡 Partial | Viewer/editor roles + read-only share toggle exist locally; no realtime privacy enforcement |

### AI Suite (private beta, β) — rule-based chronology/conflicts done; AI/MCP blocked (see Remaining)
| # | LiquidText feature | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 35 | AI Agents: chat answers → workspace cards + Ink Links | ❌ Not implemented | No AI chat/agent code in `src/` |
| 36 | Chronology visualization (filterable timeline) | ✅ Implemented | Rule-based MVP (no AI): dated mentions across excerpts/cards/notes in a timeline panel, tap jumps to source — `chronology.ts`, `ChronologyPanel.tsx` |
| 37 | MCP server for external AI tools | ❌ Not implemented | No evidence in `src/` |
| 38 | Conflict detector (passage vs project, side-by-side) | ✅ Implemented | Heuristic MVP (no AI): flags pinned-passage pairs disagreeing on negation/numbers/dates, side-by-side with Jump — `conflictDetect.ts`, `PdfReader.tsx` compare drawer |
| 39 | InkLinks Gen-2 expressive source labels | 🟡 Partial | Editable connection labels (`supports/contradicts/related to/custom`) ≈ Gen-1; no Gen-2 label styling/travel — spec §5 |

### Reading & Annotation Details
| # | LiquidText feature (tier) | Agrasandhani | Evidence / gap |
|---|---|---|---|
| 40 | Real-time OCR + full-document OCR search (P) | 🟡 Partial | Manual per-page Tesseract OCR (lazy CDN, first-use internet), words+boxes stored per page; not realtime/full-doc auto — `src/lib/ocr.ts`, `PdfReader.tsx` |
| 41 | Excerpt tagging, categories, tag search (P) | 🟡 Partial | Excerpt/idea card `tags` via bulk search tagging + document tags; no tag categories or highlight-by-tag — `agrasandhani.ts`, `ProjectSearchPanel.tsx` |
| 42 | Bookmarks Editor + outline navigation (L/B) | 🟡 Partial | PDF outline drawer + page/text bookmarks in Reader; no standalone bookmarks editor — `PdfReader.tsx` |
| 43 | Comment on multiple selections/documents at once (B/P) | ✅ Implemented | Pin ≥2 passages (cross-document ok) in HighlightView, one comment links them all as a workspace card — `PdfReader.tsx` multi-comment row |

### Agrasandhani-Only (➕, no LiquidText equivalent claimed)
| # | Feature | Evidence |
|---|---|---|
| 44 | Full PDF Studio: organise/rotate/remove, split/extract, multi-PDF merge, watermark, image→PDF, text→PDF, redaction bake | spec §3, `PdfStudioModal.tsx`, `pdfStudio.ts` (LiquidText page editor is basic by design) |
| 45 | Study/legal extras: thought-train snap chaining, audio notes on cards, provenance embedding in exports, India Bare Acts drawer, Court Cases lookup (incl. Home rail, view-only), case/act panels | `thoughtTrain.ts`, `agrasandhani.ts` (`AudioNote`), `provenance.ts`, `ActsPanel.tsx`, `CasesPanel.tsx`, `courtApi.ts` |

## Phase 1 Implemented (2026-12-09, client-only)
FingerDraw (#10), scrollbar indicators (#19), bulk search extract/tag (#33, feeding #41), rule-based chronology (#36), heuristic conflict flags (#38), multi-selection comment (#43). Document Replace (#32) already existed and was miscategorised in the first audit. Verified: `npx tsc --noEmit` clean, full `npx vitest run` green (166 tests incl. 16 new lib tests; one unrelated Acts timeout under parallel load passes alone), `npm run build` + `npx cap sync` succeed.

## Remaining: Phase 2 / Blocked (10)
1. **Multiple workspaces (#5)** — Phase 2: canvas data-model refactor (boards per project, moves/links/search across boards).
2. **Parallel document panes (#7)** — Phase 2: per-pane reader state refactor of the monolith `PdfReader`.
3. **Office import (#22)** — Phase 2: `.docx/.pptx` text extraction to PDF (new parser deps).
4. **Cloud import (#24)** — blocked on provider app credentials + OAuth handling (Dropbox/Box/OneDrive); iCloud needs native entitlements.
5. **Zotero/Mendeley (#25)** — Zotero needs a per-user API-key setting (next client-only phase, Court-API pattern); Mendeley needs an OAuth app.
6. **Spotlight search (#18)** — needs a Capacitor plugin + iOS indexing + physical-device verification.
7. **Sync + multi-device (#30, #31)** — needs a server decision (self-hosted WebDAV vs custom backend + auth); local-first model cannot fake this.
8. **AI agents (#35)** — needs an LLM provider key setting + context/citation strategy.
9. **MCP server (#37)** — needs a standalone Node MCP server; device data in IndexedDB requires an export/sync bridge first.
10. **Live Ink Links (#8, Partial)** — extend card connections to draw-anywhere links with tap-to-source end buttons.

## Verdict
Agrasandhani implements LiquidText’s core reading loop — parallel workspace,
source-linked excerpts, card mind-maps, highlights compare, search, and
PDF/Word/JSON export — and exceeds it on PDF production (Studio) and legal
research tools. Phase 1 (2026-12-09) closed the client-only gaps: FingerDraw,
scrollbar markers, multi-selection comments, bulk search actions, and
rule-based chronology/conflict tools (19 of 43 rows Implemented). The
remaining tier-defining pieces are structural or credential-gated: multiple
workspaces, parallel panes, Office/cloud import, live Ink Links, realtime
sync/collaboration, and the AI/MCP layer.
