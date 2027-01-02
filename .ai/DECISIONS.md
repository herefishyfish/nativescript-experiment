# Architectural decision log

## ADR-001: Yarn Berry 4 with nodeLinker set to node-modules

Status: Accepted (Phase 0).

Context: Internal packages link via `workspace:*`, which Yarn Classic (1.x) does not support. Native build systems (CMake, Xcode, Gradle) resolve header and source paths from a standard `node_modules` tree rather than Yarn Plug'n'Play archives.

Decision: Pin `packageManager` to `yarn@4.19.0` via Corepack and set `nodeLinker: node-modules` in `.yarnrc.yml`.

Consequence: Workspace protocol links work cleanly while native toolchains consume standard `node_modules` paths without PnP shims.

## ADR-002: Pure C11 micro-kernel with cross-platform CMake Nx wrapper

Status: Accepted (Phase 0).

Context: The core kernel (`native/kernel`) must compile with standard Clang, MSVC, CMake, and Xcode toolchains with zero Rust dependencies. Windows developer machines often install CMake and MSVC inside Visual Studio rather than on global `PATH`.

Decision: Configure `native/kernel/CMakeLists.txt` for strict ISO C11 (`CMAKE_C_EXTENSIONS OFF`, `/W4 /WX` on MSVC, `-Wall -Wextra -Wpedantic -Werror` on Clang and GCC) and invoke CMake and CTest through `scripts/native-cmake.mjs`, which checks `PATH` first and falls back to `vswhere.exe` on Windows.

Consequence: `yarn nx run kernel-native:native-build` and `yarn nx run kernel-native:test` work consistently across Windows, macOS, and Linux developer shells and CI.

## ADR-003: Zero-dependency C test runner header for kernel tests

Status: Accepted (Phase 0).

Context: Kernel tests need deterministic machine-readable output for `scripts/verify-parity.mjs` without pulling external C package managers or vendoring large frameworks during Phase 0.

Decision: Provide `native/kernel/tests/ns_test.h` emitting `[PASS]` / `[FAIL]` lines and a fixed `NS_TEST_SUMMARY passed=<n> failed=<n>` trailer executed by CTest.

Consequence: Native kernel tests compile in milliseconds with zero third-party dependencies and report exact assertion counts into `.ai/PARITY_MATRIX.json`.

## ADR-004: TKUnit-to-Vitest compatibility shim with local tk-unit re-export

Status: Accepted (Phase 0).

Context: Legacy `apps/automated` test suites import `* as TKUnit from '../tk-unit'`, export `test_*` functions (sync, Promise, or `done`-callback), and define `setUpModule`, `tearDownModule`, `setUp`, and `tearDown` hooks.

Decision: Implement `@ns-experiment/test-harness` exporting the `TKUnit` API and `registerLegacyTestSuite()` on top of Vitest, paired with a Vitest alias preset and a one-line `apps/automated/tk-unit.ts` re-export so `tsc` and Vitest resolve legacy relative imports identically.

Consequence: Unmodified legacy `apps/automated` test files typecheck and execute headlessly under Vitest while preserving a typed configuration hook for `@nativescript/unit-test-runner` on device.

## ADR-005: Partitioned 8-bit opcode space

Status: Accepted (Phase 0).

Context: Layout engines, native view hosts, and widget plugins must remain independently swappable via C vtables without central enum churn.

Decision: Reserve `0x00-0x1F` for Kernel, `0x20-0x5F` for Layout, `0x60-0x9F` for Host/Views, and `0xA0-0xFF` for Widgets/Plugins in `native/kernel/include/ns_kernel.h`, enforced by `ns_opcode_subsystem()` and exhaustive unit tests over `0x00..0xFF`.

Consequence: Minimal apps can omit layout and standard widget vtables entirely without changing kernel dispatch semantics.

## ADR-006: Binary SharedArrayBuffer lock-free SPSC ring and trailing zero-copy UTF-8 slab

Status: Accepted (Phase 1).

Context: High-frequency UI mutations and off-thread Worker rendering require crossing the JS/native boundary with minimal marshalling overhead and zero per-call string copies.

Decision: Standardize `ns_cmd_ring_t` over caller-provided little-endian `SharedArrayBuffer` memory with a 64-byte header (`16 x uint32_t`, magic `0x4E534B31` `"NSK1"`, version `1`, cache-line separated `write_idx`/`read_idx`), power-of-two 16-byte command slots (`word0 = opcode | (flags << 8) | (prop_id << 16)`, `node_id`, `arg0`, `arg1`), and a trailing UTF-8/binary data slab (`NS_CMD_FLAG_SLAB_PAYLOAD = 0x01`, `arg0 = offset`, `arg1 = byte_len`). Both C11 (`native/kernel/src/ns_kernel.c`) and TS (`packages/runtime/kernel/src/ring.ts`) perform CAS-guarded slab resets on drain and emit `OVERFLOW | SLAB_OVERFLOW` flags identically.

Consequence: Worker threads and main-thread JS batch arbitrary tree, layout, host, and UTF-8 string mutations lock-free and flush them in a single zero-copy `ns_kernel_flush()` call.

## ADR-007: MasonKit C ABI adapter and swappable zero-layout/zero-widget kernel boot

Status: Accepted (Phase 1).

Context: Most UI apps benefit from CSS Flexbox/Grid via MasonKit (`mason-core`), while minimal GPU/canvas/game apps should pay zero bytes and zero CPU for layout engines or standard widgets they never import.

Decision: Keep `ns_layout_vtable_t`, `ns_host_vtable_t`, and widget handlers (`0xA0..0xFF`) nullable and hot-swappable in `ns_kernel_t`. Implement `@ns-experiment/layout-mason` (`packages/layout/mason/core`) aligned byte-for-byte with MasonKit's CoW style buffer offsets (`style-keys.schema`) and C ABI (`ns_layout_mason.h/.c`), while proving zero-layout/zero-host/zero-widget boot in both CTest and Vitest.

Consequence: Layout engines (MasonKit, Yoga, or custom) and widgets remain decoupled plugins; canvas-only apps boot cleanly with `layout_vtable == NULL` and an empty widget registry.

## ADR-008: Zero-manifest Vite resolver and conditional legacy compat aliasing

Status: Accepted (Phases 1 & 3).

Context: Custom manifest blocks in `package.json` diverge from the npm/Vite ecosystem and require bespoke tooling; unconditional backward-compatibility shims bloat pure `@ns-experiment` apps.

Decision: Ban custom `ns` manifest fields across all `package.json` files. Infer platform support (`ios`, `android`, `macos`, `windows`, `linux`) solely from standard `package.json` `"exports"` conditions, platform-suffixed files (`*.<os>.*`), and `platforms/<os>` directories in `@ns-experiment/vite-plugin`. Assign deterministic widget opcodes (`0xA0..0xA2` core, `0xA3..0xFF` sorted plugins) and generate `virtual:ns-experiment/registry` exclusively for imported widgets/layouts. Alias `@nativescript/core` (and `@nativescript/core/*`) to `@ns-experiment/compat` only when legacy imports, dependencies, or `registerElement()` calls are detected.

Consequence: Pure `@ns-experiment` apps tree-shake `@ns-experiment/compat` to 0 bytes while legacy NativeScript plugins subclassing `View` work without manual wrappers.

## ADR-009: Dual native Node-API bindings (desktop `.node` addon and Android Prefab)

Status: Accepted (Phases 1–5).

Context: `@ns-experiment/kernel` must execute the exact same pure C11 `ns_kernel.c` binary ABI natively both in desktop Node.js CI/tooling and inside `@nativescript/android@9.1.3` on Android devices.

Decision: Ship a vendored-header Node-API v8 CMake `.node` addon (`native/kernel-napi`) linking against Node exports via MSVC `lib.exe` `.def` on Windows (and dynamic lookup on macOS/Linux) for real off-thread Worker SAB verification, alongside an Android CMake/NDK bridge (`apps/demo/App_Resources/Android/src/main/cpp/ns_android_napi_bridge.c`) linking against `@nativescript/android@9.1.3` Prefab `NativeScript::NativeScript` (`NapiRuntime.h`, `node_api.h`) and installing `globalThis.__nsExperimentNativeKernel`.

Consequence: Identical C11 `ns_kernel_flush()` zero-copy SAB execution is verified on both desktop Node v24 and live Android API 33 emulators with zero duplicated kernel logic.

## ADR-010: AOT IR emitters (Swift, Kotlin, C++) and Hybrid OTA lazy JS router

Status: Accepted (Phase 5).

Context: Production apps need the option to compile pure `@ns-experiment` screens ahead-of-time into native Swift/Kotlin/C++ (bypassing the SAB queue and JS VM startup) while still supporting instant JS/N-API over-the-air route overrides.

Decision: Define typed AOT IR (`AotIntrinsicOp`, `AotProgram`), lowering rules targeting `@nstudio/nativescript-compiler`, direct Swift/Kotlin/C++ emitters, and an `AotExecutionEngine` in `@ns-experiment/aot` verified for 100% behavioral/rect parity against Dynamic SAB mode. Pair this with `@ns-experiment/router-hybrid`, which hosts AOT screens and lazy-loaded JS/N-API OTA overrides over a single shared kernel `NodeId` tree without booting the JS runtime during pure-AOT navigation.

Consequence: Teams can ship Pure AOT, Dynamic N-API, or Hybrid OTA releases from the same flat `@ns-experiment` intrinsics with verified dual-mode parity.

## ADR-011: Zero-DOM real framework runtimes (Vue 3, React 18, Angular 22) on `@nativescript/android@9.1.3`

Status: Accepted (Phase 4/5 live Android verification).

Context: Framework adapters must run genuine production framework runtimes (not mock host shims) inside `@nativescript/android@9.1.3`'s pure V8 runtime with zero browser DOM (`window`/`document`), zero `zone.js`, and zero legacy `@nativescript/core` bootstrap, while supporting side-by-side APK installation per app.

Decision: Wire `@vue/runtime-core` (`createNsVueApp` + `createRenderer` + `queuePostFlushCb`), `react` + `react-reconciler` (`createNsReactRoot` + pure-V8 timer shim `ensureReactTimers`), and zoneless `@angular/core` (`bootstrapNsAngular` + `createEnvironmentInjector` + `createComponent` + `RendererFactory2` + `NsNativeSanitizer` + Ivy `signal()`/`computed()`) directly to `@ns-experiment/kernel` SAB intrinsics. Share multi-app Gradle staging and live emulator verification through `scripts/build-android-app.mjs` (wiring `collectAllJars` before `buildMetadata` when skipping `runSbg`, and substituting per-app `applicationId`/`namespace`/`app_name`) and `scripts/verify-android-app.mjs`.

Consequence: `apps/demo-vue` (`org.nativescript.experiment.vue`), `apps/demo-react` (`org.nativescript.experiment.react`), and `apps/demo-angular` (`org.nativescript.experiment.angular`) build cleanly and pass live reactive/state/signal + MasonKit + C11 N-API (`napi=true`) verification side-by-side on API 33 `emulator-5554`.

## ADR-012: Android MasonKit JNI Round-Trip Analysis, Off-Thread Layout Verdict, and Direct C11 -> Rust Roadmap

Status: **Partly superseded by ADR-013** (2026-12-12 methodology audit). The off-thread verdict stands. The "~51 ms is JNI round-trip cost" attribution, the "worker ran on a LITTLE core" cause, and the Tier 1/Tier 2 projections below are withdrawn: a JNI transition costs well under 1 us, so the 51 ms is MasonKit's whole per-node style flush, not crossings; CPU placement was never recorded; and the projections were built on that misattribution, used debug builds, and assumed Tier 2's lost features cost nothing. Kept for history.

Context: Interleaved 4-way Pixel 7 benchmarks (`benchmarks/run-pixel7-bench.mjs`, `n = 25` trials/app) showed `@ns-experiment` already matching or beating Pure Android Kotlin (`LinearLayout`) on 100-row batch updates (`3.79 ms` vs `4.21 ms`) and sitting within 57 us on single-node updates (`0.098 ms` vs `0.041 ms`), while fresh 500-view mounts were ~2.8x slower (`133.05 ms` vs `46.41 ms`). Phase profiling (`feat/off-thread-mason-layout`, `n = 15` paired trials/workload) isolated the real limiters on `mount500`: `viewOpsMs` (`49.0 ms`), `styleSyncMs` (`51.6 ms`), `applyMs` (`7.8 ms`), and Rust Taffy `computeMs` (`2.1 ms`).

Findings:
1. **Current MasonKit double-hop path:** `NsAndroidRuntime.kt` drives MasonKit's packaged Android AAR views (`MasonView`, `MasonTextView`, `MasonScroll`). Even though JS -> Kotlin is collapsed into 1 N-API + 1 `DirectByteBuffer` JNI call, Kotlin still crosses JNI into Rust `libmasonnative.so` for per-node allocation (`nativeNodeNew`), dirty style ByteBuffer flushes (`~51 ms` on 500 views), and `computeAndLayout()` (plus JNI callbacks back into Kotlin for `StaticLayout` text measurement).
2. **Off-thread Mason compute (`feat/off-thread-mason-layout`, `09c5707`):** Moving `nativeNodeComputeWithSizeAndLayoutInto` to a dedicated 2-slot double-buffered worker thread (with `ReentrantLock` + `Mason.inCompute` guard to fix `WeakHashMap` and `ViewRootImpl.onMeasure` races) cut the longest single UI-thread stall by 38-41% on 500-1,500 node reflows (`relayout1500` max stall `19.16 ms -> 11.36 ms`), but trimmed total UI CPU by only 7-14% and made end-to-end latency 1.3-2.2x slower (`relayout1500` `19.43 ms -> 36.97 ms`). Rust Taffy already runs in `0.93-2.43 ms` on the main BIG core, whereas Android's big.LITTLE scheduler ran the worker thread 7-8x slower (`12.15-19.58 ms`) on a LITTLE core; meanwhile 61% (`11.65 ms`) of `relayout1500` is Android's UI-thread `applyLayoutFlat` (`View.measure/layout`).
3. **Projected impact of calling `libmasonnative.so` directly from `ns_kernel.c` (Amdahl's-law estimate, not yet measured):**
   - **Tier 1 (C11 -> Rust directly, keeping `MasonView`/`MasonTextView`):** `mount100` ~14-17 ms, `mount500` ~60-72 ms (1.3-1.6x Kotlin), `batchUpdate100` ~2.5-3.1 ms (1.4-1.7x faster than Kotlin), `singleUpdate1` ~0.080-0.095 ms, `relayout1500` ~14-15 ms.
   - **Tier 2 (C11 -> Rust directly + thin plain Android `View`/`TextView` host shells with zero per-view `MasonView`/`Style`/`TextEngine` Kotlin objects):** `mount100` ~10-13 ms (~1.0-1.2x Kotlin), `mount500` ~44-56 ms (~1.0-1.2x Kotlin), `batchUpdate100` ~2.1-2.7 ms (1.6-2.0x faster than Kotlin), `singleUpdate1` ~0.070-0.085 ms, `relayout1500` ~12-14 ms.
   - **Cold start floor (`~410-450 ms`):** bounded by V8 isolate + `@nativescript/android` boot (~240 ms above bare Kotlin's `184 ms`); closing that gap requires the Pure AOT target (`@ns-experiment/aot`).

Decision: Keep Rust Taffy layout on the main thread on `main` (preserving `feat/off-thread-mason-layout` as a reference experiment), prioritize direct C11 -> `libmasonnative.so` C ABI integration (and optionally thin plain Android view shells) to remove the Kotlin <-> Rust JNI round-trip, and invest off-thread work in Worker-thread JS/SAB producers rather than offloading sub-3ms Rust Taffy solves.

Consequence: Future optimization work targets the measured bottlenecks (the ~51 ms Kotlin -> Rust style-sync JNI round-trip, ~49 ms view/style wrapper allocation, and ~11.7 ms `applyLayoutFlat` loop) instead of optimizing the 2 ms Rust solver.


## ADR-013: Methodology audit fixes (no dropped commands, read barrier, benchmark protocol v2)

Status: Accepted (2026-12-12).

Context: An audit of the v1 benchmarks and kernel found one correctness bug and several measurement flaws. `CommandProducer` ignored `ring.push()` returning `false`, so a frame larger than the ring (default 4,096 slots, about 90 benchmark rows) silently lost commands while `createNode` still returned IDs. v1 benchmarks used debug builds with the V8 inspector runtime, stopped `@ns-experiment`'s timer before Android's deferred measure/layout traversal, compared fixed-size text against re-measuring `WRAP_CONTENT` text, kept an invalid side (Core + MasonKit, 100 verification errors) in tables, pooled correlated samples, and ran over Wi-Fi ADB on a phone in use.

Decision:
1. **Never drop commands.** Every intrinsic checks the push result. `Kernel` drains synchronously when the ring or slab is full (safe: the batch replays inside the same UI-thread task, so no partial frame is drawn). A standalone/Worker `CommandProducer` blocks on `Atomics.wait(read_idx)` up to `backpressureTimeoutMs`. A payload that can never fit, or a consumer that never advances, throws `RingOverflowError`.
2. **Compat read barrier.** `View.getMeasuredWidth/Height`, `getActualSize`, and `getLocationInWindow` flush pending commands before reading (one atomic load when empty). Like legacy core, a read returns the last layout pass and does not force a new one.
3. **Hot paths.** `NsAndroidRuntime` uses a primitive open-addressing `NodeTable` instead of `ConcurrentHashMap<Int, NodeRecord>` (no key boxing, no lock striping; all access is on the UI thread), one slab `ByteBuffer` duplicate per batch instead of one per string, and applies the tree `computeAndLayout()` returns instead of re-exporting it via `attachAndApply()`. The React host keeps React's immutable props by reference (copy-on-write in `setProp`).
4. **Benchmark protocol v2** (`benchmarks/SPEC.md`, `benchmarks/run-bench-v2.mjs`): release builds only (runner rejects debuggable APKs); one spec with fixed-size text on every side; `frameMs` = synchronous work + UI-thread time of the next frame (Choreographer callback to post-`doFrame` message), so deferred traversal counts for everyone; `reportFullyDrawn()` for time to content; cross-side geometry parity within 1 dp; randomized interleaving; launch as the statistical unit (median of per-launch medians, bootstrap 95% CI, Mann-Whitney U); fixed-performance mode and thermal checks. Core + MasonKit is dropped: it failed its own verification and is not our runtime.

Consequence: v1 numbers in the README are withdrawn. v2 numbers replace them once measured on hardware. Open items moved to the roadmap: CPU-profile the MasonKit style flush, single-widget direct-Rust spike, layout container mapping with golden-geometry tests against real core, runtime CSS cascade package, full legacy `apps/automated` suite as the parity metric, auto-sized text benchmark variant.

## ADR-014: Drive MasonKit Through Android's Measure/Layout Pass; Correct the ADR-012 Bottleneck Attribution and Benchmark Method

Status: Accepted (measured on an arm64 Android emulator, `sdk_gphone16k_arm64`, density 3.0, 16 KB pages; not yet re-measured on Pixel 7).

Context: ADR-012 attributed ~51 ms of the 500-view mount to a Kotlin -> Rust "style sync" JNI round-trip and planned to bypass MasonKit's Android layer from C11. Re-profiling `bench-experiment` with opt-in per-phase timers (`adb shell setprop log.tag.NS_BENCH_PHASE DEBUG`) and `simpleperf` did not support that attribution. It also showed that the benchmark harness measured an unrealistic state.

Findings:
1. **Where `mount500` time goes (main thread, AOT-compiled, `simpleperf`):** `executeBatch` ~57% of main-thread samples. Inside it: MasonKit `TextEngine.warmMeasures` -> `prepareIfQualified` -> `prepare` (Kotlin text preparation: `getTextWidths`, font metrics, `PreparedText.nativePrepare`) ~20%; `TextView.<init>` ~10%; `applyLayoutFlat` ~5.5%; `addView`/`Node.appendChild` ~3%. Rust Taffy (`nativeComputeWithSizeAndLayoutInto`) is ~3%. The `inBatch = false` style flush is 0.5–10 ms, not ~51 ms: style setters write straight into MasonKit's shared native style buffer.
2. **Double layout per frame:** `BATCH_LAYOUT_COMPUTE` called `computeAndLayout(availDp * density)` + `attachAndApply()` by hand. Mason's root `View` was then `requestLayout`'d, and the next traversal ran `View.onMeasure` -> `computeAndLayout` -> `onLayout` -> `applyLayoutFlat` again. The size passed by hand (`round(dp) * density`) rarely equals the container's pixel size, so the compute cache missed. The traversal after a benchmark run spent 6–72 ms in `measure`.
3. **Benchmark method:** (a) The bench started before the host container's first layout pass, so every timed layout ran against a provisional size, and MasonKit deferred work for the not-yet-laid-out root. Waiting for the first layout raised `mount500` from ~25 ms to ~48 ms and `batchUpdate100` from ~0.8 ms to ~5.5 ms on the same build. (b) Timed regions stopped at `flush()`, so layout MasonKit requested for the next frame was never counted. The pure-Android baseline does count it, because it runs `measure()`/`layout()` synchronously. (c) APKs were debuggable, so app-side Kotlin (NsAndroidRuntime + the MasonKit AAR) ran in ART's debug interpreter with CheckJNI, while the baseline's `LinearLayout`/`TextView` are boot-image AOT code. (d) `libns_experiment_android.so` was not 16 KB aligned, which put the whole app into page-size compatibility mode on 16 KB devices (~20–25% slower mounts and updates there).

Decision:
- `NsAndroidRuntime.layoutRoot` lays out a Mason root through Android's own pass: `rootView.measure()`/`layout()` with the exact `MeasureSpec`s its container gives it (`ViewGroup.getChildMeasureSpec` over the container's laid-out size). MasonKit computes once in `onMeasure` and applies once in `onLayout`, and the next traversal hits the measure cache. Subtrees whose parent is a Mason `Element` keep the direct `computeAndLayout()` path. With the corrected harness this is performance-neutral on the emulator (in-batch work moves from the deferred traversal into the flush), but each frame now runs one compute and one apply, no matter how the dp size rounds.
- `NsAndroidRuntime.isHostLaidOut()` and `settleHostLayout()` are available to harnesses. The v2 protocol (ADR-013) already covers points 3a–3c: it starts after the first frame and `reportFullyDrawn()`, counts deferred traversal in `frameMs`, and only accepts release APKs, so `bench-experiment` keeps the v2 harness rather than adding `settleHostLayout()` to `syncMs`. `scripts/build-android-app.mjs --non-debuggable` builds a non-debuggable, `profileable` debug variant for `simpleperf`/Perfetto; `--release` builds are also `profileable`.
- The bridge links with `-Wl,-z,max-page-size=16384`.
- ADR-012's direct C11 -> Rust plan is deprioritized: the measured cost sits in MasonKit's Kotlin text preparation and view construction, which a C11 path would still have to replace, not in JNI crossings.

Consequence: the v1 README numbers were already withdrawn by ADR-013; the v2 Pixel 7 numbers predate this layout-pass change and are re-measured with it. Optimization work should target MasonKit text preparation (`TextEngine.prepare`/`warmMeasures`) and `TextView` construction.

## ADR-015: Keep Node-API + SAB Ring over V8 Fast API Calls for the UI Kernel

Status: Accepted (measured on Pixel 7, `arm64-v8a`, Android 17, `fixedPerformanceMode: enabled`, `thermalMax: 0`, release APKs, V8 14.9.207.39; reference experiment preserved on branch `exp/v8-fast-calls`).

Context: To test whether replacing Node-API (N-API v8) with direct V8 C++ bindings and V8 Fast API Calls (`v8::CFunction`, `v8::FastOneByteString`) improves UI performance, branch `exp/v8-fast-calls` implemented three paths over the exact same C11 kernel, 24-byte batch accumulator, and single-call JNI `executeBatch`: `napi-sab` (`main`), `v8-fast-sab` (V8 Fast Call `flush`/`getRect` over SAB), and `v8-fast-direct` (direct per-intrinsic V8 Fast Calls with no SAB ring), instrumented with C++ fast-call versus slow-fallback counters. Raw data: `benchmarks/results/v8-fast-exp-2026-12-18.{json,md}`.

Findings:
1. **Pure JS-to-C11 bridge microbenchmark (zero JNI or MasonKit, 5 launches x 25 interleaved rounds):** V8 Fast Calls are 2.86x to 5.56x faster on raw crossings and synchronous reads (`noop10k`: `23.89` ns N-API vs `16.02` ns V8 slow vs `8.35` ns V8 fast at 100% fast-call hits; `getRect1k`: `117.19` ns N-API vs `21.08` ns V8 fast at 100% fast-call hits). Direct V8 calls without a SAB ring are 1.51x to 3.35x faster than `napi-sab` on batched mutations (`mount500_bridge`: `338.75` us vs `224.53` us; `batch100_bridge`: `33.33` us vs `17.70` us, `10.70` us once TurboFan compiled; `batch100_flat_ascii`: `29.21` us vs `8.71` us). `v8-fast-sab` saved under 2% on `flush()` because it replaces only one crossing per frame.
2. **End-to-end Android UI v2 benchmark (10 randomized interleaved cold launches per side, `GEOM` parity `ok`, `0` verification errors):** No statistically significant difference on any workload (`mount100` `frameMs` `10.33` vs `9.91` ms, `p = 0.151`; `mount500` `41.79` vs `40.88` ms, `p = 0.070`; `batch100` `13.39` vs `13.00` ms, `p = 0.059`; `single1` `2.16` vs `2.21` ms, `p = 0.880`; time to content `139.5` vs `138.0` ms).
3. **Limiter and TurboFan behavior:** On `mount500`, the entire JS/SAB/N-API/C11 bridge takes `0.34` ms out of `41.8` ms (`0.8%`), while native view creation, MasonKit text preparation, and Android layout take the remaining `99%`. In V8 14.9, `v8::CFunction` fast calls run only after TurboFan compiles the call site; across all 10 end-to-end UI launches, `V8_FAST_STATS` recorded `0` fast calls and `36,871` slow calls.

Decision: Keep Node-API + SharedArrayBuffer on `main` as the UI kernel bridge. Preserve `exp/v8-fast-calls` as a reference branch. Reserve V8 Fast API Calls for high-frequency synchronous native paths inside the runtime (`@nativescript/android`) or Canvas/WebGL loops that cannot batch into a ring buffer.

Consequence: `@ns-experiment` keeps ABI stability across V8 upgrades, cross-engine portability (V8, JSC, Hermes, Node), and Worker-thread SAB support without sacrificing end-to-end UI speed.
