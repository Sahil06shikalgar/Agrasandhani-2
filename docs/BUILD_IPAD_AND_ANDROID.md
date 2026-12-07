# Building & Deploying Agrasandhani for Physical iPad & Android Tablets

This guide covers building, signing, and installing **Agrasandhani** (StudySpace reconstruction; bundle ID `com.agrasandhani`; reference APK `com.studyspace.app`, v1.0) onto a physical **iPad (iPadOS)** and an **Android Tablet**.

---

## Prerequisites

### Common (Web + Capacitor)
- **Node.js** 18+ and **npm**
- Build web assets and sync Capacitor native platforms before opening Xcode or Android Studio:
  ```bash
  npm install
  npm run build
  npx cap sync
  ```

### Required Host Tools for Native Compilation
> **Note on Host Environment**: Native binary compilation requires platform toolchains to be installed on the build machine:
> - **iOS / iPadOS**: macOS with **Xcode 27.2+** (iOS 15.0+ SDK; this project targets 15.0), Command Line Tools selected (`sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`), and **CocoaPods** (`pod --version`) to install `com.agrasandhani/ios/App/Pods`.
> - **Android**: **Java JDK 17** (required by Android Gradle Plugin 8.2.1), **Android SDK** (API 34 `compileSdkVersion` / `targetSdkVersion`, `minSdkVersion` 24), **Android Studio** (or Gradle CLI), and **ADB** (`platform-tools/adb`) for USB/wireless device installation.
>
> On this Mac, Xcode 27.2 and CocoaPods are installed and the iPad simulator build is verified. Android Studio, the Android SDK/ADB, and JDK 17 are not installed—install them before building the Android target.

---

## 1. Physical iPad (iPadOS) Build & Deploy

### Configured iPadOS Settings
- **Bundle Identifier**: `com.agrasandhani` (`MARKETING_VERSION = 1.0`, `CURRENT_PROJECT_VERSION = 2`)
- **Device Family**: `TARGETED_DEVICE_FAMILY = "1,2"` (Universal iPhone + iPad, `IPHONEOS_DEPLOYMENT_TARGET = 15.0`)
- **Multitasking & Orientations** (`com.agrasandhani/ios/App/App/Info.plist`):
  - `UIRequiresFullScreen = false` (enables Split View & Slide Over on iPadOS)
  - `UISupportedInterfaceOrientations~ipad` includes Portrait, Portrait Upside Down, Landscape Left, and Landscape Right
- **Files App & Permissions** (`com.agrasandhani/ios/App/App/Info.plist`):
  - `UIFileSharingEnabled = true`, `LSSupportsOpeningDocumentsInPlace = true`, `ITSAppUsesNonExemptEncryption = false`
  - `NSMicrophoneUsageDescription`, `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`
- **App Icon**: `1024x1024` opaque RGB `AppIcon-512@2x.png` in `com.agrasandhani/ios/App/App/Assets.xcassets/AppIcon.appiconset/`

### Step-by-Step Deployment to a Physical iPad

1. **Sync Web Assets & Install CocoaPods**:
   ```bash
   npm run cap:sync
   cd com.agrasandhani/ios/App && pod install && cd ../../..
   ```
   > If `com.agrasandhani/ios/App/Pods` is installed, always open **`com.agrasandhani/ios/App/App.xcworkspace`** (not `App.xcodeproj`) so Capacitor plugin pods (`CapacitorFilesystem`, `CapacitorShare`, `CapacitorSplashScreen`, `CapacitorStatusBar`) are linked. If opening without CocoaPods (e.g., to inspect project settings only), `com.agrasandhani/ios/App/App.xcodeproj` can be opened directly.

2. **Open in Xcode**:
   ```bash
   npx cap open ios
   # Or manually:
   open com.agrasandhani/ios/App/App.xcworkspace
   ```

3. **Configure Signing & Team**:
   - In Xcode's Project Navigator, select **App** -> **Targets: App** -> **Signing & Capabilities**.
   - Check **Automatically manage signing**.
   - Select your Apple ID / Developer **Team**.
   - Confirm **Bundle Identifier** is `com.agrasandhani`. If your team requires a different unique ID, append a suffix such as `com.agrasandhani.<yourname>`; the native folder name can stay `com.agrasandhani/`.

4. **Connect & Select Physical iPad**:
   - Connect your iPad via USB-C / Lightning and tap **Trust This Computer** on the iPad.
   - On iPadOS 16+, enable **Developer Mode** under **Settings -> Privacy & Security -> Developer Mode** and restart the iPad if prompted.
   - In Xcode's top scheme toolbar, choose **App** and select your connected physical iPad as the run destination.

5. **Build, Run & Trust Developer Certificate**:
   - Press **Cmd + R** (or click **Run**) to build and install Agrasandhani on the iPad.
   - On first install with a development or free Personal Team profile, iPadOS may show **"Untrusted Developer"**:
     - Go to **Settings -> General -> VPN & Device Management** on the iPad.
     - Select your Developer App certificate and tap **Trust**.
   - Re-launch **Agrasandhani** from the iPad Home Screen.

---

## 2. Android Tablet Build & Deploy

### Configured Android Tablet Settings
- **Application ID & Versioning** (`com.agrasandhani/android/app/build.gradle` & `com.agrasandhani/android/variables.gradle`):
  - `applicationId "com.agrasandhani"`, `versionCode 2`, `versionName "1.0"`
  - `minSdkVersion = 24`, `compileSdkVersion = 34`, `targetSdkVersion = 34`
- **Tablet Manifest Support** (`com.agrasandhani/android/app/src/main/AndroidManifest.xml`):
  - `<supports-screens>` with `smallScreens`, `normalScreens`, `largeScreens`, `xlargeScreens`, and `anyDensity` enabled
  - `android:resizeableActivity="true"` on both `<application>` and `<activity>` for split-screen / multi-window tablet mode
  - `android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation"` so orientation changes preserve WebView state
  - Permissions: `INTERNET` and `RECORD_AUDIO`
  - `FileProvider` configured with `res/xml/file_paths.xml` for `@capacitor/share`
- **Resources & Adaptive Icons**:
  - `res/values/strings.xml`: `app_name` = `Agrasandhani`, `custom_url_scheme` = `com.agrasandhani`
  - `res/values/ic_launcher_background.xml`: `#EFF6FF`
  - Launcher PNGs across `mipmap-mdpi`, `mipmap-hdpi`, `mipmap-xhdpi`, `mipmap-xxhdpi`, and `mipmap-xxxhdpi`

### Option A: Build & Install Debug APK via Gradle CLI

1. **Sync Web Assets to Android**:
   ```bash
   npm run cap:sync
   ```

2. **Build Debug APK** (requires Java JDK 17+ and Android SDK):
   ```bash
   cd com.agrasandhani/android
   ./gradlew assembleDebug
   ```
   The generated APK will be output to (relative to the Android project):
   `app/build/outputs/apk/debug/app-debug.apk`

3. **Install on Connected Android Tablet via ADB**:
   - Enable **USB Debugging** in **Settings -> Developer options** on the Android tablet and connect via USB.
   - Verify the device is visible and install:
     ```bash
     adb devices
     adb install -r app/build/outputs/apk/debug/app-debug.apk
     ```

### Option B: Build & Run via Android Studio

1. Open the Android project:
   ```bash
   npx cap open android
   # Or open the com.agrasandhani/android/ folder directly in Android Studio
   ```
2. Let Gradle sync complete (ensure Android Studio uses **JDK 17** in **Settings -> Build, Execution, Deployment -> Build Tools -> Gradle**).
3. Select your connected physical Android tablet (or a Pixel Tablet / large-screen AVD) in the device dropdown and click **Run ('app')**.

### Building a Signed Release APK / AAB
1. In Android Studio, choose **Build -> Generate Signed Bundle / APK...** (or configure `signingConfigs.release` in `com.agrasandhani/android/app/build.gradle`).
2. Select or create a `.jks` upload keystore, choose **release**, and build `./gradlew assembleRelease` or `./gradlew bundleRelease`.
