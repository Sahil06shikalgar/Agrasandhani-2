# 05_verification - prove it before claiming done

One job: run the gate, record observed results, never claim unrun success.

## Inputs
- Working (this run): `../../.specify/specs/001-studyspace-tablet-app/checklist.md`
- Reference (every run): `../../_config/design-tokens.md` (tokens spot-check)

Do NOT load: stage 01-04 outputs beyond the checklist, or historical verification reports as evidence for the current run.

## Process
1. Run from the workspace root: `npx tsc --noEmit`
2. Run `npx vitest run`
3. Run `npm run build`
4. Run `npx cap sync`
5. Record observed results (exact counts/exit codes) in `output/verification-report.md` and write `output/check.md` (first line `pass` or `fail: <why>`).

## Outputs
- `verification-report.md` -> `output/`
- `check.md` -> `output/`

## Check
This stage IS the check: any failing command means `check.md` first line is `fail: <command>` and the run stops here.
