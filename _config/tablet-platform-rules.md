# Tablet & Physical Device Rules (`_config/tablet-platform-rules.md`)

## Identity (from `app-debug.apk` & Diawi `ipcz6K`)

- App Name: `Agrasandhani`
- Bundle / Application ID: `com.agrasandhani`
- Reference APK Bundle / Application ID: `com.studyspace.app`
- Reconstruction Bundle / Application ID: `com.agrasandhani`
- Version: `1.0` (`versionCode` / `CFBundleVersion`: `1`)
- Web Directory: `dist`

## Physical iPad (`com.agrasandhani/ios/`) Requirements

1. **Device Family**: `TARGETED_DEVICE_FAMILY = "1,2"` (Universal with full iPad support) or iPad-optimized multitasking (`UIRequiresFullScreen = NO`, all 4 orientations in `UISupportedInterfaceOrientations~ipad`).
2. **File & Document Access**:
   - `UIFileSharingEnabled = YES`
   - `LSSupportsOpeningDocumentsInPlace = YES`
   - `ITSAppUsesNonExemptEncryption = NO`
3. **WebView & Touch/Pencil Ergonomics**:
   - `viewport-fit=cover` + CSS `env(safe-area-inset-top/bottom/left/right)` padding for iPadOS home indicator and status bar.
   - `touch-action: none` on ink/drawing/canvas drag surfaces for smooth Apple Pencil & finger gestures.
   - Native file export via `@capacitor/filesystem` + `@capacitor/share` when running in Capacitor native shell, with standard `<a download>` fallback on web.
4. **App Icons**: Generate complete iOS `AppIcon.appiconset` PNGs (including iPad 76x76@2x, 83.5x83.5@2x, 1024x1024 App Store icon) from `public/icon.svg`.

## Android Tablet (`com.agrasandhani/android/`) Requirements

1. **Manifest Tablet Support**:
   - `<supports-screens android:smallScreens="true" android:normalScreens="true" android:largeScreens="true" android:xlargeScreens="true" android:anyDensity="true" />`
   - `android:resizeableActivity="true"` for split-screen / multi-window on Android tablets.
   - `android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation"` so tablet rotation does not reload WebView state.
2. **Storage & Sharing**:
   - `FileProvider` configured in `res/xml/file_paths.xml` for sharing exported PDFs, Markdown notes, and `.agrasandhani.json` packages via `@capacitor/share` (legacy `.studyspace.json` files still import).
3. **Launcher Icons**: Generate crisp Agrasandhani launcher PNGs (`mipmap-*`) matching `public/icon.svg`.
