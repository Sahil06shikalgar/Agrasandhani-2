# Stage 04: Native Tablet Targets (`stages/04-native-tablet-targets/CONTEXT.md`)

## Inputs
| Source | File/Location | Scope | Why |
|--------|--------------|-------|-----|
| Tablet Rules | `../../_config/tablet-platform-rules.md` | Full file | Physical iPad & Android Tablet settings |
| Web Build | `../../dist/` | Production assets | Bundled by Capacitor |

## Outputs
- `../../com.agrasandhani/ios/` (Xcode project configured for physical iPad deployment)
- `../../com.agrasandhani/android/` (Gradle project configured for Android Tablet deployment)
- `../../docs/BUILD_IPAD_AND_ANDROID.md` (Physical device signing & install instructions)
