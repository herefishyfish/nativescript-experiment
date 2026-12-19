# Pixel 7 Release Benchmark: `@ns-experiment/compat` (Zero-Mason `NsLegacyLayouts.kt`) vs `@nativescript/core` vs Native Android Views

- **Date:** 2026-12-19T01:38:06.499Z
- **Device:** Google Pixel 7 (`<redacted>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (30 samples/metric), 80ms iter cooldown, 10s app cooldown, all APKs AOT-compiled (`cmd package compile -m speed -f`).

## Stacks & APK Sizes

| App | Stack | APK Size (MB) | Median Total PSS (MB) |
|---|---|---:|---:|
| `bench-compat-legacy` | @ns-experiment/compat (NsLegacyLayouts.kt, zero-Mason) | 34.32 | 163.4 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | 94.42 | 367.2 |
| `native-android` | Native Android Views (Kotlin baseline) | 1.95 | 145.2 |

## Integrity Verification (Hashes, Geometry & Zero-MasonKit)

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** 162 case results checked, **0 mismatches**.
- **On-device geometry check (size S, all 9 scenarios):** PASS (0 collapsed views, all mutations verified)
- **Zero-MasonKit check:** PASS (`[MASON_NATIVE]` never initialized)

## Geometric Mean Ratios (lower is faster)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| compat-legacy / ns-core | 0.72x | 0.69x | 0.57x | 0.48x |
| compat-legacy / native-android | 1.90x | 1.44x | 1.08x | 0.90x |
| ns-core / native-android | 2.63x | 2.10x | 1.90x | 1.86x |

## Mount Latency — Size S (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 17.3 (p90 22.0) | 32.5 (p90 33.4) | 11.0 (p90 11.2) | 0.53x | 1.56x |
| `tree-fanout` | 79.5 (p90 86.5) | 88.6 (p90 100.7) | 20.2 (p90 23.5) | 0.90x | 3.94x |
| `flex-wrap-tiles` | 144.1 (p90 152.0) | 201.5 (p90 225.3) | 108.0 (p90 121.8) | 0.72x | 1.33x |
| `grid-dashboard` | 80.4 (p90 85.2) | 99.6 (p90 114.8) | 46.1 (p90 47.8) | 0.81x | 1.74x |
| `text-flow` | 39.2 (p90 40.7) | 65.7 (p90 68.1) | 21.4 (p90 27.2) | 0.60x | 1.83x |
| `styled-cards` | 87.0 (p90 89.5) | 102.4 (p90 115.9) | 49.0 (p90 50.8) | 0.85x | 1.78x |

## Mount Latency — Size M (Median ms, Painted)

| Scenario | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 27.1 (p90 29.6) | 51.1 (p90 54.2) | 16.8 (p90 18.4) | 0.53x | 1.61x |
| `tree-fanout` | 128.1 (p90 136.3) | 158.6 (p90 175.4) | 77.0 (p90 78.6) | 0.81x | 1.66x |
| `flex-wrap-tiles` | 610.9 (p90 625.3) | 938.1 (p90 1037.3) | 462.6 (p90 492.6) | 0.65x | 1.32x |
| `grid-dashboard` | 164.8 (p90 172.6) | 237.1 (p90 275.8) | 114.7 (p90 126.1) | 0.70x | 1.44x |
| `text-flow` | 99.0 (p90 105.4) | 125.0 (p90 142.9) | 85.7 (p90 92.6) | 0.79x | 1.16x |
| `styled-cards` | 204.1 (p90 217.1) | 295.9 (p90 333.9) | 132.8 (p90 145.6) | 0.69x | 1.54x |

## Relayout / Mutation Latency — Size S (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 10.7 (p90 11.3) | 22.4 (p90 24.9) | 10.7 (p90 11.2) | 0.48x | 1.00x |
| `relayout-resize` / `grow` | 11.0 (p90 12.5) | 18.4 (p90 26.2) | 11.0 (p90 11.3) | 0.60x | 1.00x |
| `relayout-style` / `restyle` | 11.0 (p90 11.8) | 21.1 (p90 24.9) | 11.2 (p90 12.6) | 0.52x | 0.98x |
| `relayout-style` / `restore` | 11.1 (p90 12.5) | 17.3 (p90 24.9) | 10.9 (p90 11.1) | 0.64x | 1.01x |
| `insert-remove` / `insert` | 42.4 (p90 43.8) | 93.4 (p90 99.5) | 27.6 (p90 31.6) | 0.45x | 1.54x |
| `insert-remove` / `remove` | 11.1 (p90 11.3) | 14.6 (p90 22.2) | 10.8 (p90 11.7) | 0.76x | 1.03x |

## Relayout / Mutation Latency — Size M (Median ms, Painted)

| Scenario / Mutation | `compat-legacy` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 19.6 (p90 20.6) | 34.9 (p90 37.4) | 21.1 (p90 24.1) | 0.56x | 0.93x |
| `relayout-resize` / `grow` | 10.2 (p90 11.5) | 24.2 (p90 25.4) | 10.8 (p90 11.1) | 0.42x | 0.95x |
| `relayout-style` / `restyle` | 18.0 (p90 19.0) | 38.4 (p90 40.9) | 25.1 (p90 26.3) | 0.47x | 0.72x |
| `relayout-style` / `restore` | 15.5 (p90 16.5) | 27.4 (p90 34.7) | 22.7 (p90 23.7) | 0.57x | 0.68x |
| `insert-remove` / `insert` | 49.6 (p90 50.7) | 111.8 (p90 139.4) | 40.0 (p90 41.1) | 0.44x | 1.24x |
| `insert-remove` / `remove` | 11.2 (p90 11.5) | 24.1 (p90 33.6) | 11.1 (p90 11.3) | 0.46x | 1.01x |

## Phase Breakdown (`compat-legacy` vs `ns-core` vs `native-android`, Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `compat-legacy` | 1.6 | 15.9 | 16.6 | 27.1 |
| `nested-chain` | `ns-core` | 2.5 | 35.3 | 35.9 | 51.1 |
| `nested-chain` | `native-android` | 2.5 | 2.9 | 3.6 | 16.8 |
| `tree-fanout` | `compat-legacy` | 13.0 | 108.3 | 111.1 | 128.1 |
| `tree-fanout` | `ns-core` | 10.5 | 128.9 | 136.1 | 158.6 |
| `tree-fanout` | `native-android` | 21.5 | 24.1 | 54.1 | 77.0 |
| `flex-wrap-tiles` | `compat-legacy` | 36.9 | 288.3 | 321.2 | 610.9 |
| `flex-wrap-tiles` | `ns-core` | 16.3 | 605.9 | 639.9 | 938.1 |
| `flex-wrap-tiles` | `native-android` | 151.4 | 154.8 | 192.8 | 462.6 |
| `grid-dashboard` | `compat-legacy` | 14.8 | 120.4 | 129.4 | 164.8 |
| `grid-dashboard` | `ns-core` | 10.8 | 183.4 | 191.5 | 237.1 |
| `grid-dashboard` | `native-android` | 43.2 | 44.8 | 78.6 | 114.7 |
| `text-flow` | `compat-legacy` | 5.5 | 51.6 | 85.1 | 99.0 |
| `text-flow` | `ns-core` | 4.6 | 78.9 | 105.4 | 125.0 |
| `text-flow` | `native-android` | 19.1 | 19.6 | 62.6 | 85.7 |
| `styled-cards` | `compat-legacy` | 18.3 | 127.7 | 139.4 | 204.1 |
| `styled-cards` | `ns-core` | 9.8 | 213.0 | 231.8 | 295.9 |
| `styled-cards` | `native-android` | 54.0 | 55.4 | 74.3 | 132.8 |

## Notes & Methodology

- All three apps are arm64-v8a release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- `bench-compat-legacy` boots via `mountAndroidLegacyRoot()` with zero MasonKit initialization and zero `@ns-experiment/kernel` SAB commands; every container (`StackLayout`, `GridLayout`, `FlexboxLayout`, `ScrollView`, `Label`) maps directly to pure-Kotlin `NsLegacyLayouts.kt` / standard Android widgets.
- `@ns-experiment/compat` + `NsLegacyLayouts.kt` natively handle `width`/`height` fractional percentages (e.g. `80%` via `NsLegacyLayoutParams.widthPercent`/`heightPercent` used directly in `relayout-resize`), `borderWidth`/`borderColor`/`borderRadius` (reusing a single `GradientDrawable` only when border/radius > 0), and `fontWeight` (`Typeface.DEFAULT_BOLD`). Only asymmetric multi-edge borders (`LayerDrawable`), `backgroundImage` gradients, `boxShadow` (`elevation`), and `transform` (`rotation`/`scale`) use `initNativeView` decorations in `bench-compat-legacy` so visual output and per-node work stay apples-to-apples with `ns-core` and `native-android`.
- **Bundle & APK size (Wave 8 pure-JS reclaim, 100.0% combined Android legacy parity):** `dist/bundle.js` = `374.56 kB` (`95.90 kB` gzip); arm64-v8a release APK = `34.32 MB` (`35,989,632` bytes).

## Wave 8 Pure-JS Reclaim Comparison (Wave 3 Peak vs Wave 7 vs Wave 8 on Pixel 7)

- **Surpassed Wave 3 Peak across every geometric mean while preserving 100.0% combined Android legacy parity (`25/25` Pixel 7 suites / `510/510` tests, `54/70` headless runnable suites / `1,340/1,416` tests, `masonInitialized=false`):**
  - **`compat-legacy` / `ns-core` geomeans:**
    - **Mount S:** Wave 3 `0.77x` -> Wave 7 `0.85x` -> **Wave 8 `0.72x`** (**28% faster than `ns-core`**, beating Wave 3 Peak by `-0.05x`)
    - **Mount M:** Wave 3 `0.75x` -> Wave 7 `0.91x` -> **Wave 8 `0.69x`** (**31% faster than `ns-core`**, beating Wave 3 Peak by `-0.06x`)
    - **Mutate S:** Wave 3 `0.59x` -> Wave 7 `0.65x` -> **Wave 8 `0.57x`** (**43% faster than `ns-core`**, beating Wave 3 Peak by `-0.02x`)
    - **Mutate M:** Wave 3 `0.53x` -> Wave 7 `0.61x` -> **Wave 8 `0.48x`** (**52% faster — 2.08× faster than `ns-core`**, beating Wave 3 Peak by `-0.05x`)
  - **`compat-legacy` / `native-android` geomeans:**
    - **Mount S:** Wave 3 `1.95x` -> Wave 7 `2.15x` -> **Wave 8 `1.90x`**
    - **Mount M:** Wave 3 `1.50x` -> Wave 7 `1.82x` -> **Wave 8 `1.44x`**
    - **Mutate S:** Wave 3 `1.09x` -> Wave 7 `1.20x` -> **Wave 8 `1.08x`**
    - **Mutate M:** Wave 3 `0.90x` -> Wave 7 `1.05x` -> **Wave 8 `0.90x`** (**10% faster than Native Android Kotlin Views**)
- **Size M painted medians (Wave 3 Peak -> Wave 7 -> Wave 8):**
  - `nested-chain/M`: `27.4ms` -> `38.5ms` -> **`27.1ms`** (`built` `3.7 -> 1.6ms`, `0.53x` vs `ns-core`)
  - `tree-fanout/M`: `133.5ms` -> `174.3ms` -> **`128.1ms`** (`built` `57.8 -> 13.0ms`, **4.4× faster JS build**, flipped `1.15x` loss back to **`0.81x` win** vs `ns-core`)
  - `flex-wrap-tiles/M`: `632.8ms` -> `744.4ms` -> **`610.9ms`** (`built` `111.8 -> 36.9ms`, **3.0× faster JS build**, `0.65x` vs `ns-core`)
  - `grid-dashboard/M`: `172.4ms` -> `203.3ms` -> **`164.8ms`** (`built` `40.7 -> 14.8ms`, **2.8× faster JS build**, `0.70x` vs `ns-core`)
  - `text-flow/M`: `105.3ms` -> `108.5ms` -> **`99.0ms`** (`built` `12.3 -> 5.5ms`, `0.79x` vs `ns-core`)
  - `styled-cards/M`: `210.4ms` -> `253.2ms` -> **`204.1ms`** (`built` `56.8 -> 18.3ms`, **3.1× faster JS build**, `0.69x` vs `ns-core`)
  - `relayout-style/restyle` (M): `17.7ms` -> `25.2ms` -> **`18.0ms`** (`0.47x` vs `ns-core`, `0.72x` vs Native Android)
  - `relayout-style/restore` (M): `14.6ms` -> `22.5ms` -> **`15.5ms`** (`0.57x` vs `ns-core`, `0.68x` vs Native Android)
  - `insert-remove/insert` (M): `51.7ms` -> `64.8ms` -> **`49.6ms`** (`0.44x` vs `ns-core`)
  - `insert-remove/remove` (M): `11.0ms` -> `11.3ms` -> **`11.2ms`** (`0.46x` vs `ns-core`)
- **Memory & APK:** Median Total PSS **`163.4 MB`** (Round 1 `149.1 MB`, only **`+18.2 MB`** above Native Android's `145.2 MB` vs Wave 7's `+29.7 MB`, and **2.25× lower** than `ns-core`'s `367.2 MB`; Java heap `3.7 MB` vs `ns-core` `64.1 MB`, Native heap `26.9 MB` vs `ns-core` `124.6 MB`, Graphics `55.1 MB`). APK `34.32 MB`.
- **Key pure-JS optimizations landed in Wave 8:**
  1. **Zero-allocation `_syncBackgroundInternal()` / `_syncFontInternal()` (`packages/compat/src/view.ts`):** Replaced eager 17-field `BackgroundInternalSnapshot` / `FontInternalSnapshot` allocations & 5× color parses on every write with compact dirty bitmasks (`_internalSyncFlags`), lazy getters, and fast direct Android redraw when no subclass overrides `[backgroundInternalProperty.setNative]` / `_redrawNativeBackground` / `[fontInternalProperty.setNative]`.
  2. **O(1) `ViewBase.insertChild` / `_addView` / `removeChild` (`packages/compat/src/view.ts`, `css/css-tree.ts`, `properties.ts`):** Added `hasAnyCssScopesOrAppCss()` fast-path + propagated `_activeCssScope` cache (zero parent walks / `WeakMap` lookups), prototype-cached `getRegisteredProperties`/`getInheritedProperties`, and `_hasInheritedProps`/`_hasInheritedFromParent` flags.
  3. **O(set-props) `_resumeNativeUpdates(true)` + coalesced Android resume batches (`packages/compat/src/view.ts`, `properties.ts`, `css/keyframe-animation.ts`):** Tracked only properties with `setNative` handlers actually set on each instance (`_setNativeProps`), skipped `CssAnimationProperty` when none were set, and coalesced mounted Android `setPadding`, `applyChildLayoutParams`, and `requestLayout()` calls across shorthand/batch updates.
  4. **Lean view instances & zero-allocation property/shorthand hot paths (`packages/compat/src/view.ts`, `properties.ts`, `css/style.ts`):** Moved 45 rarely-written headless/modal/optional fields to `ViewBase.prototype`/`View.prototype`, eliminated redundant `_localKey` and `defaultValueKey` symbol slots on default/local-only paths, precomputed `_changeEventName`, added bounded `tryParseCssColorArgb` cache for zero-alloc color validation/comparison, and added zero-array `fastApply` paths for `margin`/`padding`/`borderWidth`/`borderColor`/`borderRadius`.

