# NativeScript Experiment (`@ns-experiment`)

A modular, C11 micro-kernel rewrite of `@nativescript/core` built around two ideas:

1. **Modularity without monoliths.** Layout backends, native view hosts, widgets, accessibility, Web APIs, and JS frameworks plug in through C vtables, partitioned 8-bit opcodes, and standard JVM SPI (`META-INF/services`). If an app does not depend on a backend (such as MasonKit), the build does not compile or bundle its native libraries or classes.
2. **Collapsing the JS-to-native bridge.** Instead of crossing the bridge once per view or property mutation, JS writes 16-byte binary commands into a lock-free `SharedArrayBuffer` ring and drains an entire frame in **1 N-API call** and **1 `DirectByteBuffer` JNI batch**, materializing V8 `nativeView` proxies lazily only when user code or a plugin accesses them.

![Zero-copy SharedArrayBuffer micro-kernel pipeline](docs/assets/sab-kernel.gif)

---

## Current Status (Verified on Pixel 7 & Android 16)

All SAB runtime benchmarks below run normal JavaScript inside the V8 engine (`@nativescript/android@9.1.3` for historical baselines; the Android template is now on `@nativescript/android@9.2.0`). Pure-AOT zero-V8 Android release builds run via [`@nstudio/nativescript-compiler`](https://github.com/nstudio/nativescript-compiler) (see `apps/demo-aot` below).

- **Android `@nativescript/core` test parity (100% of applicable suites):**
  - **25/25 live Pixel 7 suites (510/510 tests)** passing with `sabActive = true` and **zero MasonKit** compiled into the APK ([`.ai/PIXEL_ANDROID_PARITY_REPORT.md`](.ai/PIXEL_ANDROID_PARITY_REPORT.md)).
  - **54/70 headless runnable suites (1,340/1,416 tests, 0 load-blocked)** passing in Vitest ([`.ai/LEGACY_PARITY_REPORT.md`](.ai/LEGACY_PARITY_REPORT.md)).
- **Monorepo verification (`scripts/verify-parity.mjs`):** **953/953** Vitest tests (132 suites across 44 projects), **20/20** C11 kernel CTest tests (4 suites), and **3/3** desktop N-API Worker addon tests.
- **Shared host and runtime updates:** `@ns-experiment/host` shares the kernel host protocol, prop codec, and CSS `@layer` parser across all five framework adapters. The `NSA1` animation engine runs over SAB opcodes `0x67` to `0x69` on Android `Choreographer` (`4.70x` to `19.35x` faster kickoff and `0%` jank on 40x5 retarget storms vs `@nativescript/core 9.1` on Pixel 7; see [`benchmarks/results/animations-head-to-head-pixel7.md`](benchmarks/results/animations-head-to-head-pixel7.md)). NativeScript 9.2 updates add CSS `@layer`, `rejectOnCancel`, `corner-shape`, AndroidX Fragments, native Toolbar, `0xA8` gestures, five universal core widget plugins (`TextView`, `Progress`, `WebView`, `BottomSheet`, `Picker`), and dual-mode routing, forms, SFCs, and Solid navigation.
- **Drop-in tarballs and release APK fix:** `scripts/pack-core-dropin.mjs` omits `masonkit-release.aar` by default (`--no-mason` default, `--with-mason` opt-in), dropping `@nativescript/core` from `5.95 MB` to `1.13 MB` (`1,182,011 bytes`) while bundling `widget-navigation` and `core` universal widget plugins. `scripts/pack-react-dropin.mjs` packs a `89.7 KB` (`91,851 bytes`) `react-nativescript` tarball with 0 `.aar`/`.so` files and 0 `@ns-experiment/*` runtime or `.d.ts` imports. Release builds now extract `libNativeScript.so` from `nativescript-optimized.aar` instead of `nativescript-optimized-with-inspector.aar` (`demo-compat` `arm64-v8a` release APK dropped from `29.58 MB` to `29.31 MB`, `30,738,052 bytes`, with 0 Mason and 0 Glide). `scripts/build-android-app.mjs --code-cache` enables `android.codeCache: true` in `assets/app/package.json`.
- **Pure-AOT zero-V8 Android builds (reusing `@nstudio/nativescript-compiler` directly + `--kit=experiment` perf overlays):** [`apps/demo-aot`](apps/demo-aot) compiles straight to native Kotlin via [`@nstudio/nativescript-compiler@9.2.0-alpha.57`](https://www.npmjs.com/package/@nstudio/nativescript-compiler) (`node scripts/build-android-aot.mjs apps/demo-aot --kit=experiment --build --audit`) with **zero custom compiler code**: **2.18 MB** release APK (**92.6% smaller** than single-ABI V8), **0 `.so` native libs** (`0` `libNativeScript.so`, `0` V8), and **0 `assets/app/bundle.js`**. Adding our 19 surgical, upstreamable `kit-android` perf overlays in [`packages/tooling/aot-kit-android`](packages/tooling/aot-kit-android) cuts `xplat-benchmarks` view-tree build time **6.5×–11.5×**, speeds up total 18-case suite wall time **30%** (`81.3 s -> 56.7 s`, **8% faster than `ns-core` V8** on API 36 emulator with ART `-m speed -f`), and trims RAM **31–35%** vs V8 (`117.5 MB` vs `170–180 MB`). The same `apps/demo-aot` source also bundles with Vite against `@ns-experiment/compat` for dynamic V8/SAB mode.
- **Dynamic Wire Registry & zero-config `node_modules` plugins:** New widgets and plugins register by name (`defineNativeWidget` + `NsWidgetPlugin` SPI) with **0 hardcoded opcode numbers** (up to **65,535 widgets × 65,535 props** inside the same 16-byte SAB slot, resolved once via 1-call boot handshake for V8/OTA/prebuilt AARs or deterministically at compile time for AOT). Proven live on Pixel 7 with zero-opcode `ListPicker`/`DatePicker`/`TimePicker` and standalone [`@ns-experiment/widget-collection-view`](packages/widgets/collection-view/core) (native `RecyclerView` with pre-compiled native templates, 0 JS/JNI calls per scroll frame, multi-column grids, and incremental diffs — auto-staged only when installed).
- **All 5 frameworks run on zero-Mason `standard` (or `mason`, or hybrid):** `demo-angular`, `demo-vue`, `demo-react`, and `demo-xml` all boot live on Pixel 7 on `NsStandardBackend` (`--backend=standard`) with **0** MasonKit entries in ZIP or DEX, per-element `backend="standard" | "mason"` mixing, and distinct Android Adaptive Vector flavour icons.
- **Modular Android backends verified across 4 APK compositions:**
  - **Standard-only** (`@ns-experiment/compat`): **29.56 MB** (`arm64-v8a` release), **0** `libmasonnative.so` / `masonkit` / `NsMasonBackend` / Glide entries in ZIP or DEX.
  - **Mason-only** (`@ns-experiment/layout-mason`): bundles `NsMasonBackend` + `masonkit-release.aar`.
  - **Hybrid Standard + Mason:** both backends coexist in one APK and can share one view tree.
  - **Third-party backends (e.g. Yoga / Skia):** zero-manifest `platforms/android/` + `META-INF/services` discovery verified in `@ns-experiment/vite-plugin` tests with zero changes to the C kernel, runtime, or build script.

---

## Benchmarks (Pixel 7, Release Builds on V8)

### 1. Standard Mobile Layouts (`@ns-experiment/compat` via SAB) vs `@nativescript/core` vs Pure Kotlin Android

Measured with [`benchmarks/run-compat-xplat-bench.mjs`](benchmarks/run-compat-xplat-bench.mjs) using the exact `xplat-benchmarks` seeded fixtures, painted-frame timing (`OnLayoutChangeListener` + next `Choreographer` frame), 3 interleaved Latin-square rounds, 3 warmup + 10 measured iterations per round, Android ART Java/Kotlin bytecode pre-compiled (`cmd package compile -m speed -f`, with JavaScript still running in V8), **162/162** fixture hash parity (0 mismatches), **9/9** geometry checks passed, and **zero MasonKit** in the APK. Raw data: [`benchmarks/results/compat-legacy-xplat-pixel7.md`](benchmarks/results/compat-legacy-xplat-pixel7.md).

**Overall summary vs `@nativescript/core`:**
- **Small mounts:** **43% faster** than Core (1.75×)
- **Medium mounts:** **43% faster** than Core (1.75×) — **within 14% of pure Kotlin Android**
- **Small updates / relayouts:** **42% faster** than Core — **within 4% of pure Kotlin Android**
- **Medium updates / relayouts:** **43% faster** than Core — **3% faster than pure Kotlin Android**
- **Memory (Median Total PSS):** **185.8 MB** vs **319.4 MB** Core (**42% less RAM**; pure Kotlin Android is **145.0 MB**)
- **Single-ABI `arm64-v8a` APK size:** **29.56 MB** vs ~**27.60 MB** Core single-ABI (`ns-core.apk` is 94.42 MB only because it bundles 4 ABIs; pure Kotlin Android is 1.95 MB)

**Size M Painted Medians (`ms`, lower is better):**

| Scenario | `@ns-experiment` (Standard SAB) | `@nativescript/core` | Pure Kotlin Android | vs Core |
| --- | ---: | ---: | ---: | --- |
| `nested-chain` | **19.9** | 52.1 | 18.2 | **62% faster** |
| `tree-fanout` | **81.2** | 151.5 | 77.5 | **46% faster** |
| `flex-wrap-tiles` | **592.7** | 925.5 | 434.0 | **36% faster** |
| `grid-dashboard` | **126.2** | 222.1 | 114.2 | **43% faster** |
| `text-flow` | **93.1** | 120.2 | 86.7 | **23% faster** |
| `styled-cards` | **158.8** | 275.7 | 131.4 | **42% faster** |
| `relayout-resize` (shrink / grow) | **23.6 / 12.0** | 33.1 / 23.2 | 21.5 / 10.8 | **29% / 48% faster** |
| `relayout-style` (restyle / restore) | **18.8 / 16.5** | 36.0 / 25.7 | 24.9 / 22.7 | **48% / 36% faster** |
| `insert-remove` (insert / remove) | **50.0 / 11.3** | 98.6 / 21.4 | 41.4 / 10.9 | **49% / 47% faster** |

### 2. MasonKit Backend (`@ns-experiment/layout-mason`) Benchmark (v2 Protocol)

Measured with [`benchmarks/run-bench-v2.mjs`](benchmarks/run-bench-v2.mjs) following [`benchmarks/SPEC.md`](benchmarks/SPEC.md) on Pixel 7 (`n = 10` randomized interleaved cold launches, fixed-size text, `0` verification errors, geometry parity within 1 dp). Raw data: [`benchmarks/results/v2-2026-12-12.json`](benchmarks/results/v2-2026-12-12.json) and post-ADR-014 [`v2-2026-12-13-layout-pass.json`](benchmarks/results/v2-2026-12-13-layout-pass.json).

| Metric (median of 10 launch medians, `ms`) | Pure Kotlin Android | `@ns-experiment` (Mason) | `@nativescript/core` 9.1 |
| --- | ---: | ---: | ---: |
| Time to content (`reportFullyDrawn`) | 88.5 | **154.0** | 313.5 |
| `mount100` (`frameMs`) | 5.7 | **10.3** | 28.1 |
| `mount500` (`frameMs`) | 29.4 | **52.4** | 145.0 |
| `batch100` (`frameMs`) | 5.5 | **13.9** | 16.1 |
| `single1` (`frameMs`) | 0.9 | 2.2 | **1.5** |

MasonKit mounts are **~2.7× faster than Core**, while paint/text-only updates (`batch100`, `single1`) are currently bottlenecked by upstream MasonKit calling `requestLayout()` on fixed-size background/text mutations and `TextEngine.prepare` overhead (profiled in [ADR-014](.ai/DECISIONS.md)).

### 3. Bridge & Threading Experiments (What Didn't Pay Off)

- **V8 Fast API Calls vs Node-API + SAB ([ADR-015](.ai/DECISIONS.md), [`v8-fast-exp-2026-12-18.md`](benchmarks/results/v8-fast-exp-2026-12-18.md)):** While V8 Fast Calls are 2.9–5.6× faster in raw JS↔C microbenchmarks, the entire JS/SAB/N-API/C11 bridge is only **0.34 ms out of 41.8 ms (<1%)** on `mount500`. End-to-end UI times showed no statistically significant gain (`p = 0.06–0.88`), so we kept **Node-API + SAB** for ABI stability and cross-engine portability.
- **Off-thread Rust Taffy layout ([ADR-012](.ai/DECISIONS.md), branch `feat/off-thread-mason-layout`):** Rust Taffy solves already take only `0.9–2.4 ms` on the main core; moving them to a worker thread hurt end-to-end latency by 1.3–2.2×.

---

## Architecture

### 1. Pure C11 Micro-Kernel & Lock-Free SAB Ring

The kernel ([`native/kernel/include/ns_kernel.h`](native/kernel/include/ns_kernel.h), [`native/kernel/src/ns_kernel.c`](native/kernel/src/ns_kernel.c)) is pure ISO C11 with zero external runtime dependencies.

- **Wire format (`ns_cmd_ring_t`):** 64-byte atomic header (`"NSK1"`), 16-byte command slots (`word0 = opcode | (flags << 8) | (prop_id << 16)`, `node_id`, `arg0`, `arg1`), and a trailing zero-copy UTF-8 string slab.
- **No dropped commands ([ADR-013](.ai/DECISIONS.md)):** Main-thread producers drain synchronously if the ring or slab fills; Worker producers wait on `Atomics.wait`; oversized payloads throw `RingOverflowError`.
- **Partitioned 8-bit opcodes:**

| Range | Subsystem | Role |
| --- | --- | --- |
| `0x00–0x1F` | Kernel | `NodeId` lifecycle, tree topology, `SET_ROOT`, `COMPUTE_LAYOUT` (`CREATE_NODE` `flags & 0xFF` carries `backendId`) |
| `0x20–0x5F` | Layout | Numeric style/layout props (`F32`, `I32`, `EDGES_F32`, `RESET`) |
| `0x60–0x9F` | Host & Lazy A11y | Background, opacity, visibility, clip, lazy a11y (`0x64`/`0x65`), `HOST_ADOPT_VIEW` (`0x66`) |
| `0xA0–0xFF` | Widgets & Plugins | All widget opcodes forwarded generically to the node's owning backend (`0xA0–0xAC` Mason/core widgets, `0xB0–0xBB` Standard mobile layouts & widgets) |

### 2. SOLID Pluggable Android Backends

```text
JS (SAB Ring)
  --[1 N-API call]--> C11 Kernel (ns_kernel.c + ns_android_napi_bridge.c)
  --[1 DirectByteBuffer JNI call]--> NsAndroidRuntime (thin, engine-agnostic dispatcher)
        ├── BACKEND_STANDARD (1): NsStandardBackend  (packages/runtime/compat/android/platforms/android)
        ├── BACKEND_MASON    (2): NsMasonBackend     (packages/layout/mason/core/platforms/android)
        └── BACKEND_YOGA     (3): future / custom backends via META-INF/services SPI
```

- **Engine-agnostic core runtime:** [`NsAndroidRuntime.kt`](apps/demo/App_Resources/Android/src/main/java/org/nativescript/experiment/NsAndroidRuntime.kt) has **zero** Mason imports and **zero** hardcoded backend names. It discovers compiled-in backends through standard JVM `ServiceLoader` (`META-INF/services/org.nativescript.experiment.NsLayoutBackend`) + `registerBackend()`, dispatches via O(1) 256-slot tables over segregated [`NsLayoutBackend.kt`](apps/demo/App_Resources/Android/src/main/java/org/nativescript/experiment/NsLayoutBackend.kt) capability interfaces, and supports **cross-backend parenting** (`attachExternalChild`) so Standard, Mason, and future Yoga views can share the same tree.
- **Two first-class layout models:**
  - **`standard` (`NsStandardBackend` + `NsLegacyLayouts.kt`):** NativeScript's mobile-first layouts (`StackLayout`, `GridLayout`, `FlexboxLayout`, `DockLayout`, `WrapLayout`, `AbsoluteLayout`, `ScrollView`, `ContentView`) and native widgets (`Label`, `Button`, `Image`, etc.) backed directly by pure-Kotlin Android `ViewGroup`s over the SAB ring, with lazy `nativeView`/`android` proxies and `HOST_ADOPT_VIEW` for custom `createNativeView()` plugins.
  - **`mason` (`NsMasonBackend`):** Web-style CSS Flexbox and CSS Grid backed by Rust Taffy (`masonkit-release.aar`).
- **Zero-manifest packaging:** [`scripts/build-android-app.mjs`](scripts/build-android-app.mjs) and [`@ns-experiment/vite-plugin`](packages/tooling/vite-plugin) walk `package.json` dependencies (no custom `ns` manifest) and stage `platforms/android/` sources, `.aar`s, `include.gradle`, and merged `META-INF/services` only for packages the app actually installs.

### 3. Framework Adapters & Lazy Accessibility

Five framework adapters compile down to flat `NodeId` SAB intrinsics with zero DOM shim and zero `zone.js`:

| Framework | Package | Runtime | Android Demo App |
| --- | --- | --- | --- |
| Angular 22 (zoneless) | `@ns-experiment/angular` | Ivy `Renderer2` + `signal()` + `@angular/router` | `apps/demo-angular`, `apps/demo-github-angular` |
| Vue 3 | `@ns-experiment/vue` | `@vue/runtime-core` custom renderer + stack router | `apps/demo-vue`, `apps/demo-podcast-vue` |
| React 19 (TSX) | `@ns-experiment/react` | `react-reconciler` custom host + `NavigationStack` | `apps/demo-react`, `apps/demo-bluesky-react` |
| NativeScript XML | `@ns-experiment/xml` | XML AST renderer + `Observable` `{{ bindings }}` + CSS | `apps/demo-xml` (18-page visual suite) |
| Solid | `@ns-experiment/solid` | Universal renderer + `NavigationStack` over SAB intrinsics | `apps/demo-markets-solid` |

- **Lazy native accessibility (`0x64` / `0x65`):** Unannotated views allocate zero accessibility metadata and attach zero `AccessibilityDelegate`s; annotated views share one stateless Kotlin delegate with zero JS callbacks during TalkBack traversal, attached retroactively if TalkBack turns on mid-session.
- **WinterTC Web Platform APIs (ECMA-429):** Split into tiny Tier 1 builtins (`@ns-experiment/web-core`) and on-demand Tier 2 packages (`web-fetch`, `web-streams`, `web-crypto`, `web-observable`).

### 4. Pure-AOT Release Builds (via `@nstudio/nativescript-compiler`) & Hybrid OTA

Rather than writing and maintaining a separate compiler, Pure-AOT Android builds reuse [`@nstudio/nativescript-compiler`](https://github.com/nstudio/nativescript-compiler) directly through [`scripts/build-android-aot.mjs`](scripts/build-android-aot.mjs) and [`packages/tooling/aot/src/nstudio-compiler.ts`](packages/tooling/aot/src/nstudio-compiler.ts). Apps written against standard `@nativescript/core` APIs (like [`apps/demo-aot`](apps/demo-aot)) work in both modes from one codebase:

- **Dynamic V8 / SAB mode:** Vite aliases `@nativescript/core` to `@ns-experiment/compat` (SAB micro-kernel + `NsStandardBackend` / `NsMasonBackend` + `NsWireRegistry`) for fast HMR, dynamic JS, and OTA.
- **Pure-AOT release mode:** `@nstudio/nativescript-compiler` (`ns-compiled --platform android --build`) compiles the app's XML, CSS, and TypeScript directly to Kotlin with **0 V8**, **0 `.so` native libs**, **0 `bundle.js`**, **2.15 MB** R8-shrunk APK, and **47.4 MB** Total PSS RAM.

[`@ns-experiment/router-hybrid`](packages/runtime/router-hybrid) (`dynamic-napi`, `pure-aot`, `hybrid-ota`) remains a Vitest prototype while Hybrid OTA tradeoffs are evaluated.

---

## Key Tradeoffs vs `@nativescript/core`

See [`.ai/DECISIONS.md`](.ai/DECISIONS.md) for the full ADR log (ADR-001 through ADR-015).

| Area | `@nativescript/core` | `@ns-experiment` | Tradeoff |
| --- | --- | --- | --- |
| Bridge & View Proxies | Synchronous JS↔Java/ObjC proxy calls per view and per property | Lock-free SAB ring drained in 1 N-API + 1 JNI batch; lazy `nativeView` proxies | **42–46% faster mounts & updates**, **51% less RAM**, Worker-thread ready; direct `view.android` reads trigger a sync flush + lazy proxy materialization. |
| Layout Engine | Monolithic built-in Java/ObjC layout passes | Pluggable SPI backends: `standard` (pure-Kotlin mobile layouts), `mason` (Rust CSS Flexbox/Grid), future `yoga`, or none | Pay only for the layout engine(s) you install; zero MasonKit bytes in standard-only APKs; mix engines in one tree if desired. |
| Accessibility | Eager delegates and wrappers on every view | Sparse native metadata + one shared stateless Kotlin delegate | Zero cost on unannotated views when TalkBack is off. |
| Web APIs & Core DX | Bundled globals and polyfills | Tree-shakeable `core` (`Application`, `Utils`, `Device`, `Screen`, `Http`, `FileSystem`) + tiered WinterTC packages | Smaller baseline bundles; apps opt into Tier 2 Web APIs via normal imports. |
| Platform Coverage | Mature Android + iOS | Android fully verified on Pixel 7 (100% Core test parity); iOS & desktop hosts are prototype shells | iOS native `NsStandardBackend` / `NsMasonBackend` parity is still ahead. |

---

## Repository Layout

```text
native/
  kernel/                 Pure ISO C11 micro-kernel (ns_kernel.h, ns_kernel.c) + CTest suite
  kernel-napi/            Desktop Node-API v8 CMake addon for Worker SAB verification
packages/
  kernel/                 TS SAB ring encoder/reader, NodeId intrinsics, N-API bridge
  core/                   Tree-shakeable Application, Utils, Device, Screen, Color, Http, FS, Connectivity
  compat/                 @nativescript/core API + SAB bridge (sab-android.ts) + Android NsStandardBackend & NsLegacyLayouts.kt
  layout-mason/           Opt-in MasonKit C ABI adapter + Android NsMasonBackend & masonkit-release.aar
  host/                   Shared kernel host protocol, prop codec, and CSS @layer parser
  angular/, vue/, react/, solid/, xml/    Framework adapters over flat SAB intrinsics
  vite-plugin/            Zero-manifest platform & native backend resolver, deterministic opcodes, conditional compat alias
  aot/, router-hybrid/    Typed AOT IR/emitters & Hybrid OTA router (Vitest prototype)
  web-core/, web-{fetch,streams,crypto,observable}/   Tiered WinterTC Web APIs
  widget-{view,text,image,scroll,input,list,collection-view,canvas,navigation,gestures,animations}/
  host-{macos,windows,linux}/                         Desktop host prototypes
apps/
  demo/                   Minimal kernel demo + engine-agnostic Android N-API bridge & NsAndroidRuntime.kt
  demo-{angular,vue,react,xml}/                       9-demo framework apps (18-page XML visual suite)
  demo-{github-angular,podcast-vue,markets-solid,bluesky-react}/  Flagship framework apps
  demo-aot/               Dual-mode Pure-AOT (@nstudio/nativescript-compiler) & compat demo app (2.15 MB zero-V8 APK)
  demo-compat/            Zero-Mason Standard layouts verification app
  automated/              Headless unmodified @nativescript/core test runner (Vitest)
  automated-android/      On-device Pixel 7 Android test runner (25/25 suites, 510/510 tests)
benchmarks/
  bench-compat-legacy/    xplat-benchmarks app on @ns-experiment/compat (Standard SAB, zero MasonKit)
  bench-experiment/       v2 benchmark app on @ns-experiment + MasonKit
  bench-core/             v2 baseline @nativescript/core 9.1 app
  bench-android-pure/     v2 pure Kotlin Android baseline
  run-compat-xplat-bench.mjs   3-round Latin-square xplat-benchmarks harness
  run-bench-v2.mjs             v2 10-launch hardware benchmark harness
```

---

## Getting Started & Verification

### Prerequisites

- Node.js 22+ with Corepack (`yarn@4.19.0`)
- CMake + C11 compiler (MSVC on Windows, Clang on macOS/Linux) for `native/kernel` and `native/kernel-napi`
- Android SDK, NDK `27.3.13750724`, and JDK 21 for Android builds

### Run Full Monorepo Verification

```bash
yarn install
node scripts/verify-parity.mjs
```

### Run `@nativescript/core` Compatibility Suites

```bash
# Headless unmodified @nativescript/core parity report (54/70 runnable suites, 1,340/1,416 tests)
node scripts/legacy-parity-report.mjs

# Live Android device suite (25/25 suites, 510/510 tests, zero MasonKit)
node scripts/run-pixel-legacy-tests.mjs <adb-serial>
```

### Build Android Apps & Run Benchmarks

```bash
# Build a Pure-AOT zero-V8 Android release APK via @nstudio/nativescript-compiler (~2.2 MB, 0 .so, 0 V8)
node scripts/build-android-aot.mjs apps/demo-aot --kit=experiment --build --audit

# Build a Standard-only release app (zero MasonKit, non-inspector runtime AAR; add --code-cache for V8 code cache)
node scripts/build-android-app.mjs apps/demo-compat --backend=standard --abis=arm64-v8a --release

# Build any framework demo on zero-Mason Standard backend (Angular, Vue, React, or XML)
node scripts/build-android-app.mjs apps/demo-angular --backend=standard --abis=arm64-v8a

# Build with MasonKit or Hybrid (both Standard + Mason registered via SPI)
node scripts/build-android-app.mjs apps/demo-angular --backend=mason --abis=arm64-v8a
node scripts/build-android-app.mjs apps/demo-compat --backend=hybrid --abis=arm64-v8a

# Run the 3-round xplat-benchmarks Pixel 7 suite
node benchmarks/run-compat-xplat-bench.mjs --serial <adb-serial> --install --verify
```
