# 02_spec-and-architecture - specify before building

One job: keep the Spec-Kit specification and domain contracts as the single source of functional truth.

## Inputs
- Working (this run): `../01-reverse-engineering/output/apk-web-audit.md`
- Reference (every run): `../../.specify/memory/constitution.md`
- Reference (every run): `../../_config/design-tokens.md`
- Reference (every run): `../../_config/tablet-platform-rules.md`

Do NOT load: `../../src/` implementation files (spec first, code second), or the APK itself.

## Process
1. If the audit output is missing or empty, stop and say which.
2. Maintain `.specify/specs/001-studyspace-tablet-app/spec.md`, `plan.md`, `tasks.md`, and `checklist.md` from the audit evidence.
3. Keep domain types in `../../src/types/agrasandhani.ts` aligned with the spec's data model (storage keys `agrasandhani_*_v2` only).

## Outputs
- Updated spec/plan/tasks/checklist -> `../../.specify/specs/001-studyspace-tablet-app/`
- Domain contracts -> `../../src/types/agrasandhani.ts`

## Check
A checker confirms every spec claim traces to the audit or constitution and the checklist matches the spec; verdict to `output/check.md`, first line `pass` or `fail: <why>`.
