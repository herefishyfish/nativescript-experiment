# Pixel 7 Release Benchmark: Full-Screen Tile Background Color Shift (`@ns-experiment` vs `@nativescript/core 9.1`)

- **Date:** 2026-12-23
- **Device:** Google Pixel 7, Android 17, ABI `arm64-v8a` (90Hz active animation refresh, density `2.625`)
- **Thermal & Load State:** Unlocked foreground screen, battery `35.4C -> 35.2C` (zero thermal throttling), load `3.62`
- **Build Mode:** Release (`arm64-v8a`, non-debuggable enforced) on both sides
- **Raw Data:** [color-wall-pixel7.json](./color-wall-pixel7.json)
- **Runner & Apps:** [run-color-wall-pixel7.mjs](../run-color-wall-pixel7.mjs), [bench-anim-core](../bench-anim-core/app/home/home-page.ts), [bench-anim-next](../bench-anim-next/src/app.ts)

## Verdict

Across full-screen walls of `120`, `240`, and `384` simultaneously color-shifting tiles (`360 x 560 dp` viewport filled edge-to-edge), `@ns-experiment` (`"NSA1"` SAB + native Kotlin `Choreographer` `lerpRgba`) stays locked at **`90.5 fps` with `0%` playback jank** across every workload and round, cuts animation kickoff latency by **`5.08x` to `7.32x`**, and cuts per-frame hardware `dumpsys gfxinfo` frame time nearly in half (`p50 6 ms` vs `10 ms`, `p95 11 ms` vs `20 ms`). Verification errors were `0` on both sides across all 6 interleaved launches.

## Head-to-Head Results (3 Interleaved Rounds / 6 Launches)

Both sides execute `view.animate({ backgroundColor, duration, curve: 'easeInOut' })` on identical grids and verify final native Drawable ARGB values after each workload settles.

| Workload / Metric | `@nativescript/core 9.1` Median (Range) | `@ns-experiment` Median (Range) | Speedup / Ratio |
|---|---:|---:|---:|
| **C1** 120 Square Tiles (`10x12`, `800ms`) `kickoffMs` | `23.69 ms` (`21.66..31.00`) | `4.66 ms` (`4.18..5.31`) | `5.08x` |
| **C1** 120 Square Tiles `fps` / `jank%` | `90.5 fps` / `0%` (`0..0%`) | `90.5 fps` / `0%` (`0..0%`) | `1.00x` |
| **C2** 240 Square Tiles (`12x20`, `900ms`) `kickoffMs` | `28.91 ms` (`27.21..29.11`) | `5.35 ms` (`4.91..5.60`) | `5.40x` |
| **C2** 240 Square Tiles `fps` / `jank%` | `89.4 fps` (`88.3..90.5`) / `1.2%` (`0..2.5%`) | `90.5 fps` (`90.5..90.5`) / `0%` (`0..0%`) | `0%` jank |
| **C3** 384 Rounded Tiles (`16x24`, `r=4`, `900ms`) `kickoffMs` | `43.93 ms` (`41.88..44.87`) | `6.00 ms` (`5.74..9.11`) | `7.32x` |
| **C3** 384 Rounded Tiles `fps` | `88.3 fps` (`83.9..88.3`) | `90.5 fps` (`90.5..90.5`) | `1.02x` |
| **C3** 384 Rounded Tiles `p95Ms` | `11.11 ms` (`11.11..22.11`) | `11.08 ms` (`11.06..11.09`) | `1.00x` |
| **C3** 384 Rounded Tiles `jank%` | `2.5%` (`2.5..6.6%`) | `0%` (`0..0%`) | `0%` jank |

## Hardware `dumpsys gfxinfo` Breakdown (Unlocked Foreground Session)

| `gfxinfo` Metric | `@nativescript/core 9.1` Median (Range) | `@ns-experiment` Median (Range) | Ratio |
|---|---:|---:|---:|
| `50th percentile` | `10 ms` (`10..10`) | `6 ms` (`5..6`) | `1.67x` |
| `95th percentile` | `20 ms` (`18..24`) | `11 ms` (`9..11`) | `1.82x` |
| `99th percentile` | `61 ms` (`57..65`) | `48 ms` (`46..53`) | `1.27x` |
| `GPU 50th percentile` | `1 ms` (`1..2`) | `2 ms` (`2..2`) | both <= 2 ms |
| `Janky frames %` | `3.59%` (`2.78..4.86%`) | `3.14%` (`2.75..3.14%`) | `1.14x` |
| `Slow UI Thread frames` | `9` (`7..12`) | `8` (`7..8`) | `1.13x` |

## Limiter Analysis

- **Why `@nativescript/core 9.1` burns `10 ms` median (`20 ms` p95) per frame on color shifts:** On Android, `@nativescript/core 9.1` implements `backgroundColor` animations with `ValueAnimator.ofObject(ArgbEvaluator, ...)` plus a JS `AnimatorUpdateListener` that wakes V8 on every tile every frame (`384` JNI->JS callbacks/frame in C3), allocates a `new Color(argb)` object per tile, updates JS `Style`, and crosses JNI back into `setBackgroundColor` / `BorderDrawable.refresh`. That pushes median frame cost right to the `11.1 ms` 90Hz ceiling (`10 ms` p50, spilling to `20 ms` p95).
- **Why `@ns-experiment` stays at `6 ms` p50 / `11 ms` p95 with `0%` playback jank:** `"NSA1"` submits all `384` color tracks in a single `6.0 ms` batched SAB flush, then interpolates RGBA and mutates `ColorDrawable.color` / `GradientDrawable.setColor` directly inside Kotlin `Choreographer` with zero V8 wakeups and zero per-frame allocations. Because `NsStandardBackend` matches core's `clipToOutline` spec (`d09fc6e`), GPU time stays at `2 ms` even with `384` rounded tiles.

## Reproduction

```powershell
node benchmarks/run-color-wall-pixel7.mjs <adb-serial> 3
```
