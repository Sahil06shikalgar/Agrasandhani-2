# 04_native-tablet-targets - configure physical tablet builds

One job: keep Capacitor iOS (physical iPad) and Android tablet targets installable from the web build.

## Inputs
- Working (this run): `../../dist/`
- Reference (every run): `../../_config/tablet-platform-rules.md`
- Reference (every run): `../../capacitor.config.ts`
- Reference (every run): `../../docs/BUILD_IPAD_AND_ANDROID.md`

Do NOT load: `../../src/` feature code (native config only), or Android SDK/IOS simulator internals beyond config files.

## Process
1. If `../../dist/` is missing or stale, stop and route to stage 03 (`npm run build` first).
2. Sync with `npx cap sync` from the workspace root.
3. Change signing, bundle IDs, icons, or Info.plist only per `../../_config/tablet-platform-rules.md`; keep iOS under `../../com.agrasandhani/ios/` and Android under `../../com.agrasandhani/android/` (paths fixed by `capacitor.config.ts`).

## Outputs
- iOS project -> `../../com.agrasandhani/ios/`
- Android project -> `../../com.agrasandhani/android/`
- Build/install guide -> `../../docs/BUILD_IPAD_AND_ANDROID.md`

## Check
`npx cap sync` succeeds and the iOS workspace builds: `xcodebuild -workspace com.agrasandhani/ios/App/App.xcworkspace -scheme App -configuration Debug -destination 'generic/platform=iOS' build`; verdict in `output/check.md`, first line `pass` or `fail: <why>`.
