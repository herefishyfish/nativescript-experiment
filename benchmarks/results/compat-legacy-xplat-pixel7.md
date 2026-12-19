# Pixel 7 Release Benchmark: `@ns-experiment/compat` (Zero-Mason SAB `NsStandardBackend`) vs `@nativescript/core` vs Native Android Views

- **Date:** 2026-12-19T14:21:33.832Z
- **Device:** Google Pixel 7, Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (30 samples/metric), 80ms iter cooldown, 10s app cooldown, all APKs AOT-compiled (`cmd package compile -m speed -f`).

## Stacks & APK Sizes

| App | Stack | APK Size (MB) | Median Total PSS (MB) |
|---|---|---:|---:|
| `bench-compat-legacy` | @ns-experiment/compat (Zero-Mason SAB NsStandardBackend) | 29.56 | 185.8 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | 94.42 | 319.4 |
| `native-android` | Native Android Views (Kotlin baseline) | 1.95 | 145.0 |

## Integrity Verification (Hashes, Geometry & Zero-MasonKit)

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** 162 case results checked, **0 mismatches**.
- **On-device geometry check (size S, all 9 scenarios):** PASS (0 collapsed views, all mutations verified)
- **Zero-MasonKit check:** PASS (`[MASON_NATIVE]` never initialized; MasonKit completely absent from APK)
- **Standard SAB batching (`BACKEND_STANDARD = 1`):** ACTIVE (`237` flushes, `32227` SAB ops, SPI backends=`[standard, dynamic]`)

## Geometric Mean Ratios (lower is faster)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| compat-legacy / ns-core | 0.57x | 0.57x | 0.58x | 0.57x |
| compat-legacy / native-android | 1.44x | 1.14x | 1.04x | 0.97x |
| ns-core / native-android | 2.53x | 2.02x | 1.81x | 1.72x |

## Mount Latency — Size S (Median ms, Painted)

| Scenario | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 14.4 (p90 20.1) | 31.7 (p90 33.4) | 10.8 (p90 11.4) | 0.45x | 1.33x |
| `tree-fanout` | 40.5 (p90 45.0) | 93.8 (p90 104.4) | 20.2 (p90 22.8) | 0.43x | 2.00x |
| `flex-wrap-tiles` | 115.9 (p90 122.8) | 205.3 (p90 233.0) | 104.9 (p90 119.2) | 0.56x | 1.10x |
| `grid-dashboard` | 63.3 (p90 65.6) | 97.1 (p90 111.7) | 49.9 (p90 51.4) | 0.65x | 1.27x |
| `text-flow` | 39.6 (p90 41.9) | 59.5 (p90 68.8) | 22.6 (p90 24.3) | 0.67x | 1.75x |
| `styled-cards` | 70.9 (p90 73.6) | 101.7 (p90 111.1) | 53.1 (p90 55.0) | 0.70x | 1.33x |

## Mount Latency — Size M (Median ms, Painted)

| Scenario | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 19.9 (p90 24.6) | 52.1 (p90 54.9) | 18.2 (p90 19.3) | 0.38x | 1.09x |
| `tree-fanout` | 81.2 (p90 88.0) | 151.5 (p90 175.1) | 77.5 (p90 80.7) | 0.54x | 1.05x |
| `flex-wrap-tiles` | 592.7 (p90 600.9) | 925.5 (p90 947.6) | 434.0 (p90 441.2) | 0.64x | 1.37x |
| `grid-dashboard` | 126.2 (p90 132.9) | 222.1 (p90 233.3) | 114.2 (p90 125.7) | 0.57x | 1.11x |
| `text-flow` | 93.1 (p90 101.4) | 120.2 (p90 131.8) | 86.7 (p90 96.0) | 0.77x | 1.07x |
| `styled-cards` | 158.8 (p90 173.8) | 275.7 (p90 285.5) | 131.4 (p90 136.8) | 0.58x | 1.21x |

## Relayout / Mutation Latency — Size S (Median ms, Painted)

| Scenario / Mutation | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 10.7 (p90 11.1) | 21.6 (p90 25.3) | 10.8 (p90 11.2) | 0.50x | 0.99x |
| `relayout-resize` / `grow` | 11.0 (p90 11.3) | 17.5 (p90 23.5) | 11.0 (p90 11.2) | 0.63x | 1.00x |
| `relayout-style` / `restyle` | 12.5 (p90 13.5) | 21.1 (p90 24.9) | 11.9 (p90 13.6) | 0.59x | 1.05x |
| `relayout-style` / `restore` | 10.9 (p90 11.1) | 16.7 (p90 24.7) | 10.8 (p90 11.1) | 0.65x | 1.01x |
| `insert-remove` / `insert` | 35.6 (p90 39.3) | 85.5 (p90 90.4) | 29.2 (p90 34.1) | 0.42x | 1.22x |
| `insert-remove` / `remove` | 11.1 (p90 11.3) | 15.1 (p90 22.5) | 10.9 (p90 11.6) | 0.73x | 1.01x |

## Relayout / Mutation Latency — Size M (Median ms, Painted)

| Scenario / Mutation | `compat-standard` (ms) | `ns-core` (ms) | `native-android` (ms) | `compat` vs `ns-core` | `compat` vs `native` |
|---|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 23.6 (p90 26.0) | 33.1 (p90 34.2) | 21.5 (p90 24.8) | 0.71x | 1.10x |
| `relayout-resize` / `grow` | 12.0 (p90 13.3) | 23.2 (p90 25.1) | 10.8 (p90 12.3) | 0.52x | 1.12x |
| `relayout-style` / `restyle` | 18.8 (p90 21.3) | 36.0 (p90 39.1) | 24.9 (p90 26.5) | 0.52x | 0.75x |
| `relayout-style` / `restore` | 16.5 (p90 19.8) | 25.7 (p90 27.8) | 22.7 (p90 23.2) | 0.64x | 0.73x |
| `insert-remove` / `insert` | 50.0 (p90 51.5) | 98.6 (p90 131.2) | 41.4 (p90 42.0) | 0.51x | 1.21x |
| `insert-remove` / `remove` | 11.3 (p90 11.9) | 21.4 (p90 24.6) | 10.9 (p90 11.5) | 0.53x | 1.04x |

## Phase Breakdown (`compat-legacy` vs `ns-core` vs `native-android`, Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `compat-standard` | 1.8 | 7.0 | 8.2 | 19.9 |
| `nested-chain` | `ns-core` | 2.4 | 34.7 | 35.6 | 52.1 |
| `nested-chain` | `native-android` | 2.6 | 3.2 | 4.1 | 18.2 |
| `tree-fanout` | `compat-standard` | 13.9 | 55.5 | 59.9 | 81.2 |
| `tree-fanout` | `ns-core` | 9.6 | 124.5 | 131.5 | 151.5 |
| `tree-fanout` | `native-android` | 22.4 | 24.9 | 54.3 | 77.5 |
| `flex-wrap-tiles` | `compat-standard` | 22.5 | 196.8 | 230.2 | 592.7 |
| `flex-wrap-tiles` | `ns-core` | 15.8 | 607.1 | 641.1 | 925.5 |
| `flex-wrap-tiles` | `native-android` | 148.9 | 152.2 | 186.7 | 434.0 |
| `grid-dashboard` | `compat-standard` | 14.4 | 79.4 | 88.6 | 126.2 |
| `grid-dashboard` | `ns-core` | 8.7 | 173.8 | 181.8 | 222.1 |
| `grid-dashboard` | `native-android` | 46.8 | 48.3 | 79.3 | 114.2 |
| `text-flow` | `compat-standard` | 5.8 | 34.7 | 75.5 | 93.1 |
| `text-flow` | `ns-core` | 4.1 | 72.8 | 101.4 | 120.2 |
| `text-flow` | `native-android` | 20.7 | 21.1 | 63.8 | 86.7 |
| `styled-cards` | `compat-standard` | 15.5 | 79.9 | 92.0 | 158.8 |
| `styled-cards` | `ns-core` | 7.6 | 200.6 | 218.5 | 275.7 |
| `styled-cards` | `native-android` | 60.7 | 62.4 | 75.7 | 131.4 |

## Notes & Methodology

- All three apps are release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- **APK size note:** `bench-compat-legacy` is a stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). The prebuilt `ns-core.apk` (94.42 MB) from `xplat-benchmarks` bundles 4 ABIs (`~27.60 MB` equivalent single-ABI `arm64-v8a`).
- `bench-compat-legacy` boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline with lazy `nativeView` proxy materialization (zero V8 Java proxies for built-in views; only `styled-cards` variant 2 linear-gradient card uses `initNativeView`).

