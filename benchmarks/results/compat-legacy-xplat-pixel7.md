# Pixel 7 Release Benchmark: `@ns-experiment/compat` (Zero-Mason `NsLegacyLayouts.kt`) vs `@nativescript/core` vs Native Android Views

- **Date:** 2026-12-18T08:15:22.989Z
- **Device:** Google Pixel 7 (`<redacted>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (30 samples/metric), 80ms iter cooldown, 8s app cooldown, all APKs AOT-compiled (`cmd package compile -m speed -f`).

## Stacks & APK Sizes

| App | Stack | APK Size (MB) | Median Total PSS (MB) |
|---|---|---:|---:|
| `bench-compat-legacy` | @ns-experiment/compat (NsLegacyLayouts.kt, zero-Mason) | 34.32 | 163.8 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | 94.42 | 385.4 |
| `native-android` | Native Android Views (Kotlin baseline) | 1.95 | 134.1 |

## Integrity Verification (Hashes, Geometry & Zero-MasonKit)

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** 162 case results checked, **0 mismatches**.
- **On-device geometry check (size S, all 9 scenarios):** PASS (0 collapsed views, all mutations verified)
- **Zero-MasonKit check:** PASS (`[MASON_NATIVE]` never initialized)

## Geometric Mean Ratios (lower is faster)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| compat-legacy / ns-core | 0.85x | 0.91x | 0.65x | 0.61x |
| compat-legacy / native-android | 2.15x | 1.82x | 1.20x | 1.05x |
| ns-core / native-android | 2.53x | 2.00x | 1.85x | 1.71x |

## Mount Latency — Size S (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 20.2 (p90 23.4) | 26.4 (p90 33.4) | 10.8 (p90 11.2) | 0.76x | 1.87x |
| `tree-fanout` | 92.2 (p90 102.0) | 91.5 (p90 102.3) | 19.4 (p90 21.8) | 1.01x | 4.75x |
| `flex-wrap-tiles` | 165.1 (p90 175.6) | 202.6 (p90 217.2) | 110.6 (p90 118.9) | 0.81x | 1.49x |
| `grid-dashboard` | 93.7 (p90 99.0) | 99.8 (p90 114.9) | 47.9 (p90 50.9) | 0.94x | 1.95x |
| `text-flow` | 45.9 (p90 47.8) | 66.7 (p90 68.9) | 22.5 (p90 23.9) | 0.69x | 2.04x |
| `styled-cards` | 95.6 (p90 103.8) | 102.2 (p90 116.0) | 50.5 (p90 53.4) | 0.94x | 1.89x |

## Mount Latency — Size M (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 38.5 (p90 42.9) | 49.2 (p90 53.4) | 18.2 (p90 19.4) | 0.78x | 2.11x |
| `tree-fanout` | 174.3 (p90 182.1) | 152.2 (p90 169.9) | 76.9 (p90 80.8) | 1.15x | 2.27x |
| `flex-wrap-tiles` | 744.4 (p90 767.5) | 925.6 (p90 941.8) | 434.2 (p90 439.4) | 0.80x | 1.71x |
| `grid-dashboard` | 203.3 (p90 206.7) | 222.8 (p90 230.9) | 114.1 (p90 125.4) | 0.91x | 1.78x |
| `text-flow` | 108.5 (p90 115.4) | 118.7 (p90 127.9) | 85.5 (p90 90.9) | 0.91x | 1.27x |
| `styled-cards` | 253.2 (p90 261.6) | 274.8 (p90 291.5) | 130.9 (p90 143.7) | 0.92x | 1.93x |

## Relayout / Mutation Latency — Size S (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 10.8 (p90 11.2) | 22.2 (p90 24.4) | 10.9 (p90 11.4) | 0.49x | 0.99x |
| `relayout-resize` / `grow` | 12.2 (p90 12.4) | 17.7 (p90 23.9) | 11.0 (p90 11.3) | 0.69x | 1.11x |
| `relayout-style` / `restyle` | 14.1 (p90 15.7) | 23.3 (p90 25.0) | 12.5 (p90 14.0) | 0.60x | 1.13x |
| `relayout-style` / `restore` | 11.9 (p90 15.3) | 16.9 (p90 23.8) | 11.0 (p90 11.3) | 0.70x | 1.09x |
| `insert-remove` / `insert` | 60.5 (p90 62.1) | 84.3 (p90 86.0) | 27.8 (p90 33.2) | 0.72x | 2.18x |
| `insert-remove` / `remove` | 11.1 (p90 11.5) | 15.3 (p90 22.6) | 10.9 (p90 12.2) | 0.73x | 1.02x |

## Relayout / Mutation Latency — Size M (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 19.7 (p90 20.7) | 33.3 (p90 34.8) | 21.8 (p90 24.9) | 0.59x | 0.90x |
| `relayout-resize` / `grow` | 9.4 (p90 10.4) | 22.7 (p90 25.7) | 10.9 (p90 11.1) | 0.41x | 0.86x |
| `relayout-style` / `restyle` | 25.2 (p90 26.0) | 35.5 (p90 40.3) | 24.9 (p90 26.5) | 0.71x | 1.01x |
| `relayout-style` / `restore` | 22.5 (p90 23.0) | 25.5 (p90 28.3) | 22.2 (p90 23.1) | 0.88x | 1.01x |
| `insert-remove` / `insert` | 64.8 (p90 77.9) | 97.0 (p90 127.3) | 39.5 (p90 40.4) | 0.67x | 1.64x |
| `insert-remove` / `remove` | 11.3 (p90 11.6) | 21.8 (p90 24.0) | 11.2 (p90 11.3) | 0.52x | 1.01x |

## Phase Breakdown (`compat-legacy` vs `ns-core` vs `native-android`, Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `compat-legacy` | 3.7 | 25.9 | 26.5 | 38.5 |
| `nested-chain` | `ns-core` | 2.5 | 34.0 | 34.6 | 49.2 |
| `nested-chain` | `native-android` | 2.8 | 3.5 | 4.4 | 18.2 |
| `tree-fanout` | `compat-legacy` | 57.8 | 154.5 | 157.3 | 174.3 |
| `tree-fanout` | `ns-core` | 9.8 | 124.9 | 131.8 | 152.2 |
| `tree-fanout` | `native-android` | 21.9 | 24.4 | 53.5 | 76.9 |
| `flex-wrap-tiles` | `compat-legacy` | 111.8 | 426.1 | 459.3 | 744.4 |
| `flex-wrap-tiles` | `ns-core` | 15.5 | 597.9 | 631.1 | 925.6 |
| `flex-wrap-tiles` | `native-android` | 143.7 | 146.9 | 181.2 | 434.2 |
| `grid-dashboard` | `compat-legacy` | 40.7 | 155.7 | 164.5 | 203.3 |
| `grid-dashboard` | `ns-core` | 10.0 | 173.9 | 181.4 | 222.8 |
| `grid-dashboard` | `native-android` | 43.1 | 44.4 | 78.8 | 114.1 |
| `text-flow` | `compat-legacy` | 12.3 | 66.4 | 94.1 | 108.5 |
| `text-flow` | `ns-core` | 4.1 | 75.5 | 100.4 | 118.7 |
| `text-flow` | `native-android` | 18.9 | 19.3 | 62.4 | 85.5 |
| `styled-cards` | `compat-legacy` | 56.8 | 178.5 | 189.9 | 253.2 |
| `styled-cards` | `ns-core` | 8.4 | 200.4 | 217.6 | 274.8 |
| `styled-cards` | `native-android` | 55.9 | 57.3 | 72.7 | 130.9 |

## Notes & Methodology

- All three apps are arm64-v8a release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- `bench-compat-legacy` boots via `mountAndroidLegacyRoot()` with zero MasonKit initialization and zero `@ns-experiment/kernel` SAB commands; every container (`StackLayout`, `GridLayout`, `FlexboxLayout`, `ScrollView`, `Label`) maps directly to pure-Kotlin `NsLegacyLayouts.kt` / standard Android widgets.
- `@ns-experiment/compat` + `NsLegacyLayouts.kt` natively handle `width`/`height` fractional percentages (e.g. `80%` via `NsLegacyLayoutParams.widthPercent`/`heightPercent` used directly in `relayout-resize`), `borderWidth`/`borderColor`/`borderRadius` (reusing a single `GradientDrawable` only when border/radius > 0), and `fontWeight` (`Typeface.DEFAULT_BOLD`). Only asymmetric multi-edge borders (`LayerDrawable`), `backgroundImage` gradients, `boxShadow` (`elevation`), and `transform` (`rotation`/`scale`) use `initNativeView` decorations in `bench-compat-legacy` so visual output and per-node work stay apples-to-apples with `ns-core` and `native-android`.
- **Bundle & APK size (Post-Wave 7 `51fe9a5` + `view.ts` ScrollView fix):** `dist/bundle.js` = `363.73 kB` (`93.79 kB` gzip); arm64-v8a release APK = `34.32 MB` (`35,987,544` bytes, `+0.07 MB` vs Wave 3 `34.25 MB`).

## Post-100%-Parity Comparison (Wave 7 vs Wave 3 Baseline on Pixel 7)

- **Still faster than `@nativescript/core` across every geometric mean**, though Waves 4–7 JS property/CSS parity additions introduced **+9.5% to +20.5% geomean regressions** vs the Wave 3 fastpath baseline:
  - **`compat-legacy` / `ns-core` geomeans:** Mount S **0.77x -> 0.85x** (+10.7%), Mount M **0.75x -> 0.91x** (+20.5%), Mutate S **0.59x -> 0.65x** (+9.5%), Mutate M **0.53x -> 0.61x** (+16.8%).
  - **`compat-legacy` / `native-android` geomeans:** Mount S **1.95x -> 2.15x**, Mount M **1.50x -> 1.82x**, Mutate S **1.09x -> 1.20x**, Mutate M **0.90x -> 1.05x**.
- **Size M scenarios that regressed >5% (median painted ms, Wave 3 -> Wave 7):**
  - `nested-chain/M`: **27.4 -> 38.5ms** (**+40.3%**, still 0.78x vs `ns-core`; `built` 1.6 -> 3.7ms, `attach-built` 14.5 -> 22.2ms)
  - `tree-fanout/M`: **133.5 -> 174.3ms** (**+30.6%**, flipped from 0.88x win to 1.15x loss vs `ns-core`; `built` jumped **14.3 -> 57.8ms**, 4.0x!)
  - `flex-wrap-tiles/M`: **632.8 -> 744.4ms** (**+17.6%**, 0.80x vs `ns-core`; `built` **39.6 -> 111.8ms**, 2.8x)
  - `grid-dashboard/M`: **172.4 -> 203.3ms** (**+17.9%**, 0.91x vs `ns-core`; `built` **15.9 -> 40.7ms**, 2.6x)
  - `styled-cards/M`: **210.4 -> 253.2ms** (**+20.3%**, 0.92x vs `ns-core`; `built` **19.4 -> 56.8ms**, 2.9x)
  - `relayout-style/restyle` (M): **17.7 -> 25.2ms** (**+42.7%**); `relayout-style/restore` (M): **14.6 -> 22.5ms** (**+53.8%**)
  - `insert-remove/insert` (M): **51.7 -> 64.8ms** (**+25.5%**)
  - Unregressed / improved: `text-flow/M` **105.3 -> 108.5ms** (+3.1%), `relayout-resize/shrink` **19.7 -> 19.7ms** (-0.1%), `relayout-resize/grow` **10.7 -> 9.4ms** (-12.5%), `insert-remove/remove` **11.0 -> 11.3ms** (+2.4%).
- **Memory & APK:** Median Total PSS **141.0 -> 163.8 MB** (still 2.35x lower than `ns-core`'s **385.4 MB**, vs `native-android` **134.1 MB**; Java heap 3.6 -> 3.7 MB, Native heap 26.3 -> 27.8 MB, Graphics 55.0 -> 55.0 MB). APK **34.25 -> 34.32 MB** (+0.07 MB).
- **Root cause of the JS/build & restyle regressions (Kotlin `NsLegacyLayouts.kt` `layout - attach` time had 0 regression):**
  1. **`_syncBackgroundInternal()` & `_syncFontInternal()` in `packages/compat/src/view.ts` (primary culprit for both 2.6x–4.0x `built` slowdown and +43–54% `relayout-style` regression):** Every `backgroundColor` / `border*` / `font*` write allocates a 17-field `BackgroundInternalSnapshot` (or 4-field `FontInternalSnapshot`) object and invokes `backgroundInternalEquals` (`colorsEqual` ×5 -> `parseCssColorValue`), firing **4× per shorthand write** (`borderWidth`/`borderRadius`/`borderColor`).
  2. **`ViewBase.insertChild` (`view.ts:1339-1354`):** Walks `cursor.parent` to root via `_getActiveCssScope()` (with `WeakMap` lookup per ancestor) on every child insertion ($O(D^2)$ in deep trees like `nested-chain`).
  3. **`_resumeNativeUpdates(true)` (`view.ts:863-918`):** Scans expanded registered property list + `CssAnimationProperty._getPropertyNames()` on every mounted node (`attach - built` +7.7ms on `nested-chain/M`, +31.3ms on `flex-wrap-tiles/M`).
  4. **Bonus correctness fix landed:** Patched `packages/compat/src/view.ts` (`_syncAndroidLayoutParams` `!hasLegacySetters` fallback introduced in `3c0d815`) to preserve cross-axis `MATCH_PARENT` stretch inside `ScrollView`/`HorizontalScrollView`/`FrameLayout`, fixing a `relayout-resize/S` verification failure (`691px` vs `864px`) while keeping Pixel 7 legacy parity 100% green (`25/25` suites, `510/510` tests, `SCROLL-VIEW` `23/23`).


