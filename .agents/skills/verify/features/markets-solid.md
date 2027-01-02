# Markets Solid layout stability and routing transitions

Markets Solid (`org.nativescript.experiment.marketssolid`) is a SolidJS + MasonKit trading demo with live simulated price ticks, a pulse beacon, stacked fragment navigation to asset detail screens, an opaque Order Ticket modal, and three bottom tabs (`Markets`, `Portfolio`, `Trade`).

## Sub-features

- `markets-home-stability` renders the Markets home screen and keeps the `Top Movers (24h)` header locked to the same vertical position across live ticker updates.
- `markets-detail-push` animates cleanly into BTC detail with zero 1-frame destination flash and zero blank frame, and restores home without layout shift on hardware Back.
- `markets-order-modal` animates cleanly into the Order Ticket modal from `Quick Buy` with zero 1-frame flash and dismisses on hardware Back.
- `markets-tabs` switches cleanly across `Markets`, `Portfolio`, `Trade`, and back to `Markets`.

## How to get to it (user POV)

- Launch `Pulse Markets` from the Android launcher (`org.nativescript.experiment.marketssolid`).
- Watch the `PULSE ALERT` banner tick for ~2 seconds while confirming `Top Movers (24h)` does not jump.
- Tap the `BTC` watchlist row, press Android Back, tap `Quick Buy`, press Android Back, and tap `Portfolio`, `Trade`, and `Markets` in the bottom navigation bar.

## Driving it with scripts/e2e-android.mjs

Preconditions:

- `node scripts/e2e-android.mjs --doctor --serial=emulator-5554` reports `"ok": true` and `"org.nativescript.experiment.marketssolid": true`.
- Emulator animation scales are `1` (restored automatically by the driver before recording transitions).

- **Run full Markets Solid journey.** Execute `node scripts/e2e-android.mjs --suite=markets-solid --serial=emulator-5554 --keep-artifacts`. All 5 checks pass with exit code `0`:
  - Waits past the white Android splash screen (`meanLuma < 140`, `stdDev > 20`).
  - Compares the cropped `Top Movers (24h)` header strip across a 1.8s live-tick window and asserts `MAD < 2.5` (typically `0.00`).
  - Records a 20 FPS MP4 while tapping the `BTC` row and asserts screen change (`MAD > 8`), zero 1-frame destination flash, and zero blank frame; then presses Back and asserts `Top Movers (24h)` header `MAD < 2.5`.
  - Records a 20 FPS MP4 while tapping `Quick Buy` and asserts modal transition (`MAD > 8`), zero flash, and clean Back dismissal.
  - Switches `Portfolio` -> `Trade` -> `Markets` and asserts distinct screen diffs plus zero home header shift on return.
  - Asserts clean logcat for `org.nativescript.experiment.marketssolid`.

## Gotchas

- Markets Solid runs an infinite Choreographer beacon pulse (`startPulseAnimation`) plus a live 1s simulator ticker, so Android `uiautomator dump` never hits its 1000ms idle state even with `animator_duration_scale=0`. Do not replace the screenshot/video checks with `uiautomator` polling unless the app adds a deterministic test-mode flag.
- Cold launch can keep the white Android splash screen visible for ~2.5 to 3 seconds on an emulator; always wait with `waitForReadyScreen` before capturing baseline screenshots.
