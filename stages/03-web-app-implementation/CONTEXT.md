# 03_web-app-implementation - build the modular web app

One job: implement the spec as a modular React + TypeScript + Vite app.

## Inputs
- Working (this run): `../../.specify/specs/001-studyspace-tablet-app/spec.md`
- Working (this run): `../../.specify/specs/001-studyspace-tablet-app/plan.md`
- Reference (every run): `../../_config/design-tokens.md`
- Reference (every run): `../../_config/tablet-platform-rules.md`
- Reference (every run): `../../.specify/memory/constitution.md`

Do NOT load: `../../app-debug.apk` binaries, stage 01/02 outputs beyond the spec, or whole node_modules.

## Process
1. If the spec is missing, stop and say so (route to stage 02).
2. Implement by domain under `../../src/components/` (`reader/`, `workspace/`, `notes/`, `studio/`, `library/`, `auth/`, `common/`); pure logic in `../../src/lib/`, shared state in `../../src/context/`, types in `../../src/types/agrasandhani.ts`. See `.claude/skills/agrasandhani-architecture/SKILL.md`.
3. Style through CSS variables only: base layers in `../../src/styles/app.css`, master design-system overrides appended at the end of the file.
4. Run the verification gate from stage 05 before handing off.

## Outputs
- Implementation -> `../../src/`
- Public assets -> `../../public/`
- Production build -> `../../dist/`

## Check
Stage 05 gate passes (`npx tsc --noEmit`, `npx vitest run`, `npm run build`, `npx cap sync`); verdict recorded in `../05-verification/output/check.md`.
