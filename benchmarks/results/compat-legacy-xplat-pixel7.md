# Pixel 7 Release Benchmark: `@ns-experiment/compat` (Zero-Mason `NsLegacyLayouts.kt`) vs `@nativescript/core` vs Native Android Views

- **Date:** 2026-12-18T04:01:47.188Z
- **Device:** Google Pixel 7 (`<redacted>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (30 samples/metric), 80ms iter cooldown, 8s app cooldown, all APKs AOT-compiled (`cmd package compile -m speed -f`).

## Stacks & APK Sizes

| App | Stack | APK Size (MB) | Median Total PSS (MB) |
|---|---|---:|---:|
| `bench-compat-legacy` | @ns-experiment/compat (NsLegacyLayouts.kt, zero-Mason) | 34.25 | 141.0 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | 94.42 | 324.8 |
| `native-android` | Native Android Views (Kotlin baseline) | 1.95 | 136.0 |

## Integrity Verification (Hashes, Geometry & Zero-MasonKit)

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** 162 case results checked, **0 mismatches**.
- **On-device geometry check (size S, all 9 scenarios):** PASS (0 collapsed views, all mutations verified)
- **Zero-MasonKit check:** PASS (`[MASON_NATIVE]` never initialized)

## Geometric Mean Ratios (lower is faster)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| compat-legacy / ns-core | 0.77x | 0.75x | 0.59x | 0.53x |
| compat-legacy / native-android | 1.95x | 1.50x | 1.09x | 0.90x |
| ns-core / native-android | 2.54x | 2.00x | 1.84x | 1.71x |

## Mount Latency — Size S (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 18.3 (p90 21.7) | 28.7 (p90 33.1) | 10.9 (p90 11.3) | 0.64x | 1.67x |
| `tree-fanout` | 80.6 (p90 84.0) | 91.0 (p90 100.0) | 19.7 (p90 22.4) | 0.89x | 4.09x |
| `flex-wrap-tiles` | 147.1 (p90 155.4) | 198.3 (p90 217.1) | 107.1 (p90 117.2) | 0.74x | 1.37x |
| `grid-dashboard` | 85.4 (p90 89.2) | 99.5 (p90 115.4) | 47.9 (p90 50.5) | 0.86x | 1.79x |
| `text-flow` | 42.5 (p90 43.7) | 66.0 (p90 69.2) | 23.0 (p90 28.8) | 0.64x | 1.85x |
| `styled-cards` | 89.2 (p90 91.6) | 100.6 (p90 117.0) | 50.2 (p90 51.9) | 0.89x | 1.78x |

## Mount Latency — Size M (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 27.4 (p90 30.0) | 50.6 (p90 53.1) | 18.1 (p90 19.4) | 0.54x | 1.52x |
| `tree-fanout` | 133.5 (p90 145.2) | 150.9 (p90 173.2) | 78.0 (p90 79.4) | 0.88x | 1.71x |
| `flex-wrap-tiles` | 632.8 (p90 646.6) | 900.1 (p90 919.2) | 423.2 (p90 429.2) | 0.70x | 1.50x |
| `grid-dashboard` | 172.4 (p90 180.0) | 222.0 (p90 229.8) | 116.5 (p90 126.5) | 0.78x | 1.48x |
| `text-flow` | 105.3 (p90 110.8) | 118.0 (p90 124.6) | 85.5 (p90 93.0) | 0.89x | 1.23x |
| `styled-cards` | 210.4 (p90 219.2) | 272.0 (p90 278.5) | 129.0 (p90 140.0) | 0.77x | 1.63x |

## Relayout / Mutation Latency — Size S (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 10.4 (p90 11.1) | 21.9 (p90 24.2) | 10.9 (p90 11.3) | 0.48x | 0.96x |
| `relayout-resize` / `grow` | 11.9 (p90 12.1) | 18.3 (p90 24.4) | 11.1 (p90 11.6) | 0.65x | 1.08x |
| `relayout-style` / `restyle` | 11.2 (p90 11.8) | 22.4 (p90 24.7) | 11.9 (p90 13.3) | 0.50x | 0.94x |
| `relayout-style` / `restore` | 11.7 (p90 12.2) | 16.9 (p90 23.4) | 11.0 (p90 11.2) | 0.69x | 1.07x |
| `insert-remove` / `insert` | 45.0 (p90 47.5) | 83.8 (p90 85.3) | 28.0 (p90 32.1) | 0.54x | 1.61x |
| `insert-remove` / `remove` | 11.1 (p90 11.3) | 14.9 (p90 22.6) | 10.9 (p90 12.0) | 0.75x | 1.02x |

## Relayout / Mutation Latency — Size M (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 19.7 (p90 21.9) | 33.5 (p90 36.0) | 21.7 (p90 25.3) | 0.59x | 0.91x |
| `relayout-resize` / `grow` | 10.7 (p90 11.6) | 23.1 (p90 25.2) | 11.0 (p90 11.1) | 0.46x | 0.98x |
| `relayout-style` / `restyle` | 17.7 (p90 19.1) | 35.4 (p90 38.6) | 25.4 (p90 26.4) | 0.50x | 0.69x |
| `relayout-style` / `restore` | 14.6 (p90 16.6) | 25.2 (p90 28.6) | 22.7 (p90 23.6) | 0.58x | 0.64x |
| `insert-remove` / `insert` | 51.7 (p90 60.9) | 94.5 (p90 126.1) | 39.3 (p90 40.6) | 0.55x | 1.32x |
| `insert-remove` / `remove` | 11.0 (p90 11.3) | 22.7 (p90 34.1) | 11.1 (p90 11.5) | 0.49x | 1.00x |

## Phase Breakdown (`compat-legacy` vs `ns-core` vs `native-android`, Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `compat-legacy` | 1.6 | 16.1 | 16.8 | 27.4 |
| `nested-chain` | `ns-core` | 2.6 | 35.6 | 36.3 | 50.6 |
| `nested-chain` | `native-android` | 2.8 | 3.4 | 4.2 | 18.1 |
| `tree-fanout` | `compat-legacy` | 14.3 | 113.3 | 115.9 | 133.5 |
| `tree-fanout` | `ns-core` | 9.8 | 124.5 | 131.5 | 150.9 |
| `tree-fanout` | `native-android` | 21.9 | 24.5 | 54.3 | 78.0 |
| `flex-wrap-tiles` | `compat-legacy` | 39.6 | 322.6 | 353.1 | 632.8 |
| `flex-wrap-tiles` | `ns-core` | 15.3 | 588.2 | 621.1 | 900.1 |
| `flex-wrap-tiles` | `native-android` | 139.6 | 142.8 | 176.7 | 423.2 |
| `grid-dashboard` | `compat-legacy` | 15.9 | 128.6 | 136.5 | 172.4 |
| `grid-dashboard` | `ns-core` | 9.9 | 174.1 | 181.3 | 222.0 |
| `grid-dashboard` | `native-android` | 45.2 | 46.8 | 80.4 | 116.5 |
| `text-flow` | `compat-legacy` | 5.5 | 55.3 | 88.3 | 105.3 |
| `text-flow` | `ns-core` | 4.1 | 75.4 | 100.3 | 118.0 |
| `text-flow` | `native-android` | 19.3 | 19.7 | 62.5 | 85.5 |
| `styled-cards` | `compat-legacy` | 19.4 | 137.3 | 148.4 | 210.4 |
| `styled-cards` | `ns-core` | 8.4 | 198.8 | 215.1 | 272.0 |
| `styled-cards` | `native-android` | 55.4 | 56.9 | 73.1 | 129.0 |

## Notes & Methodology

- All three apps are arm64-v8a release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- `bench-compat-legacy` boots via `mountAndroidLegacyRoot()` with zero MasonKit initialization and zero `@ns-experiment/kernel` SAB commands; every container (`StackLayout`, `GridLayout`, `FlexboxLayout`, `ScrollView`, `Label`) maps directly to pure-Kotlin `NsLegacyLayouts.kt` / standard Android widgets.
- `@ns-experiment/compat` + `NsLegacyLayouts.kt` natively handle `width`/`height` fractional percentages (e.g. `80%` via `NsLegacyLayoutParams.widthPercent`/`heightPercent` used directly in `relayout-resize`), `borderWidth`/`borderColor`/`borderRadius` (reusing a single `GradientDrawable` only when border/radius > 0), and `fontWeight` (`Typeface.DEFAULT_BOLD`). Only asymmetric multi-edge borders (`LayerDrawable`), `backgroundImage` gradients, `boxShadow` (`elevation`), and `transform` (`rotation`/`scale`) use `initNativeView` decorations in `bench-compat-legacy` so visual output and per-node work stay apples-to-apples with `ns-core` and `native-android`.

## Fastpath Optimization Summary (Before vs After on Pixel 7)

- **Fixes applied:** (1) Cached Android display density (`_getAndroidDensity()` / `getAndroidDensity()`) and top-level `_setupUI` context + registered property lookup; (2) Batched Kotlin `NsLegacyLayoutGroup.applyChildLayoutParams(...)` (skipping default-valued child JNI calls and coalescing mount-time padding/background syncs); (3) Cached `NsFlexboxLayout.onMeasure()` flex lines so `onLayout()` skips redundant `collectAndSolve(...)` when dimensions match; (4) Native fractional `%` sizing (`widthPercent`/`heightPercent`) across all 7 Kotlin containers; (5) Native Android `setNative` hooks for `borderWidth`, `borderColor`, `borderRadius` (zero `GradientDrawable` allocation unless set, reused on mutation), and `fontWeight`, plus O(N) inherited-property skip in `ViewBase.insertChild`.
- **Geomean vs `@nativescript/core`:** Mount S **0.83x -> 0.77x**, Mount M **0.95x -> 0.75x**, Mutate S **0.63x -> 0.59x**, Mutate M **0.59x -> 0.53x** (now **0.90x** vs pure Kotlin `native-android` at Size M).
- **Previously-lagging mount-heavy trees flipped to decisive wins:** `nested-chain/M` **56.9ms -> 27.4ms** (**-51.8%**, 0.54x vs `ns-core`), `tree-fanout/M` **175.7ms -> 133.5ms** (**-24.0%**, 0.88x vs `ns-core`), `tree-fanout/S` **93.7ms -> 80.6ms** (0.89x vs `ns-core`), `flex-wrap-tiles/M` **717.1ms -> 632.8ms** (0.70x vs `ns-core`), `grid-dashboard/M` **200.6ms -> 172.4ms** (0.78x vs `ns-core`), `styled-cards/M` **250.8ms -> 210.4ms** (0.77x vs `ns-core`).
- **Memory footprint:** Median Total PSS dropped **157.1 MB -> 141.0 MB** (vs `ns-core` **324.8 MB**, `native-android` **136.0 MB**).


