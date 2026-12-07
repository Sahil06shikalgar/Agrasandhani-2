# Implementation Plan: StudySpace Tablet Reconstruction

**Tech Stack**:
- Frontend: React `18.3.1`, TypeScript `5.x`, Vite `5.x` / `6.x`, `pdfjs-dist@4.10.38`, `pdf-lib@^1.17.1`, `lucide-react@0.454.0`
- Native Shell: `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/status-bar`, `@capacitor/splash-screen`
- Testing: `vitest`, `@testing-library/react`, `jsdom`

## Architecture Decisions
1. **Modular TypeScript Reconstruction**: Split the reverse-engineered `215 KB` app bundle into strongly typed domain models (`src/types/studyspace.ts`), storage/sample generators (`src/lib/`), React contexts (`src/context/`), and feature components (`src/components/`).
2. **PDF Worker Bundling**: Bundle `pdfjs-dist/build/pdf.worker.min.mjs` cleanly via Vite `?url` import so it works identically offline on iPad `WKWebView`, Android `WebView`, and web browsers (avoiding fragile root-absolute `/assets/...` path failures on `capacitor://` or `https://localhost`).
3. **Native File Export Bridge**: Wrap file downloads in `downloadOrShareFile()` (`src/lib/nativeExport.ts`) which uses `@capacitor/filesystem` + `@capacitor/share` on native iOS/Android platforms and `<a download>` on desktop/mobile web.
4. **Tablet & Stylus Polish**: Preserve exact CSS variables and class names from `index-D6lNpMp5.css`, adding `env(safe-area-inset-*)`, `100dvh`, `touch-action: none` on ink canvases, and `-webkit-overflow-scrolling: touch`.
