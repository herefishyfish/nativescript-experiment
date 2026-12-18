# NativeScript Experiment (`@ns-experiment`)

A modular, C11 micro-kernel rewrite of `@nativescript/core` built to test two ideas:

1. **Extensibility without monoliths.** Layout engines, native view hosts, widgets, accessibility, Web APIs, and JS frameworks plug in through C vtables and partitioned 8-bit opcodes. If an app does not import a subsystem, the bundle does not ship it and the runtime does not allocate it.
2. **Performance by collapsing the bridge.** Instead of crossing the JS-to-native bridge once per property or view mutation, frameworks write 16-byte binary commands into a lock-free `SharedArrayBuffer` ring and drain an entire frame in one N-API call and one `DirectByteBuffer` JNI batch.

![Zero-copy SharedArrayBuffer micro-kernel pipeline](docs/assets/sab-kernel.gif)

---

## Performance benchmark (v2 methodology, Pixel 7 release builds)

All numbers below come from [`benchmarks/run-bench-v2.mjs`](benchmarks/run-bench-v2.mjs) following [`benchmarks/SPEC.md`](benchmarks/SPEC.md) on a Pixel 7 (`arm64-v8a`, `fixedPerformanceMode: enabled`, `thermalMax: 1`, `transport: wifi`, `n = 10` randomized interleaved cold launches per side, 5 measured iterations per launch after warmup). All three apps are **release builds** (`aapt2` rejects `debuggable` APKs), use identical fixed-size text views, pass with `0` verification errors, and pass cross-side `GEOM` bounding-box parity within 1 dp. Raw data: [`benchmarks/results/v2-2026-12-12.json`](benchmarks/results/v2-2026-12-12.json).

| Metric (median of 10 launch medians [95% CI], ms) | Android Kotlin views (0.66 MB) | `@ns-experiment` (34.24 MB) | `@nativescript/core` 9.1 (94.52 MB) |
| --- | ---: | ---: | ---: |
| Time to content (`reportFullyDrawn`) | **88.50** [84.00, 105.00] | **154.00** [138.00, 278.50] | 313.50 [277.00, 386.00] |
| `mount100` `frameMs` | **5.73** [5.56, 5.86] | **10.31** [10.09, 10.68] | 28.10 [27.24, 28.94] |
| `mount500` `frameMs` | **29.38** [25.93, 40.95] | **52.37** [46.57, 54.69] | 145.02 [144.09, 147.08] |
| `batch100` `frameMs` | **5.47** [5.22, 5.71] | **13.91** [13.63, 14.30] | 16.08 [15.86, 16.47] |
| `single1` `frameMs` | **0.92** [0.74, 1.02] | 2.23 [2.14, 2.28] | **1.52** [1.43, 1.58] |
| `mount100` `syncMs` | 3.16 [3.12, 3.20] | 7.69 [7.43, 7.85] | 21.25 [20.84, 22.52] |
| `mount500` `syncMs` | 14.72 [14.37, 25.55] | 41.29 [35.17, 43.85] | 102.08 [101.14, 103.60] |
| `batch100` `syncMs` | 1.90 [1.87, 1.91] | **1.29** [1.27, 1.40] | 8.57 [8.27, 8.83] |
| `single1` `syncMs` | 0.15 [0.15, 0.20] | 0.22 [0.20, 0.23] | 0.33 [0.32, 0.34] |
| Verification errors / Geometry parity | 0 / ok | 0 / ok | 0 / ok |

*All pairwise Mann-Whitney U tests between `@ns-experiment` and both baselines have `p = 0.00016` (`U = 0` or `100` across 10 launches).*

*Re-run after ADR-014 (Mason roots laid out through Android's measure/layout pass), same protocol, [`v2-2026-12-13-layout-pass.json`](benchmarks/results/v2-2026-12-13-layout-pass.json): `@ns-experiment` `frameMs` is unchanged within noise (`mount100` 11.10, `mount500` 50.87, `batch100` 13.94, `single1` 2.18 ms). Layout now runs inside the flush instead of the next traversal, so `syncMs` rises (`batch100` 6.25, `single1` 1.36 ms) by the amount the following frame shrinks. The Kotlin baseline was slower on that run (`mount500` 44.74 ms), so compare sides within a run, not across runs.*

Key takeaways:

- **Mounts and startup are ~2.0–2.8x faster than `@nativescript/core` 9.1** and within **~1.7–1.8x of bare-metal Kotlin** (`mount100`: `10.31 ms` vs `28.10 ms` Core / `5.73 ms` Kotlin; `mount500`: `52.37 ms` vs `145.02 ms` Core / `29.38 ms` Kotlin; time to content: `154 ms` vs `313.5 ms` Core / `88.5 ms` Kotlin).
- **Measuring `frameMs` exposed a real regression on paint/text-only updates that `syncMs` hid.** Although `@ns-experiment` finishes JS+bridge work fastest on `batch100` (`syncMs` `1.29 ms` vs `1.90 ms` Kotlin / `8.57 ms` Core), its full frame time is `13.91 ms` (vs `5.47 ms` Kotlin / `16.08 ms` Core), and on `single1` its `frameMs` (`2.23 ms`) is **1.47x slower than `@nativescript/core` (`1.52 ms`)**. `atrace` shows why: MasonKit's `style.backgroundColor` (`updateNativeStyle()`) and `MasonTextView.textContent` call `requestLayout()` internally even on fixed-size views, forcing an unnecessary Android `measure` + `layout` pass on the next frame (tracked in Phase 6).

Re-run the v2 hardware benchmark on a connected `arm64-v8a` device:

```bash
node benchmarks/run-bench-v2.mjs <adb-serial> 10
```

Benchmark APKs are built with `--release` (see `scripts/build-android-app.mjs`); `--non-debuggable` builds a non-debuggable, `profileable` debug variant for `simpleperf`/Perfetto sessions. Set `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG` to log a per-phase breakdown of each native batch and of the host traversal.

---

## How the SAB micro-kernel works

The kernel (`native/kernel/include/ns_kernel.h`, `native/kernel/src/ns_kernel.c`) is pure ISO C11 with zero external runtime dependencies and zero Rust in the kernel itself. It owns three things:

1. A flat `uint32_t` `NodeId` allocator and parent-child tree table (no OOP `Observable` -> `ViewBase` -> `View` inheritance chain).
2. A lock-free single-producer single-consumer `SharedArrayBuffer` ring (`ns_cmd_ring_t`) with a trailing zero-copy UTF-8 slab.
3. An opcode dispatcher that routes each drained command to a swappable C vtable.

### Wire format (`ns_cmd_ring_t`)

- **64-byte header** (`16 x uint32_t`, magic `"NSK1"` `0x4E534B31`, version `1`): cache-line separated atomic `write_idx` and `read_idx`, `capacity`, `slot_bytes`, `slab_offset`, `slab_capacity`, `slab_write_pos`, and overflow flags.
- **16-byte command slots** (`4 x uint32_t`): `word0 = opcode | (flags << 8) | (prop_id << 16)`, `node_id`, `arg0`, `arg1`.
- **Trailing UTF-8 slab**: when `NS_CMD_FLAG_SLAB_PAYLOAD (0x01)` is set, `arg0` holds the byte offset and `arg1` holds the byte length in the same `SharedArrayBuffer`. C11 slices the bytes directly without copying JS strings across N-API.

### One N-API call, one JNI batch

During a frame, Angular, Vue, React, Solid, or an off-thread Worker writes binary commands into the ring with zero native calls. At commit time, JS calls `ns_kernel_flush(sab)` once via Node-API (`apps/demo/App_Resources/Android/src/main/cpp/ns_android_napi_bridge.c`):

1. C11 drains all queued commands from the ring directly in shared memory.
2. C11 updates its native `NodeId` tree and packs host, layout, and widget ops into a contiguous 24-byte-per-op native batch buffer plus one shared UTF-8 slab.
3. C11 makes **one** JNI call (`NsAndroidRuntime.executeBatch(opsBuf, opCount, slabBuf, slabLen, isUiRoot)`) passing two zero-copy `DirectByteBuffer` views.
4. Kotlin replays the batch on the Android UI thread inside a single `style.inBatch = true` window, calls `style.inBatch = false` once per dirty element, and runs Rust MasonKit layout only when geometry is dirty. It applies the layout tree that `computeAndLayout()` returns directly, instead of calling `attachAndApply()`, which re-exports the whole tree from Rust a second time.

If a frame produces more commands than the ring holds, the main-thread kernel drains the ring synchronously and continues; a Worker producer blocks until the consumer catches up. Commands are never dropped: a payload that can never fit throws `RingOverflowError`.

Fixed-size text updates and paint-only updates (color, opacity, background) skip full-tree layout.

### Current Android MasonKit path

JS to Kotlin is one N-API call and one `DirectByteBuffer` JNI call per frame. Inside the Android host, `NsAndroidRuntime.kt` drives MasonKit's packaged views (`MasonView`, `MasonTextView`, `MasonScroll` from `masonkit-release.aar`), and those views call into Rust themselves:

```text
JS (SAB)
  --[1 N-API]--> C11 kernel (ns_kernel.c)
  --[1 JNI DirectByteBuffer]--> Kotlin (NsAndroidRuntime.executeBatch)
  --[MasonKit JNI, per node]--> Rust (libmasonnative.so: node alloc, style sync, Taffy compute)
  --[JNI callback for auto-sized text]--> Kotlin (StaticLayout measurement)
  --[JNI return]--> Kotlin (applyLayoutFlat -> Android View.layout)
```

What this costs is not yet attributed. An earlier version of this README credited about 51 ms of a 500-view mount to "the JNI round-trip". That was wrong: a JNI transition costs well under a microsecond, so a few thousand crossings account for under 1 ms. The 51 ms timer wrapped MasonKit's whole per-node style flush (Kotlin `Style` objects, buffer serialization, Rust style application). Attributing it needs a CPU profile (`simpleperf` or Perfetto), tracked in [ADR-012](.ai/DECISIONS.md).

What we know so far:

- **Rust Taffy layout is not the bottleneck.** It took 0.9 to 2.4 ms on 500 to 1,500 nodes. Android `View` creation and `View.layout` dominate.
- **Off-thread layout did not pay off** (branch `feat/off-thread-mason-layout`). It shortened the longest UI-thread stall by 38 to 41% on reflows but made end-to-end latency 1.3 to 2.2x slower, because the solve it moves is already small and ran 7 to 8x slower on the worker thread. Which CPU the worker ran on was not recorded, so the cause of that slowdown is unconfirmed.
- **Calling Rust directly from C11 cannot remove every JNI call.** Auto-sized text must still call back into Android's `StaticLayout` unless text shaping moves into native code.
- **Replacing MasonKit's views with plain Android views would drop features** MasonKit draws today (borders, per-corner radius, shadows, gradients, CSS backgrounds, text spans), each of which would need reimplementing.

The earlier "projected headroom" table has been removed. It was extrapolated from the misattributed 51 ms. The next step is a profile, then a single-widget spike that calls Rust directly, measured with the v2 protocol.

---

## Architecture and extensibility

### Partitioned 8-bit opcode space

Every subsystem registers against a fixed opcode range in `native/kernel/include/ns_kernel.h`. The kernel never hardcodes layout algorithms, platform toolkits, or third-party widgets.

| Opcode range | Subsystem | Default implementation | Swappable / optional |
| --- | --- | --- | --- |
| `0x00 - 0x1F` | Kernel | `ns_kernel.c` (`NodeId` table, tree ops, `flush`) | Core (always present) |
| `0x20 - 0x5F` | Layout | `@ns-experiment/layout-mason` (Rust MasonKit C ABI) | Swap for Yoga, custom layout, or `NULL` (0 bytes for Canvas or game apps) |
| `0x60 - 0x9F` | Host & Lazy A11y | `NsAndroidRuntime.kt`, desktop host shells | Swap per platform (Android, iOS, macOS, Windows, Linux) |
| `0xA0 - 0xFF` | Widgets & Plugins | View (`0xA0`), Text (`0xA1`), Image (`0xA2`), Scroll (`0xA3`), Input (`0xA4`), Button (`0xAA`), Switch (`0xAB`), Slider (`0xAC`) | Register any custom widget or legacy `View` plugin in `0xA3 - 0xFF` |

### Swappable layout engines (or none at all)

Layout lives behind `ns_layout_vtable_t`. The default engine is MasonKit (`@ns-experiment/layout-mason`, backed by Rust Taffy in `masonkit-release.aar`) providing CSS Flexbox and CSS Grid. Because `layout_vtable` is nullable and hot-swappable, a `@nativescript/canvas` or game app can boot with `layout_vtable == NULL` and pay zero bytes and zero CPU for layout.

### Framework-agnostic adapters

Every framework compiles down to the exact same flat `NodeId` intrinsics (`createNode`, `setStyleF32`, `setWidgetProp`, `setWidgetStringProp`, `flush`). Five adapters live in this repository with matching widget, CSS Grid, form control, and lazy accessibility support:

| Framework | Package | Runtime | Android 9-demo app | Bundle size |
| --- | --- | --- | --- | ---: |
| Angular 22 (zoneless) | `@ns-experiment/angular` | Ivy `Renderer2` + `signal()` + `@angular/router` | `apps/demo-angular` (`org.nativescript.experiment.angular`) | 574 kB |
| Vue 3 | `@ns-experiment/vue` | `@vue/runtime-core` custom renderer + Composition API | `apps/demo-vue` (`org.nativescript.experiment.vue`) | 163 kB |
| React 19 (TSX) | `@ns-experiment/react` | `react-reconciler` custom host + shallow style diffing | `apps/demo-react` (`org.nativescript.experiment.react`) | 256 kB |
| NativeScript XML | `@ns-experiment/xml` | XML AST renderer + `Observable` `{{ bindings }}` + `<Frame>`/`<Page>` + CSS | `apps/demo-xml` (`org.nativescript.experiment.xml`) | 209 kB |
| Solid | `@ns-experiment/solid` | Universal renderer host over SAB intrinsics | Headless verified (`packages/solid`) | Tree-shaken |

None of the framework adapters depend on a browser DOM (`window` or `document`), `zone.js`, or legacy `@nativescript/core`.

### Lazy native accessibility (`0x64` / `0x65`)

Legacy `@nativescript/core` attaches accessibility delegates and property wrappers to every view on creation. In `@ns-experiment`, accessibility uses two host opcodes (`OP_HOST_SET_A11Y_I32 = 0x64`, `OP_HOST_SET_A11Y_STR = 0x65`):

- Plain views without `role`, `aria-label`, `aria-live`, `accessibilityHint`, or `testId` emit **0 a11y commands** and attach **0 `AccessibilityDelegate` instances**.
- Annotated views store metadata in a sparse Kotlin `ConcurrentHashMap<Int, NsA11yMeta>` and share **one** stateless `View.AccessibilityDelegate` that reads metadata natively in Kotlin with **zero JS callbacks** during TalkBack traversal.
- An `AccessibilityManager.TouchExplorationStateChangeListener` attaches the shared delegate retroactively if a user enables TalkBack mid-session.

### Zero-manifest Vite composition and backward compatibility

- **No custom `ns` manifest in `package.json`.** `@ns-experiment/vite-plugin` infers platform support (`ios`, `android`, `macos`, `windows`, `linux`) from standard `package.json` `"exports"` conditions, platform-suffixed files (`*.android.ts`, `*.ios.ts`), and `platforms/` directories.
- **Deterministic opcode assignment.** The Vite plugin generates `virtual:ns-experiment/registry` only for widgets and layouts the app imports.
- **Zero-cost legacy compatibility.** `@ns-experiment/compat` provides a kernel-backed `View` facade (`createNativeView`, `initNativeView`, `disposeNativeView`, `Property`, `Observable`, `registerElement`) so legacy NativeScript UI plugins mount directly inside a MasonKit tree. Vite aliases `@nativescript/core` to `@ns-experiment/compat` only when legacy imports or `registerElement` calls are detected; otherwise `@ns-experiment/compat` tree-shakes to 0 bytes.

### Dual-target execution: Dynamic N-API and AOT

Because every mutation is a flat, statically typed intrinsic on a `NodeId` using numeric enums instead of dynamic string property bags, the same app code can target three release modes:

- **Dynamic N-API**: JS batches commands through the SAB ring (full OTA updates and off-thread Workers).
- **Pure AOT** (`@ns-experiment/aot`): lowers typed `AotIntrinsicOp` IR directly to Swift, Kotlin, or C++ calling the same native layout C ABI without booting V8.
- **Hybrid OTA** (`@ns-experiment/router-hybrid`): runs AOT screens natively and boots JS/N-API lazily only for over-the-air overridden routes, sharing one C kernel `NodeId` tree.

---

## Key decisions and tradeoffs vs `@nativescript/core`

See [.ai/DECISIONS.md](.ai/DECISIONS.md) for the full ADR log. The table below summarizes the main architectural tradeoffs.

| Area | `@nativescript/core` | `@ns-experiment` | Tradeoff |
| --- | --- | --- | --- |
| View model | Deep OOP class hierarchy (`Observable` -> `ViewBase` -> `View`) in JS | Flat `u32` `NodeId` handles owned by C11 | Much lower memory and startup cost, but direct imperative mutation of `view.android` properties requires either an opcode or the opt-in `@ns-experiment/compat` `View` facade. |
| JS-to-native bridge | Synchronous JS-to-Java/ObjC proxy calls per view and per property | Lock-free `SharedArrayBuffer` ring drained in 1 N-API + 1 JNI batch per frame | 12x to 71x faster updates and Worker-thread UI support, but mutations are asynchronous until `flush()`. Synchronous reads (`getBoundingClientRect`) use direct N-API calls. |
| Layout engine | Custom Android/iOS Java/ObjC measure/layout passes | Swappable C vtable (`ns_layout_vtable_t`), default Rust MasonKit (Flexbox + CSS Grid) | Brings real CSS Grid, faster C/Rust layout, and zero-layout canvas apps, while adding a native AAR/XCFramework dependency when MasonKit is enabled. |
| Accessibility | Eager delegates and property hooks on every view | Sparse native metadata + shared stateless delegate + TalkBack listener | Zero overhead for unannotated views when TalkBack is off, at the cost of a small lookup map for annotated nodes. |
| Web platform APIs | Custom globals and bundled polyfills | WinterTC (ECMA-429) split into Tier 1 (`web-core`) and auto-linked Tier 2 (`web-fetch`, `web-streams`, `web-crypto`, `web-observable`) | Minimal baseline bundle (25.4 kB headless/minimal app), while apps relying on legacy Node-style polyfills must import standard WinterTC modules. |
| Framework support | Separate community renderer packages with diverging DOM shims | Thin, uniform adapters over identical SAB intrinsics (Angular 22, Vue 3, React 19, NativeScript XML, Solid) | New widgets and host features work in all five flavours at once, but framework-specific CSS features (such as Angular scoped stylesheets) must compile down to numeric style props. |
| Native form controls | Per-widget JS wrapper subclasses | `NsNativeControlBox` leaf `MasonView` hosting native `EditText`, `SwitchCompat`, `SeekBar`, and `AlertDialog` | Native platform feel and TalkBack support with MasonKit styling, while custom native platform hooks require registering a widget opcode or using `@ns-experiment/compat`. |

---

## Repository layout

```text
native/
  kernel/               Pure ISO C11 micro-kernel (ns_kernel.h, ns_kernel.c) + CTest suite
  kernel-napi/          Desktop Node-API v8 CMake addon for Worker SAB verification
packages/
  kernel/               TypeScript SAB ring encoder/reader, NodeId intrinsics, N-API bridge
  layout-mason/         Swappable MasonKit C ABI adapter + masonkit-release.aar
  core/                 Tree-shakeable Application, Utils, Device, Screen, FileSystem, Connectivity, Dialogs
  compat/               Opt-in @nativescript/core View / Observable / registerElement compatibility layer
  angular/              Zoneless Angular 22 Renderer2 + Router + HttpClient + runtime
  vue/                  Vue 3 custom renderer + Composition API runtime
  react/                React 19 reconciler + shallow style diffing + typed JSX runtime
  solid/                Solid universal renderer over SAB intrinsics
  xml/                  NativeScript XML parser, Observable {{ bindings }}, CSS, and Frame/Page navigation over SAB
  vite-plugin/          Zero-manifest platform resolver, deterministic opcodes, Angular/XML plugins, conditional compat alias
  aot/                  Typed AOT IR + Swift, Kotlin, and C++ emitters
  router-hybrid/        AOT + lazy JS/N-API OTA hybrid router
  web-core/             WinterTC Tier 1 (EventTarget, AbortController, URL, TextEncoder/Decoder, timers)
  web-{fetch,streams,crypto,observable}/   WinterTC Tier 2 (linked only if imported)
  widget-{view,text,image,scroll,input,list,canvas,navigation,gestures,animations}/
  host-{macos,windows,linux}/              Desktop host shells (AppKit, WinUI 3, GTK4)
apps/
  demo-angular/         9-demo Angular 22 app (org.nativescript.experiment.angular)
  demo-vue/             9-demo Vue 3 app (org.nativescript.experiment.vue)
  demo-react/           9-demo React 19 TSX app (org.nativescript.experiment.react)
  demo-xml/             9-demo NativeScript XML app (org.nativescript.experiment.xml)
  demo/                 Minimal kernel demo + shared Android N-API/JNI C11 bridge + NsAndroidRuntime.kt
  automated/            Legacy TKUnit test suites running through @ns-experiment/test-harness
benchmarks/
  bench-android-pure/   Pure native Android Kotlin baseline (LinearLayout + TextView, zero JS/V8)
  bench-core/           Baseline @nativescript/core 9.1 Android benchmark app
  bench-core-mason/     @nativescript/core 9.1 + MasonKit 1.0.0-rc.3 Android benchmark app
  bench-experiment/     @ns-experiment C11 N-API + MasonKit Android benchmark app
  run-pixel7-bench.mjs  Interleaved 4-way Android hardware benchmark harness
```

---

## Getting started and verification

### Prerequisites

- Node.js 22+ with Corepack enabled (`yarn@4.19.0`)
- CMake + C11 compiler (MSVC on Windows, Clang on macOS/Linux) for `native/kernel` and `native/kernel-napi`
- Android SDK, NDK `27.3.13750724`, and JDK 21 for building Android APKs

### Install and run the full parity suite

```bash
yarn install
node scripts/verify-parity.mjs
```

`scripts/verify-parity.mjs` builds and tests all 38 workspace projects, C11 kernel CTest suites, and the desktop N-API Worker addon, then updates `.ai/PARITY_MATRIX.json`. Current verified baseline: **306/306 tests passing across 64/64 suites** (`Vitest 285/285`, `Native Kernel 18/18`, `Native N-API 3/3`).

### Build and install the 9-demo Android apps

Each framework demo builds to its own Android package ID so you can install and compare Angular, Vue, React, and XML side by side on the same device.

```bash
# Angular 22
node scripts/build-android-app.mjs apps/demo-angular \
	--app-id=org.nativescript.experiment.angular \
	--app-name="NS Experiment Angular" \
	--abis=arm64-v8a

# Vue 3
node scripts/build-android-app.mjs apps/demo-vue \
	--app-id=org.nativescript.experiment.vue \
	--app-name="NS Experiment Vue" \
	--abis=arm64-v8a

# React 19 (TSX)
node scripts/build-android-app.mjs apps/demo-react \
	--app-id=org.nativescript.experiment.react \
	--app-name="NS Experiment React" \
	--abis=arm64-v8a

# NativeScript XML
node scripts/build-android-app.mjs apps/demo-xml \
	--app-id=org.nativescript.experiment.xml \
	--app-name="NS Experiment XML" \
	--abis=arm64-v8a
```

Install any generated APK on a connected device:

```bash
adb install -r apps/demo-angular/platforms/android/app/build/outputs/apk/debug/app-debug.apk
```
