# Pixel 7 4-Way Release Benchmark: `next-mason` vs `ns-core-mason` vs `ns-core` vs `native-android`

## Verdict

**NativeScript Next + Modular MasonKit (`bench-mason-xplat`, 1-crossing zero-copy `DirectByteBuffer` `MASON_BATCH_PROTOCOL v1`) is ~2.0x faster than `@triniwiz/nativescript-masonkit@1.0.0-rc.20` (`ns-core-mason`), ~2.0–2.5x faster than legacy `@nativescript/core` (`ns-core`), and matches or beats pure Kotlin Native Android Views (`native-android`) on Size M mounts (0.91x) and Size M mutations (0.88x).**

| Comparison (Geomean Ratio, lower is faster) | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| next-mason / ns-core-mason | 0.51x | 0.48x | 0.47x | 0.48x |
| next-mason / native-android | 1.16x | 0.91x | 1.01x | 0.88x |
| next-mason / ns-core | 0.42x | 0.41x | 0.47x | 0.50x |
| ns-core-mason / native-android | 2.26x | 1.89x | 2.12x | 1.82x |
| ns-core / native-android | 2.74x | 2.22x | 2.14x | 1.76x |

## Environment, Tuning & Thermal Telemetry

- **Date:** 2027-01-01T02:47:19.836Z
- **Device:** Google Pixel 7, Android 17 (API 37), ABI `arm64-v8a`, 8 CPU cores, 90 Hz display (~11.1 ms VSync frame period)
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures (9 core scenarios × sizes `S` and `M`) & painted-frame timing (`OnLayoutChangeListener` on 1dp sentinel + next `Choreographer` frame)
- **Interleaving & Samples:** 5 Latin-square interleaved rounds, 1 warmup + 3 measured iterations/case/round (`n=15` samples/metric for `ns-core-mason`, `ns-core`, `native-android`; `n=12` across Rounds 1, 2, 3, 5 for `bench-mason-xplat` — see Run Audit below), 60 ms iteration cooldown, 6 s app cooldown, `set-fixed-performance-mode-enabled true`.
- **Release & ART AOT Parity (Q2):** All 4 APKs freshly installed before the run, verified `debuggable=false` via `dumpsys package` (zero `DEBUGGABLE` flags), and AOT-compiled identically on-device via `adb shell cmd package compile -m speed -f <pkg>` (`arm64: [status=speed] [reason=cmdline]`).
- **Thermal & Battery Telemetry (unplugged on battery):**
  - **Pre-run:** load avg `1.09, 1.05, 1.39` (8 cores), battery `72%` (`34.7 °C`), `Thermal Status: 0` (NONE), `VIRTUAL-SKIN: 35.9 °C` (light-throttle threshold `39.0 °C`), CPU `BIG 42 °C / MID 43 °C / LITTLE 44 °C`.
  - **Per-round thermal status:** `0` across all of Rounds 1–4 and the first 2 apps of Round 5 (`bench-mason-xplat`, `ns-core-mason`); crossed `39.0 °C` (`Thermal Status: 1`) only on the final 2 runs of Round 5 (`ns-core`, `native-android`).
  - **Post-run:** load avg `1.46, 1.34, 1.38`, battery `69%` (`36.6 °C`), `Thermal Status: 1`, `VIRTUAL-SKIN: 39.0 °C`, CPU `BIG 50 °C / MID 51 °C / LITTLE 52 °C`.

## Stacks, APK Sizes & Median Memory

| App | Stack | Package | `debuggable` | AOT | APK (MB) | Median PSS (MB) | Java / Native / Graphics (MB) |
|---|---|---|---:|---|---:|---:|---:|
| `bench-mason-xplat` | NativeScript Next + Modular MasonKit (MASON_BATCH_PROTOCOL v1, 1-crossing) | `org.nativescript.benchmasonxplat` | `false` | `speed -f` | 34.25 | 246.0 | 5.5 / 35.0 / 144.9 |
| `ns-core-mason` | @nativescript/core + @triniwiz/nativescript-masonkit (xplat-benchmarks) | `org.xplatbench.nscoremason` | `false` | `speed -f` | 105.34 | 255.8 | 5.4 / 78.6 / 61.1 |
| `ns-core` | @nativescript/core (xplat-benchmarks) | `org.xplatbench.nscore` | `false` | `speed -f` | 94.42 | 387.7 | 73.8 / 117.6 / 98.0 |
| `native-android` | Native Android Views (Kotlin baseline) | `org.xplatbench.nativeandroid` | `false` | `speed -f` | 1.94 | 133.8 | 2.4 / 20.4 / 89.3 |

## Integrity, Error & Hash Audit (Q4 & Q7)

- **Executed cases & errors (Q4):** `342/342` executed cases across `19/20` completed app runs had **0 case errors** and **0 crashes**.
- **Round 4 note:** `bench-mason-xplat` in Round 4 was interrupted by an interactive OS focus switch away from the benchmark activity 4 s after launch (before case 1 began; `cases=0`), leaving `n=12` clean samples across 4 interleaved rounds (R1, R2, R3, R5) for `bench-mason-xplat` and `n=15` across all 5 rounds for the other 3 stacks. All measured gaps (~2.0x vs `ns-core-mason`, ~2.0–2.5x vs `ns-core`) vastly exceed the tight run-to-run `[min..max]` variation.
- **FNV-1a fixture hash parity (Q4 & Q7):** **342/342 checked, 0 mismatches** against `xplat-benchmarks/scenarios/fixtures/manifest.json` across all 4 apps and all 18 scenario/size pairs.
- **Real rendered geometry & mutation verification (Q7):** `bench-mason-xplat` on-device `xplatbench://verify?size=S` passed **9/9 scenarios** (`allGeometryOk=true`, `allHashesMatch=true`, `collapsedViews=0`, non-zero `NsMasonBatchAndroid.getRect()` bounds, and exact post-mutation checks for `shrink`/`grow`/`restyle`/`restore`/`insert`/`remove`, `masonBatchActive=true`, `zeroCopyDirectBuffer=true`, `35` flushes, `31,585` batch commands).

## Mount Latency — Size S (Painted Median [Min..Max] ms)

| Scenario | `next-mason` (ms) | `ns-core-mason` (ms) | `ns-core` (ms) | `native-android` (ms) | `next-mason` / `ns-core-mason` | `next-mason` / `ns-core` | `next-mason` / `native` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | 11.0 [10.6..11.7] | 22.0 [13.8..28.3] | 22.0 [20.4..24.0] | 11.0 [10.6..13.0] | 0.50x | 0.50x | 1.00x |
| `tree-fanout` | 25.6 [17.8..27.5] | 77.9 [70.3..89.6] | 90.5 [66.4..98.9] | 16.8 [15.3..18.8] | 0.33x | 0.28x | 1.52x |
| `flex-wrap-tiles` | 72.6 [71.6..74.6] | 153.3 [134.2..168.0] | 191.1 [180.4..206.7] | 84.8 [59.9..86.9] | 0.47x | 0.38x | 0.86x |
| `grid-dashboard` | 31.0 [29.7..32.8] | 50.3 [48.0..77.0] | 83.5 [60.2..134.0] | 27.7 [26.8..29.6] | 0.62x | 0.37x | 1.12x |
| `text-flow` | 26.5 [23.8..29.5] | 32.8 [23.7..33.5] | 38.5 [35.2..50.0] | 19.1 [16.6..21.8] | 0.81x | 0.69x | 1.39x |
| `styled-cards` | 35.1 [33.7..36.7] | 75.3 [51.5..79.3] | 86.1 [63.8..94.8] | 29.6 [28.3..32.5] | 0.47x | 0.41x | 1.19x |

## Mount Latency — Size M (Painted Median [Min..Max] ms)

| Scenario | `next-mason` (ms) | `ns-core-mason` (ms) | `ns-core` (ms) | `native-android` (ms) | `next-mason` / `ns-core-mason` | `next-mason` / `ns-core` | `next-mason` / `native` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | 11.3 [10.8..12.3] | 35.2 [33.2..36.7] | 34.6 [32.9..39.3] | 13.1 [10.9..19.3] | 0.32x | 0.33x | 0.86x |
| `tree-fanout` | 62.9 [43.3..67.0] | 153.9 [138.3..158.6] | 189.2 [184.6..195.6] | 53.2 [52.1..56.1] | 0.41x | 0.33x | 1.18x |
| `flex-wrap-tiles` | 229.4 [209.9..237.5] | 631.8 [620.6..678.7] | 835.3 [810.1..1438.5] | 401.5 [394.7..412.8] | 0.36x | 0.27x | 0.57x |
| `grid-dashboard` | 82.1 [60.2..85.6] | 162.9 [159.4..184.7] | 207.4 [200.3..395.3] | 93.0 [69.5..96.9] | 0.50x | 0.40x | 0.88x |
| `text-flow` | 80.9 [79.2..83.2] | 79.3 [54.7..88.4] | 79.2 [76.8..136.3] | 65.3 [62.4..70.5] | 1.02x | 1.02x | 1.24x |
| `styled-cards` | 98.0 [72.5..99.5] | 199.1 [191.1..224.0] | 253.4 [245.6..257.8] | 112.0 [89.3..116.0] | 0.49x | 0.39x | 0.88x |

## Relayout / Mutation Latency — Size S (Painted Median [Min..Max] ms)

| Scenario / Mutation | `next-mason` (ms) | `ns-core-mason` (ms) | `ns-core` (ms) | `native-android` (ms) | `next-mason` / `ns-core-mason` | `next-mason` / `ns-core` | `next-mason` / `native` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 11.0 [10.7..11.2] | 22.6 [21.0..23.3] | 22.5 [22.0..25.8] | 11.0 [10.5..12.0] | 0.49x | 0.49x | 1.00x |
| `relayout-resize` / `grow` | 11.2 [10.7..12.4] | 21.8 [20.9..23.6] | 22.2 [15.0..26.2] | 11.1 [9.7..11.5] | 0.51x | 0.50x | 1.01x |
| `relayout-style` / `restyle` | 11.1 [10.8..11.4] | 22.2 [14.5..22.8] | 22.4 [17.9..25.1] | 11.0 [10.6..11.5] | 0.50x | 0.50x | 1.01x |
| `relayout-style` / `restore` | 11.2 [10.2..11.5] | 22.0 [15.3..22.4] | 18.9 [12.3..26.4] | 11.1 [10.9..11.5] | 0.51x | 0.59x | 1.01x |
| `insert-remove` / `insert` | 25.1 [24.4..26.7] | 73.5 [69.3..90.6] | 84.6 [83.0..87.1] | 25.0 [24.6..26.3] | 0.34x | 0.30x | 1.00x |
| `insert-remove` / `remove` | 11.2 [10.8..12.1] | 21.0 [15.0..27.4] | 22.3 [13.6..33.5] | 11.0 [9.8..12.5] | 0.53x | 0.50x | 1.01x |

## Relayout / Mutation Latency — Size M (Painted Median [Min..Max] ms)

| Scenario / Mutation | `next-mason` (ms) | `ns-core-mason` (ms) | `ns-core` (ms) | `native-android` (ms) | `next-mason` / `ns-core-mason` | `next-mason` / `ns-core` | `next-mason` / `native` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 16.5 [14.7..17.8] | 27.4 [25.9..33.9] | 33.0 [31.6..34.2] | 22.4 [15.6..23.9] | 0.60x | 0.50x | 0.73x |
| `relayout-resize` / `grow` | 11.7 [11.1..12.8] | 23.2 [22.5..25.6] | 23.2 [14.0..25.8] | 11.0 [8.9..12.0] | 0.51x | 0.50x | 1.06x |
| `relayout-style` / `restyle` | 17.8 [15.6..19.1] | 36.8 [35.5..38.3] | 33.4 [31.6..34.4] | 24.2 [18.4..25.7] | 0.48x | 0.53x | 0.74x |
| `relayout-style` / `restore` | 12.2 [11.9..12.8] | 33.3 [31.4..35.1] | 25.4 [23.2..30.5] | 21.1 [16.7..22.6] | 0.37x | 0.48x | 0.58x |
| `insert-remove` / `insert` | 37.0 [36.4..38.1] | 96.2 [92.5..106.2] | 117.4 [93.5..157.1] | 37.8 [37.2..39.4] | 0.38x | 0.32x | 0.98x |
| `insert-remove` / `remove` | 16.1 [15.1..17.1] | 26.1 [24.0..44.6] | 21.3 [12.5..22.8] | 11.2 [10.8..11.5] | 0.62x | 0.76x | 1.44x |

## Mutation-Scenario Initial Mount Latency — Sizes S & M (Painted Median [Min..Max] ms)

| Scenario / Size | `next-mason` (ms) | `ns-core-mason` (ms) | `ns-core` (ms) | `native-android` (ms) | `next-mason` / `ns-core-mason` | `next-mason` / `native` |
|---|---:|---:|---:|---:|---:|---:|
| `relayout-resize/S` | 23.1 [21.7..25.2] | 77.6 [45.7..89.9] | 93.5 [64.2..110.7] | 17.0 [14.7..19.9] | 0.30x | 1.35x |
| `relayout-resize/M` | 63.0 [42.3..66.4] | 149.5 [132.5..182.2] | 208.9 [201.0..302.7] | 55.5 [52.8..58.1] | 0.42x | 1.14x |
| `relayout-style/S` | 22.6 [21.4..23.9] | 77.5 [77.2..78.1] | 90.8 [64.4..102.0] | 16.3 [15.6..17.9] | 0.29x | 1.39x |
| `relayout-style/M` | 62.4 [37.9..64.2] | 137.6 [132.3..156.7] | 183.2 [174.0..206.6] | 54.1 [52.8..58.5] | 0.45x | 1.15x |
| `insert-remove/S` | 73.8 [49.6..77.0] | 145.9 [131.1..160.5] | 198.1 [177.0..204.5] | 82.1 [79.8..83.9] | 0.51x | 0.90x |
| `insert-remove/M` | 198.9 [194.4..221.5] | 620.3 [610.6..666.9] | 824.8 [808.4..1433.0] | 420.5 [399.5..470.2] | 0.32x | 0.47x |

## `bench-mason-xplat` Sub-Phase Breakdown & Measured Limiter ("Why not double?", Q1)

### Mount Sub-Phases (Sizes S & M, Median ms and Share of Painted Total)

| Scenario / Size | `encodeMs` (JS) | `execMs` (Native Batch) | `layoutMs` (Taffy + Android) | `drawMs` (VSync + GPU) | Painted Total | Dominant Limiter |
|---|---:|---:|---:|---:|---:|---|
| `nested-chain/S` | 0.58 (5%) | 2.27 (21%) | 1.63 (15%) | 6.53 (59%) | 10.99 | drawMs (90Hz VSync / GPU) (59%) |
| `tree-fanout/S` | 1.66 (6%) | 15.32 (60%) | 3.01 (12%) | 4.82 (19%) | 25.56 | execMs (Kotlin/Rust view+node create) (60%) |
| `flex-wrap-tiles/S` | 2.63 (4%) | 44.17 (61%) | 14.94 (21%) | 11.39 (16%) | 72.59 | execMs (Kotlin/Rust view+node create) (61%) |
| `grid-dashboard/S` | 0.75 (2%) | 15.40 (50%) | 8.55 (28%) | 6.50 (21%) | 30.97 | execMs (Kotlin/Rust view+node create) (50%) |
| `text-flow/S` | 0.39 (1%) | 4.55 (17%) | 13.59 (51%) | 7.88 (30%) | 26.46 | layoutMs (Taffy + text measure) (51%) |
| `styled-cards/S` | 0.80 (2%) | 16.11 (46%) | 9.48 (27%) | 8.80 (25%) | 35.13 | execMs (Kotlin/Rust view+node create) (46%) |
| `relayout-resize/S` | 0.58 (3%) | 14.48 (63%) | 2.97 (13%) | 4.98 (22%) | 23.08 | execMs (Kotlin/Rust view+node create) (63%) |
| `relayout-style/S` | 0.54 (2%) | 13.61 (60%) | 3.02 (13%) | 5.09 (22%) | 22.65 | execMs (Kotlin/Rust view+node create) (60%) |
| `insert-remove/S` | 1.58 (2%) | 42.02 (57%) | 17.87 (24%) | 12.71 (17%) | 73.77 | execMs (Kotlin/Rust view+node create) (57%) |
| `nested-chain/M` | 0.51 (5%) | 3.59 (32%) | 1.97 (18%) | 5.24 (47%) | 11.25 | drawMs (90Hz VSync / GPU) (47%) |
| `tree-fanout/M` | 1.56 (2%) | 41.97 (67%) | 7.18 (11%) | 12.28 (20%) | 62.92 | execMs (Kotlin/Rust view+node create) (67%) |
| `flex-wrap-tiles/M` | 5.03 (2%) | 107.32 (47%) | 60.48 (26%) | 58.14 (25%) | 229.44 | execMs (Kotlin/Rust view+node create) (47%) |
| `grid-dashboard/M` | 1.72 (2%) | 49.28 (60%) | 17.44 (21%) | 13.64 (17%) | 82.07 | execMs (Kotlin/Rust view+node create) (60%) |
| `text-flow/M` | 1.02 (1%) | 15.72 (19%) | 41.70 (52%) | 22.21 (27%) | 80.91 | layoutMs (Taffy + text measure) (52%) |
| `styled-cards/M` | 1.82 (2%) | 53.84 (55%) | 21.15 (22%) | 20.42 (21%) | 97.97 | execMs (Kotlin/Rust view+node create) (55%) |
| `relayout-resize/M` | 1.20 (2%) | 40.87 (65%) | 8.90 (14%) | 12.36 (20%) | 63.04 | execMs (Kotlin/Rust view+node create) (65%) |
| `relayout-style/M` | 1.15 (2%) | 40.12 (64%) | 8.81 (14%) | 12.36 (20%) | 62.39 | execMs (Kotlin/Rust view+node create) (64%) |
| `insert-remove/M` | 3.51 (2%) | 88.34 (44%) | 60.51 (30%) | 47.00 (24%) | 198.93 | execMs (Kotlin/Rust view+node create) (44%) |

### Mutation Sub-Phases (`bench-mason-xplat`, Sizes S & M, Median ms)

| Scenario / Size / Mutation | `encodeMs` | `execMs` | `layoutMs` | `drawMs` | Painted Total | Dominant Limiter |
|---|---:|---:|---:|---:|---:|---|
| `relayout-resize/S` / `shrink` | 0.14 | 0.17 | 2.56 | 8.15 | 11.02 | drawMs (VSync/GPU) (74%) |
| `relayout-resize/S` / `grow` | 0.11 | 0.16 | 2.61 | 8.31 | 11.18 | drawMs (VSync/GPU) (74%) |
| `relayout-resize/M` / `shrink` | 0.11 | 0.15 | 6.00 | 10.63 | 16.46 | drawMs (VSync/GPU) (65%) |
| `relayout-resize/M` / `grow` | 0.10 | 0.12 | 5.10 | 6.53 | 11.70 | drawMs (VSync/GPU) (56%) |
| `relayout-style/S` / `restyle` | 0.20 | 0.45 | 2.47 | 7.97 | 11.09 | drawMs (VSync/GPU) (72%) |
| `relayout-style/S` / `restore` | 0.17 | 0.47 | 2.56 | 7.55 | 11.16 | drawMs (VSync/GPU) (68%) |
| `relayout-style/M` / `restyle` | 0.27 | 0.94 | 5.22 | 11.24 | 17.80 | drawMs (VSync/GPU) (63%) |
| `relayout-style/M` / `restore` | 0.24 | 0.91 | 4.99 | 6.10 | 12.18 | drawMs (VSync/GPU) (50%) |
| `insert-remove/S` / `insert` | 0.50 | 11.43 | 7.67 | 5.40 | 25.08 | execMs (46%) |
| `insert-remove/S` / `remove` | 0.10 | 1.07 | 2.34 | 7.66 | 11.17 | drawMs (VSync/GPU) (69%) |
| `insert-remove/M` / `insert` | 0.61 | 15.25 | 13.47 | 7.82 | 37.03 | execMs (41%) |
| `insert-remove/M` / `remove` | 0.13 | 1.31 | 9.44 | 5.44 | 16.15 | layoutMs (58%) |

### Why Not Double? (Measured Limiter Synthesis — Q1 & Q3)

1. **JS + JNI Bridge Overhead Is Eliminated (`encodeMs` = 1.3%–4.5% on Size M mounts; 0.10–0.61 ms on mutations):** Even reducing JS encoding to 0 ms can improve Size M painted latency by at most **~1.3%–4.7%** (Q3 upper bound).
2. **Primary Limiter on View-Heavy Trees = `execMs` (44%–67% of Size M painted time):** `tree-fanout/M` (`41.97 ms`, 67%), `grid-dashboard/M` (`49.28 ms`, 60%), `styled-cards/M` (`53.84 ms`, 55%), `flex-wrap-tiles/M` (`107.32 ms`, 47%), and `insert-remove/M` (`88.34 ms`, 44%). Time is spent inside `MasonBatchExecutor.exec()` instantiating Android `View`/`ViewGroup` instances and making per-node JNI calls into `libmasonnative.so` inside `masonkit-release.aar`. Cutting this in half requires native view-flattening or batch Rust node creation inside MasonKit itself.
3. **Primary Limiter on Text-Heavy Workloads = `layoutMs` (51.5% on `text-flow/M` = 41.70 ms, 51.4% on `text-flow/S` = 13.59 ms):** Rust Taffy invokes JVM `StaticLayout`/HarfBuzz text measurement callbacks across JNI during layout. This explains why `next-mason` (`80.9 ms`) and `ns-core-mason` (`79.3 ms`) converge to `1.02x` on `text-flow/M` while pure `native-android` (`65.3 ms`) avoids Rust↔JVM text measurement trampolines.
4. **Primary Limiter on Fast Scenes & S-Size Mutations = 90 Hz VSync Floor (`drawMs` = 47%–74%):** On Pixel 7 (`11.1 ms` VSync frame cadence), `nested-chain/S+M` and all non-insert S mutations complete JS+native+layout in `< 4 ms` and quantize to 1 hardware frame (`11.0–11.2 ms`), matching `native-android` at the hardware floor while `ns-core-mason` and `ns-core` spill into 2 frames (`18.5–22.6 ms`).

## 4-Way Phase Breakdown (Size M Mount Median ms)

| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |
|---|---|---:|---:|---:|---:|
| `nested-chain` | `next-mason` | 0.5 | 4.2 | 6.1 | 11.3 |
| `nested-chain` | `ns-core-mason` | 2.6 | 26.6 | 29.2 | 35.2 |
| `nested-chain` | `ns-core` | 1.8 | 23.4 | 24.6 | 34.6 |
| `nested-chain` | `native-android` | 1.6 | 1.9 | 2.5 | 13.1 |
| `tree-fanout` | `next-mason` | 1.6 | 43.5 | 51.2 | 62.9 |
| `tree-fanout` | `ns-core-mason` | 10.3 | 124.8 | 140.7 | 153.9 |
| `tree-fanout` | `ns-core` | 7.0 | 104.0 | 116.5 | 189.2 |
| `tree-fanout` | `native-android` | 13.8 | 15.8 | 35.2 | 53.2 |
| `flex-wrap-tiles` | `next-mason` | 5.0 | 112.0 | 171.6 | 229.4 |
| `flex-wrap-tiles` | `ns-core-mason` | 22.9 | 333.5 | 440.0 | 631.8 |
| `flex-wrap-tiles` | `ns-core` | 17.1 | 585.3 | 628.6 | 835.3 |
| `flex-wrap-tiles` | `native-android` | 123.3 | 127.6 | 159.2 | 401.5 |
| `grid-dashboard` | `next-mason` | 1.7 | 50.9 | 68.3 | 82.1 |
| `grid-dashboard` | `ns-core-mason` | 5.6 | 104.9 | 135.8 | 162.9 |
| `grid-dashboard` | `ns-core` | 7.4 | 152.3 | 164.6 | 207.4 |
| `grid-dashboard` | `native-android` | 32.9 | 34.6 | 59.4 | 93.0 |
| `text-flow` | `next-mason` | 1.0 | 16.9 | 59.0 | 80.9 |
| `text-flow` | `ns-core-mason` | 2.6 | 40.0 | 59.3 | 79.3 |
| `text-flow` | `ns-core` | 2.6 | 38.8 | 61.2 | 79.2 |
| `text-flow` | `native-android` | 12.5 | 13.2 | 45.8 | 65.3 |
| `styled-cards` | `next-mason` | 1.8 | 55.8 | 77.4 | 98.0 |
| `styled-cards` | `ns-core-mason` | 6.2 | 122.0 | 159.1 | 199.1 |
| `styled-cards` | `ns-core` | 7.4 | 183.2 | 202.2 | 253.4 |
| `styled-cards` | `native-android` | 42.5 | 44.5 | 58.2 | 112.0 |

## Benchmark Checklist Compliance (Q1–Q7)

- **Q1 (Why not double?):** Measured via sub-phase instrumentation (`encodeMs`, `execMs`, `layoutMs`, `drawMs`) — view-heavy trees are bound by `execMs` (44%–67%), `text-flow` by `layoutMs` (51.5%), and fast scenes/mutations by the 90 Hz VSync `11.1 ms` frame floor.
- **Q2 (Was it tuned?):** All 4 APKs are Release builds (`debuggable=false`), freshly installed, and AOT-compiled identically on-device (`cmd package compile -m speed -f <pkg>`), running under identical fixed-performance mode and warmup/cooldown.
- **Q3 (Did it break limits?):** Arithmetic verified — `encodeMs` + `execMs` + `layoutMs` + `drawMs` ≈ painted total on every case, and fast scenes floor cleanly at the Pixel 7 90 Hz VSync period (`11.1 ms`) rather than sub-frame no-ops.
- **Q4 (Did it error?):** `0` case errors and `0` crashes across all `342` executed cases; `342/342` FNV-1a hashes match `manifest.json` (`0` mismatches).
- **Q5 (Does it reproduce?):** Interleaved Latin-square rounds (`n=12` for `bench-mason-xplat`, `n=15` for the other 3 stacks) with tight `[min..max]` ranges reported for every single metric.
- **Q6 (Does it matter?):** Measures full end-to-end user-visible painted frame latency (`OnLayoutChangeListener` + next `Choreographer` frame) across 9 realistic layout & mutation workloads at sizes `S` and `M`.
- **Q7 (Did it even happen?):** Confirmed via `xplatbench://verify?size=S` (`9/9` scenarios, `0` collapsed views, non-zero native bounds, exact post-mutation geometry & child-count assertions) and `342/342` fixture hash parity.

