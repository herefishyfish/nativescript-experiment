# Benchmark spec v2

Every benchmark app implements this spec exactly. `benchmarks/run-bench-v2.mjs` rejects any run that breaks it.

## Variants

`run-bench-v2.mjs` supports two layout/measurement variants selectable via `--variant=fixed|auto-text` (passed to Android apps as Intent string extra `--es variant <name>`, defaulting to `fixed`):

1. **`fixed` (default, v2.0):** Fixed-size text nodes so layout and update overhead are measured independently of text wrapping differences.
2. **`auto-text` (v2.1):** Auto-sized, multi-line wrapping text nodes (`height: auto` / `WRAP_CONTENT`) with deterministic variable-length strings and FNV-1a 32-bit fixture hash verification so every layout engine must perform real text measurement, line breaking, and vertical relayout propagation.

## Layout — `fixed` variant (all sizes in dp)

- Stage: vertical column, padding 12, background `#0F172A`.
- Row: horizontal, height **56**, padding 8 vertical / 10 horizontal, margin-bottom **8**, background `#1E293B`, corner radius 10, children vertically centered.
  - Badge: **40 x 40**, corner radius 8, accent color `ACCENT[i % 7]`; contains a centered label `R{i}` (12sp bold white, fills the badge).
  - Title: fills remaining width, height **22**, margin-left 10, text `Benchmark Row #{i} — NativeScript`, 14sp bold `#F8FAFC`.
  - Value: **72 x 20**, text `{i*3} ops`, 12sp `#38BDF8`, right aligned.

## Layout — `auto-text` variant (all sizes in dp)

- Stage: same vertical column, padding 12, background `#0F172A`.
- Row: horizontal, **min-height 56**, **height `auto` (`WRAP_CONTENT`)**, padding 8 vertical / 10 horizontal, margin-bottom **8**, background `#1E293B`, corner radius 10, children vertically centered.
  - Badge: **40 x 40**, corner radius 8, accent color `ACCENT[i % 7]`; contains a centered label `R{i}` (12sp bold white).
  - Title: fills remaining width (`weight=1` / `flexGrow: 1`), **height `auto` (`WRAP_CONTENT`)**, margin-left 10, **multi-line wrapping enabled** (no `maxLines=1`), 14sp bold `#F8FAFC`, deterministic text `autoTitle(i)`:
    - `i % 3 == 0`: `Row #{i} — Auto text`
    - `i % 3 == 1`: `Benchmark Row #{i} — Measuring multi-line intrinsic text layout in NativeScript`
    - `i % 3 == 2`: `Benchmark Row #{i} — Auto-sized paragraph wrapping across multiple lines to exercise native text measurement, line breaking, and vertical relayout propagation`
  - Value: **width `auto` (`WRAP_CONTENT`, minWidth 56)**, **height `auto` (`WRAP_CONTENT`)**, margin-left 8, single-line 12sp `#38BDF8`, right aligned, initial text `{i*3} ops`.

### Fixture Hash (`auto-text`)

Every side computes a 32-bit FNV-1a hash (8 lowercase hex chars) over `autoTitle(0) + "\n" + ... + "\n" + autoTitle(99)` (offset basis `0x811c9dc5`, prime `0x01000193`, UTF-8 bytes) and emits it as `fixtureHash` in `GEOM`. `run-bench-v2.mjs` rejects any run whose `fixtureHash` disagrees with the spec hash.

## Workloads (per iteration, 5 iterations after 1 untimed warmup)

### `fixed` variant
1. `mount100`: clear stage (untimed, then wait one frame), build 20 rows, lay out.
2. `mount500`: clear stage (untimed, then wait one frame), build 100 rows, lay out.
3. `batch100`: on the live 100-row tree, set value text of rows 0..99 to `B{iter}-{i}` and badge color to `ACCENT[(i+iter+1) % 7]`.
4. `single1`: on the live tree, set value text of row 99 to `S{iter}-99`.

### `auto-text` variant
1. `auto_mount100`: clear stage (untimed, then wait one frame), build 20 auto-sized rows, lay out.
2. `auto_mount500`: clear stage (untimed, then wait one frame), build 100 auto-sized rows, lay out.
3. `auto_batch100`: on the live 100-row tree, set value text of rows 0..99 to `B{iter}-{i} (+{(i%5)*123})`, title text to `autoTitle(i + iter + 1)` (forcing line-count changes & row height relayout), and badge color to `ACCENT[(i+iter+1) % 7]`.
4. `auto_single1`: on the live tree, set row 99 value text to `S{iter}-99 (+999)` and title text to `autoTitle(99 + iter + 2)`.

## Baselines

| Side key | Directory | Stack | Package |
|---|---|---|---|
| `kotlin` | `benchmarks/bench-android-pure` | Pure Android Kotlin Views (`LinearLayout` + `TextView`) | `org.nativescript.benchandroidpure` |
| `compose` | `benchmarks/bench-compose` | Jetpack Compose (`Column` + `verticalScroll` + `Row` + `BasicText`) | `org.nativescript.benchcompose` |
| `experiment` | `benchmarks/bench-experiment` | `@ns-experiment` (C11 kernel + N-API SAB) | `org.nativescript.experiment.benchexperiment` |
| `core` | `benchmarks/bench-core` | `@nativescript/core` | `org.nativescript.benchcore` |

## Timing (two numbers per sample)

- `syncMs`: from first mutation to return of the synchronous work (including any explicit measure/layout, kernel flush, or Compose `Snapshot.sendApplyNotifications()`).
- `frameMs`: `syncMs` + UI-thread time of the **next frame**: from a `Choreographer` frame callback (runs before traversal) to a message posted from that callback (runs after `doFrame` finishes recomposition/measure/layout and draw recording). Vsync idle time is excluded, deferred work is included.

`frameMs` is the headline metric. `syncMs` is reported for continuity with v1.

## Verification (per sample, outside timed regions)

- Text of the last updated value node matches the expected string.
- Child count of the stage equals the row count.
- Geometry at `mount500` / `auto_mount500` (dp, rounded):
  - `fixed`: `rowW`, `rowH`, `lastRowTop`, `stageH`. The runner requires these to match across apps within 1 dp.
  - `auto-text`: `rowW`, `rowH`, `lastRowTop`, `stageH`, `autoRowH0`, `autoRowH1`, `autoRowH2`, `fixtureHash`. The runner requires exact `fixtureHash` match, `rowW` within 1 dp, `autoRowH2 > autoRowH0` (proving genuine multi-line text wrapping), and `stageH` within 5% across engines.

## Output (logcat tag `NS_BENCH_V2`, one line per record)

- `META {"engine","variant","density","widthDp"}`
- `SAMPLE {"wl","iter","syncMs","frameMs","ok"}`
- `GEOM {"rowW","rowH","lastRowTop","stageH"}` (plus `"autoRowH0","autoRowH1","autoRowH2","fixtureHash"` in `auto-text` mode)
- `DONE {"errors"}` or `ERROR <message>`

Apps call `Activity.reportFullyDrawn()` once the empty stage has been drawn, so time to content is measured identically on every side.
