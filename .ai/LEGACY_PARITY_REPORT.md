# Legacy `@nativescript/core` Automated Test Parity Report

- **Generated at:** `2026-12-18T01:49:33.032Z`
- **Legacy reference:** `NativeScript/apps/automated/src`
- **Runner command:** `node scripts/legacy-parity-report.mjs`
- **Methodology:** Unmodified legacy suites from `@nativescript/core` `apps/automated/src` are executed directly in headless Vitest with `@nativescript/core` strictly isolated and aliased to `@ns-experiment/core` + `@ns-experiment/compat` (unimplemented `@nativescript/core/*` subpaths fail immediately and can never fall back to upstream `node_modules/@nativescript/core`), and `tk-unit` shimmed via `@ns-experiment/test-harness/tk-unit`. Suites whose tests all no-op behind iOS/Android platform guards are classified as `skipped (platform-native-ui)` rather than vacuous passes.

## Summary

| Metric | Count | Share |
| --- | ---: | ---: |
| **Total legacy suites discovered** | **94** | 100.0% |
| Registered in `test-runner.ts` (upstream enabled / commented) | 89 (83 / 6) | 94.7% |
| Standalone legacy suites (not in `test-runner.ts`) | 5 | 5.3% |
| **Passing (unmodified, 100% green)** | **5** | **5.3%** (7.1% of runnable) |
| **Failing (compat / runtime gaps)** | **65** | **69.1%** (92.9% of runnable) |
| **Skipped (platform / UI-native / upstream-disabled / live-network)** | **24** | **25.5%** |
| Passing tests / executed tests (in loaded suites) | 158 / 624 | 25.3% |
| Ported suites active in workspace `apps/automated/tests/` | 24 | — |

### Failure Breakdown

- **Module / export load failures (blocked before running tests):** 35
- **Loaded suites with runtime/assertion failures:** 30

### Skipped Breakdown

- `live-network-only`: 1
- `platform-native-ui`: 12
- `upstream-disabled`: 6
- `platform-ios-only`: 5

## Ranked Compat Backlog: Top Missing `@nativescript/core` Exports

_Counts reflect direct runtime (non-type-only) imports across failing legacy suites._

| Rank | Missing Export | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `Button` | 19 | `debugger/dom-node-tests.ts`, `ui/core/bindable/bindable-tests.ts`, `ui/proxy-view-container/proxy-view-container-tests.ts` |
| 2 | `Label` | 17 | `debugger/dom-node-tests.ts`, `data/observable-array-tests.ts`, `ui/core/bindable/bindable-tests.ts` |
| 3 | `StackLayout` | 15 | `debugger/dom-node-tests.ts`, `ui/core/bindable/bindable-tests.ts`, `ui/proxy-view-container/proxy-view-container-tests.ts` |
| 4 | `Page` | 14 | `ui/scroll-view/scroll-view-tests.ts`, `ui/action-bar/action-bar-tests-common.ts`, `ui/styling/root-views-css-classes-tests.ts` |
| 5 | `Frame` | 10 | `ui/action-bar/action-bar-tests-common.ts`, `ui/frame/frame-tests-common.ts`, `ui/view/view-tests-common.ts` |
| 6 | `Builder` | 8 | `xml-parser-tests/xml-parser-tests.ts`, `ui/action-bar/action-bar-tests-common.ts`, `ui/layouts/grid-layout-tests.ts` |
| 7 | `TabView` | 7 | `ui/styling/style-tests.ts`, `ui/tab-view/tab-view-tests-new.ts`, `ui/tab-view/tab-view-navigation-tests.ts` |
| 8 | `CoreTypes` | 6 | `name-resolvers-tests/qualifier-matcher-tests.ts`, `ui/layouts/dock-layout-tests.ts`, `ui/layouts/stack-layout-tests.ts` |
| 9 | `TabViewItem` | 6 | `ui/styling/style-tests.ts`, `ui/tab-view/tab-view-tests-new.ts`, `ui/tab-view/tab-view-navigation-tests.ts` |
| 10 | `GridLayout` | 5 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/layouts/grid-layout-tests.ts`, `ui/image/image-tests.ts` |
| 11 | `ImageSource` | 4 | `http/http-tests.ts`, `image-source/image-source-tests.ts`, `ui/image/image-tests.ts` |
| 12 | `ListView` | 3 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/tab-view/tab-view-navigation-tests.ts`, `ui/list-view/list-view-tests.ts` |
| 13 | `PercentLength` | 3 | `ui/layouts/flexbox-layout-tests.ts`, `ui/styling/style-properties-tests.ts`, `ui/page/page-tests-common.ts` |
| 14 | `FormattedString` | 2 | `text/formatted-string-tests.ts`, `ui/root-view/reset-root-view-tests.ts` |
| 15 | `LayoutBase` | 2 | `ui/view/view-tests-common.ts`, `ui/repeater/repeater-tests.ts` |
| 16 | `Length` | 2 | `ui/layouts/flexbox-layout-tests.ts`, `ui/styling/style-properties-tests.ts` |
| 17 | `ModuleNameResolver` | 2 | `name-resolvers-tests/module-name-resolver-tests.ts`, `ui/builder/builder-file-qualifiers-tests.ts` |
| 18 | `ScrollView` | 2 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/scroll-view/scroll-view-tests.ts` |
| 19 | `Slider` | 2 | `debugger/dom-node-tests.ts`, `ui/slider/slider-tests.ts` |
| 20 | `Span` | 2 | `text/formatted-string-tests.ts`, `ui/root-view/reset-root-view-tests.ts` |
| 21 | `TextView` | 2 | `debugger/dom-node-tests.ts`, `ui/styling/style-properties-tests.ts` |
| 22 | `WrapLayout` | 2 | `ui/styling/style-tests.ts`, `ui/repeater/repeater-tests.ts` |
| 23 | `_rootModalViews` | 1 | `ui/styling/root-views-css-classes-tests.ts` |
| 24 | `_setResolver` | 1 | `ui/builder/builder-file-qualifiers-tests.ts` |
| 25 | `@nativescript/core/ui/core/properties::_evaluateCssCalcExpression` | 1 | `ui/styling/style-tests.ts` |
| 26 | `AbsoluteLayout` | 1 | `ui/view/view-tests-common.ts` |
| 27 | `ActionBar` | 1 | `ui/action-bar/action-bar-tests-common.ts` |
| 28 | `ActionItem` | 1 | `ui/action-bar/action-bar-tests-common.ts` |
| 29 | `addHeader` | 1 | `http/http-tests.ts` |
| 30 | `addTaggedAdditionalCSS` | 1 | `ui/styling/style-tests.ts` |

## Ranked Compat Backlog: Top Missing `@nativescript/core/*` Subpath Modules

| Rank | Missing Subpath Module | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `@nativescript/core/ui/label` | 5 | `text/formatted-string-tests.ts`, `ui/layouts/wrap-layout-tests.ts`, `ui/layouts/absolute-layout-tests.ts` |
| 2 | `@nativescript/core/ui/button` | 4 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/layouts/dock-layout-tests.ts`, `ui/layouts/grid-layout-tests.ts` |
| 3 | `@nativescript/core/ui/layouts/stack-layout` | 4 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/layouts/stack-layout-tests.ts`, `ui/image/image-tests.ts` |
| 4 | `@nativescript/core/image-source` | 3 | `image-source/image-source-tests.ts`, `ui/image/image-tests.ts`, `ui/image-cache/image-cache-tests.ts` |
| 5 | `@nativescript/core/ui/layouts/grid-layout` | 3 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/layouts/grid-layout-tests.ts`, `ui/image/image-tests.ts` |
| 6 | `@nativescript/core/ui/builder` | 2 | `xml-parser-tests/xml-parser-tests.ts`, `ui/layouts/grid-layout-tests.ts` |
| 7 | `@nativescript/core/ui/frame` | 2 | `ui/frame/frame-tests-common.ts`, `navigation/navigation-tests.ts` |
| 8 | `@nativescript/core/ui/image` | 2 | `ui/image/image-tests.ts`, `ui/activity-indicator/activity-indicator-tests.ts` |
| 9 | `@nativescript/core/ui/scroll-view` | 2 | `ui/proxy-view-container/proxy-view-container-tests.ts`, `ui/scroll-view/scroll-view-tests.ts` |
| 10 | `@nativescript/core/utils/lazy` | 2 | `xml-parser-tests/xml-parser-tests.ts`, `ui/image-cache/image-cache-tests.ts` |
| 11 | `@nativescript/core/application/helpers-common` | 1 | `ui/image/image-tests.ts` |
| 12 | `@nativescript/core/debugger/devtools-elements` | 1 | `debugger/dom-node-tests.ts` |
| 13 | `@nativescript/core/fps-meter` | 1 | `fps-meter/fps-meter-tests.ts` |
| 14 | `@nativescript/core/globals` | 1 | `globals/globals-tests.ts` |
| 15 | `@nativescript/core/http` | 1 | `http/http-tests.ts` |
| 16 | `@nativescript/core/http/http-request-internal` | 1 | `http/http-tests.ts` |
| 17 | `@nativescript/core/image-asset` | 1 | `image-source/image-source-tests.ts` |
| 18 | `@nativescript/core/module-name-resolver/qualifier-matcher` | 1 | `name-resolvers-tests/qualifier-matcher-tests.ts` |
| 19 | `@nativescript/core/profiling` | 1 | `profiling/profiling-tests.ts` |
| 20 | `@nativescript/core/text/formatted-string` | 1 | `text/formatted-string-tests.ts` |
| 21 | `@nativescript/core/text/span` | 1 | `text/formatted-string-tests.ts` |
| 22 | `@nativescript/core/ui` | 1 | `ui/tab-view/tab-view-tests-new.ts` |
| 23 | `@nativescript/core/ui/activity-indicator` | 1 | `ui/activity-indicator/activity-indicator-tests.ts` |
| 24 | `@nativescript/core/ui/animation/keyframe-animation` | 1 | `ui/animation/css-animation-tests.ts` |
| 25 | `@nativescript/core/ui/builder/binding-builder` | 1 | `ui/core/bindable/bindable-tests.ts` |

## Top Observed Vitest Load & Runtime Failure Signatures

| Rank | Failure Signature | Suites | Sample Error |
| ---: | --- | ---: | --- |
| 1 | `typeerror:Cannot read properties of undefined (reading 'topmost')` | 6 | test_event_LayoutChanged_GetActualSize: TypeError: Cannot read properties of undefined (reading 'topmost') |
| 2 | `typeerror:Cannot read properties of undefined (reading 'createViewFromEntry')` | 5 | test_actionItem_inherit_bindingContext: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| 3 | `typeerror:Label is not a constructor` | 3 | test_ObservableArray_popShouldRemoveTheLastElement: TypeError: __vite_ssr_import_1__.Label is not a constructor |
| 4 | `global:java` | 2 | testFileReadWriteBinary: ReferenceError: java is not defined |
| 5 | `module:../layouts/layout-helper` | 2 | __suite_load__: Error: Cannot find module '../layouts/layout-helper' imported from D:/Code/NativeScript/NativeScript/apps/automated/src/ui/scroll-view/scroll-view-tests.ts |
| 6 | `module:@nativescript/core/module-name-resolver/qualifier-matcher` | 2 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/module-name-resolver/qualifier-matcher |
| 7 | `module:@nativescript/core/ui/button` | 2 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/button |
| 8 | `module:@nativescript/core/ui/frame` | 2 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/frame |
| 9 | `module:@nativescript/core/ui/image` | 2 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/image |
| 10 | `module:@nativescript/core/ui/label` | 2 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/ui/label |
| 11 | `typeerror:Cannot read properties of undefined (reading 'parse')` | 2 | test_actionBar_inherit_bindingContext_inXML: TypeError: Cannot read properties of undefined (reading 'parse') |
| 12 | `typeerror:Page is not a constructor` | 2 | test_frame_topmost_matches_selectedIndex: TypeError: __vite_ssr_import_1__.Page is not a constructor |
| 13 | `typeerror:StackLayout is not a constructor` | 2 | test_css_dataURI_is_applied_to_backgroundImageSource: TypeError: __vite_ssr_import_1__.StackLayout is not a constructor |
| 14 | `global:XMLHttpRequest` | 1 | __suite_load__: ReferenceError: XMLHttpRequest is not defined |
| 15 | `module:./custom-transition` | 1 | __suite_load__: Error: Cannot find module './custom-transition' imported from D:/Code/NativeScript/NativeScript/apps/automated/src/navigation/transition-tests.ts |
| 16 | `module:@nativescript/core/debugger/devtools-elements` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/debugger/devtools-elements |
| 17 | `module:@nativescript/core/fps-meter` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/fps-meter |
| 18 | `module:@nativescript/core/globals` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/globals |
| 19 | `module:@nativescript/core/http` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/http |
| 20 | `module:@nativescript/core/image-source` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/image-source |

## Passing Unmodified Legacy Suites

| Suite ID | Legacy File | Tests Passed | Notes |
| --- | --- | ---: | --- |
| `COLOR` | `color/color-tests-common.ts` | 10/10 | common suite (platform-split) |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | 4/4 | test-runner.ts |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | 2/2 | test-runner.ts |
| `CONSOLE (standalone)` | `console/console-tests.ts` | 5/5 | standalone |
| `TRACE (standalone)` | `trace/trace-tests.ts` | 3/3 | standalone |

## Partially Passing Suites (Loaded Successfully, Some Tests Failed)

| Suite ID | Legacy File | Passed / Total | First Failure |
| --- | --- | ---: | --- |
| `PLATFORM` | `platform/platform-tests.ts` | 1/3 | test_platform: Error: Expected Windows to equal iOS |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | 34/37 | testFileReadWriteBinary: ReferenceError: java is not defined |
| `TIMER` | `timer/timer-tests.ts` | 12/21 | test_setTimeout: Error: Callback should be called! |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | 1/12 | testBoolean: TypeError: Cannot read properties of undefined (reading 'setBoolean') |
| `APPLICATION` | `application/application-tests-common.ts` | 2/3 | testDisplayedEvent: Error: application.displayedEvent not fired |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | 44/77 | test_ObservableArray_concatShouldReturnNewObservableArrayWithNewItemsAtTheEnd: TypeError: result.getItem is not a function |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | 0/9 | test_VirtualArray_shouldCreateArrayFromSpecifiedLength: TypeError: __vite_ssr_import_2__.VirtualArray is not a constructor |
| `OBSERVABLE` | `data/observable-tests.ts` | 21/29 | test_Observable_Members: Error: Observable.createPropertyChangeData not defined |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | 2/3 | test_file_exists_on_folder: Error: File.exists() returned false for folder! |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | 1/24 | test_actionItem_inherit_bindingContext: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | 2/95 | testFlexboxPage: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | 0/8 | test_event_LayoutChanged_GetActualSize: TypeError: Cannot read properties of undefined (reading 'topmost') |
| `STYLE` | `ui/styling/style-tests.ts` | 0/120 | test_css_dataURI_is_applied_to_backgroundImageSource: TypeError: __vite_ssr_import_1__.StackLayout is not a constructor |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | 0/5 | test_goToVisualState: TypeError: Cannot read properties of undefined (reading 'topmost') |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | 0/8 | test_value_after_initial: TypeError: Cannot read properties of undefined (reading 'topmost') |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | 0/4 | test_value_Inherited_after_unset: TypeError: Cannot read properties of undefined (reading 'topmost') |
| `BUILDER` | `ui/builder/builder-tests.ts` | 1/7 | test_view_is_module_root_component: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | 0/22 | testPageWithXmlCssJs_NoQualifiers: TypeError: __vite_ssr_import_1__.ModuleNameResolver is not a constructor |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | 0/3 | testBackNavigationToTabViewWithNestedFramesShouldWork: TypeError: Cannot read properties of undefined (reading 'topmost') |
| `SWITCH` | `ui/switch/switch-tests.ts` | 3/9 | test_default_TNS_values: TypeError: __vite_ssr_import_2__.Switch is not a constructor |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | 0/2 | test_placeholder_creatingView: TypeError: __vite_ssr_import_1__.Placeholder is not a constructor |
| `PAGE` | `ui/page/page-tests-common.ts` | 1/34 | test_AfterPageLoaded_is_called_NativeInstance_is_created: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | 0/25 | test_recycling: TypeError: __vite_ssr_import_2__.StackLayout is not a constructor |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | 0/5 | test_builder_sets_native_properties_once: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | 1/3 | test_frame_topmost_matches_selectedIndex: TypeError: __vite_ssr_import_1__.Page is not a constructor |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | 0/6 | test_reset_frame_to_frame: TypeError: __vite_ssr_import_2__.Page is not a constructor |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | 0/6 | test_custom_component_rootview_css_applied: Error: Expected non-null value, received undefined |
| `UTILS` | `utils/utils-tests.ts` | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | 3/5 | test_DummyTestForSnippetOnly3: TypeError: __vite_ssr_import_0__.Dialogs.login is not a function |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | 0/9 | test_DummyTestForSnippetOnly01: TypeError: __vite_ssr_import_0__.Label is not a constructor |

## All Suites Classification

| Suite ID | File | Status | Tests | Primary Cause / Missing APIs |
| --- | --- | --- | ---: | --- |
| `GLOBALS` | `globals/globals-tests.ts` | **failed** | 0/~10 | modules: @nativescript/core/globals |
| `DOM-NODE` | `debugger/dom-node-tests.ts` | **failed** | 0/~16 | modules: @nativescript/core/debugger/devtools-elements, @nativescript/core/ui/text-base; exports: Button, Label, Slider, StackLayout, TextView |
| `PLATFORM` | `platform/platform-tests.ts` | **failed** | 1/3 | test_platform: Error: Expected Windows to equal iOS |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | **failed** | 34/37 | testFileReadWriteBinary: ReferenceError: java is not defined |
| `HTTP` | `http/http-tests.ts` | **failed** | 0/~45 | modules: @nativescript/core/http, @nativescript/core/http/http-request-internal; exports: ImageSource, addHeader, requestInternal |
| `XHR` | `xhr/xhr-tests.ts` | **failed** | 0/~33 | __suite_load__: ReferenceError: XMLHttpRequest is not defined |
| `FETCH` | `fetch/fetch-tests.ts` | **skipped** | — (~15) | live-network-only: Requires live external HTTP server (https://http-echo.nativescript.org) |
| `TIMER` | `timer/timer-tests.ts` | **failed** | 12/21 | test_setTimeout: Error: Callback should be called! |
| `PROFILING` | `profiling/profiling-tests.ts` | **failed** | 0/~13 | modules: @nativescript/core/profiling; exports: disable, enable, isRunning, profile, resetProfiles |
| `A11Y-PROPERTIES` | `accessibility/accessibility-properties-tests.ts` | **skipped** | — (~4) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | **failed** | 1/12 | exports: ApplicationSettings |
| `APPLICATION` | `application/application-tests-common.ts` | **failed** | 2/3 | testDisplayedEvent: Error: application.displayedEvent not fired |
| `IMAGE-SOURCE` | `image-source/image-source-tests.ts` | **failed** | 0/~21 | modules: @nativescript/core/image-asset, @nativescript/core/image-source; exports: Font, ImageSource |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | **failed** | 44/77 | exports: Label |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | **failed** | 0/9 | exports: VirtualArray |
| `OBSERVABLE` | `data/observable-tests.ts` | **failed** | 21/29 | test_Observable_Members: Error: Observable.createPropertyChangeData not defined |
| `ANIMATION-FRAME` | `animation-frame/animation-frame.ts` | **skipped** | — (~6) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | **passed** | 10/10 | All tests passed unmodified |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | **failed** | 0/~56 | modules: @nativescript/core/ui/builder/binding-builder; exports: Button, Label, StackLayout |
| `BINDING-EXPRESSIONS` | `ui/core/bindable/binding-expressions-tests.ts` | **skipped** | — (~8) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `XML-PARSER` | `xml-parser-tests/xml-parser-tests.ts` | **failed** | 0/~12 | modules: @nativescript/core/ui/builder, @nativescript/core/utils/lazy, @nativescript/core/xml; exports: Builder |
| `FORMATTEDSTRING` | `text/formatted-string-tests.ts` | **failed** | 0/~4 | modules: @nativescript/core/text/formatted-string, @nativescript/core/text/span, @nativescript/core/ui/label; exports: FormattedString, Label, Span |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | **failed** | 2/3 | test_file_exists_on_folder: Error: File.exists() returned false for folder! |
| `QUALIFIER-MATCHER` | `name-resolvers-tests/qualifier-matcher-tests.ts` | **failed** | 0/~17 | modules: @nativescript/core/module-name-resolver/qualifier-matcher; exports: CoreTypes, findMatch |
| `MODULE-NAME-RESOLVER` | `name-resolvers-tests/module-name-resolver-tests.ts` | **failed** | 0/~5 | exports: ModuleNameResolver |
| `WEAK-EVENTS` | `ui/core/weak-event-listener/weak-event-listener-tests.ts` | **failed** | 0/~12 | modules: @nativescript/core/ui/core/weak-event-listener; exports: addWeakEventListener, removeWeakEventListener |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `PROXY-VIEW-CONTAINER` | `ui/proxy-view-container/proxy-view-container-tests.ts` | **failed** | 0/~16 | modules: @nativescript/core/ui/button, @nativescript/core/ui/layouts/grid-layout, @nativescript/core/ui/layouts/stack-layout; exports: Button, GridLayout, ListView, ProxyViewContainer, ScrollView |
| `SCROLL-VIEW` | `ui/scroll-view/scroll-view-tests.ts` | **failed** | 0/~25 | modules: @nativescript/core/ui/scroll-view; exports: Button, Page, ScrollView |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | **failed** | 1/24 | exports: ActionBar, ActionItem, Builder, Button, Frame |
| `XML-DECLARATION` | `xml-declaration/xml-declaration-tests.ts` | **skipped** | — (~75) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `DOCKLAYOUT` | `ui/layouts/dock-layout-tests.ts` | **failed** | 0/~15 | modules: @nativescript/core/ui/button, @nativescript/core/ui/layouts/dock-layout; exports: CoreTypes, DockLayout |
| `WRAPLAYOUT` | `ui/layouts/wrap-layout-tests.ts` | **failed** | 0/~17 | modules: @nativescript/core/ui/label, @nativescript/core/ui/layouts/wrap-layout; exports: Label |
| `ABSOLUTELAYOUT` | `ui/layouts/absolute-layout-tests.ts` | **failed** | 0/~6 | modules: @nativescript/core/ui/label, @nativescript/core/ui/layouts/absolute-layout |
| `GRIDLAYOUT` | `ui/layouts/grid-layout-tests.ts` | **failed** | 0/~62 | modules: @nativescript/core/ui/builder, @nativescript/core/ui/button, @nativescript/core/ui/layouts/grid-layout; exports: Builder, Button, GridLayout, ItemSpec |
| `STACKLAYOUT` | `ui/layouts/stack-layout-tests.ts` | **failed** | 0/~19 | modules: @nativescript/core/ui/button, @nativescript/core/ui/layouts/stack-layout; exports: Button, CoreTypes, StackLayout |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | **failed** | 2/95 | exports: Builder, Button, FlexboxLayout, Length, PercentLength |
| `SAFEAREALAYOUT` | `ui/layouts/safe-area-tests.ts` | **skipped** | — (~110) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-LISTVIEW` | `ui/list-view/list-view-safe-area-tests.ts` | **skipped** | — (~9) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-SCROLL-VIEW` | `ui/scroll-view/scroll-view-safe-area-tests.ts` | **skipped** | — (~13) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-REPEATER` | `ui/repeater/repeater-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-WEBVIEW` | `ui/web-view/web-view-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `ROOT-VIEWS-CSS-CLASSES` | `ui/styling/root-views-css-classes-tests.ts` | **failed** | 0/~24 | modules: @nativescript/core/ui/core/view/view-common; exports: Button, CoreTypes, Page, _rootModalViews |
| `STYLE-PROPERTIES` | `ui/styling/style-properties-tests.ts` | **failed** | 0/~126 | modules: @nativescript/core/ui/styling/font; exports: Button, Label, Length, PercentLength, StackLayout |
| `FRAME` | `ui/frame/frame-tests-common.ts` | **failed** | 0/~6 | modules: @nativescript/core/ui/frame, @nativescript/core/ui/label, @nativescript/core/ui/page; exports: Frame, Label, Page |
| `VIEW` | `ui/view/view-tests-common.ts` | **failed** | 0/~79 | exports: AbsoluteLayout, Button, CssAnimationProperty, Frame, Label |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | **failed** | 0/8 | exports: Button, StackLayout |
| `STYLE` | `ui/styling/style-tests.ts` | **failed** | 0/120 | exports: @nativescript/core/ui/core/properties::_evaluateCssCalcExpression, Button, Label, Page, StackLayout |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | **failed** | 0/5 | test_goToVisualState: TypeError: Cannot read properties of undefined (reading 'topmost') |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | **failed** | 0/8 | exports: Button, StackLayout |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | **failed** | 0/4 | exports: Button, StackLayout |
| `BUILDER` | `ui/builder/builder-tests.ts` | **failed** | 1/7 | exports: Builder, sanitizeModuleName |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | **failed** | 0/22 | exports: Builder, Button, ModuleNameResolver, Page, _setResolver |
| `BUTTON` | `ui/button/button-tests.ts` | **skipped** | — (~27) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LABEL` | `ui/label/label-tests.ts` | **skipped** | — (~45) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW` | `ui/tab-view/tab-view-tests.ts` | **skipped** | — (~1) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | **failed** | 0/~1 | modules: @nativescript/core/ui; exports: Builder, Label, TabView, TabViewItem |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | **failed** | 0/3 | exports: Button, Frame, Label, ListView, Page |
| `IMAGE` | `ui/image/image-tests.ts` | **failed** | 0/~20 | modules: @nativescript/core/application/helpers-common, @nativescript/core/image-source, @nativescript/core/ui/image; exports: GridLayout, Image, ImageSource, StackLayout |
| `IMAGE-CACHE` | `ui/image-cache/image-cache-tests.ts` | **failed** | 0/~2 | modules: @nativescript/core/image-source, @nativescript/core/ui/image-cache, @nativescript/core/utils/lazy; exports: ImageSource |
| `SLIDER` | `ui/slider/slider-tests.ts` | **failed** | 0/~29 | modules: @nativescript/core/ui/slider, @nativescript/core/ui/styling/linear-gradient; exports: LinearGradient, Slider |
| `SWITCH` | `ui/switch/switch-tests.ts` | **failed** | 3/9 | exports: Switch |
| `PROGRESS` | `ui/progress/progress-tests.ts` | **failed** | 0/~9 | modules: @nativescript/core/ui/progress |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | **failed** | 0/2 | exports: Placeholder |
| `PAGE` | `ui/page/page-tests-common.ts` | **failed** | 1/34 | exports: Builder, Button, Frame, Label, Page |
| `LISTVIEW` | `ui/list-view/list-view-tests.ts` | **failed** | 0/~49 | exports: Label, ListView, Page |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | **failed** | 0/~5 | modules: @nativescript/core/ui/activity-indicator, @nativescript/core/ui/image |
| `TEXT-BASE` | `ui/text-base/text-base-tests.ts` | **skipped** | — (~2) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `TEXT-FIELD` | `ui/text-field/text-field-tests.ts` | **skipped** | — (~48) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TEXT-VIEW` | `ui/text-view/text-view-tests.ts` | **skipped** | — (~34) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LIST-PICKER` | `ui/list-picker/list-picker-tests.ts` | **skipped** | — (~19) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `DATE-PICKER` | `ui/date-picker/date-picker-tests.ts` | **skipped** | — (~28) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TIME-PICKER` | `ui/time-picker/time-picker-tests.ts` | **skipped** | — (~33) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `WEB-VIEW` | `ui/web-view/web-view-tests.ts` | **skipped** | — (~5) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | **failed** | 0/~2 | modules: @nativescript/core/ui/html-view |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | **failed** | 0/25 | exports: GestureTypes, Label, LayoutBase, Repeater, StackLayout |
| `SEGMENTED-BAR` | `ui/segmented-bar/segmented-bar-tests.ts` | **skipped** | — (~20) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `ANIMATION` | `ui/animation/animation-tests.ts` | **skipped** | — (~31) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | **failed** | 0/5 | test_builder_sets_native_properties_once: TypeError: Cannot read properties of undefined (reading 'createViewFromEntry') |
| `CSS-ANIMATION` | `ui/animation/css-animation-tests.ts` | **failed** | 0/~36 | modules: @nativescript/core/ui/animation/keyframe-animation, @nativescript/core/ui/label, @nativescript/core/ui/layouts/stack-layout; exports: CoreTypes, StyleScope |
| `TRANSITIONS` | `navigation/transition-tests.ts` | **failed** | 0/~3 | exports: CoreTypes, Frame, GridLayout, Page, SharedTransition |
| `SEARCH-BAR` | `ui/search-bar/search-bar-tests.ts` | **skipped** | — (~6) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `NAVIGATION` | `navigation/navigation-tests.ts` | **failed** | 0/~19 | modules: @nativescript/core/ui/frame; exports: Frame, Page, StackLayout |
| `LIVESYNC` | `livesync/livesync-tests.ts` | **skipped** | — (~19) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | **failed** | 1/3 | exports: Frame, Page, TabView, TabViewItem |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | **failed** | 0/6 | exports: Button, FormattedString, Frame, Label, Page |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | **failed** | 0/6 | exports: Frame, GridLayout, Page, TabView |
| `UTILS` | `utils/utils-tests.ts` | **failed** | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |
| `CONSOLE (standalone)` | `console/console-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `FPS-METER (standalone)` | `fps-meter/fps-meter-tests.ts` | **failed** | 0/~1 | modules: @nativescript/core/fps-meter |
| `TRACE (standalone)` | `trace/trace-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | **failed** | 3/5 | exports: inputType |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | **failed** | 0/9 | exports: Label |

