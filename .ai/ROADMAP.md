# Roadmap for @ns-experiment

Active phase: Phases 0–5 verified complete (including live `@nativescript/android@9.1.3` N-API/CMake/Prefab verification on API 33 emulator `emulator-5554`).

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
- [x] Gate: Minimal app renders `View`, `Text`, and `Image` laid out by MasonKit over the SAB ring buffer, headless C (`kernel-native`: 17/17) and compiled Node-API (`kernel-napi-native`: 3/3) tests prove zero-copy flush and off-thread Worker mutations, and live `@nativescript/android@9.1.3` Gradle/CMake/Prefab build (`apps/android-demo`) verified on API 33 emulator (`emulator-5554`, `PASS ALL_CHECKS_COMPLETE`, `napi=true`).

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
- [x] Universal Host adapters ship for `@ns-experiment/solid`, `@ns-experiment/angular`, `@ns-experiment/react`, and `@ns-experiment/vue`, with real framework runtimes (`@vue/runtime-core@3.5.47`, `react@19.3.1` + `react-reconciler@0.34.0`, `@angular/core@22.3.2` zoneless Ivy + signals) verified live side-by-side on `@nativescript/android@9.1.3` (`emulator-5554`, API 33 x86_64, `apps/android-{vue,react,angular}`, `PASS ALL_CHECKS_COMPLETE`, `napi=true`).
- [x] Desktop hosts ship for AppKit (macOS), WinUI 3 (Windows), and GTK4 (Linux).

## Phase 5: AOT compiler lowering and hybrid OTA

Acceptance criteria:
- [x] AOT intrinsic lowering metadata and rules target `@nstudio/nativescript-compiler` for direct Swift, Kotlin, and C++ emission bypassing the SAB queue.
- [x] Hybrid Release router supports AOT screens alongside lazy JS and N-API OTA route overrides sharing one C kernel.
- [x] Gate: Full `@ns-experiment` test suite passes in both Dynamic N-API mode and AOT Compiled mode with 100% parity recorded in `.ai/PARITY_MATRIX.json`.
