# Agrasandhani — StudySpace Tablet Reconstruction

This repository reconstructs **StudySpace** (reverse-engineered from `app-debug.apk`, `https://studyspace-research-app.netlify.app/`, and `https://webapp.diawi.com/install/ipcz6K`) as a clean, modular TypeScript/React + Vite + Capacitor application configured for **physical iPad (iPadOS)** and **Android Tablet** devices.

It combines:
- **REA (`morluto/rea`)** reverse-engineering methodology and concrete binary/bundle evidence.
- **GitHub Spec-Kit (`github/spec-kit`)** specification-driven development in `.specify/`.
- **Interpretable Context Methodology (`RinDig/Interpretable-Context-Methodology`)** layered filesystem context in `CONTEXT.md`, `_config/`, and `stages/`.

## Folder Map (Layered Context)

- **Layer 0** (`AGENTS.md`, `CLAUDE.md`): Project identity, routing, and agent boundaries.
- **Layer 1** (`CONTEXT.md`): Stage routing and active pipeline map.
- **Layer 2** (`stages/<NN-stage>/CONTEXT.md`): Per-stage agent contract (`Inputs`, `Process`, `Outputs`, `Check`).
- **Layer 3** (`_config/`, `.specify/memory/constitution.md`, `stages/*/references/`): Factory reference — design tokens, tablet platform conventions, architectural principles. (`_config/` is this workspace's `_shared/`; the name is kept deliberately so existing links keep resolving. Blank templates live in `_templates/`, reusable scripts in `_tools/`.)
- **Layer 4** (`stages/*/output/`, `.specify/specs/001-studyspace-tablet-app/`, `src/`, `com.agrasandhani/ios/`, `com.agrasandhani/android/`): Working artifacts, source implementation, and native tablet targets. The native projects live under `com.agrasandhani/` via `ios.path` / `android.path` in `capacitor.config.ts`.
  - Inside `src/`: `components/<domain>/` (auth, common, library, notes, reader, studio, workspace), `context/` (Auth/Workspace/Device providers), `lib/` (pure, unit-tested helpers), `types/agrasandhani.ts` (domain contracts), `styles/app.css` (layered cascade — master design-system overrides append at the end). Tests mirror `lib/` + UI flows in `tests/`.

## Routing

| Task | Read Next |
|------|-----------|
| Navigate pipeline stages | `CONTEXT.md` |
| Read project engineering constitution | `.specify/memory/constitution.md` |
| Read functional & parity spec | `.specify/specs/001-studyspace-tablet-app/spec.md` |
| Read implementation plan & tasks | `.specify/specs/001-studyspace-tablet-app/plan.md`, `tasks.md` |
| Check visual tokens & tablet rules | `_config/design-tokens.md`, `_config/tablet-platform-rules.md` |
| Inspect APK/Web reverse-engineering audit | `stages/01-reverse-engineering/output/apk-web-audit.md` |
| Folder architecture & where new code goes | `.claude/skills/agrasandhani-architecture/SKILL.md` |

## Non-Negotiable Rules

1. **100% Functional & Visual Parity (branding exception)**: Match StudySpace (`com.studyspace.app`, v1.0) behavior, layout, interaction patterns, CSS tokens, sample project, PDF Studio, PDF Reader, Workspace Canvas, and Rich-Text Note Editor. The shipped app is **Agrasandhani**: its display name, in-app brand strings, permission prompts, and project-package filenames must say Agrasandhani. Persistence uses `agrasandhani_db` and `agrasandhani_*_v2`; legacy `studyspace_*` data is migrated on first launch, so never reintroduce the old storage keys.
2. **Tablet & Physical iPad Readiness**: Support iPadOS (`TARGETED_DEVICE_FAMILY`, multitasking, all orientations, Apple Pencil/stylus pointer events, safe-area insets, native Share/Filesystem export fallback) and Android Tablets (`largeScreens`/`xlargeScreens`, `resizeableActivity`, adaptive icons).
3. **Never touch `app-debug.apk`**: Keep `app-debug.apk` unmodified as the reference binary.
4. **Verify before claiming done**: Run `npx tsc --noEmit`, `npm run build`, `npx vitest run`, and `npx cap sync` after final edits.
