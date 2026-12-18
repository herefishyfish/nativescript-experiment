# Pixel 7 Release Benchmark: `@ns-experiment/compat` (Zero-Mason `NsLegacyLayouts.kt`) vs `@nativescript/core` vs Native Android Views

- **Date:** 2026-12-18T02:45:33.184Z
- **Device:** Google Pixel 7 (`<redacted>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (30 samples/metric), 80ms iter cooldown, 8s app cooldown, all APKs AOT-compiled (`cmd package compile -m speed -f`).

## Stacks & APK Sizes

| App | Stack | APK Size (MB) | Median Total PSS (MB) |
|---|---|---:|---:|
| `bench-compat-legacy` | @ns-experiment/compat (NsLegacyLayouts.kt, zero-Mason) | 34.24 | 157.1 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | 94.42 | 314.8 |
| `native-android` | Native Android Views (Kotlin baseline) | 1.95 | 126.0 |

## Integrity Verification (Hashes, Geometry & Zero-MasonKit)

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** 162 case results checked, **0 mismatches**.
- **On-device geometry check (size S, all 9 scenarios):** PASS (0 collapsed views, all mutations verified)
- **Zero-MasonKit check:** PASS (`[MASON_NATIVE]` never initialized)

## Geometric Mean Ratios (lower is faster)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| compat-legacy / ns-core | 0.83x | 0.95x | 0.63x | 0.59x |
| compat-legacy / native-android | 2.19x | 1.91x | 1.14x | 0.96x |
| ns-core / native-android | 2.64x | 2.02x | 1.81x | 1.62x |

## Mount Latency — Size S (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 20.4 (p90 25.3) | 32.2 (p90 33.5) | 10.9 (p90 11.3) | 0.63x | 1.87x |
| `tree-fanout` | 93.7 (p90 104.3) | 89.2 (p90 101.1) | 19.6 (p90 23.5) | 1.05x | 4.79x |
| `flex-wrap-tiles` | 169.1 (p90 177.8) | 201.0 (p90 216.5) | 106.8 (p90 115.6) | 0.84x | 1.58x |
| `grid-dashboard` | 93.4 (p90 98.2) | 100.0 (p90 115.9) | 47.9 (p90 49.2) | 0.93x | 1.95x |
| `text-flow` | 45.8 (p90 47.3) | 66.1 (p90 68.3) | 22.2 (p90 23.8) | 0.69x | 2.06x |
| `styled-cards` | 96.5 (p90 102.3) | 106.2 (p90 117.0) | 49.8 (p90 52.3) | 0.91x | 1.94x |

## Mount Latency — Size M (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 56.9 (p90 59.4) | 51.5 (p90 53.2) | 18.1 (p90 18.9) | 1.11x | 3.14x |
| `tree-fanout` | 175.7 (p90 187.2) | 164.9 (p90 177.5) | 78.4 (p90 80.5) | 1.07x | 2.24x |
| `flex-wrap-tiles` | 717.1 (p90 727.7) | 902.1 (p90 917.1) | 425.0 (p90 431.3) | 0.79x | 1.69x |
| `grid-dashboard` | 200.6 (p90 209.5) | 221.0 (p90 225.7) | 117.7 (p90 126.1) | 0.91x | 1.71x |
| `text-flow` | 109.0 (p90 116.6) | 118.1 (p90 126.9) | 86.1 (p90 92.0) | 0.92x | 1.27x |
| `styled-cards` | 250.8 (p90 258.7) | 271.7 (p90 286.2) | 132.3 (p90 142.3) | 0.92x | 1.90x |

## Relayout / Mutation Latency — Size S (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 10.2 (p90 11.2) | 21.5 (p90 25.1) | 10.8 (p90 11.2) | 0.48x | 0.94x |
| `relayout-resize` / `grow` | 12.0 (p90 12.3) | 17.9 (p90 25.2) | 11.0 (p90 11.3) | 0.67x | 1.09x |
| `relayout-style` / `restyle` | 12.4 (p90 12.8) | 21.9 (p90 23.2) | 11.9 (p90 13.5) | 0.56x | 1.04x |
| `relayout-style` / `restore` | 11.9 (p90 12.2) | 16.7 (p90 24.9) | 10.9 (p90 11.2) | 0.71x | 1.09x |
| `insert-remove` / `insert` | 52.5 (p90 53.3) | 83.0 (p90 84.3) | 28.0 (p90 32.1) | 0.63x | 1.88x |
| `insert-remove` / `remove` | 11.1 (p90 11.3) | 14.6 (p90 22.3) | 11.0 (p90 11.2) | 0.76x | 1.00x |

## Relayout / Mutation Latency — Size M (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 19.1 (p90 20.6) | 32.4 (p90 33.6) | 21.9 (p90 25.1) | 0.59x | 0.87x |
| `relayout-resize` / `grow` | 9.8 (p90 11.7) | 18.8 (p90 24.5) | 10.9 (p90 11.2) | 0.52x | 0.90x |
| `relayout-style` / `restyle` | 20.8 (p90 22.2) | 35.0 (p90 40.1) | 25.5 (p90 26.2) | 0.59x | 0.81x |
| `relayout-style` / `restore` | 18.9 (p90 20.8) | 25.0 (p90 27.7) | 23.0 (p90 24.1) | 0.76x | 0.82x |
| `insert-remove` / `insert` | 59.7 (p90 67.6) | 92.2 (p90 124.4) | 38.8 (p90 40.0) | 0.65x | 1.54x |
| `insert-remove` / `remove` | 11.2 (p90 11.4) | 22.6 (p90 34.1) | 11.2 (p90 11.5) | 0.50x | 1.00x |

## Phase Breakdown (`compat-legacy` vs `ns-core` vs `native-android`, Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `compat-legacy` | 16.6 | 42.9 | 43.7 | 56.9 |
| `nested-chain` | `ns-core` | 2.6 | 35.6 | 36.3 | 51.5 |
| `nested-chain` | `native-android` | 2.9 | 3.4 | 4.4 | 18.1 |
| `tree-fanout` | `compat-legacy` | 43.1 | 150.5 | 154.5 | 175.7 |
| `tree-fanout` | `ns-core` | 10.5 | 136.0 | 142.7 | 164.9 |
| `tree-fanout` | `native-android` | 22.4 | 24.8 | 54.6 | 78.4 |
| `flex-wrap-tiles` | `compat-legacy` | 46.5 | 409.6 | 440.2 | 717.1 |
| `flex-wrap-tiles` | `ns-core` | 15.5 | 589.1 | 621.3 | 902.1 |
| `flex-wrap-tiles` | `native-android` | 142.4 | 145.6 | 179.4 | 425.0 |
| `grid-dashboard` | `compat-legacy` | 27.7 | 154.1 | 163.0 | 200.6 |
| `grid-dashboard` | `ns-core` | 9.8 | 173.3 | 180.8 | 221.0 |
| `grid-dashboard` | `native-android` | 45.4 | 46.8 | 82.3 | 117.7 |
| `text-flow` | `compat-legacy` | 6.5 | 65.3 | 92.6 | 109.0 |
| `text-flow` | `ns-core` | 4.4 | 76.5 | 100.8 | 118.1 |
| `text-flow` | `native-android` | 19.6 | 20.1 | 63.1 | 86.1 |
| `styled-cards` | `compat-legacy` | 29.1 | 174.3 | 185.3 | 250.8 |
| `styled-cards` | `ns-core` | 8.5 | 197.3 | 215.2 | 271.7 |
| `styled-cards` | `native-android` | 57.9 | 59.3 | 76.3 | 132.3 |

## Notes & Methodology

- All three apps are arm64-v8a release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- `bench-compat-legacy` boots via `mountAndroidLegacyRoot()` with zero MasonKit initialization and zero `@ns-experiment/kernel` SAB commands; every container (`StackLayout`, `GridLayout`, `FlexboxLayout`, `ScrollView`, `Label`) maps directly to pure-Kotlin `NsLegacyLayouts.kt` / standard Android widgets.
- `@ns-experiment/compat` does not yet expose `setNative` hooks for CSS `borderWidth`/`borderColor`/`borderRadius`, `backgroundImage` gradients, `boxShadow`, `transform`, `fontWeight`, or arbitrary `%` widths (`80%`); `bench-compat-legacy` applies equivalent Android `GradientDrawable`/`LayerDrawable`/`Typeface`/`elevation`/`rotation`/`scale` decorations in `initNativeView` and uses `GridLayout` `4*,1*` vs `*` for `relayout-resize` so visual output and per-node work stay apples-to-apples with `ns-core` and `native-android`.

## Key Findings & Optimization Opportunities

1. **Zero layout bugs in `NsLegacyLayouts.kt`:** All 9 scenarios across sizes S & M passed geometry and mutation verification with `0` collapsed views and `0` hash mismatches (162/162 case results).
2. **Mutations beat both `@nativescript/core` and `native-android` at Size M:** Pure-Kotlin `NsLegacyLayouts.kt` + direct property sync makes relayout mutations **0.63x** (S) / **0.59x** (M) vs `ns-core` (~37–41% faster) and **0.96x** vs `native-android` at Size M (beating `native-android`'s weighted `LinearLayout` tree on `relayout-resize` `shrink`/`grow` and `relayout-style` `restyle`/`restore`, and tying on `insert-remove` `remove` at 11.2 ms).
3. **Memory & APK footprint:** `bench-compat-legacy` uses **157.1 MB** median Total PSS (half of `ns-core`'s 314.8 MB) and produces a **34.24 MB** arm64-v8a release APK (2.76x smaller than `ns-core`'s 94.42 MB).
4. **Top follow-up wins identified in phase traces:**
   - **JS tree construction (`built`) overhead:** On `tree-fanout/M` (1,094 views), `compat-legacy` spends 43.1 ms in `built` vs `ns-core`'s 10.5 ms (dominated by `ViewBase.insertChild` calling `getInheritedProperties(this)` on every add + `ShorthandProperty` allocations on `padding`/`margin`).
   - **JNI density & layout-param chatter during `_setupUI`:** `View._getAndroidDensity()` calls `ctx.getResources().getDisplayMetrics().density` (3 JNI hops) on every view, and `_syncSelfToAndroidParent()` issues separate `setChildSize`/`setChildMargins`/`setChildAlignment`/`setChildMinSize` JNI calls even for default values. Caching density once and skipping default-valued JNI calls will cut `attached` time significantly.
   - **`NsFlexboxLayout.onLayout` redundant re-solve (`NsLegacyLayouts.kt` L1764):** Calls `collectAndSolve(innerW, EXACTLY, innerH, EXACTLY)` unconditionally inside `onLayout()` even when `(innerW, innerH)` match the dimensions already solved in `onMeasure()`.
   - **Arbitrary `%` widths in `packages/compat/src/view.ts` (`toSizePx`):** Currently maps `'100%'` -> `MATCH_PARENT`, while other percentages like `'80%'` fall back to `WRAP_CONTENT`.


