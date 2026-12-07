# StudySpace Engineering Constitution (Spec-Kit)

## Core Principles

### I. Exact Functional & Visual Parity
Every screen, flow, label, color token, keyboard shortcut, storage schema, and PDF capability observed in `app-debug.apk` and `https://studyspace-research-app.netlify.app/` MUST be reproduced faithfully. No invented features that alter the core UX, and no dropped capabilities.

### II. Offline-First & Local Persistence
All user profiles, sessions, projects, workspaces, annotations, excerpts, idea cards, connections, ink strokes, and rich-text notes persist locally using the exact keys (`studyspace_users_v2`, `studyspace_session_v2`, `studyspace_projects_v2`, `studyspace_ws_v2_<projectId>`) and IndexedDB (`studyspace_db`, store `pdf_files`) so existing data and `.studyspace.json` packages remain 100% compatible.

### III. Tablet & Physical Device Ergonomics
The rebuilt application targets physical iPads (iPadOS) and Android Tablets via Capacitor while remaining a full PWA/Web app:
- Safe-area aware layout (`env(safe-area-inset-*)`, `100dvh`).
- Smooth finger + Apple Pencil / Stylus pointer handling (`PointerEvent`, `touch-action: none` on ink/drag surfaces).
- Native Capacitor export/share fallback (`@capacitor/filesystem` + `@capacitor/share`) for WebView environments where `<a download>` is restricted.

### IV. Spec-Driven & Layered Context Discipline
Every implementation module maps cleanly to a documented Spec-Kit task and ICM stage contract. TypeScript strictness (`tsc --noEmit`), Vitest verification, Vite production build, and `npx cap sync` must pass before completion.
