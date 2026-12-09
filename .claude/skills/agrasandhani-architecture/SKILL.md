---
name: agrasandhani-architecture
description: Use when adding or moving code, styles, tests, stages, or config in the Agrasandhani repo; when asked where a helper/component/context/token belongs; when creating a new pipeline stage; or when auditing whether a change fits the ICM folder architecture. Keywords - folder structure, where does this go, src/lib, components by domain, design tokens, app.css cascade, storage keys, autosave journal, device input, stage contract, CONTEXT.md, check.md, _templates, _tools.
license: MIT
---

# Agrasandhani Architecture (ICM Workspace)

Core principle: **the folder structure is the agent architecture.** One agent
loads the smallest context that fits the step (root entry → stage contract →
its references), never the whole repo. State lives on disk: outputs and
`check.md` verdicts, not chat memory.

Method: ICM (Interpretable Context Methodology, RinDig/icm-architect).
Generic method: `~/.claude/skills/icm-architect/SKILL.md`. This skill is the
Agrasandhani deployment of it — where the generic invariants land in *this*
tree. When this file and a stage `CONTEXT.md` disagree, the stage contract
wins for that stage's work; fix this file afterwards.

## The five layers here

| Layer | Paths | Job |
|---|---|---|
| L0 catalog | `AGENTS.md` (+ `CLAUDE.md` = one-line `@AGENTS.md` pointer) | Where am I? Routing only, under ~60 lines, never holds content |
| L1 catalog | `CONTEXT.md` | Pipeline map + shared-reference routing |
| L2 control | `stages/<NN-stage>/CONTEXT.md` | The contract: Inputs (exact backticked paths, Working vs Reference), Process, Outputs, **Check** |
| L3 factory | `_config/` (this workspace's `_shared/` — name kept deliberately so existing links resolve), `.specify/memory/constitution.md`, `.specify/specs/` | Stable rules: design tokens, tablet rules, spec, constitution |
| L4 product | `stages/*/output/`, `src/`, `com.agrasandhani/{ios,android}/`, `dist/` | Per-run artifacts and the running app |

Supporting shelves: `_templates/` (blank starters — copy, never edit in place
for a real stage), `_tools/` (reusable scripts; currently `links.py`).
Underscore folders are about the workspace, not the work.

## Where new things go

| Thing | Home | Test home |
|---|---|---|
| Pure TS logic (no React) | `src/lib/<name>.ts` | `tests/<name>.test.ts` importing `../src/lib/<name>` |
| React component | `src/components/<domain>/` — auth, common, library, notes, reader, studio, workspace | UI flow in `tests/ui.test.tsx` |
| Shared app state | `src/context/<Name>Context.tsx`, provided in `src/App.tsx` | UI test through the real tree |
| Domain types | `src/types/agrasandhani.ts` (one home per fact) | — |
| Styles | Tokens mirror `_config/design-tokens.md`; implement in `src/styles/app.css` **append-style in the master layer at the end of the file** | computed-style assertions are weak in jsdom — assert classes/behaviour instead |
| Persistence | `src/lib/storage.ts` helpers only; keys `agrasandhani_*_v2` (+ journal/savedat prefixes) | `tests/autosave.test.ts`-style round-trips |
| Pipeline stage | `stages/<NN-kebab>/` copied from `_templates/stage-CONTEXT.md` | its `## Check` |

Placement rules that bite:

- **CSS cascade:** `src/styles/app.css` begins with minified legacy layers.
  Later rules win at equal specificity, so new token/component overrides go
  in the **final master layer at the end of the file**. Editing token values
  inside the minified base or the mid-file theme blocks creates shadow
  duplicates that silently lose. Interface chrome is monochromatic only;
  colour lives in user content (paper, ink presets, highlights, semantic
  danger). Never reintroduce a blue/smart accent for chrome.
- **Storage:** never invent keys outside `src/lib/storage.ts`; never revive
  `studyspace_*` keys (migration owns those). Workspace edits go through
  `scheduleWorkspaceSave` (journal write, throttled) + `flushPendingSave`
  lifecycle hooks in `WorkspaceContext` — do not add ad-hoc
  `localStorage.setItem` for workspace data elsewhere.
- **Input/device adaptation:** read `useDevice()` (`src/context/DeviceContext.tsx`)
  for the identified device + live input (pencil/mouse/touch). Optimisations
  key off `effectiveInput` / `data-input|data-device|data-perf` on `<html>`,
  not one-off `pointerType` checks scattered in components — except inside
  the pane-scoped trackers in `src/lib/pencilInput.ts`, which stay
  independent per pane by design.
- **Pointer gestures:** pure recognisers live in `src/lib/` (e.g.
  double-tap in `pencilInput.ts`, pinch math in `pinchZoom.ts`, caret math
  in `penSelection.ts`) so they unit-test without the DOM. Components wire
  them to events.
- **Routing files carry no content.** `AGENTS.md`/`CONTEXT.md` point; facts
  live in exactly one shelf file and are linked, never copied. If a routing
  file grows payload, move the payload down and leave the pointer.
- **`CLAUDE.md` is a one-line pointer** (`@AGENTS.md`). Never duplicate
  routing into it.

## New stage recipe (copy, don't invent)

1. Copy `_templates/stage-CONTEXT.md` to `stages/<NN-kebab>/CONTEXT.md`; fill
   One job, Inputs (Working = previous stage `output/`, Reference = `_config/`
   or `.specify/` files), Do NOT load, numbered Process, Outputs, one concrete
   Check.
2. Add the stage row to the pipeline table in root `CONTEXT.md`.
3. Create `stages/<NN-kebab>/output/` only when the stage produces artifacts;
   non-person checks write `output/check.md`, first line `pass` or
   `fail: <why>`.
4. Validate: `python3 _tools/links.py` from the root must report 0 broken
   (it skips `_templates/` and dot-folders).

## Verification gate (stage 05, every claim)

Run from the workspace root, in order, and record observed (not hoped)
results in `stages/05-verification/output/verification-report.md` +
`check.md`:

```bash
npx tsc --noEmit
npx vitest run
npm run build
npx cap sync
```

Native claims add: xcodebuild `** BUILD SUCCEEDED **` for
`com.agrasandhani/ios/App/App.xcworkspace` scheme `App`, then install/launch
on the physical iPad (`xcrun devicectl`) and verify the process runs.

## Walk test (before calling a restructure done)

- Cold agent answers "where am I / where do I go for task X" from `AGENTS.md`
  + at most two reads.
- Any working folder's contract names exact inputs, job, output, and check.
- Status is statable from disk alone (files present + `check.md` verdicts).
- No fact lives in two places; no routing file carries content.
- `python3 _tools/links.py` reports 0 broken.
- One contract + its inputs stays loadable in one step (no whole-repo loads).

## Red flags — stop and fix the structure

| Rationalization | Reality |
|---|---|
| "Just add the CSS next to the related rule mid-file" | Mid-file edits lose to later layers or shadow the master layer. Append at the end. |
| "One more routing table in CLAUDE.md for convenience" | Two catalogs drift. CLAUDE.md is a pointer; AGENTS.md routes. |
| "Save this workspace JSON directly here, it's faster" | Bypasses journal + project summary. Use `storage.ts` helpers via WorkspaceContext. |
| "The stage is obvious, skip the contract/check" | Without a Check, downstream amplifies mistakes. Every stage ends at a check. |
| "Copy the tokens into the component so it's self-contained" | One home per fact: `_config/design-tokens.md` → CSS variables. Link, don't copy. |
| "Tests passed locally in my head" | Record only command output you actually ran (stage 05). |

## References

- Generic method + templates: `~/.claude/skills/icm-architect/` (invariants,
  forms, `assets/templates/`, `scripts/links.py`).
- This repo: `AGENTS.md` (L0), `CONTEXT.md` (L1), `stages/*/CONTEXT.md` (L2),
  `_config/` + `.specify/` (L3), `src/` + native targets (L4).
- Constitution and parity rules: `.specify/memory/constitution.md`,
  `AGENTS.md` Non-Negotiable Rules.
