# Spec-Kit Task Breakdown

- [x] **T001**: Reverse-engineer `app-debug.apk`, Netlify web bundle, and Diawi metadata (`stages/01-reverse-engineering/`).
- [x] **T002**: Scaffold ICM layered context (`AGENTS.md`, `CONTEXT.md`, `_config/`, `stages/`) and Spec-Kit (`.specify/`).
- [x] **T003**: Initialize Vite + React + TypeScript + Capacitor project (`package.json`, `tsconfig.json`, `vite.config.ts`, `capacitor.config.ts`, `index.html`, `public/`).
- [x] **T004**: Implement `src/types/studyspace.ts`, `src/lib/sampleData.ts`, `src/lib/storage.ts`, `src/lib/nativeExport.ts`, `src/lib/pdfStudio.ts`, and `src/context/AuthContext.tsx` + `WorkspaceContext.tsx`.
- [x] **T005**: Implement `src/components/auth/AuthScreen.tsx`, `src/components/library/LibraryScreen.tsx`, and `src/components/studio/PdfStudioModal.tsx`.
- [x] **T006**: Implement `src/components/reader/PdfReader.tsx`, `src/components/reader/PdfPageView.tsx`, `src/components/reader/pdfDrawing.ts`, `src/components/workspace/WorkspaceCanvas.tsx`, `src/components/notes/NoteEditor.tsx`, and `src/components/workspace/WorkspaceShell.tsx`.
- [x] **T007**: Port `src/styles/app.css` with exact CSS tokens + iPadOS/Android tablet safe-area & stylus enhancements; wire `src/App.tsx` and `src/main.tsx`.
- [x] **T008**: Add Capacitor `com.agrasandhani/ios/` and `com.agrasandhani/android/` platforms, configure physical iPad & Android tablet manifests/Info.plist/icons, and write `docs/BUILD_IPAD_AND_ANDROID.md`.
- [x] **T009**: Write & run Vitest unit/integration tests (`tests/`), `npx tsc --noEmit`, `npm run build`, and `npx cap copy && npx cap sync android`.
