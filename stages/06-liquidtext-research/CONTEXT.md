# 06_liquidtext-research - map LiquidText, compare Agrasandhani

One job: document every LiquidText function, feature, working loop and update, then audit Agrasandhani against that catalogue feature-by-feature.

## Inputs
- Working (this run): `../../.specify/specs/001-studyspace-tablet-app/spec.md`
- Working (this run): `../../src/types/agrasandhani.ts`
- Reference (every run): `../../_config/design-tokens.md`
- Reference (every run): `../../_config/tablet-platform-rules.md`

Do NOT load: `app-debug.apk` (reference binary, never modified), other stages'
outputs wholesale, or the whole `src/` tree — use the spec above plus targeted
source files named in the comparison evidence column.

## Process
1. Collect LiquidText features from official pages (Features, Deeper Dive,
   Pricing & Feature Summary, News, AI Suite) and corroborate with the
   April 2025 collaboration coverage.
2. Fetch YouTube transcripts with the `youtube-transcript-api` Python package
   (`YouTubeTranscriptApi().list()` / `.fetch()`) for the Multiple Workspaces
   demo, the Legal Training Webinar, the AI Suite demo, and Getting Started.
   Record video IDs, snippet counts, and what each transcript proves; never
   copy transcripts wholesale.
3. Audit Agrasandhani from the spec plus source evidence (reader, studio,
   workspace, library, lib helpers) — a feature counts only with a file path.
4. Write `output/liquidtext-features.md`, then
   `output/comparison-liquidtext-agrasandhani.md` (Implemented / Partial /
   Not implemented / Agrasandhani-only), then update the pipeline row in the
   root `CONTEXT.md`.
5. Run `python3 _tools/links.py` from the workspace root and record the
   verdict in `output/check.md`.

## Outputs
- `liquidtext-features.md` -> `output/`
- `comparison-liquidtext-agrasandhani.md` -> `output/`
- `comparison-liquidtext-agrasandhani.docx` -> `output/` (Word export generated from the Markdown source; Markdown stays canonical)
- `check.md` -> `output/`

## Check
`python3 _tools/links.py` from the root reports 0 broken, every comparison
row names Agrasandhani evidence or an explicit no-evidence note, and
`output/check.md` first line is `pass` or `fail: <why>`.
