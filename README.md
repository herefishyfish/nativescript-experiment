# NativeScript Experiment (`@ns-experiment`)

A modular, C11 micro-kernel rewrite of `@nativescript/core` built to test two ideas:

1. **Extensibility without monoliths.** Layout engines, native view hosts, widgets, accessibility, Web APIs, and JS frameworks plug in through C vtables and partitioned 8-bit opcodes. If an app does not import a subsystem, the bundle does not ship it and the runtime does not allocate it.
2. **Performance by collapsing the bridge.** Instead of crossing the JS-to-native bridge once per property or view mutation, frameworks write 16-byte binary commands into a lock-free `SharedArrayBuffer` ring and drain an entire frame in one N-API call and one `DirectByteBuffer` JNI batch.

![Zero-copy SharedArrayBuffer micro-kernel pipeline](docs/assets/sab-kernel.gif)

---

## Measured performance: Pure Android vs `@ns-experiment` vs `@nativescript/core`

All numbers below come from a 4-way interleaved 5-round benchmark (`benchmarks/run-pixel7-bench.mjs`) on a Pixel 7 (Tensor G2, 8 cores, `arm64-v8a`, Android 17) running `@nativescript/android@9.1.3`. Every app builds the identical 5-view-per-row layout (horizontal row, rounded accent badge, badge label, flex title, right-aligned value) and runs 25 measured trials (`n = 25`) across 5 alternating cold launches (`n = 5`).

| Metric | Pure Android Kotlin (`LinearLayout`) | `@ns-experiment` (C11 N-API + MasonKit) | `@nativescript/core` 9.1 (`GridLayout`) | `@nativescript/core` 9.1 + MasonKit* |
| --- | ---: | ---: | ---: | ---: |
| Debug APK size | **0.87 MB** | **38.38 MB** (`arm64-v8a`) | 102.66 MB (multi-ABI) | 115.95 MB (multi-ABI) |
| JS bundle size | 0 (no JS) | **25.5 kB** | 6.81 MiB | 8.53 MiB |
| Cold start to first paint (`n = 5` median) | **184 ms** (168–248) | **463 ms** (453–469) | 646 ms (629–956) | 746 ms (732–849) |
| Mount 100 nodes (`n = 25` median) | **10.69 ms** (6.94–40.15) | **28.64 ms** (24.35–62.00) | 44.38 ms (40.33–59.68) | 68.97 ms (55.25–102.05) |
| Mount 500 nodes (`n = 25` median) | **46.41 ms** (32.16–160.01) | **133.05 ms** (110.00–241.94) | 214.24 ms (195.13–243.25) | 275.49 ms (241.34–410.41) |
| Batch update 100 rows (`n = 25` median) | 4.21 ms (3.29–10.34) | **3.79 ms** (3.36–6.31) | 21.68 ms (18.07–28.94) | 49.50 ms (45.27–62.84) |
| Single label update in 500-node tree (`n = 25` median) | **0.041 ms** (0.030–0.123) | **0.098 ms** (0.072–0.269) | 0.548 ms (0.418–1.335) | 8.351 ms (7.910–10.520) |

*\*Pure Android, `@ns-experiment`, and `@nativescript/core` 9.1 all passed with `0` verification errors across all 25 trials. `@nativescript/core` 9.1 + MasonKit (`bench-core-mason`) ran all 25 trials but failed its `verifyRows` measured-height check (`errors = 100`) because its MasonKit wrapper defers Android `measuredHeight` updates; its timings are kept for reference.*

> **Note (ADR-013):** these numbers predate the harness fixes in [ADR-013](.ai/DECISIONS.md). They were measured on debuggable APKs, with the bench starting before the host's first layout pass and with layout deferred to the next frame excluded. Re-profiling also places the mount cost in MasonKit's Kotlin text preparation and view construction, not in a Kotlin -> Rust style-sync JNI round-trip. Treat the phase attribution below as superseded until the suite is re-run on Pixel 7.

Key takeaways against the Pure Android Kotlin ceiling:

- **Updates are at or near native speed.** `@ns-experiment` runs 100-row batch updates in **3.79 ms** (slightly ahead of Pure Android `LinearLayout`'s **4.21 ms** because fixed-size `MasonTextView` nodes skip full re-measure on text-only edits) and single-node updates in **0.098 ms** (57 µs above bare-metal Kotlin, 5.6x faster than `@nativescript/core` 9.1, and 85x faster than Core + MasonKit).
- **Fresh view mounts still carry ~2.7–2.9x overhead over Pure Android** (`133 ms` vs `46.4 ms` for 500 views). Phase profiling on Pixel 7 shows why: ~49 ms goes to `MasonView` / `MasonTextView` allocation and ~51 ms goes to syncing dirty styles across MasonKit's internal Kotlin-to-Rust JNI boundary, while Rust Taffy layout compute itself takes only **2.1 ms**.
- **In the live 9-demo Angular 22 app** (`apps/demo-angular`, 88 native nodes), initial mount flushes in ~2.6 ms and single signal updates flush in **39 µs**.

Re-run the 4-way Pixel 7 benchmark suite against a connected `arm64-v8a` device:

```bash
node benchmarks/run-pixel7-bench.mjs <adb-serial> 5
```

Build benchmark APKs with `--non-debuggable` (see `scripts/build-android-app.mjs`) and AOT-compile them after install (`adb shell cmd package compile -m speed -f <package>`). Set `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG` to log a per-phase breakdown of each native batch and of the host traversal.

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
4. Kotlin replays the batch on the Android UI thread inside a single `style.inBatch = true` window, calls `style.inBatch = false` once per dirty element, and runs Rust MasonKit layout (`computeAndLayout` + `attachAndApply`) only when geometry is dirty.

Fixed-size text updates and paint-only updates (color, opacity, background) skip full-tree layout completely, which is why single-label updates drop from 8.35 ms to 0.098 ms.

### Current Android MasonKit path (the remaining Kotlin <-> Rust JNI round-trip)

Our JS-to-Kotlin bridge is collapsed to 1 N-API call + 1 `DirectByteBuffer` JNI call per frame, **but the current Android host still incurs an internal MasonKit JNI round-trip**:

```text
JS (SAB)
  --[1 N-API]--> C11 kernel (ns_kernel.c)
  --[1 JNI DirectByteBuffer]--> Kotlin (NsAndroidRuntime.executeBatch)
  --[MasonKit JNI]--> Rust (libmasonnative.so: style sync + Taffy compute)
  --[JNI callback for auto-sized text]--> Kotlin (MeasureFunc / StaticLayout)
  --[return to Rust]--> Rust (export flat float layout tree)
  --[JNI return]--> Kotlin (applyLayoutFlat -> Android View.measure / layout)
```

This extra **C11 -> JNI (Kotlin) -> JNI (Rust) -> JNI (Kotlin)** round-trip exists today because `NsAndroidRuntime.kt` reuses MasonKit's packaged Android views (`MasonView`, `MasonTextView`, `MasonScroll`) from `masonkit-release.aar`. On a 500-view mount, syncing dirty style buffers across that Kotlin-to-Rust JNI hop accounts for ~51 ms of the 133 ms total.

Two follow-up findings from Pixel 7 profiling point to the next optimization frontier:

- **Eliminate the Kotlin <-> Rust hop in C11:** linking `libmasonnative.so`'s C ABI directly from `ns_kernel.c` would run style updates and Taffy layout in native C/Rust memory and cross JNI into Kotlin once with only the final Android View ops and computed rects.
- **Keep Rust Taffy on the main thread (for now):** on branch `feat/off-thread-mason-layout`, offloading `nativeNodeComputeWithSizeAndLayoutInto` to a double-buffered worker thread reduced the longest single UI stall by 38–41% on 500–1,500 node reflows, but made end-to-end latency 1.3–2.2x slower because Rust Taffy already takes only 0.9–2.4 ms on a big core (vs 11.7 ms in Android `applyLayoutFlat`) and ran 7–8x slower when Android scheduled the worker on a LITTLE core.

#### Projected headroom without the MasonKit JNI round-trip (estimates, not measured)

Based on the measured Pixel 7 phase breakdown (`mount500`: 49.0 ms view ops, 51.6 ms style sync across JNI, 2.1 ms Rust Taffy, 7.8 ms `applyLayoutFlat`), removing the Kotlin <-> Rust JNI round-trip projects to two realistic tiers (see [ADR-012](.ai/DECISIONS.md)):

| Metric | Pure Android Kotlin (measured) | `@ns-experiment` today (measured) | Est. Tier 1: C11 -> Rust directly (keep `MasonView`) | Est. Tier 2: C11 -> Rust + plain Android views | Next limiter |
| --- | ---: | ---: | ---: | ---: | --- |
| Cold start | **184 ms** | 463 ms | ~435–450 ms | ~410–435 ms | V8 + Android runtime boot (~240 ms; AOT target closes this) |
| Mount 100 views | **10.69 ms** | 28.64 ms | ~14–17 ms | ~10–13 ms | Android `View` / `TextView` constructors + `StaticLayout` |
| Mount 500 views | **46.41 ms** | 133.05 ms | ~60–72 ms | ~44–56 ms | Android `View` constructors (~35 ms) + `View.layout()` (~8 ms) |
| Batch update 100 rows | 4.21 ms | **3.79 ms** | ~2.5–3.1 ms | ~2.1–2.7 ms | 100 `TextView.setText` + `Drawable.setColor` calls |
| Single-node update | **0.041 ms** | 0.098 ms | ~0.080–0.095 ms | ~0.070–0.085 ms | 1 N-API + 1 JNI fixed crossing floor (~40 us) |
| Reflow 1,500 live views | *~12–16 ms (est.)* | 19.43 ms | ~14–15 ms | ~12–14 ms | Android `View.measure` / `layout` loop (11.7 ms) |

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

Every framework compiles down to the exact same flat `NodeId` intrinsics (`createNode`, `setStyleF32`, `setWidgetProp`, `setWidgetStringProp`, `flush`). Four adapters live in this repository with matching widget, CSS Grid, form control, and lazy accessibility support:

| Framework | Package | Runtime | Android 9-demo app | Bundle size |
| --- | --- | --- | --- | ---: |
| Angular 22 (zoneless) | `@ns-experiment/angular` | Ivy `Renderer2` + `signal()` + `@angular/router` | `apps/demo-angular` (`org.nativescript.experiment.angular`) | 574 kB |
| Vue 3 | `@ns-experiment/vue` | `@vue/runtime-core` custom renderer + Composition API | `apps/demo-vue` (`org.nativescript.experiment.vue`) | 163 kB |
| React 19 (TSX) | `@ns-experiment/react` | `react-reconciler` custom host + shallow style diffing | `apps/demo-react` (`org.nativescript.experiment.react`) | 256 kB |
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
| Framework support | Separate community renderer packages with diverging DOM shims | Thin, uniform adapters over identical SAB intrinsics (Angular 22, Vue 3, React 19, Solid) | New widgets and host features work in all four frameworks at once, but framework-specific CSS features (such as Angular scoped stylesheets) must compile down to numeric style props. |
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
  vite-plugin/          Zero-manifest platform resolver, deterministic opcodes, conditional compat alias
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

Each framework demo builds to its own Android package ID so you can install and compare Angular, Vue, and React side by side on the same device.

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
```

Install any generated APK on a connected device:

```bash
adb install -r apps/demo-angular/platforms/android/app/build/outputs/apk/debug/app-debug.apk
```
