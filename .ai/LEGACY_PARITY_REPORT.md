# Legacy `@nativescript/core` Automated Test Parity Report

- **Generated at:** `2026-12-18T02:44:53.461Z`
- **Legacy reference:** `next/.ai/research/NativeScript/apps/automated/src`
- **Runner command:** `node scripts/legacy-parity-report.mjs`
- **Methodology:** Unmodified legacy suites from `@nativescript/core` `apps/automated/src` are executed directly in headless Vitest with `@nativescript/core` strictly isolated and aliased to `@ns-experiment/core` + `@ns-experiment/compat` (unimplemented `@nativescript/core/*` subpaths fail immediately and can never fall back to upstream `node_modules/@nativescript/core`), and `tk-unit` shimmed via `@ns-experiment/test-harness/tk-unit`. Suites whose tests all no-op behind iOS/Android platform guards are classified as `skipped (platform-native-ui)` rather than vacuous passes.

## Summary

| Metric | Count | Share |
| --- | ---: | ---: |
| **Total legacy suites discovered** | **94** | 100.0% |
| Registered in `test-runner.ts` (upstream enabled / commented) | 89 (83 / 6) | 94.7% |
| Standalone legacy suites (not in `test-runner.ts`) | 5 | 5.3% |
| **Passing (unmodified, 100% green)** | **14** | **14.9%** (20.0% of runnable) |
| **Failing (compat / runtime gaps)** | **56** | **59.6%** (80.0% of runnable) |
| **Skipped (platform / UI-native / upstream-disabled / live-network)** | **24** | **25.5%** |
| Passing tests / executed tests (in loaded suites) | 318 / 768 | 41.4% |
| Ported suites active in workspace `apps/automated/tests/` | 24 | — |

### Failure Breakdown

- **Module / export load failures (blocked before running tests):** 23
- **Loaded suites with runtime/assertion failures:** 33

### Skipped Breakdown

- `live-network-only`: 1
- `platform-native-ui`: 12
- `upstream-disabled`: 6
- `platform-ios-only`: 5

## Ranked Compat Backlog: Top Missing `@nativescript/core` Exports

_Counts reflect direct runtime (non-type-only) imports across failing legacy suites._

| Rank | Missing Export | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `ImageSource` | 4 | `http/http-tests.ts`, `image-source/image-source-tests.ts`, `ui/image/image-tests.ts` |
| 2 | `_rootModalViews` | 1 | `ui/styling/root-views-css-classes-tests.ts` |
| 3 | `@nativescript/core/ui/core/properties::_evaluateCssCalcExpression` | 1 | `ui/styling/style-tests.ts` |
| 4 | `addHeader` | 1 | `http/http-tests.ts` |
| 5 | `addTaggedAdditionalCSS` | 1 | `ui/styling/style-tests.ts` |
| 6 | `attachCSSInspectorCommandCallbacks` | 1 | `debugger/dom-node-tests.ts` |
| 7 | `attachDOMInspectorCommandCallbacks` | 1 | `debugger/dom-node-tests.ts` |
| 8 | `attachDOMInspectorEventCallbacks` | 1 | `debugger/dom-node-tests.ts` |
| 9 | `CssAnimationProperty` | 1 | `ui/view/view-tests-common.ts` |
| 10 | `disable` | 1 | `profiling/profiling-tests.ts` |
| 11 | `enable` | 1 | `profiling/profiling-tests.ts` |
| 12 | `Font` | 1 | `image-source/image-source-tests.ts` |
| 13 | `GestureTypes` | 1 | `ui/repeater/repeater-tests.ts` |
| 14 | `inputType` | 1 | `ui/dialogs/dialog-tests.ts` |
| 15 | `isRunning` | 1 | `profiling/profiling-tests.ts` |
| 16 | `LinearGradient` | 1 | `ui/slider/slider-tests.ts` |
| 17 | `profile` | 1 | `profiling/profiling-tests.ts` |
| 18 | `removeTaggedAdditionalCSS` | 1 | `ui/styling/style-tests.ts` |
| 19 | `Repeater` | 1 | `ui/repeater/repeater-tests.ts` |
| 20 | `requestInternal` | 1 | `http/http-tests.ts` |
| 21 | `resetProfiles` | 1 | `profiling/profiling-tests.ts` |
| 22 | `resolveFileNameFromUrl` | 1 | `ui/styling/style-tests.ts` |
| 23 | `SharedTransition` | 1 | `navigation/transition-tests.ts` |
| 24 | `start` | 1 | `profiling/profiling-tests.ts` |
| 25 | `stop` | 1 | `profiling/profiling-tests.ts` |
| 26 | `Style` | 1 | `ui/view/view-tests-common.ts` |
| 27 | `StyleScope` | 1 | `ui/animation/css-animation-tests.ts` |
| 28 | `time` | 1 | `profiling/profiling-tests.ts` |
| 29 | `timer` | 1 | `profiling/profiling-tests.ts` |

## Ranked Compat Backlog: Top Missing `@nativescript/core/*` Subpath Modules

| Rank | Missing Subpath Module | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `@nativescript/core/image-source` | 3 | `image-source/image-source-tests.ts`, `ui/image/image-tests.ts`, `ui/image-cache/image-cache-tests.ts` |
| 2 | `@nativescript/core/utils/lazy` | 2 | `xml-parser-tests/xml-parser-tests.ts`, `ui/image-cache/image-cache-tests.ts` |
| 3 | `@nativescript/core/application/helpers-common` | 1 | `ui/image/image-tests.ts` |
| 4 | `@nativescript/core/debugger/devtools-elements` | 1 | `debugger/dom-node-tests.ts` |
| 5 | `@nativescript/core/fps-meter` | 1 | `fps-meter/fps-meter-tests.ts` |
| 6 | `@nativescript/core/globals` | 1 | `globals/globals-tests.ts` |
| 7 | `@nativescript/core/http` | 1 | `http/http-tests.ts` |
| 8 | `@nativescript/core/http/http-request-internal` | 1 | `http/http-tests.ts` |
| 9 | `@nativescript/core/image-asset` | 1 | `image-source/image-source-tests.ts` |
| 10 | `@nativescript/core/profiling` | 1 | `profiling/profiling-tests.ts` |
| 11 | `@nativescript/core/ui/animation/keyframe-animation` | 1 | `ui/animation/css-animation-tests.ts` |
| 12 | `@nativescript/core/ui/core/view/view-common` | 1 | `ui/styling/root-views-css-classes-tests.ts` |
| 13 | `@nativescript/core/ui/image-cache` | 1 | `ui/image-cache/image-cache-tests.ts` |
| 14 | `@nativescript/core/ui/styling/font` | 1 | `ui/styling/style-properties-tests.ts` |
| 15 | `@nativescript/core/ui/styling/linear-gradient` | 1 | `ui/slider/slider-tests.ts` |
| 16 | `@nativescript/core/ui/styling/style-scope` | 1 | `ui/animation/css-animation-tests.ts` |

## Top Observed Vitest Load & Runtime Failure Signatures

| Rank | Failure Signature | Suites | Sample Error |
| ---: | --- | ---: | --- |
| 1 | `typeerror:Cannot read properties of undefined (reading 'currentPage')` | 17 | test_bind_NoSource_WillUse_BindingContext: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| 2 | `module:./layout-helper` | 5 | __suite_load__: Error: Cannot find module './layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated/src/ui/layouts/dock-layout-tests.ts |
| 3 | `global:java` | 2 | testFileReadWriteBinary: ReferenceError: java is not defined |
| 4 | `module:../layouts/layout-helper` | 2 | __suite_load__: Error: Cannot find module '../layouts/layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated/src/ui/scroll-view/scroll-view-tests.ts |
| 5 | `module:@nativescript/core/image-source` | 2 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/image-source |
| 6 | `typeerror:Cannot read properties of undefined (reading 'navigate')` | 2 | test_can_go_back: TypeError: Cannot read properties of undefined (reading 'navigate') |
| 7 | `global:XMLHttpRequest` | 1 | __suite_load__: ReferenceError: XMLHttpRequest is not defined |
| 8 | `module:./custom-transition` | 1 | __suite_load__: Error: Cannot find module './custom-transition' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated/src/navigation/transition-tests.ts |
| 9 | `module:@nativescript/core/debugger/devtools-elements` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/debugger/devtools-elements |
| 10 | `module:@nativescript/core/fps-meter` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/fps-meter |
| 11 | `module:@nativescript/core/globals` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/globals |
| 12 | `module:@nativescript/core/http` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/http |
| 13 | `module:@nativescript/core/profiling` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/profiling |
| 14 | `module:@nativescript/core/ui/core/view/view-common` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/core/view/view-common |
| 15 | `module:@nativescript/core/ui/image-cache` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/image-cache |
| 16 | `module:@nativescript/core/ui/styling/font` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/styling/font |
| 17 | `module:@nativescript/core/ui/styling/linear-gradient` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/styling/linear-gradient |
| 18 | `module:@nativescript/core/ui/styling/style-scope` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/styling/style-scope |
| 19 | `module:@nativescript/core/utils/lazy` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/utils/lazy |
| 20 | `typeerror:Application.addCss is not a function` | 1 | test_applies_css_changes_to_application_rules_before_page_load: TypeError: __vite_ssr_import_1__.Application.addCss is not a function |

## Passing Unmodified Legacy Suites

| Suite ID | Legacy File | Tests Passed | Notes |
| --- | --- | ---: | --- |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | 77/77 | test-runner.ts |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | 9/9 | test-runner.ts |
| `OBSERVABLE` | `data/observable-tests.ts` | 29/29 | test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | 10/10 | common suite (platform-split) |
| `FORMATTEDSTRING` | `text/formatted-string-tests.ts` | 4/4 | test-runner.ts |
| `QUALIFIER-MATCHER` | `name-resolvers-tests/qualifier-matcher-tests.ts` | 17/17 | test-runner.ts |
| `MODULE-NAME-RESOLVER` | `name-resolvers-tests/module-name-resolver-tests.ts` | 5/5 | test-runner.ts |
| `WEAK-EVENTS` | `ui/core/weak-event-listener/weak-event-listener-tests.ts` | 10/10 | test-runner.ts |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | 4/4 | test-runner.ts |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | 2/2 | test-runner.ts |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | 1/1 | test-runner.ts |
| `CONSOLE (standalone)` | `console/console-tests.ts` | 5/5 | standalone |
| `TRACE (standalone)` | `trace/trace-tests.ts` | 3/3 | standalone |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | 9/9 | standalone |

## Partially Passing Suites (Loaded Successfully, Some Tests Failed)

| Suite ID | Legacy File | Passed / Total | First Failure |
| --- | --- | ---: | --- |
| `PLATFORM` | `platform/platform-tests.ts` | 1/3 | test_platform: Error: Expected Windows to equal iOS |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | 34/37 | testFileReadWriteBinary: ReferenceError: java is not defined |
| `TIMER` | `timer/timer-tests.ts` | 12/21 | test_setTimeout: Error: Callback should be called! |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | 11/12 | testHasKey: Error: There is no key: boolKey |
| `APPLICATION` | `application/application-tests-common.ts` | 2/3 | testDisplayedEvent: Error: application.displayedEvent not fired |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | 26/55 | test_Binding_to_bindingContext_of_View: Error: Expected  to equal a |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | 2/3 | test_file_exists_on_folder: Error: File.exists() returned false for folder! |
| `PROXY-VIEW-CONTAINER` | `ui/proxy-view-container/proxy-view-container-tests.ts` | 0/14 | test_add_children_to_attached_proxy: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | 12/24 | test_actionItem_inherit_bindingContext: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | 2/95 | testFlexboxPage: Error: Failed to load component from module: ui/layouts/flexbox-layout-page |
| `FRAME` | `ui/frame/frame-tests-common.ts` | 1/6 | test_can_go_back: TypeError: Cannot read properties of undefined (reading 'navigate') |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | 0/8 | test_event_LayoutChanged_GetActualSize: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `STYLE` | `ui/styling/style-tests.ts` | 1/121 | test_css_dataURI_is_applied_to_backgroundImageSource: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | 0/5 | test_goToVisualState: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | 0/8 | test_value_after_initial: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | 0/4 | test_value_Inherited_after_unset: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `BUILDER` | `ui/builder/builder-tests.ts` | 3/7 | test_view_is_module_root_component: Error: Failed to load component from module: ui/builder/component-module |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | 0/22 | testPageWithXmlCssJs_NoQualifiers: TypeError: global.registerModule is not a function |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | 0/3 | testBackNavigationToTabViewWithNestedFramesShouldWork: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `SWITCH` | `ui/switch/switch-tests.ts` | 4/9 | test_default_native_values: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `PROGRESS` | `ui/progress/progress-tests.ts` | 4/9 | test_default_native_values: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | 0/2 | test_placeholder_creatingView: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `PAGE` | `ui/page/page-tests-common.ts` | 1/34 | test_AfterPageLoaded_is_called_NativeInstance_is_created: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | 3/5 | test_default_native_values: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | 1/2 | testLoadHTMLString: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | 1/25 | test_set_items_to_array_loads_all_items: TypeError: __vite_ssr_import_2__.Repeater is not a constructor |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | 0/5 | test_builder_sets_native_properties_once: Error: Failed to load component from module: ui/lifecycle/pages/page-one |
| `NAVIGATION` | `navigation/navigation-tests.ts` | 0/15 | test_backstackVisible: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | 2/3 | test_offset_zero_should_raise_same_events: AssertionError: expected [ [], [], [] ] to deeply equal [ Array(3) ] |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | 2/6 | test_reset_frame_to_frame: Error: Expected 2 to equal 1 |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | 0/6 | test_custom_component_rootview_css_applied: Error: Expected non-null value, received undefined |
| `UTILS` | `utils/utils-tests.ts` | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | 3/5 | test_DummyTestForSnippetOnly3: TypeError: __vite_ssr_import_0__.Dialogs.login is not a function |

## All Suites Classification

| Suite ID | File | Status | Tests | Primary Cause / Missing APIs |
| --- | --- | --- | ---: | --- |
| `GLOBALS` | `globals/globals-tests.ts` | **failed** | 0/~10 | modules: @nativescript/core/globals |
| `DOM-NODE` | `debugger/dom-node-tests.ts` | **failed** | 0/~16 | modules: @nativescript/core/debugger/devtools-elements; exports: attachCSSInspectorCommandCallbacks, attachDOMInspectorCommandCallbacks, attachDOMInspectorEventCallbacks |
| `PLATFORM` | `platform/platform-tests.ts` | **failed** | 1/3 | test_platform: Error: Expected Windows to equal iOS |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | **failed** | 34/37 | testFileReadWriteBinary: ReferenceError: java is not defined |
| `HTTP` | `http/http-tests.ts` | **failed** | 0/~45 | modules: @nativescript/core/http, @nativescript/core/http/http-request-internal; exports: ImageSource, addHeader, requestInternal |
| `XHR` | `xhr/xhr-tests.ts` | **failed** | 0/~33 | __suite_load__: ReferenceError: XMLHttpRequest is not defined |
| `FETCH` | `fetch/fetch-tests.ts` | **skipped** | — (~15) | live-network-only: Requires live external HTTP server (https://http-echo.nativescript.org) |
| `TIMER` | `timer/timer-tests.ts` | **failed** | 12/21 | test_setTimeout: Error: Callback should be called! |
| `PROFILING` | `profiling/profiling-tests.ts` | **failed** | 0/~13 | modules: @nativescript/core/profiling; exports: disable, enable, isRunning, profile, resetProfiles |
| `A11Y-PROPERTIES` | `accessibility/accessibility-properties-tests.ts` | **skipped** | — (~4) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | **failed** | 11/12 | testHasKey: Error: There is no key: boolKey |
| `APPLICATION` | `application/application-tests-common.ts` | **failed** | 2/3 | testDisplayedEvent: Error: application.displayedEvent not fired |
| `IMAGE-SOURCE` | `image-source/image-source-tests.ts` | **failed** | 0/~21 | modules: @nativescript/core/image-asset, @nativescript/core/image-source; exports: Font, ImageSource |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | **passed** | 77/77 | All tests passed unmodified |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | **passed** | 9/9 | All tests passed unmodified |
| `OBSERVABLE` | `data/observable-tests.ts` | **passed** | 29/29 | All tests passed unmodified |
| `ANIMATION-FRAME` | `animation-frame/animation-frame.ts` | **skipped** | — (~6) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | **passed** | 10/10 | All tests passed unmodified |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | **failed** | 26/55 | test_Binding_to_bindingContext_of_View: Error: Expected  to equal a |
| `BINDING-EXPRESSIONS` | `ui/core/bindable/binding-expressions-tests.ts` | **skipped** | — (~8) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `XML-PARSER` | `xml-parser-tests/xml-parser-tests.ts` | **failed** | 0/~12 | modules: @nativescript/core/utils/lazy |
| `FORMATTEDSTRING` | `text/formatted-string-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | **failed** | 2/3 | test_file_exists_on_folder: Error: File.exists() returned false for folder! |
| `QUALIFIER-MATCHER` | `name-resolvers-tests/qualifier-matcher-tests.ts` | **passed** | 17/17 | All tests passed unmodified |
| `MODULE-NAME-RESOLVER` | `name-resolvers-tests/module-name-resolver-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `WEAK-EVENTS` | `ui/core/weak-event-listener/weak-event-listener-tests.ts` | **passed** | 10/10 | All tests passed unmodified |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `PROXY-VIEW-CONTAINER` | `ui/proxy-view-container/proxy-view-container-tests.ts` | **failed** | 0/14 | test_add_children_to_attached_proxy: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `SCROLL-VIEW` | `ui/scroll-view/scroll-view-tests.ts` | **failed** | 0/~25 | __suite_load__: Error: Cannot find module '../layouts/layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/ |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | **failed** | 12/24 | test_actionItem_inherit_bindingContext: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `XML-DECLARATION` | `xml-declaration/xml-declaration-tests.ts` | **skipped** | — (~75) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `DOCKLAYOUT` | `ui/layouts/dock-layout-tests.ts` | **failed** | 0/~15 | __suite_load__: Error: Cannot find module './layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated |
| `WRAPLAYOUT` | `ui/layouts/wrap-layout-tests.ts` | **failed** | 0/~17 | __suite_load__: Error: Cannot find module './layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated |
| `ABSOLUTELAYOUT` | `ui/layouts/absolute-layout-tests.ts` | **failed** | 0/~6 | __suite_load__: Error: Cannot find module './layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated |
| `GRIDLAYOUT` | `ui/layouts/grid-layout-tests.ts` | **failed** | 0/~62 | __suite_load__: Error: Cannot find module './layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated |
| `STACKLAYOUT` | `ui/layouts/stack-layout-tests.ts` | **failed** | 0/~19 | __suite_load__: Error: Cannot find module './layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/automated |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | **failed** | 2/95 | testFlexboxPage: Error: Failed to load component from module: ui/layouts/flexbox-layout-page |
| `SAFEAREALAYOUT` | `ui/layouts/safe-area-tests.ts` | **skipped** | — (~110) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-LISTVIEW` | `ui/list-view/list-view-safe-area-tests.ts` | **skipped** | — (~9) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-SCROLL-VIEW` | `ui/scroll-view/scroll-view-safe-area-tests.ts` | **skipped** | — (~13) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-REPEATER` | `ui/repeater/repeater-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-WEBVIEW` | `ui/web-view/web-view-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `ROOT-VIEWS-CSS-CLASSES` | `ui/styling/root-views-css-classes-tests.ts` | **failed** | 0/~24 | modules: @nativescript/core/ui/core/view/view-common; exports: _rootModalViews |
| `STYLE-PROPERTIES` | `ui/styling/style-properties-tests.ts` | **failed** | 0/~126 | modules: @nativescript/core/ui/styling/font |
| `FRAME` | `ui/frame/frame-tests-common.ts` | **failed** | 1/6 | test_can_go_back: TypeError: Cannot read properties of undefined (reading 'navigate') |
| `VIEW` | `ui/view/view-tests-common.ts` | **failed** | 0/~79 | exports: CssAnimationProperty, Style |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | **failed** | 0/8 | test_event_LayoutChanged_GetActualSize: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `STYLE` | `ui/styling/style-tests.ts` | **failed** | 1/121 | exports: @nativescript/core/ui/core/properties::_evaluateCssCalcExpression, addTaggedAdditionalCSS, removeTaggedAdditionalCSS, resolveFileNameFromUrl |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | **failed** | 0/5 | test_goToVisualState: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | **failed** | 0/8 | test_value_after_initial: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | **failed** | 0/4 | test_value_Inherited_after_unset: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `BUILDER` | `ui/builder/builder-tests.ts` | **failed** | 3/7 | test_view_is_module_root_component: Error: Failed to load component from module: ui/builder/component-module |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | **failed** | 0/22 | testPageWithXmlCssJs_NoQualifiers: TypeError: global.registerModule is not a function |
| `BUTTON` | `ui/button/button-tests.ts` | **skipped** | — (~27) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LABEL` | `ui/label/label-tests.ts` | **skipped** | — (~45) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW` | `ui/tab-view/tab-view-tests.ts` | **skipped** | — (~1) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | **passed** | 1/1 | All tests passed unmodified |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | **failed** | 0/3 | testBackNavigationToTabViewWithNestedFramesShouldWork: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `IMAGE` | `ui/image/image-tests.ts` | **failed** | 0/~20 | modules: @nativescript/core/application/helpers-common, @nativescript/core/image-source; exports: ImageSource |
| `IMAGE-CACHE` | `ui/image-cache/image-cache-tests.ts` | **failed** | 0/~2 | modules: @nativescript/core/image-source, @nativescript/core/ui/image-cache, @nativescript/core/utils/lazy; exports: ImageSource |
| `SLIDER` | `ui/slider/slider-tests.ts` | **failed** | 0/~29 | modules: @nativescript/core/ui/styling/linear-gradient; exports: LinearGradient |
| `SWITCH` | `ui/switch/switch-tests.ts` | **failed** | 4/9 | test_default_native_values: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `PROGRESS` | `ui/progress/progress-tests.ts` | **failed** | 4/9 | test_default_native_values: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | **failed** | 0/2 | test_placeholder_creatingView: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `PAGE` | `ui/page/page-tests-common.ts` | **failed** | 1/34 | test_AfterPageLoaded_is_called_NativeInstance_is_created: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `LISTVIEW` | `ui/list-view/list-view-tests.ts` | **failed** | 0/~51 | __suite_load__: Error: Cannot find module '../layouts/layout-helper' imported from D:/Code/NativeScript/next/.ai/research/NativeScript/apps/ |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | **failed** | 3/5 | test_default_native_values: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `TEXT-BASE` | `ui/text-base/text-base-tests.ts` | **skipped** | — (~2) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `TEXT-FIELD` | `ui/text-field/text-field-tests.ts` | **skipped** | — (~48) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TEXT-VIEW` | `ui/text-view/text-view-tests.ts` | **skipped** | — (~34) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LIST-PICKER` | `ui/list-picker/list-picker-tests.ts` | **skipped** | — (~19) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `DATE-PICKER` | `ui/date-picker/date-picker-tests.ts` | **skipped** | — (~28) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TIME-PICKER` | `ui/time-picker/time-picker-tests.ts` | **skipped** | — (~33) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `WEB-VIEW` | `ui/web-view/web-view-tests.ts` | **skipped** | — (~5) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | **failed** | 1/2 | testLoadHTMLString: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | **failed** | 1/25 | exports: GestureTypes, Repeater |
| `SEGMENTED-BAR` | `ui/segmented-bar/segmented-bar-tests.ts` | **skipped** | — (~20) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `ANIMATION` | `ui/animation/animation-tests.ts` | **skipped** | — (~31) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | **failed** | 0/5 | test_builder_sets_native_properties_once: Error: Failed to load component from module: ui/lifecycle/pages/page-one |
| `CSS-ANIMATION` | `ui/animation/css-animation-tests.ts` | **failed** | 0/~36 | modules: @nativescript/core/ui/animation/keyframe-animation, @nativescript/core/ui/styling/style-scope; exports: StyleScope |
| `TRANSITIONS` | `navigation/transition-tests.ts` | **failed** | 0/~3 | exports: SharedTransition |
| `SEARCH-BAR` | `ui/search-bar/search-bar-tests.ts` | **skipped** | — (~6) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `NAVIGATION` | `navigation/navigation-tests.ts` | **failed** | 0/15 | test_backstackVisible: TypeError: Cannot read properties of undefined (reading 'currentPage') |
| `LIVESYNC` | `livesync/livesync-tests.ts` | **skipped** | — (~19) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | **failed** | 2/3 | test_offset_zero_should_raise_same_events: AssertionError: expected [ [], [], [] ] to deeply equal [ Array(3) ] |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | **failed** | 2/6 | test_reset_frame_to_frame: Error: Expected 2 to equal 1 |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | **failed** | 0/6 | test_custom_component_rootview_css_applied: Error: Expected non-null value, received undefined |
| `UTILS` | `utils/utils-tests.ts` | **failed** | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |
| `CONSOLE (standalone)` | `console/console-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `FPS-METER (standalone)` | `fps-meter/fps-meter-tests.ts` | **failed** | 0/~1 | modules: @nativescript/core/fps-meter |
| `TRACE (standalone)` | `trace/trace-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | **failed** | 3/5 | exports: inputType |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | **passed** | 9/9 | All tests passed unmodified |

