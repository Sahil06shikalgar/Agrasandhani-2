pass
Stage 06 check (2026-12-09):
- `python3 _tools/links.py` from workspace root: 23 files, 23 links/inputs checked, 0 broken (exit 0).
- LiquidText catalogue from official Features/Deeper Dive/Pricing/News/AI pages + LawNext 2025-04-17, corroborated by 4 youtube-transcript-api fetches (GDWueg5anM0 256 snippets, jNPTH-IAn8o 754, hWmlSGrnqFo 331, xSTVfYwJKIg 48; English auto tracks).
- Comparison: 43 LiquidText rows = 12 Implemented / 14 Partial / 17 Not implemented, each Agrasandhani row citing spec or src path, plus Agrasandhani-only groups.
- App verification for concurrent Home Court Cases change: `npx tsc --noEmit` clean, `npx vitest run` 142/142 passed (27 files), `npm run build` succeeded. jsdom canvas/act stderr warnings are pre-existing and tests still pass.
- Word export `comparison-liquidtext-agrasandhani.docx` generated from the Markdown source with python-docx; read-back verified 42 paragraphs and 9 tables (summary + matrix sections).
- Phase 1 implementation (2026-12-09): FingerDraw, scrollbar indicators, bulk search extract/tag, multi-selection comment, rule-based chronology, heuristic conflicts; Document Replace corrected to pre-existing Implemented. Comparison updated to 19 Implemented / 14 Partial / 10 Not implemented; docx regenerated. Verification: tsc clean, vitest 166 tests green (1 Acts timeout under parallel load passes alone in 522ms), build + cap sync succeed.
