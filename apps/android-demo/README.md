# `@ns-experiment/android-demo`

NativeScript Android (`@nativescript/android@9.1.3`) test application exercising:
- Pure C11 `@ns-experiment` micro-kernel (`native/kernel/src/ns_kernel.c`) compiled via Android NDK CMake + Prefab v2 (`NativeScript::NativeScript`, `NapiRuntime.h`, `node_api.h`).
- Zero-copy `SharedArrayBuffer` command ring flushing via Node-API (N-API v8) and `NsAndroidRuntime.kt`.
- Real Android views (`NsViewHost`, `NsTextHost`, `NsImageHost`) laid out by `@ns-experiment/layout-mason`.
- Automated `[NS_EXPERIMENT_ANDROID_VERIFY]` logcat verification markers + on-device core suite.

## Local Environment Prerequisites

- `ANDROID_HOME=C:\Users\Dylan\AppData\Local\Android\Sdk`
- Installed NDK: `27.3.13750724` | CMake: `3.22.1` | Platforms: `android-35` | Build-tools: `35.0.0`
- Installed x86_64 AVDs: `spartan_ns_test` (API 36.1) or `mason_api33` (API 33)

## Build & Emulator Verification Commands (PowerShell)

1. Install workspace dependencies after Phase 1 merges:
   ```powershell
   yarn install
   ```

2. Run headless TypeScript + Vitest verification for the demo scene:
   ```powershell
   yarn tsc -p apps/android-demo/tsconfig.json --noEmit
   yarn vitest run --root apps/android-demo
   ```

3. Boot an Android emulator (choose `spartan_ns_test` or `mason_api33`):
   ```powershell
   Start-Process "$env:ANDROID_HOME\emulator\emulator.exe" -ArgumentList "-avd","mason_api33","-no-snapshot-load"
   adb wait-for-device
   adb shell getprop sys.boot_completed
   ```

4. Build & deploy the `@nativescript/android@9.1.3` APK (with CMake + Prefab N-API bridge):
   ```powershell
   Push-Location apps/android-demo
   ns build android --env.platform=android
   ns run android --no-hmr
   Pop-Location
   ```

5. Verify real rendering, layout rects, N-API flush, and core suite over `adb logcat`:
   ```powershell
   adb logcat -c
   adb shell am start -n org.nativescript.experiment.demo/com.tns.NativeScriptActivity
   adb logcat -s NS_EXPERIMENT_ANDROID_VERIFY
   ```
   Expected markers:
   - `[NS_EXPERIMENT_ANDROID_VERIFY] [NAPI_READY] Installed globalThis.__nsExperimentNativeKernel (abi=0x000100)`
   - `[NS_EXPERIMENT_ANDROID_VERIFY] PASS mason_sab_scene ...`
   - `[NS_EXPERIMENT_ANDROID_VERIFY] PASS native_render_tree nodes=6`
   - `[NS_EXPERIMENT_ANDROID_VERIFY] PASS core_suite passed=4 failed=0 napi=true`
   - `[NS_EXPERIMENT_ANDROID_VERIFY] PASS ALL_CHECKS_COMPLETE`
