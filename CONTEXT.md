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

## Shared Reference Layer (`_config/`)

- `_config/design-tokens.md`: Light/dark color tokens, typography, spacing, breakpoints.
- `_config/tablet-platform-rules.md`: iPadOS physical device & Android tablet configuration requirements.
