# Pixel 7 Release Benchmark: `@ns-experiment` Animation Engine (`"NSA1"` SAB + `Choreographer`) vs `@nativescript/core 9.1`

- **Date:** 2026-12-23
- **Device:** Google Pixel 7, Android 17, ABI `arm64-v8a` (90Hz active animation refresh, density `2.625`)
- **Thermal & Load State:** Battery `37.2C -> 37.2C` (zero thermal drift across launches), screen kept awake (`svc power stayon true`)
- **Build Mode:** Release (`arm64-v8a`, non-debuggable enforced via `dumpsys package` check) on both sides
- **Raw Data:** [animations-head-to-head-pixel7.json](./animations-head-to-head-pixel7.json) and [animations-pixel7.json](./animations-pixel7.json)
- **Runner & Apps:** [run-anim-head-to-head.mjs](../run-anim-head-to-head.mjs), [bench-anim-core](../bench-anim-core/app/home/home-page.ts), [bench-anim-next](../bench-anim-next/src/app.ts)

## Verdict

`@ns-experiment` (`"NSA1"` binary slabs over the SAB ring `0x67`..`0x69` stepped on Android's UI-thread `Choreographer`) beats `@nativescript/core 9.1` (`android.animation.ObjectAnimator` / `AnimatorSet`) across every kickoff, retargeting, stress, and hardware `dumpsys gfxinfo` percentile on Pixel 7:

- **Kickoff & stress start latency:** `4.70x` to `19.35x` faster (`6.89 ms` vs `45.18 ms` at 60 views; `7.82 ms` vs `151.32 ms` at 300 views).
- **Mid-flight retarget storm (`40` views x `5` retargets):** `10.40x` faster kickoff (`24.57 ms` vs `255.46 ms`), staying locked at `90.5 fps` with `0%` jank (`p95 11.06 ms`) while `@nativescript/core 9.1` drops to `65.7 fps` with `8.9%` jank (`p95 55.26 ms`).
- **Hardware `dumpsys gfxinfo` (full session):** `1.92x` fewer janky frames (`2.59%` vs `4.97%`), `1.82x` faster `p95` (`11 ms` vs `20 ms`), and `1.61x` faster `p99` (`38 ms` vs `61 ms`).
- **Per-frame JS CPU during playback:** `0.000 ms/frame` on `"NSA1"` vs `1.09` to `1.28 ms/frame` (`p95 1.84 ms`) for JS-driven animation.
- **Verification:** `0` errors across all launches on both sides (native `android.view.View.getTranslationX()` and `getAlpha()` checked after every workload).

## Head-to-Head Release Results (`@nativescript/core 9.1` vs `@ns-experiment`)

3 interleaved rounds (6 launches, alternating A/B and B/A, both packages force-stopped and `dumpsys gfxinfo` reset before every launch). Both sides execute the same user-facing `View.animate()` API on identical `AbsoluteLayout` + `Label` grids (`360 x 560 dp`).

| Workload / Metric | `@nativescript/core 9.1` Median (Range) | `@ns-experiment` Median (Range) | Speedup / Ratio |
|---|---:|---:|---:|
| Cold start (`am start -W`) | `458 ms` (`438..982`) | `298 ms` (`247..389`) | `1.54x` |
| **W1** Kickoff 60x5 `syncMs` | `45.18 ms` (`44.50..50.00`) | `6.89 ms` (`6.41..9.35`) | `6.56x` |
| **W1** Kickoff 60x5 `frameMs` | `45.71 ms` (`45.02..50.27`) | `9.72 ms` (`9.15..14.21`) | `4.70x` |
| **W2** Playback 60x5 `kickoffMs` | `41.77 ms` (`41.43..45.33`) | `5.82 ms` (`4.78..6.39`) | `7.18x` |
| **W2** Playback 60x5 `fps` / `jank%` | `90.5 fps` / `0%` (`0..1.5%`) | `90.5 fps` / `0%` (`0..0%`) | `1.00x` |
| **W3** Retarget Storm 40x5 `kickoffMs` | `255.46 ms` (`244.48..269.29`) | `24.57 ms` (`22.90..24.79`) | `10.40x` |
| **W3** Retarget Storm 40x5 `fps` | `65.7 fps` (`61.3..65.7`) | `90.5 fps` (`90.5..90.5`) | `1.38x` |
| **W3** Retarget Storm 40x5 `p95Ms` | `55.26 ms` (`55.21..66.30`) | `11.06 ms` (`11.06..11.10`) | `5.00x` |
| **W3** Retarget Storm 40x5 `jank%` | `8.9%` (`8.9..9.5%`) | `0%` (`0..0%`) | `0%` jank |
| **W4** Stress 150x4 `kickoffMs` | `74.92 ms` (`73.80..75.24`) | `7.73 ms` (`5.77..8.53`) | `9.69x` |
| **W4** Stress 150x4 `fps` / `jank%` | `90.5 fps` / `0%` | `90.5 fps` / `0%` | `1.00x` |
| **W5** Extreme Stress 300x4 `kickoffMs` | `151.32 ms` (`147.11..268.92`) | `7.82 ms` (`6.92..8.71`) | `19.35x` |
| **W5** Extreme Stress 300x4 `fps` | `89.4 fps` (`88.5..89.7`) | `89.4 fps` (`89.4..90.5`) | `1.00x` |
| **W5** Extreme Stress 300x4 `jank%` | `2.5%` (`1.2..2.5%`) | `1.2%` (`0..1.2%`) | `2.08x` lower |

## Hardware `dumpsys gfxinfo` RenderThread Breakdown

| `gfxinfo` Metric | `@nativescript/core 9.1` Median (Range) | `@ns-experiment` Median (Range) | Ratio |
|---|---:|---:|---:|
| `50th percentile` | `7 ms` (`7..8`) | `6 ms` (`6..6`) | `1.17x` |
| `90th percentile` | `13 ms` (`13..15`) | `9 ms` (`9..9`) | `1.44x` |
| `95th percentile` | `20 ms` (`19..20`) | `11 ms` (`10..12`) | `1.82x` |
| `99th percentile` | `61 ms` (`61..69`) | `38 ms` (`38..42`) | `1.61x` |
| `Janky frames %` | `4.97%` (`4.65..4.97%`) | `2.59%` (`2.29..2.87%`) | `1.92x` fewer |

## Internal Engine Baselines (`Native NSA1` vs `JS-PerFrame-SAB` vs `JS-PerFrame-JNI`)

Measured separately in `apps/demo-animations` (`non-debuggable`, `arm64-v8a`, `33.4C -> 33.4C`, `0` errors, saved in [animations-pixel7.json](./animations-pixel7.json)):

- **60 visible views x 4 properties (`800 ms`, 5 alternating rounds after 1 warmup):**
  - `Native-NSA1` (0 JS frames during playback): `90.5 fps`, `p95 11.07 ms`, `0%` jank, **`0.000 ms/frame`** JS callback CPU.
  - `JS-PerFrame-SAB` (240 `0x67` ops + 1 flush/frame): `90.5 fps`, `p95 11.07 ms`, `0%` jank, **`1.277 ms/frame`** avg (`p95 1.853 ms`).
  - `JS-PerFrame-JNI` (240 cached V8 JNI setters/frame): `90.4 fps`, `p95 11.07 ms`, `0%` jank, **`1.089 ms/frame`** avg (`p95 1.838 ms`).
- **Concurrency scaling (`20` / `60` / `120` / `200` visible views, 50% timing + 50% damped springs):** Locked at `90.5 fps`, `p95 11.07..11.08 ms`, and `0%` playback jank up to `200` views.

## Limiters Found and Optimizations Applied

Every optimization below was driven by a measured bottleneck on the Pixel 7:

1. **Batch submission & Kotlin decoding (`37cd095`)** — Reduced bulk submit cost by `~4.1x` (`17.15 ms` for 200 views down to `6.21..7.82 ms` for 300 views):
   - Replaced 4-byte `ByteBuffer.get()` shifts in `NsAnimProtocol.kt` with single-load `slab.getInt(pos)` and shared empty array singletons.
   - Added an O(1) `byNode` index in `NsAnimationEngine.kt` for `interruptExisting`, `CTRL_CANCEL_NODE`, and `onNodeDestroyed` (eliminating O(N^2) scans during 300-view starts and retarget storms).
   - Added `beginBatch()` / `endBatch()` in `NsAnimationEngine.kt` wired from `NsAndroidRuntime.executeBatch` so `syncFrameCallback()` and `flushPendingEvents()` run once per batch, and eliminated redundant synchronous `anim:start` JNI callbacks for immediate (`delayMs <= 0`) animations.
   - Added zero-allocation scratch `"NSA1"` encoder buffers in `packages/widgets/animations/src/protocol.ts` and `packages/runtime/compat/core/src/animation-math.ts` (`encodeAnimProgramScratch`).
2. **GPU rounded-corner clipping parity with `@nativescript/core 9.1` (`d09fc6e`)** — Cut `gfxinfo` GPU time by `4x` (`8 ms -> 2 ms` GPU p50, `19 ms -> 4 ms` GPU p95) and total frame `p50`/`p95` from `13 ms / 29 ms` down to `6 ms / 11 ms`:
   - `@nativescript/core 9.1` renders `borderRadius` inside `BorderDrawable` and never sets `view.clipToOutline = true` on `TextView`/`View`/`LayoutBase` (clipping bitmaps only in its custom `ImageView`).
   - `NsStandardBackend.kt` previously auto-enabled `view.clipToOutline = true` on every view with `borderRadius > 0`, forcing Skia Vulkan to run 300 rounded-rect clip passes per frame on leaf `Label`s. Aligning `NsStandardBackend.kt` to auto-clip only `ImageView` (while preserving `ViewOutlineProvider.BACKGROUND` for shadows and honoring explicit `clipToOutline = true`) closed the entire GPU gap.

## Reproduction

```powershell
# 1. Build both release arm64-v8a APKs
node scripts/build-android-app.mjs benchmarks/bench-anim-next --app-id=org.nativescript.experiment.benchanimnext --app-name="Anim Bench Next" --abis=arm64-v8a --backend=standard --release

# (bench-anim-core uses @nativescript/core 9.1 via ns build android --release)

# 2. Run interleaved head-to-head benchmark on Pixel 7
node benchmarks/run-anim-head-to-head.mjs <adb-serial> 3
```
