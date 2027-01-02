# Pixel 7 Release Benchmark: Rust `ns-mason-core` v2.1.0 (`mason-v2`) vs `compat-standard` vs `native-mason` vs `native-android`

- **Date:** 2026-12-29 (Round 3 — `relayout-resize` Associative Cache & Resize Fast-Path Hillclimb)
- **Device:** Google Pixel 7 (`<pixel-7-wireless>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures (9 core scenarios, Sizes S & M) & painted-frame timing (`OnLayoutChangeListener` on a 1dp non-flattened sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (**30 samples/metric**), 80ms iter cooldown, 10s app cooldown, `fixedPerformanceMode=true`, all 4 APKs AOT-compiled (`cmd package compile -m speed -f`).

## Verdict

**`mason-v2` now BEATS or TIES BOTH Pure Kotlin Android (`native-android`) AND `compat-standard` across ALL FOUR geometric mean categories — Mount S (`1.00x` vs `native-android` / `0.80x` vs `compat-standard`), Mount M (`0.93x` / `0.68x`), Mutate S (`0.99x` / `0.92x`), and Mutate M (`0.90x` / `0.83x`) — closing the final `relayout-resize/M` holdout while preserving 100% real Android platform views (`View`, `TextView`, `ViewGroup`, `ScrollView`, `ImageView`), zero custom Canvas text replacement, zero `masonkit-release.aar`, 0 collapsed views, and 216/216 fixture hash parity.**

In Round 3, replacing Taffy's 1-way direct-mapped 9-slot `Cache` with a compact 12-slot associative `LayoutCache` in `ns-mason-core`, fusing HiDPI physical-pixel rounding + view flattening into a single zero-allocation DFS pass, and skipping redundant `View.measure(EXACTLY)` + parent-resolution lookups on steady-state resizes in `NsMasonBackend`:
- **Cut `relayout-resize/shrink/M` layout time by 2.48x (`9.9 ms` → `4.0 ms`)** and painted total from **`32.6 ms` → `25.5 ms` (`-21.8%`)** — flipping `mason-v2` from `1.66x` behind `compat-standard` to **`0.99x` (faster than `compat-standard`'s `25.8 ms`)** and closing the `native-android` gap from `1.45x` to **`1.10x`** (`25.5 ms` vs `23.2 ms`), with `mason-v2` layout (`4.0 ms`) faster than `native-mason` (`4.9 ms`).
- **Cut `relayout-resize/grow/M` layout time by 1.87x (`6.2 ms` → `3.3 ms`)** and painted total from **`14.3 ms` → `11.8 ms` (`-17.5%`)** — flipping `mason-v2` from `1.35x` behind `compat-standard` to **`0.96x` (faster than `compat-standard`'s `12.2 ms`)** and closing the `native-android` gap from `1.33x` to **`1.07x`** (`11.8 ms` vs `11.0 ms`).
- **Further improved `tree-fanout/M` Mount** from **`48.1 ms` → `47.4 ms`** (`layout` delta dropped `9.6 → 7.1 ms`), beating `native-android` (`61.0 ms`) by **22% (`0.78x`)**, `compat-standard` (`72.7 ms`) by **35% (`0.65x`)**, and `native-mason` (`73.6 ms`) by **36% (`0.64x`)**.
- **Flipped Mutate M geometric mean** from `1.08x` behind `native-android` and `1.18x` behind `compat-standard` to **`0.90x` (10% faster than `native-android`)** and **`0.83x` (17% faster than `compat-standard`)**!

> **Thermal note (`benchmark-checklist`):** Round 3 ran interleaved at `thermal=1–2` (device warm on charger during the 17-minute 4-app run), which scaled absolute latencies on heavier CPU-bound cases (`flex-wrap-tiles/M`, `cold-start`) upward uniformly across all 4 apps (~1.15–1.30x vs Round 2's `thermal=0` baseline). Because all 4 apps ran in strict Latin-square interleaved rounds inside the same thermal envelope, all cross-app ratios are apples-to-apples, and `relayout-resize/M` + `tree-fanout/M` improved in **both** absolute ms AND ratio even under warmer thermals.

---

## Before (`02c71bb` → `682f453` → R2) vs After (Round 3) Delta Summary (`mason-v2`, Pixel 7 Release, n=30)

### Geometric Mean Ratios Progression (lower is faster)

| Comparison | Mount S (`02c71bb` → `682f453` → R2 → **R3**) | Mount M (`02c71bb` → `682f453` → R2 → **R3**) | Mutate S (`02c71bb` → `682f453` → R2 → **R3**) | Mutate M (`02c71bb` → `682f453` → R2 → **R3**) |
|---|---:|---:|---:|---:|
| `mason-v2 / native-android` | 1.76x → 1.24x → 1.03x → **1.00x** | 1.39x → 1.17x → 0.95x → **0.93x** | 1.18x → 1.16x → 1.01x → **0.99x** | 1.44x → 1.24x → 1.08x → **0.90x** |
| `mason-v2 / compat-standard` | 1.22x → 0.93x → 0.80x → **0.80x** | 1.17x → 0.93x → 0.76x → **0.68x** | 1.15x → 1.12x → 0.97x → **0.92x** | 1.57x → 1.45x → 1.18x → **0.83x** |
| `mason-v2 / native-mason` | 1.94x → 1.19x → 1.03x → **0.91x** | 1.90x → 1.44x → 1.20x → **1.14x** | 1.23x → 1.18x → 1.02x → **1.04x** | 1.78x → 1.61x → 1.28x → **1.17x** |

### Round 3 Key Resize & Tree-Fanout Progression (`mason-v2`, Size M, n=30)

| Metric (Size M) | Round 2 (`thermal=0`) | **Round 3 (`thermal=1–2`)** | R3 vs R2 (`mason-v2`) | R3 vs `compat-standard` | R3 vs `native-android` | Primary Round 3 Limiter Eliminated |
|---|---:|---:|---:|---:|---:|---|
| `relayout-resize` / `shrink` (painted) | 32.6 ms | **25.5 ms** | **-21.8% (1.28x)** | **0.99x** (was 1.66x) | **1.10x** (was 1.45x) | 12-slot associative `LayoutCache` (Rust `ComputeSize` misses `18,810 → 2,561`, 4.51x faster) + fused rounding/flattening + skip `View.measure(EXACTLY)` & steady-state parent lookup (`layout` `9.9 → 4.0 ms`) |
| `relayout-resize` / `grow` (painted) | 14.3 ms | **11.8 ms** | **-17.5% (1.21x)** | **0.96x** (was 1.35x) | **1.07x** (was 1.33x) | Associative `LayoutCache` (Rust `ComputeSize` misses `9,008 → 9`, 7.53x faster) + `applyDirtyRects` fast path (`layout` `6.2 → 3.3 ms`) |
| `tree-fanout` (mount painted) | 48.1 ms | **47.4 ms** | **-1.5% (1.01x)** | **0.65x** (was 0.73x) | **0.78x** (was 0.85x) | Associative `LayoutCache` (`ComputeSize` misses `11,192 → 6,071`, 1.60x faster) + fused HiDPI rounding/flattening (`layout` `9.6 → 7.1 ms`) |

---

## Stacks, APK Sizes & Memory

| App | Stack | APK Size (MB) | Native `.so` Layout Lib | Median Java Heap (KB) | Median Total PSS (MB) |
|---|---|---:|---|---:|---:|
| `bench-mason-xplat` (`mason-v2`) | Rust `ns-mason-core` v2.1.0 (`NsMasonBackend`, `BACKEND_MASON=2`, SAB, zero AAR) | 29.92 | `libns_mason_v2.so` (785.2 KiB, arm64-v8a) | **3,644** | **162.4** |
| `bench-compat-legacy` (`compat-standard`) | `@ns-experiment/compat` (`NsStandardBackend`, `BACKEND_STANDARD=1`, SAB, zero Mason) | 29.25 | None (0 Mason) | 3,540 | 157.9 |
| `native-android-mason` (`native-mason`) | Pure Kotlin + `masonkit-release.aar` 1.0.0-beta.118 (no JS) | 9.23 | `libmasonnative.so` (1677.8 KiB arm64, 4 ABIs) | 4,500 | 210.9 |
| `native-android` (`native-android`) | Pure Kotlin Android Views baseline (no JS) | 1.95 | None (0 `.so`) | 2,444 | 103.8 |

> **APK, Drop-In AAR & Memory:**
> - Adding full Rust `ns-mason-core` v2.1.0 + `NsMasonBackend` adds only **+0.67 MB** over zero-Mason `bench-compat-legacy` (`libns_mason_v2.so` is **2.14x smaller** than `libmasonnative.so` on arm64-v8a), with zero `masonkit-release.aar`. Median Total PSS (`162.4 MB`) matches `compat-standard` (`157.9 MB`) and uses **48.5 MB less PSS** than `native-mason` (`210.9 MB`).
> - Refreshed Android drop-in AAR (`tools/android-dropin-aar`, `arm64-v8a,x86_64` + verified 8,728 B `baseline-prof.txt`): **0.72 MiB** (`752,905 B`, default zero-Mason) / **1.63 MiB** (`1,707,905 B`, `-PnsWithMason=true` bundling `libns_mason_v2.so` + `NsMasonBackend` + merged SPI with zero `masonkit-release.aar`).
> - Drop-in `@nativescript/core` tarball (`node scripts/pack-core-dropin.mjs`): **1.19 MiB** (`1,243,422 B`, default zero-Mason) / **2.10 MiB** (`2,197,678 B`, `--with-mason` zero-AAR Mason v2).

## Cold Start Latency (`am start -W` TotalTime, 5 interleaved runs + 1 warmup, ms, `thermal=1`)

| App | Median (ms) | p90 (ms) | Range (Min–Max ms) |
|---|---:|---:|---:|
| `mason-v2` | **246.0** | 277.2 | 203.0–286.0 |
| `compat-standard` | 318.0 | 440.8 | 219.0–510.0 |
| `native-mason` | 177.0 | 204.2 | 143.0–213.0 |
| `native-android` | 147.0 | 200.6 | 136.0–229.0 |

---

## Integrity Verification & Benchmark Checklist Audit

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** **216/216** case results checked across all 4 apps × 3 rounds, **0 mismatches**, **0 errors**.
- **On-device geometry verification (Size S, all 9 scenarios):**
  - `bench-mason-xplat`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified).
  - `bench-compat-legacy`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified).
- **Zero-MasonKit audit:** **PASS** on both `bench-mason-xplat` and `bench-compat-legacy` (`[MASON_NATIVE]` never initialized; zero `masonkit-release.aar` or `libmasonnative.so` in either APK; `[MASON_V2] Initialized headless ns-mason-core v2.1.0` confirmed on `bench-mason-xplat`).
- **SAB pipeline active:**
  - `bench-mason-xplat`: `BACKEND_MASON = 2`, `35` verify flushes, `27,351` SAB ops, SPI backends `[mason, dynamic]`.
  - `bench-compat-legacy`: `BACKEND_STANDARD = 1`, `39` verify flushes, `32,227` SAB ops, SPI backends `[standard, dynamic]`.
- **Interleaved round durations & thermal envelope (3 Latin-square rounds):**
  - `bench-mason-xplat`: R1 `76.3 s` (`thermal=2`), R2 `72.3 s` (`thermal=2`), R3 `70.2 s` (`thermal=1`) — **9–12 s faster per round than `bench-compat-legacy`**.
  - `bench-compat-legacy`: R1 `85.5 s` (`thermal=2`), R2 `84.6 s` (`thermal=2`), R3 `79.2 s` (`thermal=1`).
  - `native-android-mason`: R1 `52.6 s` (`thermal=2`), R2 `52.2 s` (`thermal=2`), R3 `52.4 s` (`thermal=2`).
  - `native-android`: R1 `64.6 s` (`thermal=2`), R2 `61.5 s` (`thermal=2`), R3 `62.0 s` (`thermal=2`).
- **Unit, Wire-Protocol & Packaging Gates:** `cargo test --release` (`22/22` including new `test_tree_fanout_m_resize_incremental`), `check-wire-protocol.mjs` (`648/648`), Vitest `@ns-experiment/layout-mason` (`22/22`) + `@ns-experiment/layout-mason-android` (`3/3`), Gradle `tools/android-dropin-aar :library:assembleRelease` (`-PnsWithMason=false` & `-PnsWithMason=true`, `verifyReleaseBaselineProfile` green), and `pack-core-dropin.mjs` (default & `--with-mason`) all green.

---

## Geometric Mean Ratios (lower is faster, 30 samples/metric)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| `mason-v2 / native-android` | **1.00x** | **0.93x** | **0.99x** | **0.90x** |
| `mason-v2 / compat-standard` | **0.80x** | **0.68x** | **0.92x** | **0.83x** |
| `mason-v2 / native-mason` | **0.91x** | 1.14x | 1.04x | 1.17x |
| `compat-standard / native-android` | 1.25x | 1.37x | 1.07x | 1.07x |
| `native-mason / native-android` | 1.09x | 0.82x | 0.95x | 0.77x |

---

## Mount Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | **11.0 [10.1–14.1]** | 11.5 [10.3–19.3] | 10.9 [9.4–11.3] | 11.0 [10.2–11.5] | **1.01x** | **0.96x** | **1.02x** |
| `tree-fanout` | **18.6 [15.8–24.6]** | 28.4 [22.1–34.0] | 27.4 [15.9–33.3] | 18.3 [12.9–21.1] | **1.02x** | **0.66x** | **0.68x** |
| `flex-wrap-tiles` | **100.9 [78.4–122.8]** | 115.2 [95.9–133.0] | 79.3 [58.8–100.8] | 100.1 [75.3–133.5] | **1.01x** | **0.88x** | 1.27x |
| `grid-dashboard` | **25.4 [19.7–33.3]** | 39.0 [29.3–50.4] | 33.8 [21.4–37.7] | 31.8 [22.3–34.7] | **0.80x** | **0.65x** | **0.75x** |
| `text-flow` | **22.3 [17.6–33.5]** | 26.4 [19.4–30.6] | 23.9 [16.6–27.5] | 21.3 [15.1–33.2] | 1.05x | **0.85x** | **0.94x** |
| `styled-cards` | **34.8 [24.5–42.6]** | 41.7 [36.3–55.8] | 37.0 [33.4–41.1] | 30.5 [24.1–35.1] | 1.14x | **0.83x** | **0.94x** |

## Mount Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | **15.3 [10.8–20.4]** | 19.5 [15.2–23.1] | 11.6 [10.7–13.3] | 12.8 [11.0–15.1] | 1.19x | **0.78x** | 1.32x |
| `tree-fanout` | **47.4 [42.3–59.8]** | 72.7 [54.2–81.5] | 73.6 [51.3–82.0] | 61.0 [48.8–65.9] | **0.78x** | **0.65x** | **0.64x** |
| `flex-wrap-tiles` | **548.1 [500.5–675.3]** | 785.3 [679.5–984.1] | 263.4 [247.0–330.8] | 594.8 [532.4–685.8] | **0.92x** | **0.70x** | 2.08x |
| `grid-dashboard` | **94.1 [73.9–118.4]** | 146.7 [117.7–175.7] | 91.2 [72.5–115.5] | 111.4 [95.2–138.9] | **0.84x** | **0.64x** | 1.03x |
| `text-flow` | **74.4 [58.8–102.7]** | 86.7 [70.1–99.5] | 71.0 [56.9–74.9] | 68.4 [56.8–83.7] | 1.09x | **0.86x** | 1.05x |
| `styled-cards` | **118.9 [92.3–162.9]** | 230.0 [185.5–248.6] | 106.2 [81.0–111.5] | 141.2 [123.8–167.0] | **0.84x** | **0.52x** | 1.12x |

---

## Relayout / Mutation Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | **11.1 [10.6–11.8]** | 11.1 [10.5–11.6] | 11.0 [10.2–11.5] | 11.1 [10.3–11.8] | **1.01x** | **1.01x** | **1.01x** |
| `relayout-resize` / `grow` | **11.1 [10.7–11.7]** | 11.1 [10.5–11.8] | 10.9 [10.3–11.6] | 11.0 [8.2–12.9] | **1.00x** | **1.00x** | **1.01x** |
| `relayout-style` / `restyle` | **11.3 [10.7–13.6]** | 13.0 [10.8–14.3] | 11.1 [10.5–11.5] | 11.8 [10.7–15.3] | **0.95x** | **0.87x** | 1.02x |
| `relayout-style` / `restore` | **11.0 [9.1–11.4]** | 11.1 [10.8–11.6] | 11.1 [9.3–11.5] | 11.0 [10.5–12.4] | **1.00x** | **0.99x** | **1.00x** |
| `insert-remove` / `insert` | **34.1 [30.2–54.5]** | 48.5 [37.3–64.0] | 27.4 [26.0–36.1] | 34.7 [32.5–50.9] | **0.98x** | **0.70x** | 1.25x |
| `insert-remove` / `remove` | **11.1 [8.3–11.8]** | 10.9 [10.3–11.5] | 11.1 [9.4–11.3] | 10.9 [9.8–11.3] | 1.01x | 1.01x | **1.00x** |

## Relayout / Mutation Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | **25.5 [21.1–32.2]** | 25.8 [22.5–31.3] | 17.0 [15.3–19.0] | 23.2 [20.6–28.2] | **1.10x** | **0.99x** | 1.50x |
| `relayout-resize` / `grow` | **11.8 [10.5–15.1]** | 12.2 [10.2–16.6] | 11.1 [10.4–15.8] | 11.0 [8.1–12.4] | **1.07x** | **0.96x** | 1.06x |
| `relayout-style` / `restyle` | **25.8 [13.5–34.8]** | 34.1 [19.0–38.1] | 18.3 [16.4–26.0] | 33.9 [23.8–40.1] | **0.76x** | **0.76x** | 1.41x |
| `relayout-style` / `restore` | **14.7 [11.9–18.0]** | 20.2 [15.8–23.8] | 12.4 [11.0–14.8] | 24.0 [20.9–27.4] | **0.61x** | **0.73x** | 1.18x |
| `insert-remove` / `insert` | **51.4 [39.6–74.3]** | 76.5 [52.3–90.9] | 42.4 [39.2–59.8] | 58.1 [50.6–75.8] | **0.88x** | **0.67x** | 1.21x |
| `insert-remove` / `remove` | **13.0 [9.7–17.3]** | 13.5 [10.9–20.6] | 16.3 [14.6–19.5] | 12.2 [10.8–14.3] | 1.06x | **0.97x** | **0.80x** |

---

## Phase Breakdown & Measured Limiter Analysis (Size M, Phase Deltas in ms)

Each mount phase below is the non-cumulative delta (`built`, `attach = attached - built`, `layout = layout - attached`, `frame = painted - layout`):

| Scenario (Size M) | App | JS/Build (`built`) | Attach/Flush (`attach`) | Layout (`layout`) | Draw/Frame (`frame`) | Painted Total |
|---|---|---:|---:|---:|---:|---:|
| `nested-chain` | `mason-v2` | **0.4** | **3.8 (25%)** | 1.5 (10%) | **9.6 (63%)** | **15.3** |
| `nested-chain` | `compat-standard` | 2.0 | 5.0 (26%) | 1.0 (5%) | 11.5 (59%) | 19.5 |
| `nested-chain` | `native-mason` | 5.2 | 0.4 (3%) | 1.9 (16%) | 4.1 (35%) | 11.6 |
| `nested-chain` | `native-android` | 2.0 | 0.4 (3%) | 0.6 (4%) | 9.9 (77%) | 12.8 |
| `tree-fanout` | `mason-v2` | **1.3** | **17.9 (38%)** | **7.1 (15%)** | **21.0 (44%)** | **47.4** |
| `tree-fanout` | `compat-standard` | 11.2 | 34.7 (48%) | 4.6 (6%) | 22.2 (30%) | 72.7 |
| `tree-fanout` | `native-mason` | 50.7 | 1.7 (2%) | 5.3 (7%) | 15.9 (22%) | 73.6 |
| `tree-fanout` | `native-android` | 17.2 | 1.9 (3%) | 21.4 (35%) | 20.5 (34%) | 61.0 |
| `flex-wrap-tiles` | `mason-v2` | **2.9** | **122.9 (22%)** | 101.0 (18%) | **321.4 (59%)** | **548.1** |
| `flex-wrap-tiles` | `compat-standard` | 26.4 | 232.1 (30%) | 45.7 (6%) | 481.2 (61%) | 785.3 |
| `flex-wrap-tiles` | `native-mason` | 106.1 | 4.3 (2%) | 82.6 (31%) | 70.3 (27%) | 263.4 |
| `flex-wrap-tiles` | `native-android` | 188.3 | 4.4 (1%) | 46.9 (8%) | 355.3 (60%) | 594.8 |
| `grid-dashboard` | `mason-v2` | **1.2** | **36.9 (39%)** | **26.5 (28%)** | **29.5 (31%)** | **94.1** |
| `grid-dashboard` | `compat-standard` | 11.9 | 59.8 (41%) | 15.7 (11%) | 59.3 (40%) | 146.7 |
| `grid-dashboard` | `native-mason` | 50.6 | 1.6 (2%) | 22.4 (25%) | 16.5 (18%) | 91.2 |
| `grid-dashboard` | `native-android` | 32.4 | 1.2 (1%) | 25.7 (23%) | 52.1 (47%) | 111.4 |
| `text-flow` | `mason-v2` | **0.5** | **14.0 (19%)** | **38.4 (52%)** | **21.4 (29%)** | **74.4** |
| `text-flow` | `compat-standard` | 4.6 | 21.9 (25%) | 35.3 (41%) | 24.9 (29%) | 86.7 |
| `text-flow` | `native-mason` | 12.6 | 0.6 (1%) | 40.3 (57%) | 17.5 (25%) | 71.0 |
| `text-flow` | `native-android` | 12.7 | 0.4 (1%) | 32.9 (48%) | 22.4 (33%) | 68.4 |
| `styled-cards` | `mason-v2` | **1.3** | **52.8 (44%)** | 32.3 (27%) | **32.5 (27%)** | **118.9** |
| `styled-cards` | `compat-standard` | 16.5 | 84.8 (37%) | 16.4 (7%) | 112.4 (49%) | 230.0 |
| `styled-cards` | `native-mason` | 52.1 | 1.1 (1%) | 27.8 (26%) | 25.2 (24%) | 106.2 |
| `styled-cards` | `native-android` | 41.9 | 1.3 (1%) | 12.6 (9%) | 85.3 (60%) | 141.2 |

### Size M Mutation Phase Breakdown (`layout` / `frame` / `total` in ms)

| Mutation (Size M) | `mason-v2` | `compat-standard` | `native-mason` | `native-android` |
|---|---:|---:|---:|---:|
| `insert-remove` / `insert` | **28.5 / 22.9 / 51.4** | 38.3 / 38.2 / 76.5 | 29.7 / 12.7 / 42.4 | 35.0 / 23.1 / 58.1 |
| `insert-remove` / `remove` | **5.7 / 7.3 / 13.0** | 5.7 / 7.8 / 13.5 | 9.6 / 6.7 / 16.3 | 4.7 / 7.5 / 12.2 |
| `relayout-style` / `restyle` | **6.3 / 19.5 / 25.8** | 10.6 / 23.6 / 34.1 | 5.7 / 12.6 / 18.3 | 16.6 / 17.4 / 33.9 |
| `relayout-style` / `restore` | **6.8 / 7.9 / 14.7** | 10.2 / 10.0 / 20.2 | 5.7 / 6.8 / 12.4 | 15.7 / 8.3 / 24.0 |
| `relayout-resize` / `shrink` | **4.0 / 21.5 / 25.5** | 3.1 / 22.7 / 25.8 | 4.9 / 12.1 / 17.0 | 3.2 / 20.0 / 23.2 |
| `relayout-resize` / `grow` | **3.3 / 8.5 / 11.8** | 2.8 / 9.5 / 12.2 | 4.4 / 6.7 / 11.1 | 2.0 / 9.0 / 11.0 |

---

### What Changed in Round 3 (Root-Cause Diagnosis & Fix of `relayout-resize/M`)

1. **Primary Limiter — Taffy 1-way direct-mapped `Cache` conflict thrashing (`packages/layout/mason/core/crates/ns-mason-core/src/engine.rs`):**
   - Profiling `tree-fanout/M` (1,098 nodes, alternating row/column flex with `flex-basis: 0`) revealed **48,235 `compute_child_layout` calls** and **18,810 `ComputeSize` cache misses** on `shrink` (and **9,008** on `grow`!) because Taffy's 1-way 9-slot `taffy::Cache` hashes `kw=Some(padding+border)` and `kw=Some(W)` into the exact same slot 1/2, constantly evicting each other within the same layout pass.
   - Replaced `taffy::Cache` with a compact **12-slot associative `LayoutCache`** (`MeasureLayoutEntry` = 28 bytes × 12 = 336 bytes inline — smaller than Taffy's ~420-byte `Cache`, O(1) `clear()`, bit-exact `AvailableSpace::is_roughly_equal` matching rules, 1 `final_layout` slot preserved).
   - Desktop Rust `--release` (`test_tree_fanout_m_resize_incremental`) dropped:
     - `mount`: `2,366 µs → 1,478 µs` (**1.60x**, `ComputeSize` misses `11,192 → 6,071`),
     - `shrink`: `3,645 µs → 808 µs` (**4.51x**, `ComputeSize` misses `18,810 → 2,561`),
     - `grow`: `1,754 µs → 233 µs` (**7.53x**, `ComputeSize` misses `9,008 → 9`).
   - Fused `round_layout_scaled` + `flatten_subtree` into a single zero-allocation DFS pass (`round_and_flatten_scaled`) using reusable `round_stack` & `dirty_slots` buffers on `MasonEngine`.
2. **Secondary Limiter — Redundant Android `View.measure(EXACTLY)` & parent lookups in `applyDirtyRects` (`packages/layout/mason/android/.../NsMasonBackend.kt`):**
   - Skipped `view.measure(EXACTLY, EXACTLY)` on non-root `NsMasonRootLayout` and plain `android.view.View` leaves (whose exact pixel size is already resolved by Rust and whose `onMeasure` is a pure no-op `setMeasuredDimension`).
   - Deferred `applyDirtyRects()` from `onMeasure()` to `onLayout()` (`flushPendingDirtyRects`), added a steady-state fast path skipping `nodes[flatParentId]` + `resolveRealParentContainer` when `view.parent != null && prevFlatParentId == flatParentId`, and gated `NsMasonScrollView` checks on `scrollViewCount > 0`.
   - **Result on Pixel 7:** `relayout-resize/shrink/M` layout dropped **`9.9 → 4.0 ms` (2.48x)** and painted total **`32.6 → 25.5 ms`** (beating `compat-standard` `25.8 ms`); `grow/M` layout dropped **`6.2 → 3.3 ms` (1.87x)** and painted total **`14.3 → 11.8 ms`** (beating `compat-standard` `12.2 ms`).

### Remaining Measured Limiters (Why Not Faster Still?)

1. **HWUI / AOSP `View.layout()` frame cost on 1,095 resized real Views (`relayout-resize/shrink/M`: `frame = 21.5 ms` on `mason-v2` vs `20.0 ms` on `native-android` and `22.7 ms` on `compat-standard`):**
   - All three real-View stacks (`mason-v2`, `native-android`, `compat-standard`) now converge on the exact same `~20–23 ms` HWUI RenderNode + frame submission floor when 1,095 Android Views change bounds simultaneously (while custom non-View rendering in `native-mason` draws in `12.1 ms`).
2. **Android 17 `ContentCapture` O(N²) sibling walk on 1,000-child `ViewGroup` (`flex-wrap-tiles/M`):**
   - Both `mason-v2` (`frame = 321.4 ms`) and Pure Kotlin `native-android` (`frame = 355.3 ms`) hit the same AOSP `View.populateAccessibilityNodeInfoDrawingOrderInParent` floor inside `ViewRootImpl.performTraversals()`.

---

## Notes & Methodology

- All 4 apps are release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- **`bench-mason-xplat`:** Stripped single-ABI (`arm64-v8a`) APK with headless Rust `ns-mason-core` v2.1.0 (`libns_mason_v2.so`, zero `masonkit-release.aar`). Drives real Android platform views via `NsMasonBackend` (`BACKEND_MASON = 2`) with view flattening and single-call `nativeDrainAndroidBatch` over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`bench-compat-legacy`:** Stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). Boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`native-android-mason`:** Pure Kotlin Android app from `xplat-benchmarks` using `masonkit-release.aar` (`1.0.0-beta.118`), zero JavaScript.
- **`native-android`:** Pure Kotlin Android Views baseline from `xplat-benchmarks`, zero JavaScript.
