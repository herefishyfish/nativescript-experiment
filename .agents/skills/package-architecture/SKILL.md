---
name: package-architecture
description: >-
  Blueprint and step-by-step runbook for authoring, splitting, and wiring
  NativeScript Next packages across core, Android, iOS, Windows, and Linux.
  Use when creating a new package, migrating a flat package to the
  <feature>/{core,android,ios,windows,linux} layout, adding native platform
  backends, or wiring desktop/Android host plugins.
---

# NativeScript Next Package Architecture

## 1. Decide: Pure JS vs. Multi-Platform Split

- **Stay pure JS** when the feature has no OS backing or crossing FFI/JNI/N-API is slower than JS (`web/core`, `web/observable`, `web/streams`, `runtime/xml`, `runtime/styles`, `runtime/router-hybrid`, `frameworks/*`).
- **Split into `<feature>/{core,android,ios,windows,linux}`** when the OS provides a native subsystem, widget, network stack, hardware crypto, storage, or media API.

## 2. Standard Directory Layout

```text
packages/<group>/<feature>/
├── core/
│   ├── package.json          # @ns-experiment/<name>, optionalDependencies for -android/-ios/-windows/-linux
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── src/index.ts          # Platform-first registry (registerPlatform*Backend) + JS fallback
│   └── tests/*.spec.ts
├── android/
│   ├── package.json          # @ns-experiment/<name>-android
│   ├── src/index.ts          # JS/TS adapter calling Android bridge or widget commands
│   ├── platforms/android/
│   │   ├── include.gradle    # Maven deps (e.g. OkHttp, Glide, Media3) when needed
│   │   ├── src/main/java/... # Kotlin bindings to Android SDK / ecosystem libs
│   │   ├── src/main/cpp/...  # ONLY when calling real Android NDK / POSIX C APIs
│   │   └── src/main/resources/META-INF/services/... # ServiceLoader plugin discovery
│   └── tests/*.spec.ts
├── ios/
│   ├── package.json          # @ns-experiment/<name>-ios
│   ├── src/index.ts
│   ├── platforms/ios/        # .podspec + Swift wrapper over Apple frameworks
│   └── tests/*.spec.ts
├── windows/
│   ├── package.json          # @ns-experiment/<name>-windows
│   ├── src/index.ts
│   ├── platforms/windows/    # CMakeLists.txt + WinUI 3 / Win32 / WinHTTP / CNG C++20
│   └── tests/*.spec.ts
└── linux/
    ├── package.json          # @ns-experiment/<name>-linux
    ├── src/index.ts
    ├── platforms/linux/      # CMakeLists.txt + GTK4 / GdkPixbuf / libcurl / OpenSSL C++17
    └── tests/*.spec.ts
```

## 3. Platform Library Matrix (No Hand-Rolled Stacks)

| Domain | Android | iOS | Windows | Linux |
| :--- | :--- | :--- | :--- | :--- |
| **HTTP / WebSocket** | OkHttp (`okhttp3`) | `URLSession` / `URLSessionWebSocketTask` | WinHTTP (`winhttp.lib`) | `libcurl` |
| **Crypto / Random** | `java.security` / `javax.crypto` (Conscrypt/BoringSSL) + `SecureRandom` | `CryptoKit` / `CommonCrypto` | Windows CNG (`bcrypt.lib`) | OpenSSL `libcrypto` (`EVP_*`) |
| **Image Cache / Decode** | Glide (`NsGlideImageLoader.kt`) | `NSCache` / `URLCache` / `ImageIO` | WinHTTP + WIC (`windowscodecs.lib`) | `libcurl` + `GdkPixbuf` / `GdkTexture` |
| **Media / Video** | ExoPlayer / Media3 | `AVPlayer` | WinUI 3 `MediaPlayerElement` | GTK4 `GtkVideo` / `GtkPicture` |
| **Navigation** | `ActionBar` / AndroidX `Fragment` | `UINavigationController` | WinUI 3 `CommandBar` + `Grid` stack | GTK4 `GtkHeaderBar` + `GtkStack` |
| **File System** | NDK POSIX `<fcntl.h>` / `<sys/stat.h>` / `<dirent.h>` | `FileManager` / POSIX | Win32 `CreateFileW` / `ReadFile` / `WriteFile` | POSIX / XDG |
| **Connectivity** | `ConnectivityManager` / `NetworkCallback` | `NWPathMonitor` | `INetworkListManager` / `GetBestInterfaceEx` | `netlink` / NetworkManager |
| **App Settings** | `SharedPreferences` | `UserDefaults` | Win32 Registry / atomic JSON store | XDG atomic key-value store |

## 4. Wiring Checklist When Adding or Moving a Package

1. **Workspace & path references:** Update root `package.json` workspaces (if depth changed), `scripts/pack-core-dropin.mjs`, `scripts/build-android-app.mjs`, `tools/core-dropin/vite.config.ts`, `packages/tooling/vite-plugin/`, and any `apps/demo-*/` aliases.
2. **Android AAR (`tools/android-dropin-aar/library/build.gradle`):** Register the package's `platforms/android/src/main/java`, `res`, `resources`, and Maven dependencies from `include.gradle`.
3. **Windows Host (`scripts/build-windows-host.mjs`):** Add new `.cpp` plugin sources, include dirs, and system `.lib` files (`winhttp.lib`, `bcrypt.lib`, `windowscodecs.lib`, etc.). Ensure plugin registration is explicitly referenced or linker-preserved so MSVC does not strip static initializers.
4. **Linux Host (`scripts/build-linux-host.mjs`):** Add new `.cpp` plugin sources and `pkg-config` flags (`gtk4`, `gdk-pixbuf-2.0`, etc.). Ensure plugin registration is preserved under ELF linking.

## 5. Verification Gates (All Required Before Commit)

1. **TypeScript & Vitest:** Run `tsc` and `vitest` across all affected packages (`node ./node_modules/typescript/bin/tsc`, `node ./node_modules/vitest/vitest.mjs`).
2. **Protocol checks:**
   - `node scripts/check-wire-protocol.mjs`
   - `node scripts/generate-protocol-constants.mjs --check`
3. **Android Gradle compile:**
   - `cd tools/android-dropin-aar && .\gradlew.bat :library:compileReleaseKotlin -PnsWithMason=true`
4. **Core drop-in bundle:**
   - `node scripts/pack-core-dropin.mjs --with-mason --skip-aar`
5. **Desktop host builds & E2E (zero focus steal):**
   - Windows: `NS_NO_ACTIVATE=1 node scripts/e2e-windows.mjs --suite=all`
   - Linux (WSL2): `wsl -d Ubuntu -- bash -lc "cd /mnt/d/Code/NativeScript/next && node scripts/e2e-linux.mjs --suite=all"`
6. **Hygiene audit:** Verify 0 hand-authored files `>= 1,000` lines, `0 any`, `0 as unknown as`, and no private paths or IP addresses.
7. **Mobile native verification notes:** iOS Swift sources require macOS `xcodebuild` (cannot be compiled on Windows/Linux hosts), and Android native bridges (e.g. OkHttp fetch, Conscrypt/JCA crypto, Glide, Media3) should be smoke-tested on an Android emulator or physical device whenever modified.
