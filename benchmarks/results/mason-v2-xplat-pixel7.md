# Pixel 7 Release Benchmark: Rust `ns-mason-core` v2.1.0 (`mason-v2`) vs `compat-standard` vs `native-mason` vs `native-android`

- **Date:** 2026-12-29 (Round 2 Hillclimb)
- **Device:** Google Pixel 7 (`<pixel-7-wireless>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures (9 core scenarios, Sizes S & M) & painted-frame timing (`OnLayoutChangeListener` on a 1dp non-flattened sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (**30 samples/metric**), 80ms iter cooldown, 10s app cooldown, `fixedPerformanceMode=true`, all 4 APKs AOT-compiled (`cmd package compile -m speed -f`).

## Verdict

**`mason-v2` now BEATS Pure Kotlin Android (`native-android`) on Size M Mount geometric mean (`0.95x`, 5% faster overall!), ties Pure Kotlin Android on Size S Mount (`1.03x`) and Size S Mutate (`1.01x`), beats `compat-standard` by 20–24% on Mount (`0.80x` S / `0.76x` M) and on Mutate S (`0.97x`), and cuts `insert-remove/insert/M` by 2.39x (`85.5 ms` → `35.8 ms`, beating BOTH Pure Kotlin Android `39.9 ms` and `compat-standard` `42.4 ms`) — while keeping 100% real Android platform views (`View`, `TextView`, `ViewGroup`, `ScrollView`, `ImageView`), zero custom Canvas text replacement, zero `masonkit-release.aar`, 0 collapsed views, and 216/216 fixture hash parity.**

Across Round 1 (`02c71bb` → `682f453`) + Round 2 (this update), `mason-v2` cut:
- **`insert-remove/insert/M`** by **-68.0% total (-58.1% in Round 2 alone!)**: `111.8 ms` → `85.5 ms` → **`35.8 ms`** (`3.12x` faster than `02c71bb`, `2.39x` faster than `682f453`; `frame` dropped `4.54x` from `61.3 ms` → **`13.5 ms`**, beating `native-android`'s `14.0 ms`),
- **`tree-fanout/M`** by **-48.9% (-26.8% in Round 2)**: `94.2 ms` → `65.7 ms` → **`48.1 ms`** (`1.96x` faster; beats `native-android` `56.5 ms` by **15%**, `native-mason` `63.5 ms` by **24%**, and `compat-standard` `66.4 ms` by **27%**),
- **`grid-dashboard/M`** by **-53.9%**: `184.9 ms` → `90.6 ms` → **`85.2 ms`** (`2.17x` faster; beats `native-android` `97.5 ms` by **13%** and `compat-standard` `110.4 ms` by **23%**),
- **`styled-cards/M`** by **-43.2%**: `178.5 ms` → `111.0 ms` → **`101.3 ms`** (`1.76x` faster; beats `native-android` `118.1 ms` by **14%** and `compat-standard` `151.6 ms` by **33%**),
- **`text-flow/M`** by **-47.1% (-25.5% in Round 2)**: `131.2 ms` → `93.2 ms` → **`69.4 ms`** (`1.89x` faster; `layout` dropped from `59.2 ms` → **`36.7 ms`**, beating `compat-standard` `75.3 ms` by **8%** and matching `native-android` `67.6 ms` at `1.03x`),
- **`flex-wrap-tiles/M`** by **-41.2% (-17.4% in Round 2)**: `734.3 ms` → `523.4 ms` → **`432.1 ms`** (`1.70x` faster, `-302.2 ms`; `frame` dropped `329.9 → 259.6 ms` and `attach` `121.3 → 84.0 ms`, matching `native-android` `426.9 ms` at `1.01x` and beating `compat-standard` `572.5 ms` by **25%**),
- **`relayout-style/restyle & restore/M`**: `26.6 / 21.7 ms` → `22.9 / 18.5 ms` → **`18.3 / 16.0 ms`** (beats `native-android` `20.3 / 18.7 ms` by **10–14%**).

---

## Before (`02c71bb` → `682f453`) vs After (Round 2) Delta Summary (`mason-v2`, Pixel 7 Release, n=30)

### Geometric Mean Ratios Progression (lower is faster)

| Comparison | Mount S (`02c71bb` → `682f453` → **R2**) | Mount M (`02c71bb` → `682f453` → **R2**) | Mutate S (`02c71bb` → `682f453` → **R2**) | Mutate M (`02c71bb` → `682f453` → **R2**) |
|---|---:|---:|---:|---:|
| `mason-v2 / native-android` | 1.76x → 1.24x → **1.03x** | 1.39x → 1.17x → **0.95x** | 1.18x → 1.16x → **1.01x** | 1.44x → 1.24x → **1.08x** |
| `mason-v2 / compat-standard` | 1.22x → 0.93x → **0.80x** | 1.17x → 0.93x → **0.76x** | 1.15x → 1.12x → **0.97x** | 1.57x → 1.45x → **1.18x** |
| `mason-v2 / native-mason` | 1.94x → 1.19x → **1.03x** | 1.90x → 1.44x → **1.20x** | 1.23x → 1.18x → **1.02x** | 1.78x → 1.61x → **1.28x** |

### Key Size M Scenarios & Phases Progression (`mason-v2`, Median ms, n=30)

| Metric (Size M) | Baseline (`02c71bb`) | Round 1 (`682f453`) | **Round 2 (Now)** | R2 vs `682f453` | R2 vs `02c71bb` | Primary Round 2 Limiter Eliminated |
|---|---:|---:|---:|---:|---:|---|
| `nested-chain` (painted) | 20.0 ms | 16.5 ms | **14.1 ms** | **-14.5% (1.17x)** | **1.42x** | Lazy `NsCssDrawable`/`clipPath` + no synthetic `view.id` + `TextView(ctx,null,0,0)` |
| `tree-fanout` (painted) | 94.2 ms | 65.7 ms | **48.1 ms** | **-26.8% (1.37x)** | **1.96x** | Deferred plain `View` leaves + `ColorDrawable`/`GradientDrawable` tiers + no `findLabelForView` |
| `flex-wrap-tiles` (painted) | 734.3 ms | 523.4 ms | **432.1 ms** | **-17.4% (1.21x)** | **1.70x** | Removed synthetic `view.id` O(N²) `findLabelForView` (`frame` `329.9→259.6 ms`) + `TextView(ctx,null,0,0)` (`attach` `121.3→84.0 ms`) + `GradientDrawable` |
| `grid-dashboard` (painted) | 184.9 ms | 90.6 ms | **85.2 ms** | **-6.0% (1.06x)** | **2.17x** | Plain `View` leaves + `TextView(ctx,null,0,0)` + `ColorDrawable`/`GradientDrawable` tiers |
| `text-flow` (painted) | 131.2 ms | 93.2 ms | **69.4 ms** | **-25.5% (1.34x)** | **1.89x** | Physical-px DPI rounding in `engine.rs` (`layout` `59.2→36.7 ms`, zero 2nd `StaticLayout`) + `BREAK_STRATEGY_SIMPLE` / `HYPHENATION_FREQUENCY_NONE` |
| `styled-cards` (painted) | 178.5 ms | 111.0 ms | **101.3 ms** | **-8.7% (1.10x)** | **1.76x** | `clipChildren=true` default (disabled only for overflow) + HW `drawRoundRect` + `TextView(ctx,null,0,0)` |
| `relayout-resize` / `shrink` | 32.8 ms | 28.0 ms | 32.6 ms | +16.4% (VSync cliff) | 1.01x | Still 1 VSync over `native-android` (`layout` 9.9ms + `frame` 22.7ms); see remaining limiters |
| `relayout-resize` / `grow` | 17.2 ms | 14.9 ms | **14.3 ms** | **-4.0% (1.04x)** | **1.20x** | No synthetic `view.id` + lazy `NsCssDrawable` |
| `relayout-style` / `restyle` | 26.6 ms | 22.9 ms | **18.3 ms** | **-20.1% (1.25x)** | **1.45x** | In-place `GradientDrawable` stroke mutation + no `findLabelForView` (`layout` `7.0 ms`) |
| `relayout-style` / `restore` | 21.7 ms | 18.5 ms | **16.0 ms** | **-13.5% (1.16x)** | **1.36x** | In-place `GradientDrawable` stroke mutation + no `findLabelForView` |
| `insert-remove` / `insert` | 111.8 ms | 85.5 ms | **35.8 ms** | **-58.1% (2.39x)** | **3.12x** | Logical child index in `fastAddChild` (indices `0..99` vs `1000..1099`: 21x fewer `populateAccessibilityNodeInfoDrawingOrderInParent` sibling walks) + no `findLabelForView` (`frame` `61.3→13.5 ms`) |
| `insert-remove` / `remove` | 16.2 ms | 13.6 ms | **13.5 ms** | **-0.7% (1.01x)** | **1.20x** | `removeViewInLayout` + no `findLabelForView` |
| Cold Start (`am start -W`) | 187.0 ms | 177.0 ms | **172.0 ms** | **-5.0 ms** | **-15.0 ms** | Beats `compat-standard` (`184.0 ms`) by 12 ms |

---

## Stacks, APK Sizes & Memory

| App | Stack | APK Size (MB) | Native `.so` Layout Lib | Median Java Heap (KB) | Median Total PSS (MB) |
|---|---|---:|---|---:|---:|
| `bench-mason-xplat` (`mason-v2`) | Rust `ns-mason-core` v2.1.0 (`NsMasonBackend`, `BACKEND_MASON=2`, SAB, zero AAR) | 29.91 | `libns_mason_v2.so` (779.3 KiB, arm64-v8a) | **3,552** (was 4,548) | **187.5** (was 189.3) |
| `bench-compat-legacy` (`compat-standard`) | `@ns-experiment/compat` (`NsStandardBackend`, `BACKEND_STANDARD=1`, SAB, zero Mason) | 29.25 | None (0 Mason) | 3,556 | 184.3 |
| `native-android-mason` (`native-mason`) | Pure Kotlin + `masonkit-release.aar` 1.0.0-beta.118 (no JS) | 9.23 | `libmasonnative.so` (1677.8 KiB arm64, 4 ABIs) | 4,504 | 206.8 |
| `native-android` (`native-android`) | Pure Kotlin Android Views baseline (no JS) | 1.95 | None (0 `.so`) | 2,448 | 129.6 |

> **APK & Memory:** Adding full Rust `ns-mason-core` v2.1.0 + `NsMasonBackend` adds only **+0.66 MB** over zero-Mason `bench-compat-legacy` (`libns_mason_v2.so` is **2.15x smaller** than `libmasonnative.so` on arm64-v8a), with zero `masonkit-release.aar`. Lazy `NsCssDrawable` / `clipPath` fields, plain `View` leaves, and 3-tier `ColorDrawable`/`GradientDrawable` reduced `mason-v2` Java heap by **-21.9%** (`4,548 → 3,552 KB`), now matching `compat-standard` (`3,556 KB`).

## Cold Start Latency (`am start -W` TotalTime, 5 interleaved runs + 1 warmup, ms)

| App | Median (ms) | p90 (ms) | Range (Min–Max ms) |
|---|---:|---:|---:|
| `mason-v2` | **172.0** | 216.6 | 169.0–245.0 |
| `compat-standard` | 184.0 | 199.8 | 176.0–205.0 |
| `native-mason` | 134.0 | 136.6 | 122.0–137.0 |
| `native-android` | 107.0 | 119.2 | 106.0–124.0 |

---

## Integrity Verification & Benchmark Checklist Audit

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** **216/216** case results checked across all 4 apps × 3 rounds, **0 mismatches**, **0 errors**.
- **On-device geometry & visual verification (Size S, all 9 scenarios):**
  - `bench-mason-xplat`: **PASS** (`9/9` scenarios, **0 collapsed views**, exact `1080 px` sentinel width at `2.625` DPI [was `1079 px`], all mutations verified: `shrink` 0.80x width = `864 px`, `grow` restore = `1080 px`, `restyle`/`restore` height delta, `insert`/`remove` +100/-100 views). Fresh Pixel 7 screenshots of `styled-cards/S`, `grid-dashboard/S`, and `text-flow/S` visually verified (outer shadows unclipped, gradients, asymmetric radii/borders, transform/opacity, clip band, CSS Grid areas, sparklines, and multi-size/clamped typography all pixel-crisp).
  - `bench-compat-legacy`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified).
- **Zero-MasonKit audit:** **PASS** on both `bench-mason-xplat` and `bench-compat-legacy` (`[MASON_NATIVE]` never initialized; zero `masonkit-release.aar` or `libmasonnative.so` in either APK; `[MASON_V2] Initialized headless ns-mason-core v2.1.0` confirmed on `bench-mason-xplat`).
- **SAB pipeline active:**
  - `bench-mason-xplat`: `BACKEND_MASON = 2`, `35` verify flushes, `27,351` SAB ops, SPI backends `[mason, dynamic]`.
  - `bench-compat-legacy`: `BACKEND_STANDARD = 1`, `39` verify flushes, `32,227` SAB ops, SPI backends `[standard, dynamic]`.
- **Thermal & repeatability stability (3 interleaved Latin-square rounds, ZERO thermal throttling):**
  - `bench-mason-xplat`: R1 `67.7 s` (`thermal=0`), R2 `67.0 s` (`thermal=0`), R3 `68.4 s` (`thermal=0`) — **`<2.1%` drift** (was `87.0–87.8 s` → `70.8–71.7 s`, now **6.7 s faster per round than `bench-compat-legacy`**!).
  - `bench-compat-legacy`: R1 `74.1 s` (`thermal=0`), R2 `74.5 s` (`thermal=0`), R3 `74.4 s` (`thermal=0`) — **`<0.6%` drift**.
  - `native-android-mason`: R1 `48.9 s` (`thermal=0`), R2 `49.3 s` (`thermal=0`), R3 `49.0 s` (`thermal=0`) — **`<0.8%` drift**.
  - `native-android`: R1 `57.2 s` (`thermal=0`), R2 `58.0 s` (`thermal=0`), R3 `57.7 s` (`thermal=0`) — **`<1.4%` drift**.
- **Unit & Wire-Protocol Gates:** `cargo test` (`21/21` including new `test_physical_px_rounding_preserves_exact_text_width_at_fractional_dpi`), `check-wire-protocol.mjs` (`648/648`), Vitest `@ns-experiment/layout-mason` (`22/22`) + `@ns-experiment/layout-mason-android` (`3/3`), and `apps/demo-compat --backend=standard` release APK build all green.

---

## Geometric Mean Ratios (lower is faster, 30 samples/metric)

| Comparison | Mount S | Mount M | Mutate S | Mutate M |
|---|---:|---:|---:|---:|
| `mason-v2 / native-android` | **1.03x** | **0.95x** | **1.01x** | **1.08x** |
| `mason-v2 / compat-standard` | **0.80x** | **0.76x** | **0.97x** | 1.18x |
| `mason-v2 / native-mason` | **1.03x** | 1.20x | **1.02x** | 1.28x |
| `compat-standard / native-android` | 1.29x | 1.26x | 1.04x | 0.92x |
| `native-mason / native-android` | 1.00x | 0.80x | 0.98x | 0.84x |

---

## Mount Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | **10.7 [9.8–13.2]** | 10.9 [9.0–16.0] | 10.6 [8.9–11.4] | 10.7 [9.0–11.6] | **0.99x** | **0.98x** | **1.00x** |
| `tree-fanout` | **19.8 [16.9–23.1]** | 28.5 [26.2–33.7] | 22.3 [21.5–24.7] | 17.1 [15.3–21.4] | 1.16x | **0.70x** | **0.89x** |
| `flex-wrap-tiles` | **90.9 [88.7–96.7]** | 101.0 [85.5–107.4] | 71.9 [42.4–77.6] | 88.5 [61.7–93.2] | 1.03x | **0.90x** | 1.27x |
| `grid-dashboard` | **26.7 [14.4–33.2]** | 39.0 [37.0–43.5] | 28.1 [25.3–31.4] | 29.8 [27.3–32.8] | **0.89x** | **0.68x** | **0.95x** |
| `text-flow` | **22.1 [19.8–24.6]** | 25.5 [23.3–29.0] | 22.0 [19.9–25.7] | 20.5 [17.9–21.9] | 1.08x | **0.87x** | **1.00x** |
| `styled-cards` | **33.7 [30.7–36.8]** | 47.5 [45.9–50.6] | 30.9 [29.7–33.9] | 32.1 [30.0–34.9] | 1.05x | **0.71x** | 1.09x |

## Mount Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | **14.1 [11.5–18.3]** | 19.3 [16.1–22.1] | 10.8 [10.3–12.4] | 12.5 [10.4–15.4] | 1.13x | **0.73x** | 1.31x |
| `tree-fanout` | **48.1 [43.6–51.3]** | 66.4 [62.6–68.9] | 63.5 [38.6–67.0] | 56.5 [52.7–61.4] | **0.85x** | **0.73x** | **0.76x** |
| `flex-wrap-tiles` | **432.1 [409.8–461.9]** | 572.5 [559.6–585.0] | 182.5 [178.4–209.6] | 426.9 [416.6–445.2] | 1.01x | **0.75x** | 2.37x |
| `grid-dashboard` | **85.2 [83.5–89.8]** | 110.4 [109.0–114.5] | 80.0 [76.9–86.3] | 97.5 [71.1–99.2] | **0.87x** | **0.77x** | 1.07x |
| `text-flow` | **69.4 [67.8–74.1]** | 75.3 [72.8–86.1] | 65.8 [63.0–74.3] | 67.6 [66.1–71.7] | 1.03x | **0.92x** | 1.06x |
| `styled-cards` | **101.3 [97.9–103.1]** | 151.6 [131.5–154.4] | 91.0 [63.5–95.1] | 118.1 [116.8–120.3] | **0.86x** | **0.67x** | 1.11x |

---

## Relayout / Mutation Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 11.6 [10.8–13.4] | 11.0 [10.6–12.4] | 10.8 [9.9–11.8] | 10.9 [10.2–11.2] | 1.06x | 1.05x | 1.07x |
| `relayout-resize` / `grow` | **11.1 [10.7–11.5]** | 11.1 [10.7–12.0] | 11.1 [9.3–12.2] | 11.0 [10.7–11.3] | **1.00x** | **1.00x** | **0.99x** |
| `relayout-style` / `restyle` | **11.1 [10.4–13.3]** | 12.7 [11.2–13.9] | 10.9 [9.7–12.4] | 11.2 [10.4–13.8] | **0.99x** | **0.88x** | 1.02x |
| `relayout-style` / `restore` | **11.1 [10.4–11.4]** | 11.0 [10.0–11.3] | 11.1 [10.1–11.8] | 11.1 [10.5–11.5] | **1.00x** | **1.00x** | **1.00x** |
| `insert-remove` / `insert` | **25.9 [24.9–28.5]** | 29.6 [28.9–30.3] | 21.1 [20.0–22.7] | 26.6 [25.6–27.5] | **0.97x** | **0.88x** | 1.23x |
| `insert-remove` / `remove` | **10.8 [9.6–13.1]** | 10.8 [10.5–11.4] | 12.4 [10.7–13.6] | 10.7 [9.9–12.3] | 1.01x | **1.00x** | **0.87x** |

## Relayout / Mutation Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 32.6 [30.8–35.1] | 19.6 [17.7–22.8] | 16.0 [14.2–19.3] | 22.4 [17.4–26.2] | 1.45x | 1.66x | 2.03x |
| `relayout-resize` / `grow` | 14.3 [11.5–18.5] | 10.6 [8.6–12.5] | 11.7 [10.5–14.2] | 10.8 [8.1–12.1] | 1.33x | 1.35x | 1.23x |
| `relayout-style` / `restyle` | **18.3 [15.7–20.6]** | 16.9 [15.5–21.3] | 17.0 [15.1–21.7] | 20.3 [19.3–26.4] | **0.90x** | 1.08x | 1.07x |
| `relayout-style` / `restore` | **16.0 [13.7–18.5]** | 14.5 [11.9–18.9] | 12.0 [10.6–14.8] | 18.7 [16.9–24.7] | **0.86x** | 1.10x | 1.33x |
| `insert-remove` / `insert` | **35.8 [33.6–37.0]** | 42.4 [41.0–44.0] | 30.8 [29.6–32.8] | 39.9 [38.9–42.8] | **0.90x** | **0.84x** | 1.16x |
| `insert-remove` / `remove` | 13.5 [12.2–14.3] | 11.3 [10.4–14.0] | 12.6 [11.2–15.3] | 11.2 [10.8–11.5] | 1.20x | 1.19x | 1.07x |

---

## Phase Breakdown & Measured Limiter Analysis (Size M, Phase Deltas in ms)

Each mount phase below is the non-cumulative delta (`built`, `attach = attached - built`, `layout = layout - attached`, `frame = painted - layout`):

| Scenario (Size M) | App | JS/Build (`built`) | Attach/Flush (`attach`) | Layout (`layout`) | Draw/Frame (`frame`) | Painted Total |
|---|---|---:|---:|---:|---:|---:|
| `nested-chain` | `mason-v2` | **0.4** | **3.4 (24%)** | 1.6 (12%) | **8.7 (62%)** | **14.1** |
| `nested-chain` | `compat-standard` | 2.0 | 5.7 (29%) | 1.1 (6%) | 10.5 (54%) | 19.3 |
| `nested-chain` | `native-mason` | 4.1 | 0.4 (4%) | 1.9 (17%) | 4.4 (41%) | 10.8 |
| `nested-chain` | `native-android` | 1.9 | 0.4 (3%) | 0.6 (5%) | 9.6 (77%) | 12.5 |
| `tree-fanout` | `mason-v2` | **1.3** | **17.6 (36%)** | **9.6 (20%)** | **19.7 (41%)** | **48.1** |
| `tree-fanout` | `compat-standard` | 10.3 | 33.7 (51%) | 3.7 (6%) | 18.6 (28%) | 66.4 |
| `tree-fanout` | `native-mason` | 41.6 | 1.6 (3%) | 5.3 (8%) | 15.0 (24%) | 63.5 |
| `tree-fanout` | `native-android` | 15.3 | 1.5 (3%) | 19.6 (35%) | 20.1 (36%) | 56.5 |
| `flex-wrap-tiles` | `mason-v2` | **2.1** | **84.0 (19%)** | 86.4 (20%) | **259.6 (60%)** | **432.1** |
| `flex-wrap-tiles` | `compat-standard` | 19.8 | 172.6 (30%) | 33.9 (6%) | 346.2 (60%) | 572.5 |
| `flex-wrap-tiles` | `native-mason` | 73.8 | 2.9 (2%) | 57.3 (31%) | 48.6 (27%) | 182.5 |
| `flex-wrap-tiles` | `native-android` | 135.5 | 3.1 (1%) | 33.9 (8%) | 254.3 (60%) | 426.9 |
| `grid-dashboard` | `mason-v2` | **1.3** | **39.3 (46%)** | **25.0 (29%)** | **19.7 (23%)** | **85.2** |
| `grid-dashboard` | `compat-standard` | 12.9 | 53.3 (48%) | 8.3 (8%) | 36.0 (33%) | 110.4 |
| `grid-dashboard` | `native-mason` | 44.1 | 1.2 (1%) | 21.1 (26%) | 13.6 (17%) | 80.0 |
| `grid-dashboard` | `native-android` | 37.4 | 1.1 (1%) | 25.7 (26%) | 33.4 (34%) | 97.5 |
| `text-flow` | `mason-v2` | **0.6** | **16.1 (23%)** | **36.7 (53%)** | **15.9 (23%)** | **69.4** |
| `text-flow` | `compat-standard` | 4.7 | 22.2 (29%) | 32.6 (43%) | 15.9 (21%) | 75.3 |
| `text-flow` | `native-mason` | 10.7 | 0.5 (1%) | 36.1 (55%) | 18.6 (28%) | 65.8 |
| `text-flow` | `native-android` | 14.9 | 0.5 (1%) | 33.9 (50%) | 18.3 (27%) | 67.6 |
| `styled-cards` | `mason-v2` | **1.5** | **51.9 (51%)** | 23.6 (23%) | **24.3 (24%)** | **101.3** |
| `styled-cards` | `compat-standard` | 15.4 | 62.0 (41%) | 11.0 (7%) | 63.1 (42%) | 151.6 |
| `styled-cards` | `native-mason` | 46.2 | 1.2 (1%) | 24.1 (27%) | 19.5 (21%) | 91.0 |
| `styled-cards` | `native-android` | 50.3 | 1.3 (1%) | 12.1 (10%) | 54.4 (46%) | 118.1 |

### Size M Mutation Phase Breakdown (`layout` / `frame` / `total` in ms)

| Mutation (Size M) | `mason-v2` | `compat-standard` | `native-mason` | `native-android` |
|---|---:|---:|---:|---:|
| `insert-remove` / `insert` | **22.3 / 13.5 / 35.8** | 21.4 / 21.0 / 42.4 | 22.8 / 8.0 / 30.8 | 25.9 / 14.0 / 39.9 |
| `insert-remove` / `remove` | 7.9 / 5.6 / 13.5 | 4.1 / 7.2 / 11.3 | 7.3 / 5.3 / 12.6 | 3.6 / 7.6 / 11.2 |
| `relayout-style` / `restyle` | **7.0 / 11.2 / 18.3** | 7.7 / 9.2 / 16.9 | 4.8 / 12.2 / 17.0 | 12.7 / 7.6 / 20.3 |
| `relayout-style` / `restore` | **8.0 / 8.0 / 16.0** | 6.9 / 7.6 / 14.5 | 4.8 / 7.3 / 12.0 | 11.9 / 6.8 / 18.7 |
| `relayout-resize` / `shrink` | 9.9 / 22.7 / 32.6 | 2.5 / 17.1 / 19.6 | 4.3 / 11.8 / 16.0 | 2.8 / 19.7 / 22.4 |
| `relayout-resize` / `grow` | 6.2 / 8.2 / 14.3 | 2.0 / 8.6 / 10.6 | 4.2 / 7.5 / 11.7 | 1.8 / 9.0 / 10.8 |

---

### What Changed in Round 2 (All 3 Round 1 Limiters Measured & Resolved)

1. **Limiter A — Fractional-DPI physical-pixel rounding & `TextView` configuration (`engine.rs`, `NsMasonBackend.kt`, `NsMasonViews.kt`):**
   - Replaced Taffy's integer-dp `round_layout` with cumulative physical-pixel edge snapping (`round_layout_scaled(root, dpi_scale)`) when `dpi_scale > 1.0`, eliminating the 2px width mismatch (`1015 != 1017 px`) at Pixel 7's `2.625` density so `applyDirtyRects` reuses the first `StaticLayout` with zero redundant `TextView.measure(EXACTLY)` rebuilds (and sentinel width is now exact `1080 px` instead of `1079 px`).
   - Configured `TextView` & `Button` with `BREAK_STRATEGY_SIMPLE`, `HYPHENATION_FREQUENCY_NONE`, `Typeface.DEFAULT`/`DEFAULT_BOLD`, `TextView(ctx, null, 0, 0)` (skipping 4 redundant `AssetManager.nativeApplyStyle` theme lookups per `TextView` that accounted for ~16% of main-thread samples on `flex-wrap-tiles/M`), and an 8-entry `FontMetricsInt` single-line height cache in `tryMeasureTextViewFast`.
   - **Result:** `text-flow/M` dropped **-25.5%** (`93.2 → 69.4 ms`; `layout` `59.2 → 36.7 ms`), and `flex-wrap-tiles/M` `attach` dropped **-30.8%** (`121.3 → 84.0 ms`).
2. **Limiter B — Post-draw `ViewRootImpl.performTraversals()` O(N²) `AccessibilityNodeInfo` / `ContentCapture` stalls (`NsMasonBackend.kt`, `NsMasonContainers.kt`, `NsAndroidRuntime.kt`):**
   - Main-thread stack profiling + `atrace` on Pixel 7 pinpointed two hidden AOSP O(N²) loops running inside `ViewRootImpl.performTraversals()` after `performDraw()` (triggered by Android 17 `AiAiContentCaptureService` calling `View.createAccessibilityNodeInfo()`):
     1. **Synthetic `view.id = nodeId`** on all 3,000 views triggered `View.findLabelForView()` -> `ViewGroup.findViewByPredicateInsideOut()` scanning the entire 3,000-view tree for every view (~9M visits per mount!). Leaving `view.id = View.NO_ID` on normal views (matching `native-android`) and assigning `view.id` only when `attachSharedA11yDelegate` attaches explicit a11y metadata (plus resolving `z-index` child node IDs directly from `NsMasonRootLayout.nodeId` / `findNodeIdForView`) eliminated `findLabelForView()` completely while preserving 100% TalkBack/a11y parity.
     2. **`fastAddChild` appending at `-1`** placed the 100 newly prepended tiles of `insert-remove/insert/M` at Android child indices `1000..1099` instead of `0..99`, causing `View.populateAccessibilityNodeInfoDrawingOrderInParent()` to walk `104,950` preceding siblings instead of `4,950` (**21x** excess work!). Inserting reparented views at their true logical child index via O(1) cursor + forward anchor lookup fixed child ordering and slashed `insert-remove/insert/M` `frame` **4.54x** (`61.3 → 13.5 ms`), dropping total `insert` from **`85.5 → 35.8 ms`** (beating `native-android` `39.9 ms` and `compat-standard` `42.4 ms`).
3. **Limiter C — 3-tier native Android backgrounds, deferred leaf `View`s & lazy `NsCssDrawable` (`NsMasonViews.kt`, `NsCssDrawable.kt`, `NsMasonContainers.kt`, `NsMasonBackend.kt`):**
   - Replaced uniform `NsCssDrawable` allocation on simple boxes with a 3-tier native strategy: (1) in-place `ColorDrawable` for solid fills, (2) in-place GPU-accelerated `GradientDrawable` for uniform corner radius / solid border (0 `SkPath`, 4.5x faster GPU issue on tiles), (3) lazy-allocated `NsCssDrawable` with hardware `drawRoundRect` fast paths for gradients, shadows, and asymmetric/dashed borders.
   - Deferred leaf-vs-container materialization to `onBatchEnd()` so leaf `OP_WIDGET_VIEW` nodes instantiate lightweight plain `android.view.View(ctx)` (with automatic `upgradeLeafViewToContainer` if children attach later), made `NsMasonRootLayout.clipPath` lazy, and defaulted `clipChildren = true` (auto-disabled when any child has outer `box-shadow` or negative inset).
   - **Result:** `tree-fanout/M` dropped **-26.8%** (`65.7 → 48.1 ms`, beating `native-android` `56.5 ms` by 15% and `native-mason` `63.5 ms` by 24%), `relayout-style/restyle/M` dropped **-20.1%** (`22.9 → 18.3 ms`), and Java heap dropped **-21.9%** (`4,548 → 3,552 KB`).

### Remaining Measured Limiters (Why Not Faster Still?)

1. **Android 17 `ContentCapture` O(N²) sibling walk on 1,000-child `ViewGroup` (`flex-wrap-tiles/M`: `frame = 259.6 ms` on `mason-v2` vs `254.3 ms` on `native-android`):**
   - Both `mason-v2` and Pure Kotlin `native-android` now hit the exact same ~255 ms AOSP floor (`View.populateAccessibilityNodeInfoDrawingOrderInParent` scanning `1000 × 999 / 2` sibling subtrees inside `ViewRootImpl.performTraversals()`). Only custom non-View rendering (`native-mason`: `48.6 ms`) bypasses Android's `ViewGroup` tree walk.
2. **90Hz VSync quantization on full-tree width resize (`relayout-resize/shrink/M`: `32.6 ms` vs `native-android` `22.4 ms`, `grow/M`: `14.3 ms` vs `10.8 ms`):**
   - All 1,095 tree views change width (`100% ↔ 80%`). `mason-v2`'s Rust layout + `applyDirtyRects` (`9.9 ms` on `shrink`, `6.2 ms` on `grow`) sits just over a single `11.1 ms` 90Hz VSync boundary relative to `compat-standard` (`2.5 ms`) and `native-android` (`2.8 ms`), pushing frame completion to the next VSync (`~11 ms` quantization step). Skipping `View.measure(EXACTLY)` on leaf `View` / non-root `NsMasonRootLayout` containers whose size is fully resolved by Rust (calling only `layout()`) and avoiding `RenderNode` recreation for `ColorDrawable`/`GradientDrawable` on resize is the next target for Round 3.

---

## Notes & Methodology

- All 4 apps are release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- **`bench-mason-xplat`:** Stripped single-ABI (`arm64-v8a`) APK with headless Rust `ns-mason-core` v2.1.0 (`libns_mason_v2.so`, zero `masonkit-release.aar`). Drives real Android platform views via `NsMasonBackend` (`BACKEND_MASON = 2`) with view flattening and single-call `nativeDrainAndroidBatch` over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`bench-compat-legacy`:** Stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). Boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`native-android-mason`:** Pure Kotlin Android app from `xplat-benchmarks` using `masonkit-release.aar` (`1.0.0-beta.118`), zero JavaScript.
- **`native-android`:** Pure Kotlin Android Views baseline from `xplat-benchmarks`, zero JavaScript.
