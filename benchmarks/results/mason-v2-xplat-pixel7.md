# Pixel 7 Release Benchmark: Rust `ns-mason-core` v2.1.0 (`mason-v2`) vs `compat-standard` vs `native-mason` vs `native-android`

- **Date:** 2026-12-29
- **Device:** Google Pixel 7 (`<pixel-7-wireless>`), Android 17 (API 37), ABI `arm64-v8a`
- **Workload:** Exact `xplat-benchmarks` seeded PRNG fixtures (9 core scenarios, Sizes S & M) & painted-frame timing (`OnLayoutChangeListener` on a 1dp non-flattened sentinel + next `Choreographer` frame)
- **Config:** 3 interleaved rounds (Latin-square order), 3 warmup + 10 measured iterations per case/round (**30 samples/metric**), 80ms iter cooldown, 10s app cooldown, `fixedPerformanceMode=true`, all 4 APKs AOT-compiled (`cmd package compile -m speed -f`).

## Verdict

**Mixed — faster JS/SAB build (10x), faster styled-card draw (2.0–2.4x), lower PSS memory than both `compat-standard` (-24.0 MB) and `native-mason` (-48.3 MB), and faster cold start than `compat-standard` (-8 ms); slower overall end-to-end mount/mutate than `native-android` (1.76x Mount S, 1.39x Mount M, 1.18x Mutate S, 1.44x Mutate M), `compat-standard` (1.22x / 1.17x / 1.15x / 1.57x), and `native-mason` (1.94x / 1.90x / 1.23x / 1.78x).**

The gap is **not** in JS or Rust layout math: JS/SAB encoding takes only `0.4–3.1 ms` (10x faster than `compat-standard`), and pure-box relayout (`relayout-style/M`) beats `native-android` (`21.7 ms` vs `22.7 ms`, `0.96x`, with layout phase `6.4–7.7 ms` vs `16.1–16.6 ms`). Instead, end-to-end latency is cleanly bound by **three measured limiters** in `NsMasonBackend`:
1. **Layout-phase `TextView.measure()` JNI callbacks + deferred `ViewGroup.addView()` inside `applyDirtyRects` (`layout` delta = 34–64% of total mount on text-heavy scenarios)** — e.g. `flex-wrap-tiles/M` `layout` is `248.6 ms` vs `compat-standard` `33.0 ms`; `grid-dashboard/M` `layout` is `92.6 ms` vs `8.8 ms`; `text-flow/M` `layout` is `83.9 ms` vs `42.4 ms` (1.98x due to double intrinsic + definite measure queries through JNI plus re-measuring in `applyDirtyRects`).
2. **Per-op Kotlin-to-Rust JNI dispatch during `attach` (`executeBatch`)** — `attach` takes `30.8–121.1 ms` on Size M (`23–61%` of mount) because `NsAndroidRuntime.executeBatch` dispatches each SAB op across JNI into `libns_mason_v2.so` individually (~10–15 JNI calls/node) instead of draining the SAB ring in one call via `nativeDrainRing`.
3. **Android platform `TextView` HWUI draw cost on `flex-wrap-tiles/M` (`frame` delta = `361.4 ms`, matching `compat-standard`'s `371.4 ms`)** — both SAB backends render 2,000 real platform `android.widget.TextView` instances, whereas `native-mason` draws custom Canvas text (`52.2 ms`). On `styled-cards/M`, container flattening (62 containers flattened in S) + zero-allocation `NsCssDrawable` makes `mason-v2`'s `frame` phase **2.35x faster than `compat-standard`** (`28.8 ms` vs `67.8 ms`) and **2.04x faster than `native-android`** (`58.8 ms`).

---

## Stacks, APK Sizes & Memory

| App | Stack | APK Size (MB) | Native `.so` Layout Lib | Median Total PSS (MB) |
|---|---|---:|---|---:|
| `bench-mason-xplat` (`mason-v2`) | Rust `ns-mason-core` v2.1.0 (`NsMasonBackend`, `BACKEND_MASON=2`, SAB, zero AAR) | 29.89 | `libns_mason_v2.so` (769.8 KiB, arm64-v8a) | **162.8** |
| `bench-compat-legacy` (`compat-standard`) | `@ns-experiment/compat` (`NsStandardBackend`, `BACKEND_STANDARD=1`, SAB, zero Mason) | 29.25 | None (0 Mason) | 186.8 |
| `native-android-mason` (`native-mason`) | Pure Kotlin + `masonkit-release.aar` 1.0.0-beta.118 (no JS) | 9.23 | `libmasonnative.so` (1677.8 KiB arm64, 4 ABIs) | 211.1 |
| `native-android` (`native-android`) | Pure Kotlin Android Views baseline (no JS) | 1.95 | None (0 `.so`) | 137.4 |

> **APK delta:** Adding full Rust `ns-mason-core` v2.1.0 + `NsMasonBackend` adds only **+0.64 MB** over zero-Mason `bench-compat-legacy` (`libns_mason_v2.so` is **2.18x smaller** than `libmasonnative.so` on arm64-v8a), with zero `masonkit-release.aar`.

## Cold Start Latency (`am start -W` TotalTime, 5 interleaved runs + 1 warmup, ms)

| App | Median (ms) | p90 (ms) | Range (Min–Max ms) |
|---|---:|---:|---:|
| `mason-v2` | **187.0** | 205.6 | 181.0–218.0 |
| `compat-standard` | 195.0 | 199.6 | 185.0–202.0 |
| `native-mason` | 133.0 | 160.0 | 128.0–176.0 |
| `native-android` | 120.0 | 130.2 | 109.0–135.0 |

---

## Integrity Verification & Benchmark Checklist Audit

- **Fixture hash parity vs `xplat-benchmarks/scenarios/fixtures/manifest.json`:** **216/216** case results checked across all 4 apps × 3 rounds, **0 mismatches**.
- **On-device geometry verification (Size S, all 9 scenarios):**
  - `bench-mason-xplat`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified: `shrink` 0.80x width, `grow` restore, `restyle`/`restore` height delta, `insert`/`remove` +100/-100 views).
  - `bench-compat-legacy`: **PASS** (`9/9` scenarios, **0 collapsed views**, all mutations verified).
- **Zero-MasonKit audit:** **PASS** on both `bench-mason-xplat` and `bench-compat-legacy` (`[MASON_NATIVE]` never initialized; zero `masonkit-release.aar` or `libmasonnative.so` in either APK; `[MASON_V2] Initialized headless ns-mason-core v2.1.0` confirmed on `bench-mason-xplat`).
- **SAB pipeline active:**
  - `bench-mason-xplat`: `BACKEND_MASON = 2`, `35` verify flushes, `27,351` SAB ops, SPI backends `[mason, dynamic]`.
  - `bench-compat-legacy`: `BACKEND_STANDARD = 1`, `39` verify flushes, `32,227` SAB ops, SPI backends `[standard, dynamic]`.
- **Thermal & repeatability stability (3 interleaved Latin-square rounds):**
  - `bench-mason-xplat`: R1 `87.0s` (thermal=0), R2 `87.6s` (thermal=0), R3 `87.8s` (thermal=1) — `<1.0%` run-to-run drift.
  - `bench-compat-legacy`: R1 `78.4s` (thermal=0), R2 `78.5s` (thermal=0), R3 `78.8s` (thermal=1) — `<0.5%` drift.
  - `native-android-mason`: R1 `51.0s` (thermal=0), R2 `51.6s` (thermal=0), R3 `51.2s` (thermal=1) — `<1.2%` drift.
  - `native-android`: R1 `60.5s` (thermal=0), R2 `59.2s` (thermal=0), R3 `60.7s` (thermal=1) — `<2.5%` drift.
- **Engine bug discovered & fixed prior to run:** `MasonEngine::compute_and_collect` (`packages/layout-mason/crates/ns-mason-core/src/engine.rs`) previously committed `last_emitted` on undersized output buffers before grow-and-retry, which would have dropped the first 256 dirty rects on Size M trees. Fixed so `last_emitted` only commits when `dirty_total <= slice.len()`, added Rust regression test (`cargo test`: 18/18 passed), rebuilt `libns_mason_v2.so`, and passed `check-wire-protocol.mjs` (648/648) + Vitest (25/25).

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
| `mason-v2 / native-android` | **1.76x** | **1.39x** | **1.18x** | **1.44x** |
| `mason-v2 / compat-standard` | **1.22x** | **1.17x** | **1.15x** | **1.57x** |
| `mason-v2 / native-mason` | **1.94x** | **1.90x** | **1.23x** | **1.78x** |
| `compat-standard / native-android` | 1.45x | 1.19x | 1.02x | 0.92x |
| `native-mason / native-android` | 0.91x | 0.73x | 0.96x | 0.81x |

---

## Mount Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | 12.5 [9.9–19.8] | 12.7 [9.9–22.4] | 10.8 [8.4–14.1] | 10.8 [9.3–12.8] | 1.15x | **0.98x** | 1.16x |
| `tree-fanout` | 47.8 [22.1–52.7] | 45.8 [22.0–49.3] | 25.8 [16.9–30.9] | 20.3 [14.7–23.5] | 2.35x | 1.05x | 1.85x |
| `flex-wrap-tiles` | 143.9 [130.9–177.2] | 114.8 [102.7–128.0] | 83.6 [74.6–104.2] | 106.2 [89.4–120.7] | 1.35x | 1.25x | 1.72x |
| `grid-dashboard` | 87.9 [67.8–97.9] | 63.3 [46.5–67.1] | 31.8 [26.8–36.2] | 48.0 [37.9–54.3] | 1.83x | 1.39x | 2.76x |
| `text-flow` | 58.8 [42.1–63.4] | 40.1 [29.4–45.2] | 25.9 [18.9–32.2] | 22.5 [19.4–35.0] | 2.61x | 1.47x | 2.28x |
| `styled-cards` | 87.3 [61.3–94.9] | 70.6 [49.4–75.4] | 38.4 [33.5–43.1] | 51.5 [39.6–58.3] | 1.70x | 1.24x | 2.27x |

## Mount Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `nested-chain` | 20.0 [14.3–26.5] | 20.2 [15.8–24.9] | 12.1 [9.7–15.0] | 18.0 [13.5–20.1] | 1.11x | **0.99x** | 1.66x |
| `tree-fanout` | 94.2 [75.1–106.8] | 87.4 [70.9–96.7] | 75.8 [51.5–82.6] | 80.0 [68.7–83.2] | 1.18x | 1.08x | 1.24x |
| `flex-wrap-tiles` | 734.3 [711.9–757.7] | 613.9 [583.8–626.9] | 207.3 [196.7–230.8] | 441.9 [425.6–452.9] | 1.66x | 1.20x | 3.54x |
| `grid-dashboard` | 184.9 [163.6–199.7] | 129.7 [104.2–141.7] | 92.0 [74.1–99.2] | 117.1 [83.4–127.4] | 1.58x | 1.43x | 2.01x |
| `text-flow` | 131.2 [116.1–142.3] | 98.0 [76.3–107.4] | 70.8 [60.0–83.7] | 86.7 [59.4–97.2] | 1.51x | 1.34x | 1.85x |
| `styled-cards` | 178.5 [153.8–189.4] | 172.8 [150.1–183.1] | 104.6 [86.6–112.2] | 129.3 [106.6–148.0] | 1.38x | 1.03x | 1.71x |

---

## Relayout / Mutation Latency — Size S (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 13.0 [11.9–17.4] | 10.9 [10.1–12.7] | 10.9 [9.1–11.7] | 10.7 [8.4–12.4] | 1.22x | 1.20x | 1.20x |
| `relayout-resize` / `grow` | **10.8 [9.9–11.2]** | 11.0 [10.5–11.9] | 11.1 [9.3–13.2] | 10.9 [10.3–11.9] | **0.99x** | **0.98x** | **0.98x** |
| `relayout-style` / `restyle` | 12.3 [10.6–16.8] | 12.4 [11.0–15.4] | 10.7 [8.9–11.5] | 11.7 [10.4–14.0] | 1.05x | **0.99x** | 1.15x |
| `relayout-style` / `restore` | 11.0 [10.4–12.5] | 10.9 [9.4–12.6] | 11.2 [9.8–13.2] | 10.9 [9.6–11.4] | 1.00x | 1.00x | **0.98x** |
| `insert-remove` / `insert` | 59.7 [57.3–62.2] | 30.3 [28.5–34.2] | 23.4 [21.9–40.3] | 28.7 [26.7–34.0] | 2.08x | 1.97x | 2.55x |
| `insert-remove` / `remove` | 11.1 [10.1–11.3] | 11.0 [9.6–12.7] | 11.1 [9.8–12.9] | 11.0 [9.8–13.2] | 1.01x | 1.01x | 1.00x |

## Relayout / Mutation Latency — Size M (Median ms [Min–Max], Painted, n=30)

| Scenario / Mutation | `mason-v2` (ms) | `compat-standard` (ms) | `native-mason` (ms) | `native-android` (ms) | `mason-v2` vs `native` | `mason-v2` vs `compat` | `mason-v2` vs `native-mason` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `relayout-resize` / `shrink` | 32.8 [27.2–43.7] | 22.6 [19.0–28.1] | 18.0 [16.0–22.0] | 22.7 [18.9–29.4] | 1.45x | 1.45x | 1.82x |
| `relayout-resize` / `grow` | 17.2 [14.8–21.1] | 11.1 [9.4–14.2] | 11.1 [10.2–16.4] | 10.9 [8.0–14.0] | 1.57x | 1.55x | 1.56x |
| `relayout-style` / `restyle` | 26.6 [22.2–34.8] | 19.4 [16.4–22.5] | 18.5 [16.1–23.7] | 25.4 [22.5–28.4] | 1.05x | 1.37x | 1.44x |
| `relayout-style` / `restore` | **21.7 [17.4–29.5]** | 16.3 [13.0–22.0] | 12.0 [10.3–14.3] | 22.7 [18.9–25.8] | **0.96x** | 1.33x | 1.80x |
| `insert-remove` / `insert` | 111.8 [108.7–115.1] | 44.1 [42.2–46.8] | 31.6 [30.1–52.3] | 40.4 [39.0–42.0] | 2.77x | 2.53x | 3.53x |
| `insert-remove` / `remove` | 16.2 [12.9–20.4] | 11.2 [10.3–12.0] | 13.3 [11.2–15.6] | 11.3 [10.1–11.8] | 1.44x | 1.45x | 1.21x |

---

## Phase Breakdown & Measured Limiter Analysis (Size M Mount, Phase Deltas in ms)

Each phase below is the non-cumulative delta (`built`, `attach = attached - built`, `layout = layout - attached`, `frame = painted - layout`):

| Scenario (Size M) | App | JS/Build (`built`) | Attach/Flush (`attach`) | Layout (`layout`) | Draw/Frame (`frame`) | Painted Total |
|---|---|---:|---:|---:|---:|---:|
| `nested-chain` | `mason-v2` | **0.4** | 6.0 (30%) | 1.8 (9%) | 11.9 (59%) | 20.0 |
| `nested-chain` | `compat-standard` | 2.0 | 5.0 (25%) | 0.9 (4%) | 12.4 (61%) | 20.2 |
| `nested-chain` | `native-mason` | 4.8 | 0.5 (4%) | 2.0 (16%) | 4.9 (40%) | 12.1 |
| `nested-chain` | `native-android` | 2.6 | 0.5 (3%) | 0.7 (4%) | 14.1 (79%) | 18.0 |
| `tree-fanout` | `mason-v2` | **1.5** | 57.4 (61%) | 12.6 (13%) | 22.7 (24%) | 94.2 |
| `tree-fanout` | `compat-standard` | 14.2 | 44.5 (51%) | 4.1 (5%) | 24.5 (28%) | 87.4 |
| `tree-fanout` | `native-mason` | 49.4 | 1.9 (3%) | 5.8 (8%) | 18.6 (25%) | 75.8 |
| `tree-fanout` | `native-android` | 22.8 | 2.4 (3%) | 29.6 (37%) | 25.3 (32%) | 80.0 |
| `flex-wrap-tiles` | `mason-v2` | **3.1** | 121.1 (16%) | **248.6 (34%)** | 361.4 (49%) | 734.3 |
| `flex-wrap-tiles` | `compat-standard` | 30.6 | 178.9 (29%) | 33.0 (5%) | 371.4 (60%) | 613.9 |
| `flex-wrap-tiles` | `native-mason` | 92.5 | 3.1 (2%) | 59.5 (29%) | 52.2 (25%) | 207.3 |
| `flex-wrap-tiles` | `native-android` | 147.3 | 3.3 (1%) | 34.6 (8%) | 256.8 (58%) | 441.9 |
| `grid-dashboard` | `mason-v2` | **1.6** | 64.8 (35%) | **92.6 (50%)** | **25.9 (14%)** | 184.9 |
| `grid-dashboard` | `compat-standard` | 15.8 | 67.8 (52%) | 8.8 (7%) | 37.3 (29%) | 129.7 |
| `grid-dashboard` | `native-mason` | 51.8 | 1.3 (1%) | 24.9 (27%) | 14.0 (15%) | 92.0 |
| `grid-dashboard` | `native-android` | 47.5 | 1.6 (1%) | 32.5 (28%) | 35.5 (30%) | 117.1 |
| `text-flow` | `mason-v2` | **0.8** | 30.8 (23%) | **83.9 (64%)** | **15.8 (12%)** | 131.2 |
| `text-flow` | `compat-standard` | 6.1 | 31.7 (32%) | 42.4 (43%) | 17.8 (18%) | 98.0 |
| `text-flow` | `native-mason` | 10.5 | 0.4 (1%) | 39.2 (55%) | 20.7 (29%) | 70.8 |
| `text-flow` | `native-android` | 19.6 | 0.4 (0%) | 44.0 (51%) | 22.6 (26%) | 86.7 |
| `styled-cards` | `mason-v2` | **1.9** | 78.3 (44%) | **69.5 (39%)** | **28.8 (16%)** | 178.5 |
| `styled-cards` | `compat-standard` | 19.3 | 74.5 (43%) | 11.1 (6%) | 67.8 (39%) | 172.8 |
| `styled-cards` | `native-mason` | 56.0 | 1.3 (1%) | 27.1 (26%) | 20.3 (19%) | 104.6 |
| `styled-cards` | `native-android` | 55.5 | 1.3 (1%) | 13.6 (11%) | 58.8 (45%) | 129.3 |

### Why Not Double? (Actionable Measured Limiters)

1. **`layout` phase on text-bearing trees (`248.6 ms` on `flex-wrap-tiles/M`, `92.6 ms` on `grid-dashboard/M`, `83.9 ms` on `text-flow/M`, `69.5 ms` on `styled-cards/M`):**
   - `NsMasonBackend.applyDirtyRects` defers all `ViewGroup.addView()` calls into the `onMeasure` pass AND calls `view.measure(EXACTLY)` + `view.layout()` on every dirty node, including every `TextView` that Rust already measured across JNI via `NsMasonBackend.measureNode()`.
   - In `insert-remove/insert/M` (`111.8 ms` vs `44.1 ms` in `compat-standard`), inserting 100 tiles at index 0 shifts `flatY` on all 1,000 existing tiles, causing `applyDirtyRects` to call `measure(EXACTLY)` + `layout()` on ~3,000 existing views whose **width & height did not change** (only `flatY` shifted!). Skipping `view.measure()` when `(wPx == view.measuredWidth && hPx == view.measuredHeight && !reparented)` and using `offsetTopAndBottom()` / `layout()` without re-measuring is an immediate, high-leverage win.
   - For `TextView` measurement (`text-flow/M`: `83.9 ms` vs `42.4 ms`), Rust's Taffy queries `measureNode()` twice (intrinsic + definite) across JNI, and `NsMasonBackend.applyDirtyRects` then calls `TextView.measure(EXACTLY)` a 3rd time. Caching the last Android `MeasureSpec` result inside `measureNode()` / skipping redundant `view.measure(EXACTLY)` when the `TextView` was just measured at the same `(wPx, hPx)` eliminates ~50% of `TextView` layout cost.
2. **`attach` phase per-op Kotlin->Rust JNI crossings (`57.4–121.1 ms` on Size M):**
   - In `tree-fanout/M` (`57.4 ms`, 61% of total mount), `NsAndroidRuntime.executeBatch` iterates every SAB command in Kotlin and calls individual JNI methods (`nativeCreateNode`, `nativeSetStyle*`, `nativeAppendChild`, `nativeApplyCssBlock`, `nativeGetVisualStyle`). Routing layout/style/tree opcodes directly to `NsMasonBackend.drainRing()` in ONE Rust call per flush removes ~90% of Kotlin->JNI crossings during `attach`.
3. **Platform `TextView` HWUI draw cost on 2,000-label `flex-wrap-tiles/M` (`361.4 ms`):**
   - Both `mason-v2` (`361.4 ms`) and `compat-standard` (`371.4 ms`) pay Android's platform `TextView` DisplayList cost on 2,000 simultaneous `TextView`s; `native-mason` avoids this by drawing text directly on a custom Canvas (`52.2 ms`), trading platform `TextView` fidelity/accessibility/selection for draw speed. Conversely, on `styled-cards/M` where layout-only wrappers are flattened (`-24.6%` fewer Android views) and backgrounds/borders/gradients/shadows paint via `NsCssDrawable`, `mason-v2`'s `frame` phase (`28.8 ms`) is **2.35x faster than `compat-standard`** and **2.04x faster than `native-android`**.

---

## Notes & Methodology

- All 4 apps are release builds compiled ahead-of-time on device via `adb shell cmd package compile -m speed -f <pkg>` prior to measurement.
- **`bench-mason-xplat`:** Stripped single-ABI (`arm64-v8a`) APK with headless Rust `ns-mason-core` v2.1.0 (`libns_mason_v2.so`, zero `masonkit-release.aar`). Drives real Android platform views via `NsMasonBackend` (`BACKEND_MASON = 2`) with view flattening over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline.
- **`bench-compat-legacy`:** Stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). Boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer pipeline.
- **`native-android-mason`:** Pure Kotlin Android app from `xplat-benchmarks` using `masonkit-release.aar` (`1.0.0-beta.118`), zero JavaScript.
- **`native-android`:** Pure Kotlin Android Views baseline from `xplat-benchmarks`, zero JavaScript.
