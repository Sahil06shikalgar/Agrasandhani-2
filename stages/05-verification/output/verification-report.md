# Verification Report (`stages/05-verification/output/verification-report.md`)

## Latest Run — 2026-12-09

| Check | Outcome | Notes |
|-------|---------|-------|
| `npx tsc --noEmit` | Passed (0 errors) | Strict TypeScript across `src/` and `tests/` |
| `npx vitest run` | Passed (`33` files, `168` tests) | Includes universal space-link graph, Magic Pencil PDF/Workspace/Notes flows, autosave journal recovery, pen-selection helpers, Pencil double-tap, device profile, unified navbar + unified Workspace/Notes search, status pages, merge reorder, pinch/device adaptation, PDF Studio, migration |
| `npm run build` | Passed | Vite production build |
| `npx cap sync` | Passed | 6 Capacitor plugins synced to iOS + Android (local folders only) |
| `xcodebuild` (generic iOS) | Held | Not run this round — iPad push held per user instruction |
| Physical iPad install + launch | Held | Last pushed build: databaseSequenceNumber 2180 (2026-12-08) |
| `python3 _tools/links.py` | Passed (0 broken) | ICM walk: every markdown link and contract input resolves |

## Automated Checks Run After Final Edits (historical)

| Check | Outcome | Notes |
|-------|---------|-------|
| `npx tsc --noEmit` | Passed (0 errors) | Strict TypeScript across `src/` and `tests/` |
| `npm run build` | Passed | Built `dist/` in `1.83s` (`pdf.worker.min` `1,375.84 kB`, CSS `78.34 kB`, JS `1,165.90 kB`) |
| `npx vitest run` | Passed (`8` files, `24` tests) | Covers Sample PDF & migration, PDF Studio, curved connections, project search, pinch zoom math, PDF selection rect clamping, Pencil/Hand/Palm detection & handwriting retention, Home cleanup, Workspace-only flow (no Notespace or PDF note popups/drawers), and UI flows |
| `npx cap sync android` | Passed | Synced all 6 plugins (`browser`, `filesystem`, `keyboard`, `share`, `splash-screen`, `status-bar`) and `dist/` into `com.agrasandhani/android/` (`0.052s`) |
| `npx cap sync ios` (`pod install`) | Passed | Synced all 6 Capacitor plugins + CocoaPods (`4.625s`) into `com.agrasandhani/ios/` |
| `xcodebuild` (`id=00008103-0019488C2623001E`) | Passed (`** BUILD SUCCEEDED **`) | Built signed `Debug-iphoneos/App.app` (`CapacitorBrowser` + all plugins) for `com.agrasandhani`; `xcrun devicectl device install app` reported `Operation timed out` (`NWError error 60`) reaching the iPad over network/USB |
| `plutil -lint com.agrasandhani/ios/App/App/Info.plist` | Passed (`OK`) | Validated `UIApplicationSceneManifest` (`SceneDelegate`), `CFBundleDocumentTypes` (`com.adobe.pdf`, `public.json`), 4 iPad orientations, multitasking, file sharing |
| iOS 18 & Android Tablet assets | Passed | Light/Dark/Tinted `1024x1024` iOS icons (`AppIcon.appiconset/Contents.json`) + 11 Android XML files + 15 launcher PNGs verified |
