---
name: verify
description: "Drive and verify NativeScript Next apps (Dyad, Markets Solid, GitHub Angular, Bluesky React, and Podcast Vue) across Android (real emulator via ADB), Windows (WinUI 3 + modular MasonKit with zero OS focus steal), and Linux (WSL2/WSLg GTK4 + libmasonkit.so) using one canonical pixel verifier (`scripts/e2e/pixel-checks.mjs`). Use before shipping runtime, MasonKit, gesture, navigation, desktop host, or demo changes."
---

# Verify NativeScript Next (Android, Windows & Linux)

This skill drives the real 5-app matrix (**Dyad**, **Markets Solid**, **GitHub Angular**, **Bluesky React**, **Podcast Vue**) end to end across all three supported platforms using ONE shared pixel/transition verifier (`scripts/e2e/pixel-checks.mjs`):

- **Android** (`scripts/e2e-android.mjs` + `scripts/e2e/android-driver.mjs`): Real emulator (`emulator-5554`), ADB `uiautomator dump`, real touch/swipe gestures, 20 FPS `screenrecord` transition flash checks, and logcat assertions. Evidence: `dist/e2e-android/<runId>/summary.json`.
- **Windows** (`scripts/e2e-windows.mjs` + `scripts/e2e/windows-driver.mjs`): Real WinUI 3 (`ns_windows_host.node` + WinAppSDK + modular `NativeScript.Mason.dll`) with **strict zero OS focus steal** (`NS_NO_ACTIVATE=1`, `--hidden`, `DYAD_SELFTEST_OUT`, `windowsHide: true`). Evidence: `dist/e2e-windows/<runId>/summary.json`.
- **Linux (WSL2 / WSLg)** (`scripts/e2e-linux.mjs` + `scripts/e2e/linux-driver.mjs`): Real GTK4 (`ns_linux_host.node` + `ns_mason_linux_batch.node` + modular `libmasonkit.so` + `libfontmanager.so`) on Wayland/WSLg. Evidence: `dist/e2e-linux/<runId>/summary.json`.

Read [features/README.md](./features/README.md) first, then follow the matching feature file for the area you changed (including [features/desktop-windows-linux.md](./features/desktop-windows-linux.md) for Windows & Linux desktop parity).

## Doctor

Run read-only environment checks before driving any suite:

```bash
# Android emulator & APKs
node scripts/e2e-android.mjs --doctor --serial=emulator-5554

# Windows WinUI 3 host, Dyad unpackaged exe & 4 framework demos
node scripts/e2e-windows.mjs --doctor

# Linux (WSL2 Ubuntu / WSLg) GTK4 host, libmasonkit.so, Dyad Linux & 4 framework demos
node scripts/e2e-linux.mjs --doctor
```

Expected output: JSON with `"ok": true` and `true` for every target binary/addon/demo you plan to verify.

## Drive

Run full 5-app matrices or targeted single-app suites:

```bash
# Android (5/5)
npm run e2e:android -- --suite=all --serial=emulator-5554
node scripts/e2e-android.mjs --suite=markets-solid --serial=emulator-5554 --keep-artifacts

# Windows WinUI 3 (5/5, strict zero OS focus steal)
npm run e2e:windows
node scripts/e2e-windows.mjs --suite=dyad --keep-artifacts

# Linux GTK4 via WSL2 Ubuntu / WSLg (5/5)
npm run e2e:linux
node scripts/e2e-linux.mjs --suite=markets-solid --keep-artifacts
```

Supported `--suite` values across ALL three runners:
- `all`
- `dyad`
- `markets-solid`
- `github-angular`
- `bluesky-react`
- `podcast-vue`

## Proof Standards

Every suite across Android, Windows, and Linux verifies:
1. **Real non-blank rendering:** Shared `pixel-checks.mjs` decodes PNG screenshots to RGB (`ffmpeg` with pure-Node zlib fallback) and asserts non-zero file size, luminance `stdDev`, and `nonDarkRatio`.
2. **Layout & tree assertions:** `uiautomator` nodes (Android), `tree.json` non-zero layout rects & real OS widget classes (Windows/Linux demos), or `selftest-report.json` (`masonBackend: "modular"`, live node count, `clippedZeroTextCount === 0` on Dyad).
3. **Navigation, tabs, scroll & gesture responsiveness:** Pixel diffs (`diffScreenshots`, `diffRegion`) between distinct screens/tabs plus `analyzeTransitionFrames` / `analyzeVideoTransition` zero-flash / zero-blank-frame checks.
4. **Frame-time & Mason batch telemetry:** Captures `p50FrameMs`, `p95FrameMs`, `maxFrameMs`, `droppedFrames`, `cssRebuildCount` (demos) and `p95ExecMs`, `totalExecMs`, `batchExecCalls`, `liveNodes` (Dyad) in `summary.json`.
5. **Clean logs & exit code 0:** Zero uncaught JS `TypeError`/`ReferenceError`, zero fatal crashes (`0xC0000409`, `FATAL EXCEPTION`, `GLib-CRITICAL`/`Gtk-CRITICAL`), and zero Mason batch failures.
6. **Zero OS focus steal on Windows:** Every Windows E2E run sets `NS_NO_ACTIVATE=1`, `--hidden` / `DYAD_SELFTEST_OUT`, and `windowsHide: true`, and never brings test windows to the foreground or injects global OS mouse/keyboard input.

Never treat a `skipped` suite as passing.

## Evidence & Cleanup

- Evidence is written to `dist/e2e-{android,windows,linux}/<runId>/summary.json`.
- Intermediate screenshots are automatically pruned on passing runs unless `--keep-artifacts` is passed; failure artifacts and `summary.json` are always preserved.
- Android restores animation scales (`1`) and force-stops tested packages automatically; Windows & Linux processes exit cleanly with code `0` and kill timed-out children. Never kill the Android emulator (`qemu-system-*`) or delete `summary.json`.

## Helpers

- `scripts/e2e/pixel-checks.mjs`: Canonical PNG/RGB/stdDev/region/diff/20-FPS transition flash verifier shared by Android, Windows, and Linux.
- `scripts/e2e-android.mjs` & `scripts/e2e/android-driver.mjs`: Android emulator E2E runner (`npm run e2e:android`).
- `scripts/e2e-windows.mjs` & `scripts/e2e/windows-driver.mjs`: Windows WinUI 3 zero-focus-steal E2E runner (`npm run e2e:windows`).
- `scripts/e2e-linux.mjs` & `scripts/e2e/linux-driver.mjs`: Linux GTK4 (WSL2/WSLg) E2E runner (`npm run e2e:linux`).
