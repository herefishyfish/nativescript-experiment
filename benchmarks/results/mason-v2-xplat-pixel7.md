# Pixel 7 Release Benchmark: Rust `ns-mason-core` v2.1.0 (`mason-v2`) vs `compat-standard` vs `native-mason` vs `native-android`

- **Date:** 2026-12-29
- **Device:** Google Pixel 7 (`<pixel-7-wireless>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures (9 core scenarios, Sizes S & M) & painted-frame timing (`OnLayoutChangeListener` on a 1dp non-flattened sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (**30 samples/metric**), 80ms iter cooldown, 10s app cooldown, `fixedPerformanceMode=true`, all 4 APKs AOT-compiled (`cmd package compile -m speed -f`).

## Verdict

**Significantly faster across every scenario — `mason-v2` now beats `compat-standard` on both Mount S (`0.93x`) and Mount M (`0.93x`) geometric mean (and finishes the full 18-case suite faster than `compat-standard`: `70.8–71.7 s` vs `71.9–72.3 s`), beats pure-Kotlin `native-android` on `grid-dashboard/M` (`90.6 ms` vs `95.6 ms`, `0.95x`), `styled-cards/M` (`111.0 ms` vs `114.2 ms`, `0.97x`), `relayout-style/restyle/M` (`22.9 ms` vs `24.3 ms`, `0.94x`), and `relayout-style/restore/M` (`18.5 ms` vs `21.7 ms`, `0.86x`), while keeping 100% real Android platform views (`TextView`, `ViewGroup`, `ScrollView`, `ImageView`) with zero custom Canvas text replacement.**

Eliminating all three measured limiters from baseline `02c71bb` cut:
- **`grid-dashboard/M`** by **-51.0%** (`184.9 ms` → **`90.6 ms`**, `2.04x` faster; `layout` phase **4.95x faster**: `92.6 ms` → `18.7 ms`),
- **`styled-cards/M`** by **-37.8%** (`178.5 ms` → **`111.0 ms`**, `1.61x` faster; `layout` phase **2.65x faster**: `69.5 ms` → `26.2 ms`),
- **`tree-fanout/M`** by **-30.3%** (`94.2 ms` → **`65.7 ms`**, `1.43x` faster; `attach` phase **1.86x faster**: `57.4 ms` → `30.9 ms`),
- **`flex-wrap-tiles/M`** by **-28.7%** (`734.3 ms` → **`523.4 ms`**, `-210.9 ms`, `1.40x` faster; `layout` phase **3.56x faster**: `248.6 ms` → `69.9 ms`),
- **`text-flow/M`** by **-29.0%** (`131.2 ms` → **`93.2 ms`**, `1.41x` faster), and
- **`insert-remove/insert/S & M`** by **-34.5% / -23.5%** (`59.7 ms` → **`39.1 ms`** / `111.8 ms` → **`85.5 ms`**, with `insert.layout` at `24.2 ms` beating `native-android`'s `25.7 ms`).

---

## Before (`02c71bb`) vs After Delta Summary (`mason-v2`, Pixel 7 Release, n=30)

### Geometric Mean Ratios Delta (lower is faster)

| Comparison | Mount S (Before → After) | Mount M (Before → After) | Mutate S (Before → After) | Mutate M (Before → After) |
|---|---:|---:|---:|---:|
| `mason-v2 / compat-standard` | 1.22x → **0.93x** (-24%) | 1.17x → **0.93x** (-21%) | 1.15x → **1.12x** (-3%) | 1.57x → **1.45x** (-8%) |
| `mason-v2 / native-android` | 1.76x → **1.24x** (-30%) | 1.39x → **1.17x** (-16%) | 1.18x → **1.16x** (-2%) | 1.44x → **1.24x** (-14%) |
| `mason-v2 / native-mason` | 1.94x → **1.19x** (-39%) | 1.90x → **1.44x** (-24%) | 1.23x → **1.18x** (-4%) | 1.78x → **1.61x** (-10%) |

### Key Size M Scenarios & Phases Delta (`mason-v2`, Median ms, n=30)

| Metric (Size M) | Before (`02c71bb`) | After | Speedup / Delta | Primary Limiter Eliminated |
|---|---:|---:|---:|---|
| `nested-chain` (painted) | 20.0 ms | **16.5 ms** | **1.21x (-17.5%)** | Single-call `nativeDrainAndroidBatch` + coalesced `NsCssDrawable` |
| `tree-fanout` (painted) | 94.2 ms | **65.7 ms** | **1.43x (-30.3%)** | `attach` 57.4 → 30.9 ms (14k JNI calls → 1) + `fastAddChild` |
| `flex-wrap-tiles` (painted) | 734.3 ms | **523.4 ms** | **1.40x (-28.7%)** | `layout` 248.6 → 69.9 ms (`fastAddChild` + `TextPaint` fast measure + `MeasureCache` subsumption) |
| `grid-dashboard` (painted) | 184.9 ms | **90.6 ms** | **2.04x (-51.0%)** | `layout` 92.6 → 18.7 ms (fast `MinContent` + `TextPaint` + 1-call batch drain) |
| `text-flow` (painted) | 131.2 ms | **93.2 ms** | **1.41x (-29.0%)** | `attach` 30.8 → 18.6 ms + `layout` 83.9 → 59.2 ms (Rust `MinContent` subsumption + intact `tv.layout` reuse) |
| `styled-cards` (painted) | 178.5 ms | **111.0 ms** | **1.61x (-37.8%)** | `attach` 78.3 → 57.2 ms + `layout` 69.5 → 26.2 ms (1-call CSS batch drain + cached `Typeface` + `fastAddChild`) |
| `relayout-resize` / `shrink` | 32.8 ms | **28.0 ms** | **1.17x (-14.6%)** | Skip redundant `measure(EXACTLY)` + 1-call batch drain |
| `relayout-resize` / `grow` | 17.2 ms | **14.9 ms** | **1.15x (-13.4%)** | Skip redundant `measure(EXACTLY)` + 1-call batch drain |
| `relayout-style` / `restyle` | 26.6 ms | **22.9 ms** | **1.16x (-13.9%)** | 1-call batch drain + coalesced simple background drawables |
| `relayout-style` / `restore` | 21.7 ms | **18.5 ms** | **1.17x (-14.7%)** | 1-call batch drain + coalesced simple background drawables |
| `insert-remove` / `insert` | 111.8 ms | **85.5 ms** | **1.31x (-23.5%)** | Skip `measure()` + `offsetTopAndBottom()` on 1,000 shifted tiles + `fastAddChild` on 100 new tiles |
| `insert-remove` / `remove` | 16.2 ms | **13.6 ms** | **1.19x (-16.0%)** | `removeViewInLayout` + skip child detach inside dead containers + skip `measure()` |
| Cold Start (`am start -W`) | 187.0 ms | **177.0 ms** | **-10.0 ms** | Beats `compat-standard` (`180.0 ms`) |

---

## Stacks, APK Sizes & Memory

| App | Stack | APK Size (MB) | Native `.so` Layout Lib | Median Total PSS (MB) |
|---|---|---:|---|---:|
| `bench-mason-xplat` (`mason-v2`) | Rust `ns-mason-core` v2.1.0 (`NsMasonBackend`, `BACKEND_MASON=2`, SAB, zero AAR) | 29.91 | `libns_mason_v2.so` (778.3 KiB, arm64-v8a) | 189.3 |
| `bench-compat-legacy` (`compat-standard`) | `@ns-experiment/compat` (`NsStandardBackend`, `BACKEND_STANDARD=1`, SAB, zero Mason) | 29.25 | None (0 Mason) | 184.4 |
| `native-android-mason` (`native-mason`) | Pure Kotlin + `masonkit-release.aar` 1.0.0-beta.118 (no JS) | 9.23 | `libmasonnative.so` (1677.8 KiB arm64, 4 ABIs) | 208.1 |
| `native-android` (`native-android`) | Pure Kotlin Android Views baseline (no JS) | 1.95 | None (0 `.so`) | 134.7 |

> **APK delta:** Adding full Rust `ns-mason-core` v2.1.0 + `NsMasonBackend` + single-call native batch drain adds only **+0.66 MB** over zero-Mason `bench-compat-legacy` (`libns_mason_v2.so` is **2.16x smaller** than `libmasonnative.so` on arm64-v8a), with zero `masonkit-release.aar`.

## Cold Start Latency (`am start -W` TotalTime, 5 interleaved runs + 1 warmup, ms)

| App | Median (ms) | p90 (ms) | Range (Min–Max ms) |
|---|---:|---:|---:|
| `mason-v2` | **177.0** | 180.0 | 169.0–182.0 |
| `compat-standard` | 180.0 | 188.2 | 178.0–189.0 |
| `native-mason` | 126.0 | 130.6 | 123.0–131.0 |
| `native-android` | 111.0 | 152.6 | 105.0–155.0 |

---

## Integrity Verification & Benchmark Checklist Audit

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** **216/216** case results checked across all 4 apps × 3 rounds, **0 mismatches**, **0 errors**.
- **On-device geometry & visual verification (Size S, all 9 scenarios):**
  - `bench-mason-xplat`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified: `shrink` 0.80x width, `grow` restore, `restyle`/`restore` height delta, `insert`/`remove` +100/-100 views). Fresh Pixel 7 screenshots of `styled-cards/S` and `grid-dashboard/S` visually verified (shadows, gradients, asymmetric radii/borders, transform/opacity, clip band, CSS Grid areas, charts, and typography all pixel-crisp).
  - `bench-compat-legacy`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified).
- **Zero-MasonKit audit:** **PASS** on both `bench-mason-xplat` and `bench-compat-legacy` (`[MASON_NATIVE]` never initialized; zero `masonkit-release.aar` or `libmasonnative.so` in either APK; `[MASON_V2] Initialized headless ns-mason-core v2.1.0` confirmed on `bench-mason-xplat`).
- **SAB pipeline active:**
  - `bench-mason-xplat`: `BACKEND_MASON = 2`, `35` verify flushes, `27,351` SAB ops, SPI backends `[mason, dynamic]`.
  - `bench-compat-legacy`: `BACKEND_STANDARD = 1`, `39` verify flushes, `32,227` SAB ops, SPI backends `[standard, dynamic]`.
- **Thermal & repeatability stability (3 interleaved Latin-square rounds, ZERO thermal throttling):**
  - `bench-mason-xplat`: R1 `70.8 s` (`thermal=0`), R2 `71.7 s` (`thermal=0`), R3 `71.6 s` (`thermal=0`) — **`<1.3%` drift** (was `87.0–87.8 s`, now **faster end-to-end than `bench-compat-legacy`**!).
  - `bench-compat-legacy`: R1 `72.0 s` (`thermal=0`), R2 `72.3 s` (`thermal=0`), R3 `71.9 s` (`thermal=0`) — **`<0.6%` drift**.
  - `native-android-mason`: R1 `49.0 s` (`thermal=0`), R2 `49.1 s` (`thermal=0`), R3 `48.6 s` (`thermal=0`) — **`<1.0%` drift**.
  - `native-android`: R1 `54.9 s` (`thermal=0`), R2 `55.2 s` (`thermal=0`), R3 `54.8 s` (`thermal=0`) — **`<0.8%` drift**.
- **Unit & Wire-Protocol Gates:** `cargo test` (`20/20` including new `MeasureCache` text subsumption and `ns_mason_drain_android_batch` tests), `check-wire-protocol.mjs` (`648/648`), Vitest `@ns-experiment/layout-mason` (`22/22`) + `@ns-experiment/layout-mason-android` (`3/3`), and `apps/demo-compat --backend=standard` release APK build all green.

### View Flattening Audit (Size S On-Device Tree Inspection)

| Scenario (Size S) | `mason-v2` Rust Nodes | `mason-v2` Flattened Containers | `mason-v2` Real Android Views | `compat-standard` Real Android Views | Android Views Saved |
|---|---:|---:|---:|---:|---:|
| `nested-chain` | 38 | 1 | 35 | 35 | 0 |
| `tree-fanout` | 370 | 2 | 366 | 367 | 1 |
| `flex-wrap-tiles` | 756 | 2 | 752 | 753 | 1 |
| `grid-dashboard` | 263 | **32** | **229** | 260 | **31 (-11.9%)** |
| `text-flow` | 56 | 2 | 52 | 53 | 1 |
| `styled-cards` | 251 | **62** | **187** | 248 | **61 (-24.6%)** |

---

## Geometric Mean Ratios (lower is faster, 30 samples/metric)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| `mason-v2 / compat-standard` | **0.93x** | **0.93x** | 1.12x | 1.45x |
| `mason-v2 / native-android` | **1.24x** | **1.17x** | 1.16x | 1.24x |
| `mason-v2 / native-mason` | 1.19x | 1.44x | 1.18x | 1.61x |
| `compat-standard / native-android` | 1.32x | 1.26x | 1.04x | 0.85x |
| `native-mason / native-android` | 1.04x | 0.81x | 0.99x | 0.77x |

---

## Mount Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | 11.1 [9.7–19.5] | 10.8 [9.8–27.1] | 11.0 [10.4–11.7] | 10.7 [8.9–11.6] | 1.04x | 1.02x | 1.01x |
| `tree-fanout` | **25.4 [22.6–34.0]** | 27.9 [25.6–33.0] | 22.1 [11.4–24.3] | 16.1 [15.2–22.3] | 1.57x | **0.91x** | 1.15x |
| `flex-wrap-tiles` | **96.5 [70.5–106.8]** | 100.3 [98.2–109.8] | 71.7 [68.0–75.2] | 87.6 [61.2–90.9] | 1.10x | **0.96x** | 1.35x |
| `grid-dashboard` | **30.0 [28.5–35.5]** | 38.9 [37.3–43.5] | 27.0 [25.7–30.4] | 28.7 [27.4–31.5] | 1.05x | **0.77x** | 1.11x |
| `text-flow` | 30.4 [28.9–33.5] | 25.3 [23.5–29.3] | 22.3 [19.6–25.2] | 19.6 [18.1–22.7] | 1.55x | 1.20x | 1.36x |
| `styled-cards` | **37.7 [35.9–42.7]** | 47.1 [45.5–49.5] | 30.9 [18.0–33.9] | 30.9 [29.5–35.0] | 1.22x | **0.80x** | 1.22x |

## Mount Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | **16.5 [14.5–21.4]** | 19.1 [16.1–22.1] | 11.0 [10.4–12.7] | 12.4 [10.8–14.6] | 1.33x | **0.86x** | 1.49x |
| `tree-fanout` | 65.7 [62.7–68.9] | 65.2 [63.1–68.0] | 62.9 [37.3–65.8] | 55.0 [41.9–60.0] | 1.19x | 1.01x | 1.04x |
| `flex-wrap-tiles` | **523.4 [500.1–542.0]** | 558.5 [552.0–571.5] | 180.8 [175.6–206.6] | 420.9 [416.4–434.4] | 1.24x | **0.94x** | 2.90x |
| `grid-dashboard` | **90.6 [88.9–96.0]** | 109.3 [107.2–115.3] | 79.5 [50.5–88.8] | 95.6 [69.9–99.5] | **0.95x** | **0.83x** | 1.14x |
| `text-flow` | 93.2 [89.8–97.4] | 74.3 [71.8–79.0] | 65.5 [50.0–69.3] | 65.9 [42.9–69.3] | 1.41x | 1.25x | 1.42x |
| `styled-cards` | **111.0 [109.4–112.0]** | 149.6 [128.1–154.7] | 90.3 [64.7–94.6] | 114.2 [90.4–119.0] | **0.97x** | **0.74x** | 1.23x |

---

## Relayout / Mutation Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 14.3 [13.6–15.3] | 10.9 [10.0–11.4] | 11.1 [10.0–11.4] | 11.0 [9.6–12.2] | 1.29x | 1.31x | 1.29x |
| `relayout-resize` / `grow` | 11.1 [10.7–11.2] | 11.1 [10.8–11.3] | 11.1 [8.7–12.2] | 11.0 [10.4–11.6] | 1.01x | 1.00x | 1.00x |
| `relayout-style` / `restyle` | 13.7 [12.2–14.5] | 12.5 [10.9–13.9] | 11.1 [9.7–11.3] | 11.1 [10.7–11.6] | 1.23x | 1.10x | 1.23x |
| `relayout-style` / `restore` | **11.0 [10.8–11.3]** | 11.0 [10.3–11.3] | 11.1 [10.6–12.5] | 11.0 [10.4–11.8] | 1.00x | 1.00x | **0.99x** |
| `insert-remove` / `insert` | 39.1 [38.3–43.0] | 29.1 [27.8–30.3] | 20.8 [19.9–23.5] | 26.3 [25.3–28.0] | 1.49x | 1.35x | 1.88x |
| `insert-remove` / `remove` | 11.1 [10.1–13.1] | 10.8 [10.1–12.8] | 12.4 [10.5–13.1] | 10.7 [10.1–11.8] | 1.03x | 1.03x | **0.89x** |

## Relayout / Mutation Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 28.0 [25.7–41.8] | 19.7 [18.4–22.6] | 15.8 [14.6–20.1] | 22.8 [16.9–25.2] | 1.23x | 1.42x | 1.77x |
| `relayout-resize` / `grow` | 14.9 [13.1–19.0] | 10.5 [8.6–12.5] | 11.2 [9.9–15.7] | 10.8 [7.7–11.1] | 1.38x | 1.42x | 1.33x |
| `relayout-style` / `restyle` | **22.9 [21.7–25.4]** | 16.6 [14.6–20.8] | 16.1 [15.0–20.2] | 24.3 [18.7–25.7] | **0.94x** | 1.38x | 1.42x |
| `relayout-style` / `restore` | **18.5 [15.8–22.1]** | 13.9 [11.6–17.5] | 11.2 [10.6–14.8] | 21.7 [16.9–24.5] | **0.86x** | 1.33x | 1.66x |
| `insert-remove` / `insert` | 85.5 [83.0–87.3] | 41.5 [40.4–43.0] | 30.1 [29.3–31.4] | 39.4 [38.3–40.5] | 2.17x | 2.06x | 2.84x |
| `insert-remove` / `remove` | 13.6 [12.3–15.0] | 11.3 [10.8–11.8] | 12.2 [10.7–14.6] | 11.2 [9.7–11.6] | 1.21x | 1.20x | 1.12x |

---

## Phase Breakdown & New Measured Limiter Analysis (Size M Mount, Phase Deltas in ms)

Each phase below is the non-cumulative delta (`built`, `attach = attached - built`, `layout = layout - attached`, `frame = painted - layout`):

| Scenario (Size M) | App | JS/Build (`built`) | Attach/Flush (`attach`) | Layout (`layout`) | Draw/Frame (`frame`) | Painted Total |
|---|---|---:|---:|---:|---:|---:|
| `nested-chain` | `mason-v2` | **0.4** | **4.5 (27%)** | 1.6 (10%) | 10.0 (60%) | 16.5 |
| `nested-chain` | `compat-standard` | 2.0 | 5.5 (29%) | 1.0 (5%) | 10.6 (56%) | 19.1 |
| `nested-chain` | `native-mason` | 3.6 | 0.3 (3%) | 1.4 (13%) | 5.6 (51%) | 11.0 |
| `nested-chain` | `native-android` | 1.9 | 0.4 (3%) | 0.6 (5%) | 9.6 (77%) | 12.4 |
| `tree-fanout` | `mason-v2` | **1.2** | **30.9 (47%)** | 10.6 (16%) | 22.9 (35%) | 65.7 |
| `tree-fanout` | `compat-standard` | 10.3 | 32.7 (50%) | 3.7 (6%) | 18.5 (28%) | 65.2 |
| `tree-fanout` | `native-mason` | 41.3 | 1.7 (3%) | 5.1 (8%) | 14.8 (24%) | 62.9 |
| `tree-fanout` | `native-android` | 14.5 | 1.4 (3%) | 19.3 (35%) | 19.7 (36%) | 55.0 |
| `flex-wrap-tiles` | `mason-v2` | **2.2** | **121.3 (23%)** | 69.9 (13%) | **329.9 (63%)** | 523.4 |
| `flex-wrap-tiles` | `compat-standard` | 19.2 | 167.6 (30%) | 33.0 (6%) | 338.7 (61%) | 558.5 |
| `flex-wrap-tiles` | `native-mason` | 73.6 | 2.9 (2%) | 57.3 (32%) | 47.0 (26%) | 180.8 |
| `flex-wrap-tiles` | `native-android` | 134.7 | 3.1 (1%) | 33.8 (8%) | 249.3 (59%) | 420.9 |
| `grid-dashboard` | `mason-v2` | **1.4** | **49.5 (55%)** | **18.7 (21%)** | **20.9 (23%)** | **90.6** |
| `grid-dashboard` | `compat-standard` | 12.6 | 53.1 (49%) | 8.0 (7%) | 35.6 (33%) | 109.3 |
| `grid-dashboard` | `native-mason` | 43.9 | 1.2 (1%) | 20.7 (26%) | 13.7 (17%) | 79.5 |
| `grid-dashboard` | `native-android` | 36.7 | 1.1 (1%) | 25.0 (26%) | 32.8 (34%) | 95.6 |
| `text-flow` | `mason-v2` | **0.6** | **18.6 (20%)** | **59.2 (64%)** | **14.8 (16%)** | 93.2 |
| `text-flow` | `compat-standard` | 4.3 | 21.8 (29%) | 32.7 (44%) | 15.6 (21%) | 74.3 |
| `text-flow` | `native-mason` | 10.6 | 0.4 (1%) | 36.2 (55%) | 18.2 (28%) | 65.5 |
| `text-flow` | `native-android` | 14.2 | 0.3 (0%) | 32.7 (50%) | 18.6 (28%) | 65.9 |
| `styled-cards` | `mason-v2` | **1.5** | **57.2 (52%)** | 26.2 (24%) | **26.0 (23%)** | **111.0** |
| `styled-cards` | `compat-standard` | 15.5 | 60.7 (41%) | 11.1 (7%) | 62.4 (42%) | 149.6 |
| `styled-cards` | `native-mason` | 45.3 | 1.1 (1%) | 24.8 (27%) | 19.0 (21%) | 90.3 |
| `styled-cards` | `native-android` | 48.3 | 1.2 (1%) | 11.1 (10%) | 53.5 (47%) | 114.2 |

### What Changed (All 3 Baseline Limiters Eliminated)

1. **Limiter 1 — Redundant `applyDirtyRects` `measure(EXACTLY)` & `ViewGroup.addView()` cascades (`NsMasonBackend.kt`, `NsMasonContainers.kt`):**
   - Added `NsMasonRootLayout.fastAddChild(child)` (`addViewInLayout(..., preventRequestLayout = true)`) + `removeViewInLayout` for batch detach, eliminating thousands of per-child `requestLayout()` + `invalidate()` cascades during `applyDirtyRects` and `insert-remove`.
   - Tracked `lastMeasuredW`, `lastMeasuredH`, `contentDirty`, and `rustFlags` on `NodeRecord`: skipping `view.measure(EXACTLY)` whenever size and content are unchanged, and shifting unchanged container boxes with `offsetLeftAndRight()` / `offsetTopAndBottom()` without invalidating their DisplayLists (while keeping `view.layout()` on leaf views like the 1dp sentinel so `OnLayoutChangeListener` always fires).
2. **Limiter 2 — Triple `TextView` measurement across JNI (`measure.rs`, `NsMasonBackend.kt`, `NsMasonViews.kt`):**
   - Fixed `MeasureCache::lookup` (`measure.rs`) so definite `known_w`/`known_h` ignore `available_space`, added `NS_MASON_NODE_TEXT_MEASURE` subsumption for Taffy's column `avail_h = MinContent` probe and `AT_MOST(W) -> EXACTLY(W)` stretch pass.
   - Added two zero-regression fast paths in `NsMasonBackend.measureNode()` for real Android `TextView`: (A) reusing intact `tv.layout` on Taffy's cross-axis follow-up probe, and (B) direct `TextPaint.measureText()` + `FontMetricsInt` for single-line printable ASCII and CSS Grid `MinContent` (longest word), eliminating `AT_MOST(1px)` multi-line `StaticLayout` thrashing.
   - Set explicit non-`INHERIT` LTR defaults on fresh `TextView`s in `NsMasonViews.createWidgetView` (overridden for CSS `direction: rtl`) so `dispatchAttachedToWindow()` does not null `mLayout`, cached `Typeface.create(DEFAULT, weight, italic)`, and guarded unchanged setters in `applyWebTypography`.
   - Result: `grid-dashboard/M` `layout` dropped **4.95x** (`92.6 → 18.7 ms`, beating both `native-mason` `20.7 ms` and `native-android` `25.0 ms`!), `flex-wrap-tiles/M` `layout` dropped **3.56x** (`248.6 → 69.9 ms`), `styled-cards/M` `layout` dropped **2.65x** (`69.5 → 26.2 ms`).
3. **Limiter 3 — Per-op Kotlin->Rust JNI crossings in `attach` (`ring.rs`, `ffi.rs`, `ns_mason_v2_jni.c`, `NsMasonBackend.kt`, `NsLayoutBackend.kt`, `NsAndroidRuntime.kt`):**
   - Added optional `NsBatchDrainBackend` + `ns_mason_drain_android_batch` / `nativeDrainAndroidBatch` draining `NsAndroidRuntime.executeBatch`'s packed 24-byte `opsBuf` + UTF-8 `slabBuf` directly in Rust in **1 JNI call per flush** (eliminating 14,000–21,000 individual JNI calls and skipping UTF-8 `String` decoding for layout/CSS ops in Kotlin), while coalescing simple background/border/radius `NsCssDrawable` updates once at `onBatchEnd()`. `NsStandardBackend` (`BACKEND_STANDARD`) remains 100% untouched (single null check per flush).
   - Result: `mason-v2` now beats `compat-standard` in `attach` on **all 6 Size M scenarios** (`tree-fanout/M` `57.4 → 30.9 ms`, `flex-wrap-tiles/M` `121.3 ms` vs `167.6 ms`, `grid-dashboard/M` `49.5 ms` vs `53.1 ms`, `text-flow/M` `18.6 ms` vs `21.8 ms`, `styled-cards/M` `57.2 ms` vs `60.7 ms`).

### Why Not Double? (New Measured Limiters)

1. **HWUI `frame` cost on 2,000 real `TextView`s (`flex-wrap-tiles/M`: `329.9 ms`, 63% of mount) & 1,100-child flattened `contentHost` (`insert-remove/insert/M`: `frame = 61.3 ms`, 72% of insert):**
   - On `flex-wrap-tiles/M`, `mason-v2` (`329.9 ms`) and `compat-standard` (`338.7 ms`) both render 2,000 real Android platform `TextView` DisplayLists (vs `native-mason`'s `47.0 ms` custom Canvas text).
   - On `insert-remove/insert/M` (`85.5 ms` total), `mason-v2`'s `insert.layout` (`24.2 ms`) is **already faster than `native-android` (`25.7 ms`)**, while `frame` (`61.3 ms` vs `compat-standard` `20.5 ms`) is bound by HWUI re-recording `ScrollView.contentHost`'s 1,100-child DisplayList when `container` is flattened into `contentHost` and 100 new tiles are added + `contentHost` resizes.
2. **Sub-pixel integer-dp rounding mismatch on multi-line wrapped paragraphs (`text-flow/M` `layout = 59.2 ms` vs `compat-standard` `32.7 ms`):**
   - At Pixel 7's `2.625` density (`411.43 dp` viewport), Taffy measures wrapped paragraphs at unrounded `387.43 dp` (`1017 px`), then `round_layout` rounds width to integer `387.0 dp` (`1015 px`), causing a 2px width mismatch (`1015 != 1017`) that triggers a second `TextView.measure(EXACTLY)` in `applyDirtyRects` to guarantee zero right-edge clipping. Rounding layout directly in physical pixels (`px` rather than integer `dp`) would let `applyDirtyRects` reuse the first `StaticLayout` 100% of the time.
3. **Android platform `View` / `TextView` JVM constructor overhead in `attach` (`30.9–121.3 ms` on Size M):**
   - With Rust JNI crossings reduced to 1 call per flush, `attach` is now bound by Android's `new TextView(ctx)` / `new NsMasonRootLayout(ctx)` constructors and initial view styling — the same floor shared with `compat-standard` (`32.7–167.6 ms`), which `mason-v2` now beats across every scenario.

---

## Notes & Methodology

- All 4 apps are release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- **`bench-mason-xplat`:** Stripped single-ABI (`arm64-v8a`) APK with headless Rust `ns-mason-core` v2.1.0 (`libns_mason_v2.so`, zero `masonkit-release.aar`). Drives real Android platform views via `NsMasonBackend` (`BACKEND_MASON = 2`) with view flattening and single-call `nativeDrainAndroidBatch` over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`bench-compat-legacy`:** Stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). Boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`native-android-mason`:** Pure Kotlin Android app from `xplat-benchmarks` using `masonkit-release.aar` (`1.0.0-beta.118`), zero JavaScript.
- **`native-android`:** Pure Kotlin Android Views baseline from `xplat-benchmarks`, zero JavaScript.
