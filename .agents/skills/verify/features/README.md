# NativeScript Next Android verification map

This directory is the maintained source for verifying user-facing behavior of NativeScript Next apps on Android. Read this index before driving the emulator, then follow the matching feature file.

## Baseline preconditions

- One Android emulator is online on `emulator-5554` (or an explicit `--serial=<id>`) with `1080x2400` display resolution.
- Host `adb` and `ffmpeg` are on `PATH`.
- `node scripts/e2e-android.mjs --doctor --serial=emulator-5554` prints `"ok": true` and `"true"` for each package you plan to verify.
- Target apps are installed with debug or release builds matching the branch under test.
- No other verification run is driving the same emulator serial concurrently.

## Driving conventions

- Start every suite from a cold launch (`am force-stop` + `logcat -c` + launcher intent).
- Prefer accessibility text handles (`waitForNode`, `tapText`) where the app settles for `uiautomator`, and screen-relative coordinates plus pixel/video assertions where live animations run continuously.
- Treat every command in the feature files as literal.
- Keep `dist/e2e-android/<runId>/summary.json` intact after cleanup.

## Proof and skip reporting

- Record the exact command run, the resulting `dist/e2e-android/<runId>/summary.json` path, and the pass/fail/skip counts.
- Capture both action and resulting state (UI node checks, screenshot diffs, or 20 FPS transition videos) plus clean logcat.
- Report any uninstalled package or missing precondition as `skipped` or `failed` with the unmet precondition. Never report a skipped suite as verified.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior, followed by four H2 sections in this order:

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with scripts/e2e-android.mjs`
4. `Gotchas`

## Features

- [Dyad Mobile playback, gestures, artwork, and equalizer](./dyad-mobile.md) covers startup, tab switching, mini-player pan vs tap, Now Playing artwork vibrancy, horizontal/vertical sheet pans, and 10-band Equalizer drawer interactions.
- [Markets Solid layout stability and routing transitions](./markets-solid.md) covers cold startup, zero vertical shift across live price ticks, zero 1-frame flash on detail push and Order Ticket modal push, clean back pop, and bottom tab switching.
- [Framework demos (GitHub Angular, Bluesky React, Podcast Vue)](./framework-demos.md) covers startup rendering, scrolling, navigation, and bottom tab switching across the Angular, React, and Vue Android demo apps.
- [Desktop Windows (WinUI 3) & Linux (GTK4 / WSL2) E2E parity](./desktop-windows-linux.md) covers full 5-app verification (`dyad`, `markets-solid`, `github-angular`, `bluesky-react`, `podcast-vue`) with zero OS focus steal on Windows, real WSLg GTK4 rendering on Linux, shared `pixel-checks.mjs` assertions, and frame-time / Mason batch telemetry.
