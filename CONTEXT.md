# CONTEXT.md — Layer 1 Workspace Routing

This workspace follows the **Interpretable Context Methodology (ICM)** combined with **GitHub Spec-Kit**. Agents load only the context layers required for their assigned stage.

## Pipeline Stages

| Stage | Folder | Purpose | Status |
|-------|--------|---------|--------|
| 01 | `stages/01-reverse-engineering/` | Extract & audit `app-debug.apk`, Netlify web build, and Diawi metadata | Complete |
| 02 | `stages/02-spec-and-architecture/` | Spec-Kit constitution, spec, plan, tasks, and modular TS architecture | Complete |
| 03 | `stages/03-web-app-implementation/` | Modular React + TypeScript + Vite Agrasandhani web app (StudySpace reconstruction) | Complete |
| 04 | `stages/04-native-tablet-targets/` | Capacitor iOS (physical iPad) & Android Tablet native setup | Complete |
| 05 | `stages/05-verification/` | Typecheck, unit/integration tests, Vite build, Capacitor sync | Complete |
| 06 | `stages/06-liquidtext-research/` | LiquidText functions/features/updates research + Agrasandhani comparison audit | Complete |

## Shared Reference Layer (`_config/`)

- `_config/design-tokens.md`: Monochromatic design tokens, typography, spacing, breakpoints.
- `_config/tablet-platform-rules.md`: iPadOS physical device & Android tablet configuration requirements.
- `_templates/stage-CONTEXT.md`: Blank stage contract (copy for any new `stages/NN-*/` folder).
- `_tools/links.py`: Link/contract-input checker — run `python3 _tools/links.py` from the root; every link must resolve.
- `.claude/skills/agrasandhani-architecture/SKILL.md`: This workspace's ICM architecture as a reusable skill (where new code, tests, and stages go).

Every stage ends at a check: a non-person check writes `output/check.md` beside its output, first line `pass` or `fail: <why>`.
