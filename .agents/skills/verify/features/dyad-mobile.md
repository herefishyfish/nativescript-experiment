# Dyad Mobile playback, gestures, artwork, and equalizer

Dyad Mobile (`app.dyad.mobile`) is a full NativeScript Next + MasonKit music player. Users browse albums and tracks, switch bottom tabs, swipe or tap the mini-player, view vibrant Now Playing artwork, skip tracks or dismiss Now Playing with pan gestures, and adjust the 10-band Equalizer drawer without closing it accidentally.

## Sub-features

- `dyad-startup` renders the Library view with `Albums`, `Tracks`, and bottom navigation tabs without a blank screen.
- `dyad-tabs` switches between `Library` and `Settings` cleanly without `display: none` bleed-through.
- `dyad-mini-player-gestures` mounts the mini-player when playing a track, skips tracks on horizontal pan without opening Now Playing, and opens Now Playing on tap.
- `dyad-now-playing-art` renders vibrant foreground album artwork without ambient/scrim layers stacking above it.
- `dyad-now-playing-gestures` skips tracks on horizontal artwork pan and dismisses the sheet on vertical downward pan.
- `dyad-equalizer` opens the 10-band Equalizer drawer, keeps it open on switch/preset/fader interactions, moves the 32 Hz fader cleanly in window DIPs, and closes on backdrop tap.

## How to get to it (user POV)

- Launch `Dyad` from the Android app launcher (`app.dyad.mobile/com.tns.NativeScriptActivity`).
- Switch bottom tabs (`Library`, `Settings`), tap `Tracks`, tap `Electric Rain`, swipe and tap the bottom mini-player, swipe Now Playing artwork, tap `EQ`, toggle the Equalizer switch, tap `bass-boost`, drag the `32` Hz fader upward, tap the backdrop above the drawer, and drag Now Playing down to dismiss.

## Driving it with scripts/e2e-android.mjs

Preconditions:

- `node scripts/e2e-android.mjs --doctor --serial=emulator-5554` reports `"ok": true` and `"app.dyad.mobile": true`.
- Dyad Mobile contains its seeded local catalog (`Electric Rain`, `Neon Horizon`, `Ocean Drift`).

- **Run full Dyad journey.** Execute `node scripts/e2e-android.mjs --suite=dyad --serial=emulator-5554 --keep-artifacts`. All 10 checks pass with exit code `0`:
  - Startup screenshot `stdDev > 15` and UI nodes `Albums`, `Tracks`, `Settings` present.
  - Bottom `Settings` -> `Library` tab round-trip renders expected headings.
  - Tapping `Electric Rain` mounts mini-player (`Electric Rain` in `y=1900..2200`).
  - Horizontal swipe left across mini-player advances to `Neon Horizon` without opening `NOW PLAYING`.
  - Tapping mini-player opens `NOW PLAYING`.
  - Center artwork crop (`x=460, y=800, 160x160`) has `saturation > 0.45` and peak RGB channel `> 170`.
  - Horizontal swipe left across artwork advances to `Ocean Drift`.
  - Tapping `EQ` opens `10-Band Equalizer`, enabling the switch and tapping `bass-boost` sets the `32` Hz readout to `7`, and dragging the `32` Hz fader upward moves it to `>= 9` dB while keeping the drawer open.
  - Tapping backdrop `(540, 650)` dismisses `10-Band Equalizer`.
  - Swiping down `(540, 620 -> 540, 1750)` dismisses Now Playing back to `Tracks`.
  - Logcat contains zero fatal exceptions, Mason batch failures, or uncaught JS errors.

## Gotchas

- Active audio playback updates the mini-player progress bar continuously, which prevents Android `uiautomator dump` from reaching its 1000ms idle state. The suite pauses playback right after starting or skipping a track so `uiautomator` stays fast without affecting gestures or Equalizer state.
- `Electric Rain` is only 14 seconds long; without pausing immediately, it auto-advances to `Neon Horizon` before slow dumps finish.
- If the Equalizer was already enabled in persisted app storage from a prior run, the suite checks the switch state before toggling so repeated runs remain idempotent.
