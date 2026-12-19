# Pixel 7 Release Benchmark: `@ns-experiment/compat` (Zero-Mason SAB `NsStandardBackend`) vs `@nativescript/core` vs Native Android Views

- **Date:** 2026-12-19T06:01:35.243Z
- **Device:** Google Pixel 7 (`<redacted>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (30 samples/metric), 80ms iter cooldown, 10s app cooldown, all APKs AOT-compiled (`cmd package compile -m speed -f`).

## Stacks & APK Sizes

| App | Stack | APK Size (MB) | Median Total PSS (MB) |
|---|---|---:|---:|
| `bench-compat-legacy` | @ns-experiment/compat (Zero-Mason SAB NsStandardBackend) | 29.49 | 178.4 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | 94.42 | 361.8 |
| `native-android` | Native Android Views (Kotlin baseline) | 1.95 | 132.4 |

## Integrity Verification (Hashes, Geometry & Zero-MasonKit)

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** 162 case results checked, **0 mismatches**.
- **On-device geometry check (size S, all 9 scenarios):** PASS (0 collapsed views, all mutations verified)
- **Zero-MasonKit check:** PASS (`[MASON_NATIVE]` never initialized; MasonKit completely absent from APK)
- **Standard SAB batching (`BACKEND_STANDARD = 1`):** ACTIVE (`39` flushes, `32227` SAB ops, SPI backends=`[standard]`)

## Geometric Mean Ratios (lower is faster)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| compat-legacy / ns-core | 0.54x | 0.58x | 0.54x | 0.54x |
| compat-legacy / native-android | 1.41x | 1.16x | 1.00x | 0.94x |
| ns-core / native-android | 2.62x | 2.01x | 1.86x | 1.72x |

## Mount Latency — Size S (Median ms, Painted)

| Scenario | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 13.8 (p90 17.4) | 33.0 (p90 33.8) | 10.8 (p90 11.3) | 0.42x | 1.27x |
| `tree-fanout` | 40.4 (p90 44.0) | 91.4 (p90 100.5) | 19.7 (p90 22.4) | 0.44x | 2.05x |
| `flex-wrap-tiles` | 111.3 (p90 124.2) | 201.5 (p90 218.9) | 108.5 (p90 116.5) | 0.55x | 1.03x |
| `grid-dashboard` | 60.6 (p90 62.0) | 99.8 (p90 116.1) | 46.7 (p90 49.2) | 0.61x | 1.30x |
| `text-flow` | 38.2 (p90 40.6) | 66.2 (p90 69.8) | 22.9 (p90 24.4) | 0.58x | 1.67x |
| `styled-cards` | 68.8 (p90 70.2) | 100.2 (p90 117.8) | 50.0 (p90 51.7) | 0.69x | 1.38x |

## Mount Latency — Size M (Median ms, Painted)

| Scenario | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 20.1 (p90 23.7) | 50.9 (p90 54.1) | 18.0 (p90 18.9) | 0.39x | 1.11x |
| `tree-fanout` | 82.1 (p90 85.9) | 154.5 (p90 174.3) | 77.4 (p90 80.0) | 0.53x | 1.06x |
| `flex-wrap-tiles` | 587.0 (p90 597.3) | 929.7 (p90 949.4) | 435.3 (p90 440.1) | 0.63x | 1.35x |
| `grid-dashboard` | 124.9 (p90 136.2) | 223.8 (p90 241.0) | 115.1 (p90 127.3) | 0.56x | 1.09x |
| `text-flow` | 97.7 (p90 101.8) | 116.7 (p90 125.1) | 87.0 (p90 94.9) | 0.84x | 1.12x |
| `styled-cards` | 167.6 (p90 176.5) | 275.5 (p90 284.7) | 133.0 (p90 141.5) | 0.61x | 1.26x |

## Relayout / Mutation Latency — Size S (Median ms, Painted)

| Scenario / Mutation | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 11.0 (p90 11.4) | 21.8 (p90 24.1) | 10.6 (p90 11.2) | 0.51x | 1.04x |
| `relayout-resize` / `grow` | 11.0 (p90 11.4) | 18.5 (p90 24.3) | 10.9 (p90 11.2) | 0.59x | 1.01x |
| `relayout-style` / `restyle` | 11.2 (p90 13.0) | 21.6 (p90 23.8) | 11.5 (p90 12.9) | 0.52x | 0.97x |
| `relayout-style` / `restore` | 10.9 (p90 11.2) | 17.5 (p90 22.7) | 10.9 (p90 11.4) | 0.63x | 1.00x |
| `insert-remove` / `insert` | 28.9 (p90 32.4) | 85.0 (p90 87.4) | 28.1 (p90 32.1) | 0.34x | 1.03x |
| `insert-remove` / `remove` | 10.8 (p90 11.3) | 14.7 (p90 22.6) | 11.1 (p90 12.2) | 0.74x | 0.98x |

## Relayout / Mutation Latency — Size M (Median ms, Painted)

| Scenario / Mutation | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 21.6 (p90 25.1) | 33.4 (p90 35.4) | 20.9 (p90 24.2) | 0.65x | 1.03x |
| `relayout-resize` / `grow` | 11.0 (p90 12.0) | 23.7 (p90 25.4) | 10.7 (p90 11.2) | 0.46x | 1.03x |
| `relayout-style` / `restyle` | 20.1 (p90 21.9) | 35.8 (p90 38.0) | 25.1 (p90 26.1) | 0.56x | 0.80x |
| `relayout-style` / `restore` | 17.4 (p90 19.5) | 25.7 (p90 28.3) | 22.8 (p90 24.5) | 0.68x | 0.76x |
| `insert-remove` / `insert` | 42.0 (p90 43.4) | 97.3 (p90 131.5) | 40.2 (p90 41.3) | 0.43x | 1.04x |
| `insert-remove` / `remove` | 11.3 (p90 11.5) | 21.4 (p90 24.2) | 11.2 (p90 11.5) | 0.53x | 1.01x |

## Phase Breakdown (`compat-legacy` vs `ns-core` vs `native-android`, Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `compat-standard` | 2.0 | 7.5 | 8.7 | 20.1 |
| `nested-chain` | `ns-core` | 2.5 | 35.5 | 36.1 | 50.9 |
| `nested-chain` | `native-android` | 2.8 | 3.4 | 4.2 | 18.0 |
| `tree-fanout` | `compat-standard` | 13.9 | 53.0 | 57.4 | 82.1 |
| `tree-fanout` | `ns-core` | 9.6 | 126.1 | 132.7 | 154.5 |
| `tree-fanout` | `native-android` | 22.2 | 24.8 | 54.1 | 77.4 |
| `flex-wrap-tiles` | `compat-standard` | 25.2 | 193.1 | 225.5 | 587.0 |
| `flex-wrap-tiles` | `ns-core` | 15.5 | 602.7 | 636.2 | 929.7 |
| `flex-wrap-tiles` | `native-android` | 143.2 | 146.5 | 180.4 | 435.3 |
| `grid-dashboard` | `compat-standard` | 16.1 | 78.9 | 88.2 | 124.9 |
| `grid-dashboard` | `ns-core` | 9.6 | 175.2 | 182.6 | 223.8 |
| `grid-dashboard` | `native-android` | 44.9 | 46.3 | 80.2 | 115.1 |
| `text-flow` | `compat-standard` | 5.9 | 35.5 | 78.5 | 97.7 |
| `text-flow` | `ns-core` | 3.9 | 72.5 | 98.7 | 116.7 |
| `text-flow` | `native-android` | 19.6 | 20.0 | 63.8 | 87.0 |
| `styled-cards` | `compat-standard` | 19.5 | 88.4 | 99.8 | 167.6 |
| `styled-cards` | `ns-core` | 8.1 | 201.0 | 217.8 | 275.5 |
| `styled-cards` | `native-android` | 55.9 | 57.5 | 75.7 | 133.0 |

## Notes & Methodology

- All three apps are release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- **APK size note:** `bench-compat-legacy` is a stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). The prebuilt `ns-core.apk` (94.42 MB) from `xplat-benchmarks` bundles 4 ABIs (`~27.60 MB` equivalent single-ABI `arm64-v8a`).
- `bench-compat-legacy` boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline with lazy `nativeView` proxy materialization (zero V8 Java proxies for built-in views; only `styled-cards` variant 2 linear-gradient card uses `initNativeView`).

