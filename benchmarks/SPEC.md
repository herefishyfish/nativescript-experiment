# Benchmark spec v2

Every benchmark app implements this spec exactly. `benchmarks/run-bench-v2.mjs` rejects any run that breaks it.

## Layout (all sizes in dp)

- Stage: vertical column, padding 12, background `#0F172A`.
- Row: horizontal, height **56**, padding 8 vertical / 10 horizontal, margin-bottom **8**, background `#1E293B`, corner radius 10, children vertically centered.
  - Badge: **40 x 40**, corner radius 8, accent color `ACCENT[i % 7]`; contains a centered label `R{i}` (12sp bold white, fills the badge).
  - Title: fills remaining width, height **22**, margin-left 10, text `Benchmark Row #{i} — NativeScript`, 14sp bold `#F8FAFC`.
  - Value: **72 x 20**, text `{i*3} ops`, 12sp `#38BDF8`, right aligned.

Every text node has a fixed size, so no side gets to skip (or is forced into) re-measuring text. An auto-sized text variant is future work.

## Workloads (per iteration, 5 iterations after 1 untimed warmup)

1. `mount100`: clear stage (untimed, then wait one frame), build 20 rows, lay out.
2. `mount500`: clear stage (untimed, then wait one frame), build 100 rows, lay out.
3. `batch100`: on the live 100-row tree, set value text of rows 0..99 to `B{iter}-{i}` and badge color to `ACCENT[(i+iter+1) % 7]`.
4. `single1`: on the live tree, set value text of row 99 to `S{iter}-99`.

## Timing (two numbers per sample)

- `syncMs`: from first mutation to return of the synchronous work (including any explicit measure/layout or kernel flush).
- `frameMs`: `syncMs` + UI-thread time of the **next frame**: from a `Choreographer` frame callback (runs before traversal) to a message posted from that callback (runs after `doFrame` finishes measure, layout and draw recording). Vsync idle time is excluded, deferred work is included.

`frameMs` is the headline metric. `syncMs` is reported for continuity with v1.

## Verification (per sample, outside timed regions)

- Text of the last updated value node matches the expected string.
- Child count of the stage equals the row count.
- Geometry at `mount500` (dp, rounded): row width, row height, top of the last row, stage height. The runner requires these to match across apps within 1 dp.

## Output (logcat tag `NS_BENCH_V2`, one line per record)

- `META {"engine","density","widthDp"}`
- `SAMPLE {"wl","iter","syncMs","frameMs","ok"}`
- `GEOM {"rowW","rowH","lastRowTop","stageH"}`
- `DONE {"errors"}` or `ERROR <message>`

Apps call `Activity.reportFullyDrawn()` once the empty stage has been drawn, so time to content is measured identically on every side.
