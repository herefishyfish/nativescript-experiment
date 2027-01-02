---
name: verify
description: "Drive and verify NativeScript Next Android apps (Dyad Mobile, Markets Solid, GitHub Angular, Bluesky React, and Podcast Vue) on a real Android emulator via ADB, uiautomator, 20 FPS transition recording, pixel checks, and logcat inspection. Use before shipping runtime, MasonKit, gesture, navigation, or demo changes."
---

# Verify NativeScript Next on Android

This skill drives the real installed Android APKs on an emulator (default `emulator-5554`) using `scripts/e2e-android.mjs` and `scripts/e2e/android-driver.mjs`. It exercises user journeys end to end and stores machine-readable proof under `dist/e2e-android/<runId>/`.

Read [features/README.md](./features/README.md) first, then follow the matching feature file for the area you changed.

## Launch

Ensure an Android emulator is running and the target APKs are installed.

1. Check connected devices:
   ```bash
   adb devices
   ```
   Wait until `emulator-5554` reports `device` (not `offline` or `unauthorized`).
2. Build and install any demo APK you modified from the repo root:
   ```bash
   node scripts/build-android-app.mjs apps/demo-markets-solid --app-id=org.nativescript.experiment.marketssolid --app-name="Pulse Markets" --abis=x86_64
   adb -s emulator-5554 install -r apps/demo-markets-solid/platforms/android/app/build/outputs/apk/debug/app-debug.apk
   ```
   Swap the app dir and `--app-id` for `apps/demo-github-angular` (`org.nativescript.experiment.githubangular`), `apps/demo-bluesky-react` (`org.nativescript.experiment.blueskyreact`), or `apps/demo-podcast-vue` (`org.nativescript.experiment.podcastvue`) as needed. For Dyad Mobile (`app.dyad.mobile`), build and install its Android debug APK from the Dyad checkout after repacking `@nativescript/core`.
3. Each suite cold-starts its own package (`am force-stop <pkg>` -> `logcat -c` -> launch) and waits past the Android splash screen before asserting UI state.
4. Isolation: do not run two verification runs against the same emulator serial at the same time. Only one foreground activity owns input and screenshots on a single Android serial. Pass `--serial=<other-emulator>` if running in parallel on a second AVD.

## Doctor

Run this read-only check before driving any suite or whenever a run looks off:

```bash
node scripts/e2e-android.mjs --doctor --serial=emulator-5554
```

Expected output: JSON with `"ok": true`, `"deviceOnline": true`, `"ffmpegOk": true`, `"resolution": "1080x2400"`, and `true` for each target package you intend to verify. If `"ok": false` or your target package reports `false`, fix the emulator or install the APK before driving.

## Drive

Run all five suites or one targeted suite via the root npm script or Node directly:

```bash
# Full matrix (Dyad + 4 framework demos)
node scripts/e2e-android.mjs --suite=all --serial=emulator-5554

# Single feature suite (keep all screenshots for manual visual review)
node scripts/e2e-android.mjs --suite=markets-solid --serial=emulator-5554 --keep-artifacts
```

Supported `--suite` values:
- `all`
- `dyad`
- `markets-solid`
- `github-angular`
- `bluesky-react`
- `podcast-vue`

Selector strategy:
- Prefer Android accessibility text and content descriptions (`waitForNode`, `tapText`) when the foreground app settles for `uiautomator` (Dyad Mobile when paused, GitHub Angular).
- For continuously animating screens (Markets Solid live ticker + beacon pulse, Bluesky React, Podcast Vue), use screen-relative coordinates scaled by `wm size`, cropped-region pixel stability (`diffRegion`), full-frame diff (`diffScreenshots`), and 20 FPS `screenrecord` transition analysis (`recordAndCheckTransition`).

## Evidence

Every run writes evidence to `dist/e2e-android/<runId>/`:
- `summary.json`: serial, suite, per-suite status (`passed`, `failed`, `skipped`), exact check list, duration, and any failure screenshot path.
- Failure screenshots (`*_FAIL_<suite>.png`) and failure transition videos (`e2e_<label>.mp4`) are always preserved on failure.
- Pass `--keep-artifacts` to retain all intermediate PNG screenshots on passing runs as well.

Proof standards:
- Drive real touch, swipe, and hardware-back events through `adb shell input`. Never call internal JS setters or test-only hooks to fake state transitions.
- Verify both the action and the resulting state (for example, verify mini-player pan changes the track title and does not open Now Playing, then verify mini-player tap opens Now Playing).
- Every suite ends with `assertCleanLogcat(pkg)`, checking for `FATAL EXCEPTION` in the target process, `[NsMasonBatchAndroid] Batch execution failed`, and uncaught JS `TypeError` or `ReferenceError`.
- Never treat a `skipped` suite (uninstalled package) as passing.

## Cleanup

Each suite automatically calls `am force-stop <pkg>` on the package it launched and restores Android animation scales (`window_animation_scale`, `transition_animation_scale`, `animator_duration_scale`) to `1` in its `finally` block.

Manual cleanup after an aborted run (only touches driven packages and emulator scratch files, never deletes `dist/e2e-android/` evidence):

```bash
adb -s emulator-5554 shell "am force-stop app.dyad.mobile; am force-stop org.nativescript.experiment.marketssolid; am force-stop org.nativescript.experiment.githubangular; am force-stop org.nativescript.experiment.blueskyreact; am force-stop org.nativescript.experiment.podcastvue; rm -f /sdcard/e2e_*.mp4 /sdcard/e2e_ui.xml; settings put global window_animation_scale 1; settings put global transition_animation_scale 1; settings put global animator_duration_scale 1"
```

Never kill the emulator process (`qemu-system-*`) or unrelated ADB devices, and never delete `dist/e2e-android/<runId>/summary.json`.

## Helpers

- `scripts/e2e-android.mjs`: CLI runner (`--doctor`, `--suite=<name>`, `--serial=<id>`, `--keep-artifacts`). Also wired as `npm run e2e:android`.
- `scripts/e2e/android-driver.mjs`: Zero-dependency `AndroidE2EDriver` wrapping `adb`, `uiautomator`, `screencap`, `screenrecord`, `ffmpeg` RGB/region/transition checks, and logcat inspection.
