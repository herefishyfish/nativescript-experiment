# Legacy `@nativescript/core` Automated Test Parity Report

- **Generated at:** `2026-12-29T13:25:17.695Z`
- **Legacy reference:** `next/.ai/research/NativeScript/apps/automated/src`
- **Runner command:** `node scripts/legacy-parity-report.mjs`
- **Methodology:** Unmodified legacy suites from `@nativescript/core` `apps/automated/src` are executed directly in headless Vitest with `@nativescript/core` strictly isolated and aliased to `@ns-experiment/core` + `@ns-experiment/compat` (unimplemented `@nativescript/core/*` subpaths fail immediately and can never fall back to upstream `node_modules/@nativescript/core`), and `tk-unit` shimmed via `@ns-experiment/test-harness/tk-unit`. Suites whose tests all no-op behind iOS/Android platform guards are classified as `skipped (platform-native-ui)` rather than vacuous passes.

## Summary

| Metric | Count | Share |
| --- | ---: | ---: |
| **Total legacy suites discovered** | **95** | 100.0% |
| Registered in `test-runner.ts` (upstream enabled / commented) | 90 (85 / 5) | 94.7% |
| Standalone legacy suites (not in `test-runner.ts`) | 5 | 5.3% |
| **Passing (unmodified, 100% green)** | **55** | **57.9%** (76.4% of runnable) |
| **Failing (compat / runtime gaps)** | **17** | **17.9%** (23.6% of runnable) |
| **Skipped (platform / UI-native / upstream-disabled / live-network)** | **23** | **24.2%** |
| Passing tests / executed tests (in loaded suites) | 1368 / 1462 | 93.6% |
| Ported suites active in workspace `apps/automated/tests/` | 25 | — |
| **NativeScript 9.2 parity feature checks** | **4/4** | **100.0%** |

## NativeScript 9.2 Parity Checks

| Feature | Status | Test Suites |
| --- | --- | --- |
| CSS @layer cascade layers + !important reversal | **implemented & tested** | `packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts`, `packages/hosts/core/tests/css-layer-parity.spec.ts`, `apps/automated/tests/ns-9-2-parity-tests.ts` |
| CSS :root pseudo-class & memoized media-query / selector caching | **implemented & tested** | `packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts`, `packages/hosts/core/tests/css-layer-parity.spec.ts`, `apps/automated/tests/ns-9-2-parity-tests.ts` |
| Animation.rejectOnCancel | **implemented & tested** | `packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts`, `apps/automated/tests/ns-9-2-parity-tests.ts` |
| Spec-correct corner-shape & -ios-corner-shape: continuous | **implemented & tested** | `packages/runtime/compat/core/tests/ns-9-2-parity.spec.ts`, `apps/automated/tests/ns-9-2-parity-tests.ts` |

### Failure Breakdown

- **Module / export load failures (blocked before running tests):** 0
- **Loaded suites with runtime/assertion failures:** 17

### Skipped Breakdown

- `live-network-only`: 1
- `platform-native-ui`: 12
- `upstream-disabled`: 5
- `platform-ios-only`: 5

## Ranked Compat Backlog: Top Missing `@nativescript/core` Exports

_Counts reflect direct runtime (non-type-only) imports across failing legacy suites._

| Rank | Missing Export | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `@nativescript/core/ui/core/view/view-common::_rootModalViews` | 1 | `ui/styling/root-views-css-classes-tests.ts` |

## Ranked Compat Backlog: Top Missing `@nativescript/core/*` Subpath Modules

| Rank | Missing Subpath Module | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |

## Top Observed Vitest Load & Runtime Failure Signatures

| Rank | Failure Signature | Suites | Sample Error |
| ---: | --- | ---: | --- |
| 1 | `global:java` | 2 | testFileReadWriteBinary: ReferenceError: java is not defined |
| 2 | `global:org` | 1 | test_vertical_oriantation_creates_correct_native_view: ReferenceError: org is not defined |
| 3 | `typeerror:Cannot read properties of undefined (reading 'isHorizontalScrollBarEnabled')` | 1 | test_scrollView_horizontal_can_set_indicator_state: TypeError: Cannot read properties of undefined (reading 'isHorizontalScrollBarEnabled') |
| 4 | `typeerror:Cannot read properties of undefined (reading 'isVerticalScrollBarEnabled')` | 1 | test_scrollView_vertical_can_set_indicator_state: TypeError: Cannot read properties of undefined (reading 'isVerticalScrollBarEnabled') |
| 5 | `typeerror:Cannot read properties of undefined (reading 'layoutDirection')` | 1 | test_root_view_class_name_preserve_layout_direction_css_class: TypeError: Cannot read properties of undefined (reading 'layoutDirection') |
| 6 | `typeerror:Cannot read properties of undefined (reading 'orientation')` | 1 | test_modal_root_view_class_name_preserve_orientation_css_class: TypeError: Cannot read properties of undefined (reading 'orientation') |
| 7 | `typeerror:Cannot read properties of undefined (reading 'selectedViewController')` | 1 | testWhenNavigatingBackToANonCachedPageContainingATabViewWithAListViewTheListViewIsThere: TypeError: Cannot read properties of undefined (reading 'selectedViewController') |
| 8 | `typeerror:Cannot read properties of undefined (reading 'systemAppearance')` | 1 | test_modal_root_view_class_name_preserve_system_appearance_css_class: TypeError: Cannot read properties of undefined (reading 'systemAppearance') |
| 9 | `typeerror:Cannot read properties of undefined (reading 'width')` | 1 | testLoadFromBase64Encode_PNG: TypeError: Cannot read properties of undefined (reading 'width') |
| 10 | `typeerror:page.actionBar.nativeView.isShown is not a function` | 1 | test_ActionBarVisibility_Always_ShouldShownHiddenActionBar: TypeError: page.actionBar.nativeView.isShown is not a function |
| 11 | `typeerror:page.nativeViewProtected.getBackground is not a function` | 1 | test_page_backgroundColor: TypeError: page.nativeViewProtected.getBackground is not a function |
| 12 | `typeerror:scheduleRunnerStep is not a function` | 1 | test_AnimateExtent_Should_AcceptNumberValuesAsDip: TypeError: __vite_ssr_import_0__.scheduleRunnerStep is not a function |

## Passing Unmodified Legacy Suites

| Suite ID | Legacy File | Tests Passed | Notes |
| --- | --- | ---: | --- |
| `GLOBALS` | `globals/globals-tests.ts` | 10/10 | test-runner.ts |
| `DOM-NODE` | `debugger/dom-node-tests.ts` | 16/16 | test-runner.ts |
| `HTTP` | `http/http-tests.ts` | 44/44 | test-runner.ts |
| `XHR` | `xhr/xhr-tests.ts` | 33/33 | test-runner.ts |
| `PROFILING` | `profiling/profiling-tests.ts` | 11/11 | test-runner.ts |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | 12/12 | test-runner.ts |
| `APPLICATION` | `application/application-tests-common.ts` | 3/3 | common suite (platform-split) |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | 77/77 | test-runner.ts |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | 9/9 | test-runner.ts |
| `OBSERVABLE` | `data/observable-tests.ts` | 29/29 | test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | 10/10 | common suite (platform-split) |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | 55/55 | test-runner.ts |
| `XML-PARSER` | `xml-parser-tests/xml-parser-tests.ts` | 12/12 | test-runner.ts |
| `FORMATTEDSTRING` | `text/formatted-string-tests.ts` | 4/4 | test-runner.ts |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | 3/3 | test-runner.ts |
| `QUALIFIER-MATCHER` | `name-resolvers-tests/qualifier-matcher-tests.ts` | 17/17 | test-runner.ts |
| `MODULE-NAME-RESOLVER` | `name-resolvers-tests/module-name-resolver-tests.ts` | 5/5 | test-runner.ts |
| `WEAK-EVENTS` | `ui/core/weak-event-listener/weak-event-listener-tests.ts` | 10/10 | test-runner.ts |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | 4/4 | test-runner.ts |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | 2/2 | test-runner.ts |
| `DOCKLAYOUT` | `ui/layouts/dock-layout-tests.ts` | 15/15 | test-runner.ts |
| `WRAPLAYOUT` | `ui/layouts/wrap-layout-tests.ts` | 17/17 | test-runner.ts |
| `ABSOLUTELAYOUT` | `ui/layouts/absolute-layout-tests.ts` | 6/6 | test-runner.ts |
| `GRIDLAYOUT` | `ui/layouts/grid-layout-tests.ts` | 63/63 | test-runner.ts |
| `STACKLAYOUT` | `ui/layouts/stack-layout-tests.ts` | 19/19 | test-runner.ts |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | 95/95 | test-runner.ts |
| `STYLE-PROPERTIES` | `ui/styling/style-properties-tests.ts` | 116/116 | test-runner.ts |
| `FRAME` | `ui/frame/frame-tests-common.ts` | 6/6 | common suite (platform-split) |
| `VIEW` | `ui/view/view-tests-common.ts` | 79/79 | common suite (platform-split) |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | 8/8 | test-runner.ts |
| `STYLE` | `ui/styling/style-tests.ts` | 121/121 | test-runner.ts |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | 5/5 | test-runner.ts |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | 8/8 | test-runner.ts |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | 4/4 | test-runner.ts |
| `BUILDER` | `ui/builder/builder-tests.ts` | 7/7 | test-runner.ts |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | 22/22 | test-runner.ts |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | 1/1 | test-runner.ts |
| `IMAGE` | `ui/image/image-tests.ts` | 18/18 | test-runner.ts |
| `IMAGE-CACHE` | `ui/image-cache/image-cache-tests.ts` | 2/2 | test-runner.ts |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | 2/2 | test-runner.ts |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | 2/2 | test-runner.ts |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | 25/25 | test-runner.ts |
| `ROOT-LAYOUT` | `ui/root-layout/root-layout-tests.ts` | 4/4 | test-runner.ts |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | 5/5 | test-runner.ts |
| `CSS-ANIMATION` | `ui/animation/css-animation-tests.ts` | 35/35 | test-runner.ts |
| `TRANSITIONS` | `navigation/transition-tests.ts` | 3/3 | test-runner.ts |
| `NAVIGATION` | `navigation/navigation-tests.ts` | 15/15 | test-runner.ts |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | 3/3 | test-runner.ts |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | 6/6 | test-runner.ts |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | 6/6 | test-runner.ts |
| `CONSOLE (standalone)` | `console/console-tests.ts` | 5/5 | standalone |
| `FPS-METER (standalone)` | `fps-meter/fps-meter-tests.ts` | 1/1 | standalone |
| `TRACE (standalone)` | `trace/trace-tests.ts` | 3/3 | standalone |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | 5/5 | standalone |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | 9/9 | standalone |

## Partially Passing Suites (Loaded Successfully, Some Tests Failed)

| Suite ID | Legacy File | Passed / Total | First Failure |
| --- | --- | ---: | --- |
| `PLATFORM` | `platform/platform-tests.ts` | 2/3 | test_platform: Error: Expected Windows to equal iOS |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | 35/37 | testFileReadWriteBinary: ReferenceError: java is not defined |
| `TIMER` | `timer/timer-tests.ts` | 13/21 | test_clearTimeout_insideCallback: Error: Callback should be called |
| `IMAGE-SOURCE` | `image-source/image-source-tests.ts` | 19/20 | testLoadFromBase64Encode_PNG: TypeError: Cannot read properties of undefined (reading 'width') |
| `PROXY-VIEW-CONTAINER` | `ui/proxy-view-container/proxy-view-container-tests.ts` | 5/14 | test_add_children_to_attached_proxy: Error: No native view to assert |
| `SCROLL-VIEW` | `ui/scroll-view/scroll-view-tests.ts` | 20/25 | test_vertical_oriantation_creates_correct_native_view: ReferenceError: org is not defined |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | 21/24 | test_ActionBarVisibility_Always_ShouldShownHiddenActionBar: TypeError: page.actionBar.nativeView.isShown is not a function |
| `ROOT-VIEWS-CSS-CLASSES` | `ui/styling/root-views-css-classes-tests.ts` | 14/24 | test_modal_root_view_class_name_preserve_orientation_css_class: TypeError: Cannot read properties of undefined (reading 'orientation') |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | 2/3 | testWhenNavigatingBackToANonCachedPageContainingATabViewWithAListViewTheListViewIsThere: TypeError: Cannot read properties of undefined (reading 'selectedViewController') |
| `SLIDER` | `ui/slider/slider-tests.ts` | 24/29 | test_default_native_values: Error: Default native slider.value |
| `SWITCH` | `ui/switch/switch-tests.ts` | 5/9 | test_default_native_values: Error: Default native switch.checked |
| `PROGRESS` | `ui/progress/progress-tests.ts` | 7/9 | test_default_native_values: Error: Default native progress.value |
| `PAGE` | `ui/page/page-tests-common.ts` | 32/34 | test_WhenModalPageShownShowModalEventsRaisedOnRootModalTabView: Error: Single host frame should be instantiated at this point! |
| `LISTVIEW` | `ui/list-view/list-view-tests.ts` | 31/51 | test_layout_is_done_on_items_when_requested: Error: templateViews[0].measureCount |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | 3/5 | test_default_native_values: Error: Default native indicator.busy |
| `ANIMATION` | `ui/animation/animation-tests.ts` | 23/41 | test_AnimateBackgroundColor_ShouldThrow_IfNotValidColorStringOrColor: Error: Setting backgroundColor to a not valid color string or Color should throw. |
| `UTILS` | `utils/utils-tests.ts` | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |

## All Suites Classification

| Suite ID | File | Status | Tests | Primary Cause / Missing APIs |
| --- | --- | --- | ---: | --- |
| `GLOBALS` | `globals/globals-tests.ts` | **passed** | 10/10 | All tests passed unmodified |
| `DOM-NODE` | `debugger/dom-node-tests.ts` | **passed** | 16/16 | All tests passed unmodified |
| `PLATFORM` | `platform/platform-tests.ts` | **failed** | 2/3 | test_platform: Error: Expected Windows to equal iOS |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | **failed** | 35/37 | testFileReadWriteBinary: ReferenceError: java is not defined |
| `HTTP` | `http/http-tests.ts` | **passed** | 44/44 | All tests passed unmodified |
| `XHR` | `xhr/xhr-tests.ts` | **passed** | 33/33 | All tests passed unmodified |
| `FETCH` | `fetch/fetch-tests.ts` | **skipped** | — (~15) | live-network-only: Requires live external HTTP server (https://http-echo.nativescript.org) |
| `TIMER` | `timer/timer-tests.ts` | **failed** | 13/21 | test_clearTimeout_insideCallback: Error: Callback should be called |
| `PROFILING` | `profiling/profiling-tests.ts` | **passed** | 11/11 | All tests passed unmodified |
| `A11Y-PROPERTIES` | `accessibility/accessibility-properties-tests.ts` | **skipped** | — (~4) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | **passed** | 12/12 | All tests passed unmodified |
| `APPLICATION` | `application/application-tests-common.ts` | **passed** | 3/3 | All tests passed unmodified |
| `IMAGE-SOURCE` | `image-source/image-source-tests.ts` | **failed** | 19/20 | testLoadFromBase64Encode_PNG: TypeError: Cannot read properties of undefined (reading 'width') |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | **passed** | 77/77 | All tests passed unmodified |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | **passed** | 9/9 | All tests passed unmodified |
| `OBSERVABLE` | `data/observable-tests.ts` | **passed** | 29/29 | All tests passed unmodified |
| `ANIMATION-FRAME` | `animation-frame/animation-frame.ts` | **skipped** | — (~6) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | **passed** | 10/10 | All tests passed unmodified |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | **passed** | 55/55 | All tests passed unmodified |
| `BINDING-EXPRESSIONS` | `ui/core/bindable/binding-expressions-tests.ts` | **skipped** | — (~8) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `XML-PARSER` | `xml-parser-tests/xml-parser-tests.ts` | **passed** | 12/12 | All tests passed unmodified |
| `FORMATTEDSTRING` | `text/formatted-string-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `QUALIFIER-MATCHER` | `name-resolvers-tests/qualifier-matcher-tests.ts` | **passed** | 17/17 | All tests passed unmodified |
| `MODULE-NAME-RESOLVER` | `name-resolvers-tests/module-name-resolver-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `WEAK-EVENTS` | `ui/core/weak-event-listener/weak-event-listener-tests.ts` | **passed** | 10/10 | All tests passed unmodified |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `PROXY-VIEW-CONTAINER` | `ui/proxy-view-container/proxy-view-container-tests.ts` | **failed** | 5/14 | test_add_children_to_attached_proxy: Error: No native view to assert |
| `SCROLL-VIEW` | `ui/scroll-view/scroll-view-tests.ts` | **failed** | 20/25 | test_vertical_oriantation_creates_correct_native_view: ReferenceError: org is not defined |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | **failed** | 21/24 | test_ActionBarVisibility_Always_ShouldShownHiddenActionBar: TypeError: page.actionBar.nativeView.isShown is not a function |
| `XML-DECLARATION` | `xml-declaration/xml-declaration-tests.ts` | **skipped** | — (~75) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `DOCKLAYOUT` | `ui/layouts/dock-layout-tests.ts` | **passed** | 15/15 | All tests passed unmodified |
| `WRAPLAYOUT` | `ui/layouts/wrap-layout-tests.ts` | **passed** | 17/17 | All tests passed unmodified |
| `ABSOLUTELAYOUT` | `ui/layouts/absolute-layout-tests.ts` | **passed** | 6/6 | All tests passed unmodified |
| `GRIDLAYOUT` | `ui/layouts/grid-layout-tests.ts` | **passed** | 63/63 | All tests passed unmodified |
| `STACKLAYOUT` | `ui/layouts/stack-layout-tests.ts` | **passed** | 19/19 | All tests passed unmodified |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | **passed** | 95/95 | All tests passed unmodified |
| `SAFEAREALAYOUT` | `ui/layouts/safe-area-tests.ts` | **skipped** | — (~110) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-LISTVIEW` | `ui/list-view/list-view-safe-area-tests.ts` | **skipped** | — (~9) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-SCROLL-VIEW` | `ui/scroll-view/scroll-view-safe-area-tests.ts` | **skipped** | — (~13) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-REPEATER` | `ui/repeater/repeater-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-WEBVIEW` | `ui/web-view/web-view-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `ROOT-VIEWS-CSS-CLASSES` | `ui/styling/root-views-css-classes-tests.ts` | **failed** | 14/24 | exports: @nativescript/core/ui/core/view/view-common::_rootModalViews |
| `STYLE-PROPERTIES` | `ui/styling/style-properties-tests.ts` | **passed** | 116/116 | All tests passed unmodified |
| `FRAME` | `ui/frame/frame-tests-common.ts` | **passed** | 6/6 | All tests passed unmodified |
| `VIEW` | `ui/view/view-tests-common.ts` | **passed** | 79/79 | All tests passed unmodified |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | **passed** | 8/8 | All tests passed unmodified |
| `STYLE` | `ui/styling/style-tests.ts` | **passed** | 121/121 | All tests passed unmodified |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | **passed** | 8/8 | All tests passed unmodified |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `BUILDER` | `ui/builder/builder-tests.ts` | **passed** | 7/7 | All tests passed unmodified |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | **passed** | 22/22 | All tests passed unmodified |
| `BUTTON` | `ui/button/button-tests.ts` | **skipped** | — (~27) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LABEL` | `ui/label/label-tests.ts` | **skipped** | — (~45) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW` | `ui/tab-view/tab-view-tests.ts` | **skipped** | — (~1) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | **passed** | 1/1 | All tests passed unmodified |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | **failed** | 2/3 | testWhenNavigatingBackToANonCachedPageContainingATabViewWithAListViewTheListViewIsThere: TypeError: Cannot read properties of undefined (rea |
| `IMAGE` | `ui/image/image-tests.ts` | **passed** | 18/18 | All tests passed unmodified |
| `IMAGE-CACHE` | `ui/image-cache/image-cache-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `SLIDER` | `ui/slider/slider-tests.ts` | **failed** | 24/29 | test_default_native_values: Error: Default native slider.value |
| `SWITCH` | `ui/switch/switch-tests.ts` | **failed** | 5/9 | test_default_native_values: Error: Default native switch.checked |
| `PROGRESS` | `ui/progress/progress-tests.ts` | **failed** | 7/9 | test_default_native_values: Error: Default native progress.value |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `PAGE` | `ui/page/page-tests-common.ts` | **failed** | 32/34 | test_WhenModalPageShownShowModalEventsRaisedOnRootModalTabView: Error: Single host frame should be instantiated at this point! |
| `LISTVIEW` | `ui/list-view/list-view-tests.ts` | **failed** | 31/51 | test_layout_is_done_on_items_when_requested: Error: templateViews[0].measureCount |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | **failed** | 3/5 | test_default_native_values: Error: Default native indicator.busy |
| `TEXT-BASE` | `ui/text-base/text-base-tests.ts` | **skipped** | — (~2) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `TEXT-FIELD` | `ui/text-field/text-field-tests.ts` | **skipped** | — (~48) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TEXT-VIEW` | `ui/text-view/text-view-tests.ts` | **skipped** | — (~34) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LIST-PICKER` | `ui/list-picker/list-picker-tests.ts` | **skipped** | — (~19) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `DATE-PICKER` | `ui/date-picker/date-picker-tests.ts` | **skipped** | — (~28) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TIME-PICKER` | `ui/time-picker/time-picker-tests.ts` | **skipped** | — (~33) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `WEB-VIEW` | `ui/web-view/web-view-tests.ts` | **skipped** | — (~5) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | **passed** | 25/25 | All tests passed unmodified |
| `SEGMENTED-BAR` | `ui/segmented-bar/segmented-bar-tests.ts` | **skipped** | — (~20) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `ANIMATION` | `ui/animation/animation-tests.ts` | **failed** | 23/41 | test_AnimateBackgroundColor_ShouldThrow_IfNotValidColorStringOrColor: Error: Setting backgroundColor to a not valid color string or Color sh |
| `ROOT-LAYOUT` | `ui/root-layout/root-layout-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `CSS-ANIMATION` | `ui/animation/css-animation-tests.ts` | **passed** | 35/35 | All tests passed unmodified |
| `TRANSITIONS` | `navigation/transition-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `SEARCH-BAR` | `ui/search-bar/search-bar-tests.ts` | **skipped** | — (~6) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `NAVIGATION` | `navigation/navigation-tests.ts` | **passed** | 15/15 | All tests passed unmodified |
| `LIVESYNC` | `livesync/livesync-tests.ts` | **skipped** | — (~19) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | **passed** | 6/6 | All tests passed unmodified |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | **passed** | 6/6 | All tests passed unmodified |
| `UTILS` | `utils/utils-tests.ts` | **failed** | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |
| `CONSOLE (standalone)` | `console/console-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `FPS-METER (standalone)` | `fps-meter/fps-meter-tests.ts` | **passed** | 1/1 | All tests passed unmodified |
| `TRACE (standalone)` | `trace/trace-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | **passed** | 9/9 | All tests passed unmodified |

