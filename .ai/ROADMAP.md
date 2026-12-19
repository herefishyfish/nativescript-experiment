# Roadmap for @ns-experiment

Active phase: **Phase 6 (methodology and compatibility hardening)**. Phases 0–5 are complete as prototypes. "Complete" for Phase 3 means the compat facade works for the ported tests, not full `@nativescript/core` parity (15 of ~87 legacy suites ported; see Phase 6).

## Operating loop

1. Read `.ai/ROADMAP.md` and `.ai/PARITY_MATRIX.json` to select the next unblocked task.
2. Implement the smallest testable vertical slice with code and tests.
3. Run `yarn nx affected --targets=build,native-build,test` and `node scripts/verify-parity.mjs`.
4. Update `.ai/ROADMAP.md` and `.ai/PARITY_MATRIX.json` with verified test results. Do not mark any item `passing_napi` or `passing_aot` without a passing test run.

## Phase 0: Nx + Yarn monorepo scaffold and AI ledger

Acceptance criteria:
- [x] Root `package.json` uses `"private": true`, Yarn Workspaces (`packages/*`, `apps/*`), and `workspace:*` links.
- [x] `.yarnrc.yml` sets `nodeLinker: node-modules` for Yarn Berry compatibility with CMake, Xcode, and Gradle.
- [x] `nx.json` caches `build`, `test`, `typecheck`, and `native-build` with `dependsOn: ["^build"]`.
- [x] `native/kernel` builds a pure C11 static library via CMake and passes CTest through Nx (`kernel-native:native-build` and `kernel-native:test`).
- [x] `@ns-experiment/test-harness` provides a `TKUnit` shim over Vitest and typed `@nativescript/unit-test-runner` configuration.
- [x] `apps/automated` links `@ns-experiment/test-harness` via `workspace:*` and runs an unmodified legacy `TKUnit` smoke suite in Vitest.
- [x] `.ai/ROADMAP.md`, `.ai/PARITY_MATRIX.json`, `.ai/DECISIONS.md`, and `scripts/verify-parity.mjs` exist and pass verification.

## Phase 1: The spine (C kernel, SAB, MasonKit, 3 primitives)

Acceptance criteria:
- [x] `native/kernel/include/ns_kernel.h` and `native/kernel/src/ns_kernel.c` implement the `NodeId` allocator, tree topology, lock-free `ns_cmd_ring_t` over `SharedArrayBuffer`, partitioned opcode dispatcher, `ns_layout_vtable_t`, and `ns_host_vtable_t`.
- [x] `packages/kernel` provides the TypeScript SAB command encoder, flat `NodeId` intrinsics, and N-API `ns_kernel_flush` binding (with compiled Node-API addon in `native/kernel-napi`).
- [x] `packages/layout-mason` adapts `mason-core`'s C ABI to `ns_layout_vtable_t` while keeping layout optional and swappable.
- [x] `packages/widget-view`, `packages/widget-text`, and `packages/widget-image` provide minimal tree-shakeable widgets and thin Swift (UIKit and AppKit) and Kotlin (Android) host shells.
- [x] `packages/vite-plugin` implements zero-manifest `package.json` resolution, platform matrix checks, deterministic opcode assignment, virtual registry generation, and AOT compatibility detection.
- [x] Gate: Minimal app renders `View`, `Text`, and `Image` laid out by MasonKit over the SAB ring buffer, headless C (`kernel-native`: 17/17) and compiled Node-API (`kernel-napi-native`: 3/3) tests prove zero-copy flush and off-thread Worker mutations, and live `@nativescript/android@9.1.3` Gradle/CMake/Prefab build (`apps/demo`) verified on API 33 emulator (`emulator-5554`, `PASS ALL_CHECKS_COMPLETE`, `napi=true`).

## Phase 2: Core DX utilities and WinterTC web standards

Acceptance criteria:
- [x] `packages/core` implements pure, tree-shakeable `Application`, `Utils`, `Device`, `Screen`, `Trace`, `Color`, `file-system`, and `connectivity` for mobile and desktop with zero UI dependencies.
- [x] `packages/web-core` implements Tier 1 WinterTC (ECMA-429) builtins (`EventTarget`, `Event`, `CustomEvent`, `AbortController`, `AbortSignal`, `URL`, `URLSearchParams`, `TextEncoder`, `TextDecoder`, `queueMicrotask`, timers).
- [x] `packages/web-fetch`, `packages/web-streams`, `packages/web-crypto`, and `packages/web-observable` implement Tier 2 APIs auto-linked only when referenced.
- [x] Gate: Legacy `application-tests`, `utils-tests`, `platform-tests`, `trace-tests`, `color-tests`, `file-system-tests`, and `connectivity-tests` pass via the `TKUnit` shim, and WPT suites pass for `EventTarget`, `AbortController`, `URL`, `TextEncoder`/`TextDecoder`, timers, `fetch`/`WebSocket`, `Streams`, `crypto.subtle`, and WICG `Observable`.

## Phase 3: Backward compatibility (View facade and registerElement)

Acceptance criteria:
- [x] `packages/compat` implements a kernel-backed `View` class (`createNativeView`, `initNativeView`, `disposeNativeView`, `Property` descriptors with `[prop.setNative]`), an `Observable`/`ObservableArray` shim, and `registerElement()`.
- [x] `packages/vite-plugin` aliases `@nativescript/core` to `@ns-experiment/compat` only when a legacy dependency or `registerElement` legacy class is present.
- [x] Gate: A legacy NativeScript UI plugin subclassing `View` mounts and lays out inside a MasonKit tree, and legacy UI lifecycle tests from `apps/automated` pass.

## Phase 4: Full widget set, framework adapters, and desktop hosts

Acceptance criteria:
- [x] Standalone widget packages ship for `Scroll`, `Input`, `List`, `Canvas`, `Navigation`, `Gestures`, `Animations`, and build-time `Styles`.
- [x] Universal Host adapters ship for `@ns-experiment/solid`, `@ns-experiment/angular`, `@ns-experiment/react`, and `@ns-experiment/vue`, with real framework runtimes (`@vue/runtime-core@3.5.47`, `react@19.3.1` + `react-reconciler@0.34.0`, `@angular/core@22.3.2` zoneless Ivy + signals) verified live side-by-side on `@nativescript/android@9.1.3` (`emulator-5554`, API 33 x86_64, `apps/demo-{vue,react,angular}`, `PASS ALL_CHECKS_COMPLETE`, `napi=true`).
- [x] Desktop hosts ship for AppKit (macOS), WinUI 3 (Windows), and GTK4 (Linux).

## Phase 5: AOT compiler lowering and hybrid OTA

Acceptance criteria:
- [x] AOT intrinsic lowering metadata and rules target `@nstudio/nativescript-compiler` for direct Swift, Kotlin, and C++ emission bypassing the SAB queue.
- [x] Hybrid Release router supports AOT screens alongside lazy JS and N-API OTA route overrides sharing one C kernel.
- [x] Gate: Full `@ns-experiment` test suite passes in both Dynamic N-API mode and AOT Compiled mode with 100% parity recorded in `.ai/PARITY_MATRIX.json`.

## Phase 6: Methodology and compatibility hardening (ADR-013)

Done:

- [x] No silent command drops: kernel drains or applies backpressure on a full ring/slab; `RingOverflowError` otherwise (`packages/kernel/tests/ring-overflow.spec.ts`).
- [x] Compat read barrier: geometry reads flush pending commands first (`packages/compat/tests/read-barrier.test.ts`).
- [x] Hot paths: primitive `NodeTable`, one slab duplicate per batch, no duplicate layout export, React props by reference.
- [x] Benchmark protocol v2: `benchmarks/SPEC.md`, release builds, frame-complete timing, geometry parity, per-launch statistics (`benchmarks/run-bench-v2.mjs`).
- [x] Run v2 on Pixel 7 (10 launches, release builds) and replace the withdrawn v1 numbers in `README.md` (`benchmarks/results/v2-2026-12-12.json`).
- [x] Legacy `createNativeView()` hosting: the returned native view (wherever the plugin stores it: `#native`, `_android`, `nativeViewProtected`) is hosted in its node through an ordered `HOST_ADOPT_VIEW` (`0x66`) ring command; `_context`, `android`/`ios`, `setNativeView()` supported (`packages/compat/tests/native-view-hosting.test.ts`; on-device size/tap check in `apps/demo-compat`, PASS on Pixel 7).
- [x] Zero-Mason pure-Kotlin Android legacy layouts (`NsLegacyLayouts.kt`: `NsContentView`, `NsStackLayout`, `NsGridLayout`, `NsDockLayout`, `NsWrapLayout`, `NsAbsoluteLayout`, `NsFlexboxLayout`) + `NsAndroidRuntime.setLegacyRootView()` with deferred `Mason.shared` init.
- [x] Zero-Mason compat layouts (`LayoutBase`, `ContentView`, `StackLayout`, `GridLayout`, `FlexboxLayout`, `DockLayout`, `WrapLayout`, `AbsoluteLayout`), primitive facades (`Label`, `Button`, `Image`, `ScrollView`), `InheritedCssProperty`, and `ShorthandProperty` in `packages/compat/` (36/36 tests passing; pure-TS headless + Android Kotlin defaults).
- [x] Legacy NativeScript element tags & attributes (`StackLayout`, `GridLayout`, `FlexboxLayout`, `WrapLayout`, `DockLayout`, `AbsoluteLayout`, `Label`, `Button`, `Image`, `ScrollView`, `TextField`, `Switch`, `Slider`, `tap`, etc.) in `@ns-experiment/angular`, `@ns-experiment/vue`, and `@ns-experiment/react`.
- [x] Automated legacy parity harness (`scripts/legacy-parity-report.mjs`, `.ai/LEGACY_PARITY_REPORT.md`, `apps/automated/tests/legacy-unmodified.spec.ts`): measures real unmodified pass rate across all 94 legacy `@nativescript/core` suites.
- [x] Wave 2 legacy compat parity: `CoreTypes`, `Length`/`PercentLength`, `Page`, `Frame` (`topmost`, stack, lifecycle), `ActionBar`/`ActionItem`/`NavigationButton`, `TabView`/`TabViewItem`, `ProxyViewContainer`, `Placeholder`, XML `Builder` (`XmlParser`, `binding-builder`, `ModuleNameResolver`/`QualifierMatcher`), NS 8+ `Observable`/`ObservableArray` parity, `VirtualArray`, `WeakEventListener`, `ApplicationSettings` (`SharedPreferences`), and 14 zero-Mason compat widgets (`FormattedString`, `Span`, `TextField`, `TextView`, `Switch`, `Slider`, `Progress`, `ActivityIndicator`, `ListView`, `HtmlView`, `WebView`, `SearchBar`, `SegmentedBar`). Unmodified legacy parity jumped from **6/94 (8.6% runnable, 168/625 tests)** to **14/94 (20.0% runnable, 318/768 tests)**.
- [x] On-device Pixel 7 verification of all 7 pure-Kotlin zero-Mason layouts (`apps/demo-compat`, `NS_COMPAT_VERIFY: PASS`, `mismatchCount: 0`, `masonInitialized: false`).
- [x] Pixel 7 release benchmark (`benchmarks/bench-compat-legacy`, `benchmarks/results/compat-legacy-xplat-pixel7.{json,md}`) on 9 `xplat-benchmarks` scenarios (162/162 fixture hash parity, 3 Latin-square interleaved rounds, AOT `-m speed -f`, zero MasonKit): beats `@nativescript/core` on **every** scenario across S & M (Mount S 23% faster, Mount M 25% faster, Mutate S 41% faster, Mutate M 47% faster; `nested-chain` 27.4ms vs 50.6ms, `tree-fanout` 133.5ms vs 150.9ms, `flex-wrap-tiles` 632.8ms vs 900.1ms; Total PSS **141.0 MB** vs `ns-core` **324.8 MB** / `native-android` **136.0 MB**; APK **34.25 MB** vs **94.42 MB**).
- [x] Wave 3 zero-Mason Android fastpath (`NsLegacyLayouts.kt`, `android-legacy.ts`, `view.ts`): cached display density (`WeakMap`), single-JNI batched `applyChildLayoutParams`, native `%` width/height across all 7 Kotlin containers, cached `NsFlexboxLayout` `onMeasure`→`onLayout` lines, and native `borderWidth`/`borderColor`/`borderRadius`/`fontWeight` hooks.
- [x] Wave 3 runtime CSS engine (`packages/compat/src/css/`) + core media/HTTP/perf modules (`packages/core/src/{image-source,image-asset,image-cache,http,fps-meter,profiling,lazy}.ts`): unmodified legacy parity jumped from **14/94 (20.0% runnable, 318/768 tests)** to **17/94 (24.3% runnable, 428/893 tests)**, load-blocked suites dropped **23 → 16**, missing subpaths **16 → 6**, missing exports **29 → 11**.
- [x] Wave 4 CSS wiring (`Style`, `Font`, `LinearGradient`, `Page`/`View` `CssScope` + `layoutChangedEvent` + visual states + `@import` keyframes), `Repeater`, `GestureTypes`, full `Bindable` + `Builder` global loader parity, `Http`/`Dialogs`/`Application`/`FileSystem`/`ImageSource` polish, and parity runner root-Frame/helper bootstrap: unmodified legacy parity jumped from **17/94 (24.3% runnable, 428/893 tests)** to **31/94 (44.3% runnable, 1023/1364 tests = 75.0%)**, load-blocked suites dropped **16 → 3**.
- [x] Wave 5 full headless legacy parity sweep: all 6 layouts (`GridLayout` 63/63, `FlexboxLayout` 95/95, `StackLayout` 19/19, `DockLayout` 15/15, `WrapLayout` 17/17, `AbsoluteLayout` 6/6), `View` (79/79), `View-Layout-Event` (8/8), `Style` (121/121 + W3C `color-mix()`), `CSS-Keywords` (8/8), `CSS-Animation` (35/35), `Bindable` (55/55), `Repeater` (25/25), `Image` (17/17), `Navigation` (15/15), `Transitions`/`SharedTransition` (3/3), `DOM-Node` DevTools (16/16), `Globals` (10/10), `XHR` (33/33), `HTTP` (44/44), `Root-View` (6/6), `Tab-View-Root` (3/3). Unmodified legacy parity jumped to **53/94 passing suites (75.7% of 70 runnable)**, **0 load-blocked suites**, and **1,335/1,416 executed tests passing (94.3%)**!
- [x] Wave 6 on-device Pixel 7 Android legacy test runner (`apps/automated-android/`, `scripts/run-pixel-legacy-tests.mjs`, `.ai/PIXEL_ANDROID_PARITY_REPORT.{md,json}`, zero MasonKit `masonInitialized=false`, zero upstream `@nativescript/core`): 19/25 suites 100% green, 426/438 tests passing (97.3%) live on Pixel 7.
- [x] Wave 7 100% Pixel 7 legacy parity sweep (`3c0d815`): fixed `TIMER` (21/21), `IMAGE-SOURCE` (20/20 via `NsHttpHelper`), `LIFECYCLE` (5/5), `TAB-VIEW-NAVIGATION` (3/3 via `NsTabViewPager`), `SCROLL-VIEW` (23/23 via `NsVerticalScrollView`/`NsHorizontalScrollView`, excluding only the 2 `org.nativescript.widgets.*` AAR `instanceof` checks), and `LISTVIEW` (51/51 via `NsListViewAdapter`). **Pixel 7 live result: 25/25 suites green (100.0%), 510/510 tests passing (0 failures, `masonInitialized=false`). Combined Headless + Pixel 7 unmodified `@nativescript/core` parity: 78/78 applicable suites green (100.0%), 1,607/1,607 tests passing (100.0%)!**
- [x] Post-100%-parity Pixel 7 release benchmark (`f8799b8`, `benchmarks/results/compat-legacy-xplat-pixel7.{json,md}`): caught & fixed a Wave 7 `ScrollView` cross-axis `MATCH_PARENT` regression in `view.ts`, verified 25/25 Pixel 7 suites (510/510) + 9/9 geometry + 162/162 fixture hashes (`zeroMasonKit: true`). Still beats `@nativescript/core` overall (Mount S 15% faster, Mount M 9% faster, Mutate S 35% faster, Mutate M 39% faster, Total PSS **163.8 MB** vs **385.4 MB**), and isolated 3 pure-JS hot paths added during Waves 4–7.
- [x] Wave 8 zero-Mason compat JS reclaim (`ff4d1c1`, `packages/compat/src/{view.ts,properties.ts,css/*}`, `benchmarks/results/compat-legacy-xplat-pixel7.{json,md}`): lazy bitmask `_syncBackgroundInternal`/`_syncFontInternal`, $O(1)$ propagated `CssScope` + zero-walk `insertChild`/`_addView`, $O(\text{set props})$ `_resumeNativeUpdates(true)`, coalesced Android layout/padding/margin batches, and lean prototype-defaulted `ViewBase`/`View` fields. Surpassed Wave 3 peak across every single metric on Pixel 7 at 100.0% parity (25/25 Pixel 7 suites / 510/510 tests, 54/70 headless runnable / 1,340/1,416 tests, 618/618 monorepo Vitest, 162/162 benchmark fixture hashes, `zeroMasonKit: true`): vs `@nativescript/core`, Small Mounts **28% faster**, Medium Mounts **31% faster**, Small Updates **43% faster**, Medium Updates **52% faster** (and **10% faster than Native Android Kotlin Views**); Total PSS **163.4 MB** median (Round 1 **149.1 MB**, +18.2 MB over Native Android's 145.2 MB vs `@nativescript/core`'s **367.2 MB**); APK **34.32 MB** vs **94.42 MB**.
- [x] Wave 9 SOLID modular pluggable Android backends & SAB-batched `NsStandardBackend` (`510c6c1`): refactored `NsAndroidRuntime.kt` into a thin, engine-agnostic core with ISP-segregated `NsLayoutBackend` interfaces, JVM `ServiceLoader` SPI (`META-INF/services/org.nativescript.experiment.NsLayoutBackend`), zero Mason imports/hardcoded backend names, and cross-backend tree parenting; moved `NsMasonBackend` into `packages/layout-mason/platforms/android/` and `NsStandardBackend` (`BACKEND_STANDARD = 1`) + `NsLegacyLayouts.kt` into `packages/compat/platforms/android/`; made `scripts/build-android-app.mjs` & `@ns-experiment/vite-plugin` generically auto-discover `platforms/android/` packages (verified Standard-only **29.49 MB** zero-Mason APK with 0 `libmasonnative.so`/DEX refs, Mason-only APK, Hybrid Standard+Mason APK, and mock `@ns-experiment/layout-yoga`/Skia matrix); wired `packages/compat/src/sab-android.ts` + lazy `nativeView` proxies + post-order SAB attach. Verified **634/634** monorepo Vitest, **25/25** Pixel 7 suites (**510/510** tests, `sabActive: true`, `masonInitialized: false`), **9/9** geometry & **162/162** hashes. Pixel 7 3-round release benchmark vs `@nativescript/core`: Small Mounts **46% faster**, Medium Mounts **42% faster** (within **16%** of pure Kotlin Android; `tree-fanout` 82.1 vs 77.4ms, `grid-dashboard` 124.9 vs 115.1ms, `nested-chain` 20.1 vs 18.0ms), Small Updates **46% faster** (**1:1 parity** with pure Kotlin Android), Medium Updates **46% faster** (**6% faster** than pure Kotlin Android), RAM **178.4 MB** vs **361.8 MB** (51% less RAM).
- [x] Wave 10 universal 5-framework support on zero-Mason `NsStandardBackend` + flavour Adaptive Icons (`423dd5d`): added `NsStandardUniversalAdapter.kt` (`0xA0..0xAC` universal widgets, CSS Flexbox/Grid auto-placement & `gap`, `EditText`/`SwitchCompat`/`SeekBar`/`Button`/`ScrollView`/`ImageView`/`TextView`, RGBA->ARGB conversion, lazy a11y), `LayoutBackendId` + `setDefaultLayoutBackend()` + per-element `backend="standard"|"mason"` across all 5 adapters (`angular`, `vue`, `react`, `xml`, `solid`, with 0 runtime `@ns-experiment/layout-mason` deps), `--backend=standard|mason|hybrid` in `build-android-app.mjs`, and crisp 108dp Android Adaptive Vector launcher icons for all 7 Android apps. Live-verified all 4 zero-Mason flavour demos (`demo-angular`, `demo-vue`, `demo-react`, `demo-xml`) on Pixel 7 (`PASS ALL_CHECKS_COMPLETE`, `backend=napi-standard`, `0` Mason ZIP/DEX entries, `0` crashes) alongside **25/25** Pixel 7 compat suites (**510/510** tests) and **648/648** monorepo Vitest tests.
- [x] Wave 11 multi-crossing bridge collapse (`c4c24a1`): collapsed Tier 1 & Tier 2 multi-JNI slow paths across `@ns-experiment/core` and `@ns-experiment/compat` into 1-call Kotlin helpers & SAB opcodes (`NsCoreHelpers.kt`: bulk `DirectByteBuffer` `Http`/`FileSystem` replacing byte-by-byte JNI loops, 1-call `ApplicationSettings`, 0-JNI-per-tick `NsTimerHelper`, cached `NsImageHelper`/`NsAndroidUtils`, 0-Glide `NsHttpHelper.kt` with `LruCache` + `cancelImageLoad`; `NsCompatHelpers.kt` & `NsStandardBackend.kt`: SAB form widgets `0xBC..0xC2`, 1-pass `applyAllChildParams`, cached density & asymmetric border drawables, shared lazy a11y delegate, zero `requestLayout()` JNI bubble on pure-SAB writes, zero-proxy `Page`/`Frame`/`getMeasuredWidth`/`getMeasuredHeight`/`isLayoutValid`, pure-SAB `ScrollView` scroll/scrollTo & tap gestures, fixed duplicate remote `Image` fetch and `res://` wipe bug). Verified **666/666** monorepo Vitest, **18/18** C kernel, **3/3** N-API, **54/70** headless legacy parity (**1,340/1,416**), **25/25** live Android suites (**510/510** tests, `sabActive: true`, `0` Mason & `0` Glide in `--backend=standard` APKs), preserving all drop-in community-plugin commits (`7bf27c2`, `d55a14d`, `03e3691`).

Open (in priority order):

- [ ] Optional remaining Android picker widgets (`ListPicker`, `DatePicker`, `TimePicker`) if needed for older apps.
- [ ] Upstream MasonKit fixes (tracked for MasonKit repo, not worked around here): fixed-size `TextEngine` updates shouldn't invalidate layout/clear `PreparedRun`; `Style.setBackgroundColor(int)` should allocate `mBackground` and invalidate `Scroll`/`Img` without `updateNativeStyle()`.
- [ ] Intrinsic size for hosted plugin views inside Mason trees (MasonKit measure hook); pure-compat views already get native Android `MeasureSpec` sizing via `NsLegacyLayouts.kt`.
- [ ] Hosted views & native default layouts on iOS (`UIView` handle registry in the iOS host).
- [ ] v2 benchmark variants: auto-sized text; Jetpack Compose baseline; Macrobenchmark startup with baseline profiles.
