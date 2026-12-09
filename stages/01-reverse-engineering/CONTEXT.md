# 01_reverse-engineering - extract reference evidence

One job: turn the reference binary and web build into an audit a builder can trust.

## Inputs
- Reference (every run): `../../app-debug.apk` (never modify it)
- Reference (every run): live web app https://studyspace-research-app.netlify.app/ (hashes only)
- Reference (every run): Diawi build https://webapp.diawi.com/install/ipcz6K (metadata only)

Do NOT load: `../../src/`, later stages' outputs, or the Spec-Kit specs.

## Process
1. If `../../app-debug.apk` is missing, stop and say so.
2. Inspect the APK container: `assets/capacitor.config.json`, `assets/capacitor.plugins.json`, `AndroidManifest.xml`, `META-INF/com/android/build/gradle/app-metadata.properties`.
3. Verify web bundle hashes against the live web app; segment vendor bundles (`react@18.3.1`, `pdfjs-dist@4.10.38`, `pdf-lib`, `lucide-react@0.454.0`) from application code.
4. Record findings in `output/apk-web-audit.md`.

## Outputs
- `apk-web-audit.md` -> `output/`

## Check
A person re-runs step 3 and confirms the recorded bundle hashes still match; the verdict is written to `output/check.md`, first line `pass` or `fail: <why>`.
