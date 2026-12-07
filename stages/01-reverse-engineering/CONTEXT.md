# Stage 01: Reverse Engineering (`stages/01-reverse-engineering/CONTEXT.md`)

## Inputs
| Source | File/Location | Scope | Why |
|--------|--------------|-------|-----|
| Reference APK | `../../app-debug.apk` | Capacitor assets, manifest, dex metadata | Primary Android artifact |
| Live Web App | `https://studyspace-research-app.netlify.app/` | HTML & asset hashes | Verify web parity |
| Diawi Build | `https://webapp.diawi.com/install/ipcz6K` | App metadata & version | Verify distribution identity |

## Process
1. Inspect `app-debug.apk` container (`assets/capacitor.config.json`, `assets/capacitor.plugins.json`, `AndroidManifest.xml`, `META-INF/com/android/build/gradle/app-metadata.properties`).
2. Verify web bundle hashes against `https://studyspace-research-app.netlify.app/`.
3. Segment vendor bundles (`react@18.3.1`, `pdfjs-dist@4.10.38`, `pdf-lib`, `lucide-react@0.454.0`) from StudySpace application code.
4. Record complete findings in `output/apk-web-audit.md`.

## Outputs
| Artifact | Location | Format |
|----------|----------|--------|
| Audit Report | `output/apk-web-audit.md` | Markdown |
