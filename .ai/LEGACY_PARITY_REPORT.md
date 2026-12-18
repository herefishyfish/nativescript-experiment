# Legacy `@nativescript/core` Automated Test Parity Report

- **Generated at:** `2026-12-18T04:47:39.754Z`
- **Legacy reference:** `next/.ai/research/NativeScript/apps/automated/src`
- **Runner command:** `node scripts/legacy-parity-report.mjs`
- **Methodology:** Unmodified legacy suites from `@nativescript/core` `apps/automated/src` are executed directly in headless Vitest with `@nativescript/core` strictly isolated and aliased to `@ns-experiment/core` + `@ns-experiment/compat` (unimplemented `@nativescript/core/*` subpaths fail immediately and can never fall back to upstream `node_modules/@nativescript/core`), and `tk-unit` shimmed via `@ns-experiment/test-harness/tk-unit`. Suites whose tests all no-op behind iOS/Android platform guards are classified as `skipped (platform-native-ui)` rather than vacuous passes.

## Summary

| Metric | Count | Share |
| --- | ---: | ---: |
| **Total legacy suites discovered** | **94** | 100.0% |
| Registered in `test-runner.ts` (upstream enabled / commented) | 89 (83 / 6) | 94.7% |
| Standalone legacy suites (not in `test-runner.ts`) | 5 | 5.3% |
| **Passing (unmodified, 100% green)** | **31** | **33.0%** (44.3% of runnable) |
| **Failing (compat / runtime gaps)** | **39** | **41.5%** (55.7% of runnable) |
| **Skipped (platform / UI-native / upstream-disabled / live-network)** | **24** | **25.5%** |
| Passing tests / executed tests (in loaded suites) | 1023 / 1364 | 75.0% |
| Ported suites active in workspace `apps/automated/tests/` | 24 | — |

### Failure Breakdown

- **Module / export load failures (blocked before running tests):** 3
- **Loaded suites with runtime/assertion failures:** 36

### Skipped Breakdown

- `live-network-only`: 1
- `platform-native-ui`: 12
- `upstream-disabled`: 6
- `platform-ios-only`: 5

## Ranked Compat Backlog: Top Missing `@nativescript/core` Exports

_Counts reflect direct runtime (non-type-only) imports across failing legacy suites._

| Rank | Missing Export | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `attachCSSInspectorCommandCallbacks` | 1 | `debugger/dom-node-tests.ts` |
| 2 | `attachDOMInspectorCommandCallbacks` | 1 | `debugger/dom-node-tests.ts` |
| 3 | `attachDOMInspectorEventCallbacks` | 1 | `debugger/dom-node-tests.ts` |
| 4 | `SharedTransition` | 1 | `navigation/transition-tests.ts` |

## Ranked Compat Backlog: Top Missing `@nativescript/core/*` Subpath Modules

| Rank | Missing Subpath Module | Blocking Suites | Example Suites |
| ---: | --- | ---: | --- |
| 1 | `@nativescript/core/debugger/devtools-elements` | 1 | `debugger/dom-node-tests.ts` |

## Top Observed Vitest Load & Runtime Failure Signatures

| Rank | Failure Signature | Suites | Sample Error |
| ---: | --- | ---: | --- |
| 1 | `global:java` | 2 | testFileReadWriteBinary: ReferenceError: java is not defined |
| 2 | `global:org` | 1 | test_vertical_oriantation_creates_correct_native_view: ReferenceError: org is not defined |
| 3 | `global:System` | 1 | test_global_system_import: ReferenceError: System is not defined |
| 4 | `global:Worker` | 1 | test_getString_WorksProperlyInWorker: ReferenceError: Worker is not defined |
| 5 | `global:XMLHttpRequest` | 1 | __suite_load__: ReferenceError: XMLHttpRequest is not defined |
| 6 | `module:@nativescript/core/debugger/devtools-elements` | 1 | __suite_load__: Error: Missing @ns-experiment implementation for module: @nativescript/core/debugger/devtools-elements |
| 7 | `typeerror:button.showModal is not a function` | 1 | test_modal_root_view_class_name_preserve_device_type_css_class: TypeError: button.showModal is not a function |
| 8 | `typeerror:Cannot read properties of null (reading 'toBase64String')` | 1 | testBase64Encode_JPEG: TypeError: Cannot read properties of null (reading 'toBase64String') |
| 9 | `typeerror:Cannot read properties of undefined (reading 'items')` | 1 | test_RepeaterItemsBindingsShouldWork: TypeError: Cannot read properties of undefined (reading 'items') |
| 10 | `typeerror:Cannot read properties of undefined (reading 'MajorVersion')` | 1 | test_device_screen: TypeError: Cannot read properties of undefined (reading 'MajorVersion') |
| 11 | `typeerror:Cannot read properties of undefined (reading 'measureCount')` | 1 | test_layout_is_done_on_items_when_requested: TypeError: Cannot read properties of undefined (reading 'measureCount') |
| 12 | `typeerror:Cannot read properties of undefined (reading 'selectedViewController')` | 1 | testWhenNavigatingBackToANonCachedPageContainingATabViewWithAListViewTheListViewIsThere: TypeError: Cannot read properties of undefined (reading 'selectedViewController') |
| 13 | `typeerror:Class extends value undefined is not a constructor or null` | 1 | __suite_load__: TypeError: Class extends value undefined is not a constructor or null |
| 14 | `typeerror:label._getCurrentLayoutBounds is not a function` | 1 | testAll: TypeError: label._getCurrentLayoutBounds is not a function |
| 15 | `typeerror:page.actionBar.nativeView.isShown is not a function` | 1 | test_ActionBarVisibility_Always_ShouldShownHiddenActionBar: TypeError: page.actionBar.nativeView.isShown is not a function |
| 16 | `typeerror:page.content.showModal is not a function` | 1 | test_WhenInnerViewCallsCloseCallback_WithArguments_ShouldPassResult: TypeError: page.content.showModal is not a function |
| 17 | `typeerror:scroll.addScrollEdgeContainer is not a function` | 1 | test_addScrollEdgeContainer_accepts_unloaded_views: TypeError: scroll.addScrollEdgeContainer is not a function |
| 18 | `typeerror:this._getCurrentLayoutBounds is not a function` | 1 | test_dock_left: TypeError: this._getCurrentLayoutBounds is not a function |
| 19 | `typeerror:this.testView.addChildAtCell is not a function` | 1 | test_addChildAtCell_with_all_params: TypeError: this.testView.addChildAtCell is not a function |
| 20 | `typeerror:this.testView.getChildAt(...)._getCurrentLayoutBounds is not a function` | 1 | testHorizontalOrientation: TypeError: this.testView.getChildAt(...)._getCurrentLayoutBounds is not a function |

## Passing Unmodified Legacy Suites

| Suite ID | Legacy File | Tests Passed | Notes |
| --- | --- | ---: | --- |
| `PROFILING` | `profiling/profiling-tests.ts` | 11/11 | test-runner.ts |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | 12/12 | test-runner.ts |
| `APPLICATION` | `application/application-tests-common.ts` | 3/3 | common suite (platform-split) |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | 77/77 | test-runner.ts |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | 9/9 | test-runner.ts |
| `OBSERVABLE` | `data/observable-tests.ts` | 29/29 | test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | 10/10 | common suite (platform-split) |
| `XML-PARSER` | `xml-parser-tests/xml-parser-tests.ts` | 12/12 | test-runner.ts |
| `FORMATTEDSTRING` | `text/formatted-string-tests.ts` | 4/4 | test-runner.ts |
| `FILE-SYSTEM-ACCESS` | `file-system-access-tests/file-system-access-tests.ts` | 3/3 | test-runner.ts |
| `QUALIFIER-MATCHER` | `name-resolvers-tests/qualifier-matcher-tests.ts` | 17/17 | test-runner.ts |
| `MODULE-NAME-RESOLVER` | `name-resolvers-tests/module-name-resolver-tests.ts` | 5/5 | test-runner.ts |
| `WEAK-EVENTS` | `ui/core/weak-event-listener/weak-event-listener-tests.ts` | 10/10 | test-runner.ts |
| `TRACE-ERROR` | `trace/trace-error-tests.ts` | 4/4 | test-runner.ts |
| `CONNECTIVITY` | `connectivity/connectivity-tests.ts` | 2/2 | test-runner.ts |
| `STYLE-PROPERTIES` | `ui/styling/style-properties-tests.ts` | 116/116 | test-runner.ts |
| `FRAME` | `ui/frame/frame-tests-common.ts` | 6/6 | common suite (platform-split) |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | 5/5 | test-runner.ts |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | 4/4 | test-runner.ts |
| `BUILDER` | `ui/builder/builder-tests.ts` | 7/7 | test-runner.ts |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | 22/22 | test-runner.ts |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | 1/1 | test-runner.ts |
| `IMAGE-CACHE` | `ui/image-cache/image-cache-tests.ts` | 2/2 | test-runner.ts |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | 2/2 | test-runner.ts |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | 2/2 | test-runner.ts |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | 6/6 | test-runner.ts |
| `CONSOLE (standalone)` | `console/console-tests.ts` | 5/5 | standalone |
| `FPS-METER (standalone)` | `fps-meter/fps-meter-tests.ts` | 1/1 | standalone |
| `TRACE (standalone)` | `trace/trace-tests.ts` | 3/3 | standalone |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | 5/5 | standalone |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | 9/9 | standalone |

## Partially Passing Suites (Loaded Successfully, Some Tests Failed)

| Suite ID | Legacy File | Passed / Total | First Failure |
| --- | --- | ---: | --- |
| `GLOBALS` | `globals/globals-tests.ts` | 4/10 | test_global_Deprecated: Error: global.Deprecated not a function |
| `PLATFORM` | `platform/platform-tests.ts` | 1/3 | test_device_screen: TypeError: Cannot read properties of undefined (reading 'MajorVersion') |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | 34/37 | testAndroidCreate: Error: Trying to retrieve createFile on a platform different from Android should throw! |
| `HTTP` | `http/http-tests.ts` | 43/44 | test_getString_WorksProperlyInWorker: ReferenceError: Worker is not defined |
| `TIMER` | `timer/timer-tests.ts` | 12/21 | test_clearTimeout_insideCallback: Error: Callback should be called |
| `IMAGE-SOURCE` | `image-source/image-source-tests.ts` | 6/20 | testBase64Encode_JPEG: TypeError: Cannot read properties of null (reading 'toBase64String') |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | 54/55 | test_BindingContext_NavigatingForwardAndBack: Error: Expected  to equal Tralala |
| `PROXY-VIEW-CONTAINER` | `ui/proxy-view-container/proxy-view-container-tests.ts` | 5/14 | test_add_children_to_attached_proxy: Error: No native view to assert |
| `SCROLL-VIEW` | `ui/scroll-view/scroll-view-tests.ts` | 14/25 | test_default_iosScrollEdgeEffect: Error: Default iosScrollEdgeEffect |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | 18/24 | test_ActionBarVisibility_Always_ShouldShownHiddenActionBar: TypeError: page.actionBar.nativeView.isShown is not a function |
| `DOCKLAYOUT` | `ui/layouts/dock-layout-tests.ts` | 6/15 | test_setInvalidDock_Throws: Error: Expected function to throw an error, but it did not |
| `WRAPLAYOUT` | `ui/layouts/wrap-layout-tests.ts` | 2/17 | testItemWidhtItemHeight: Error: lbl1.measureWidth |
| `ABSOLUTELAYOUT` | `ui/layouts/absolute-layout-tests.ts` | 3/6 | testAll: TypeError: label._getCurrentLayoutBounds is not a function |
| `GRIDLAYOUT` | `ui/layouts/grid-layout-tests.ts` | 38/63 | test_addChildAtCell_with_all_params: TypeError: this.testView.addChildAtCell is not a function |
| `STACKLAYOUT` | `ui/layouts/stack-layout-tests.ts` | 8/19 | test_SetWrongOrientation_ShouldThrowError: Error: Setting invalid value for orientation should throw exception. |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | 57/95 | testAlignContent_flexEnd_parentPadding: Error: Expected 0 to equal -32 |
| `ROOT-VIEWS-CSS-CLASSES` | `ui/styling/root-views-css-classes-tests.ts` | 0/24 | test_modal_root_view_class_name_preserve_device_type_css_class: TypeError: button.showModal is not a function |
| `VIEW` | `ui/view/view-tests-common.ts` | 42/79 | testSetInlineStyle: Error: Expected undefined to equal #FF0000 |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | 2/8 | test_event_LayoutChanged_GetActualSize: Error: Expected truthy value, received false |
| `STYLE` | `ui/styling/style-tests.ts` | 104/121 | test_class_and_state_selector: Error: Color property not applied correctly. Style value is not defined. |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | 5/8 | test_value_Inherited_after_inherit: Error: color property |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | 2/3 | testWhenNavigatingBackToANonCachedPageContainingATabViewWithAListViewTheListViewIsThere: TypeError: Cannot read properties of undefined (reading 'selectedViewController') |
| `IMAGE` | `ui/image/image-tests.ts` | 7/17 | test_DimensionsAreRoundedAfterScale: Error: Actual width is different from expected width. |
| `SLIDER` | `ui/slider/slider-tests.ts` | 24/29 | test_default_native_values: Error: Default native slider.value |
| `SWITCH` | `ui/switch/switch-tests.ts` | 5/9 | test_default_native_values: Error: Default native switch.checked |
| `PROGRESS` | `ui/progress/progress-tests.ts` | 7/9 | test_default_native_values: Error: Default native progress.value |
| `PAGE` | `ui/page/page-tests-common.ts` | 18/34 | test_LoadPageFromModule: Error: Failed to load component from module: ui/page/test-page-module |
| `LISTVIEW` | `ui/list-view/list-view-tests.ts` | 15/51 | test_set_items_to_array_loads_all_items: TestTimeoutError: Test timed out in 2500ms. |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | 3/5 | test_default_native_values: Error: Default native indicator.busy |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | 23/25 | test_RepeaterItemsBindingsShouldWork: TypeError: Cannot read properties of undefined (reading 'items') |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | 0/5 | test_builder_sets_native_properties_once: Error: Parsing XML at 4:9: Module 'ui/lifecycle/pages/button-counter' not found for element 'ui/lifecycle/pages/button-counter:Button'. |
| `CSS-ANIMATION` | `ui/animation/css-animation-tests.ts` | 34/35 | test_ExecuteCSSAnimation: Error: Expected green to equal #008000 |
| `NAVIGATION` | `navigation/navigation-tests.ts` | 14/15 | test_backAndForwardParentPage_nestedFrames: Error: There should be only one frame left in the stack |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | 2/3 | test_offset_zero_should_raise_same_events: AssertionError: expected [ Array(3) ] to deeply equal [ Array(3) ] |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | 2/6 | test_custom_component_rootview_css_applied: Error: Parsing XML at 1:1: Module 'ui/root-view/mymodule' not found for element 'ui/root-view/mymodule:MyControl'. |
| `UTILS` | `utils/utils-tests.ts` | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |

## All Suites Classification

| Suite ID | File | Status | Tests | Primary Cause / Missing APIs |
| --- | --- | --- | ---: | --- |
| `GLOBALS` | `globals/globals-tests.ts` | **failed** | 4/10 | test_global_Deprecated: Error: global.Deprecated not a function |
| `DOM-NODE` | `debugger/dom-node-tests.ts` | **failed** | 0/~16 | modules: @nativescript/core/debugger/devtools-elements; exports: attachCSSInspectorCommandCallbacks, attachDOMInspectorCommandCallbacks, attachDOMInspectorEventCallbacks |
| `PLATFORM` | `platform/platform-tests.ts` | **failed** | 1/3 | test_device_screen: TypeError: Cannot read properties of undefined (reading 'MajorVersion') |
| `FILE-SYSTEM` | `file-system/file-system-tests.ts` | **failed** | 34/37 | testAndroidCreate: Error: Trying to retrieve createFile on a platform different from Android should throw! |
| `HTTP` | `http/http-tests.ts` | **failed** | 43/44 | test_getString_WorksProperlyInWorker: ReferenceError: Worker is not defined |
| `XHR` | `xhr/xhr-tests.ts` | **failed** | 0/~33 | __suite_load__: ReferenceError: XMLHttpRequest is not defined |
| `FETCH` | `fetch/fetch-tests.ts` | **skipped** | — (~15) | live-network-only: Requires live external HTTP server (https://http-echo.nativescript.org) |
| `TIMER` | `timer/timer-tests.ts` | **failed** | 12/21 | test_clearTimeout_insideCallback: Error: Callback should be called |
| `PROFILING` | `profiling/profiling-tests.ts` | **passed** | 11/11 | All tests passed unmodified |
| `A11Y-PROPERTIES` | `accessibility/accessibility-properties-tests.ts` | **skipped** | — (~4) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `APPLICATION-SETTINGS` | `application-settings/application-settings-tests.ts` | **passed** | 12/12 | All tests passed unmodified |
| `APPLICATION` | `application/application-tests-common.ts` | **passed** | 3/3 | All tests passed unmodified |
| `IMAGE-SOURCE` | `image-source/image-source-tests.ts` | **failed** | 6/20 | testBase64Encode_JPEG: TypeError: Cannot read properties of null (reading 'toBase64String') |
| `OBSERVABLE-ARRAY` | `data/observable-array-tests.ts` | **passed** | 77/77 | All tests passed unmodified |
| `VIRTUAL-ARRAY` | `data/virtual-array-tests.ts` | **passed** | 9/9 | All tests passed unmodified |
| `OBSERVABLE` | `data/observable-tests.ts` | **passed** | 29/29 | All tests passed unmodified |
| `ANIMATION-FRAME` | `animation-frame/animation-frame.ts` | **skipped** | — (~6) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `COLOR` | `color/color-tests-common.ts` | **passed** | 10/10 | All tests passed unmodified |
| `BINDABLE` | `ui/core/bindable/bindable-tests.ts` | **failed** | 54/55 | test_BindingContext_NavigatingForwardAndBack: Error: Expected  to equal Tralala |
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
| `SCROLL-VIEW` | `ui/scroll-view/scroll-view-tests.ts` | **failed** | 14/25 | test_default_iosScrollEdgeEffect: Error: Default iosScrollEdgeEffect |
| `ACTION-BAR` | `ui/action-bar/action-bar-tests-common.ts` | **failed** | 18/24 | test_ActionBarVisibility_Always_ShouldShownHiddenActionBar: TypeError: page.actionBar.nativeView.isShown is not a function |
| `XML-DECLARATION` | `xml-declaration/xml-declaration-tests.ts` | **skipped** | — (~75) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `DOCKLAYOUT` | `ui/layouts/dock-layout-tests.ts` | **failed** | 6/15 | test_setInvalidDock_Throws: Error: Expected function to throw an error, but it did not |
| `WRAPLAYOUT` | `ui/layouts/wrap-layout-tests.ts` | **failed** | 2/17 | testItemWidhtItemHeight: Error: lbl1.measureWidth |
| `ABSOLUTELAYOUT` | `ui/layouts/absolute-layout-tests.ts` | **failed** | 3/6 | testAll: TypeError: label._getCurrentLayoutBounds is not a function |
| `GRIDLAYOUT` | `ui/layouts/grid-layout-tests.ts` | **failed** | 38/63 | test_addChildAtCell_with_all_params: TypeError: this.testView.addChildAtCell is not a function |
| `STACKLAYOUT` | `ui/layouts/stack-layout-tests.ts` | **failed** | 8/19 | test_SetWrongOrientation_ShouldThrowError: Error: Setting invalid value for orientation should throw exception. |
| `FLEXBOXLAYOUT` | `ui/layouts/flexbox-layout-tests.ts` | **failed** | 57/95 | testAlignContent_flexEnd_parentPadding: Error: Expected 0 to equal -32 |
| `SAFEAREALAYOUT` | `ui/layouts/safe-area-tests.ts` | **skipped** | — (~110) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-LISTVIEW` | `ui/list-view/list-view-safe-area-tests.ts` | **skipped** | — (~9) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-SCROLL-VIEW` | `ui/scroll-view/scroll-view-safe-area-tests.ts` | **skipped** | — (~13) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-REPEATER` | `ui/repeater/repeater-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `SAFEAREA-WEBVIEW` | `ui/web-view/web-view-safe-area-tests.ts` | **skipped** | — (~5) | platform-ios-only: Explicitly gated on __APPLE__ && Utils.SDK_VERSION > 10 (iOS safe-area) |
| `ROOT-VIEWS-CSS-CLASSES` | `ui/styling/root-views-css-classes-tests.ts` | **failed** | 0/24 | test_modal_root_view_class_name_preserve_device_type_css_class: TypeError: button.showModal is not a function |
| `STYLE-PROPERTIES` | `ui/styling/style-properties-tests.ts` | **passed** | 116/116 | All tests passed unmodified |
| `FRAME` | `ui/frame/frame-tests-common.ts` | **passed** | 6/6 | All tests passed unmodified |
| `VIEW` | `ui/view/view-tests-common.ts` | **failed** | 42/79 | testSetInlineStyle: Error: Expected undefined to equal #FF0000 |
| `VIEW-LAYOUT-EVENT` | `ui/view/view-tests-layout-event.ts` | **failed** | 2/8 | test_event_LayoutChanged_GetActualSize: Error: Expected truthy value, received false |
| `STYLE` | `ui/styling/style-tests.ts` | **failed** | 104/121 | test_class_and_state_selector: Error: Color property not applied correctly. Style value is not defined. |
| `VISUAL-STATE` | `ui/styling/visual-state-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `CSS-KEYWORDS` | `ui/styling/css-keywords-tests.ts` | **failed** | 5/8 | test_value_Inherited_after_inherit: Error: color property |
| `VALUE-SOURCE` | `ui/styling/value-source-tests.ts` | **passed** | 4/4 | All tests passed unmodified |
| `BUILDER` | `ui/builder/builder-tests.ts` | **passed** | 7/7 | All tests passed unmodified |
| `BUILDER-QUALIFIERS` | `ui/builder/builder-file-qualifiers-tests.ts` | **passed** | 22/22 | All tests passed unmodified |
| `BUTTON` | `ui/button/button-tests.ts` | **skipped** | — (~27) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LABEL` | `ui/label/label-tests.ts` | **skipped** | — (~45) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW` | `ui/tab-view/tab-view-tests.ts` | **skipped** | — (~1) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TAB-VIEW-NEW` | `ui/tab-view/tab-view-tests-new.ts` | **passed** | 1/1 | All tests passed unmodified |
| `TAB-VIEW-NAVIGATION` | `ui/tab-view/tab-view-navigation-tests.ts` | **failed** | 2/3 | testWhenNavigatingBackToANonCachedPageContainingATabViewWithAListViewTheListViewIsThere: TypeError: Cannot read properties of undefined (rea |
| `IMAGE` | `ui/image/image-tests.ts` | **failed** | 7/17 | test_DimensionsAreRoundedAfterScale: Error: Actual width is different from expected width. |
| `IMAGE-CACHE` | `ui/image-cache/image-cache-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `SLIDER` | `ui/slider/slider-tests.ts` | **failed** | 24/29 | test_default_native_values: Error: Default native slider.value |
| `SWITCH` | `ui/switch/switch-tests.ts` | **failed** | 5/9 | test_default_native_values: Error: Default native switch.checked |
| `PROGRESS` | `ui/progress/progress-tests.ts` | **failed** | 7/9 | test_default_native_values: Error: Default native progress.value |
| `PLACEHOLDER` | `ui/placeholder/placeholder-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `PAGE` | `ui/page/page-tests-common.ts` | **failed** | 18/34 | test_LoadPageFromModule: Error: Failed to load component from module: ui/page/test-page-module |
| `LISTVIEW` | `ui/list-view/list-view-tests.ts` | **failed** | 15/51 | test_set_items_to_array_loads_all_items: TestTimeoutError: Test timed out in 2500ms. |
| `ACTIVITY-INDICATOR` | `ui/activity-indicator/activity-indicator-tests.ts` | **failed** | 3/5 | test_default_native_values: Error: Default native indicator.busy |
| `TEXT-BASE` | `ui/text-base/text-base-tests.ts` | **skipped** | — (~2) | platform-native-ui: Every test is guarded on iOS/Android native platform APIs (no-ops headlessly) |
| `TEXT-FIELD` | `ui/text-field/text-field-tests.ts` | **skipped** | — (~48) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TEXT-VIEW` | `ui/text-view/text-view-tests.ts` | **skipped** | — (~34) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `LIST-PICKER` | `ui/list-picker/list-picker-tests.ts` | **skipped** | — (~19) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `DATE-PICKER` | `ui/date-picker/date-picker-tests.ts` | **skipped** | — (~28) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `TIME-PICKER` | `ui/time-picker/time-picker-tests.ts` | **skipped** | — (~33) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `WEB-VIEW` | `ui/web-view/web-view-tests.ts` | **skipped** | — (~5) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `HTML-VIEW` | `ui/html-view/html-view-tests.ts` | **passed** | 2/2 | All tests passed unmodified |
| `REPEATER` | `ui/repeater/repeater-tests.ts` | **failed** | 23/25 | test_RepeaterItemsBindingsShouldWork: TypeError: Cannot read properties of undefined (reading 'items') |
| `SEGMENTED-BAR` | `ui/segmented-bar/segmented-bar-tests.ts` | **skipped** | — (~20) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `ANIMATION` | `ui/animation/animation-tests.ts` | **skipped** | — (~31) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `LIFECYCLE` | `ui/lifecycle/lifecycle-tests.ts` | **failed** | 0/5 | test_builder_sets_native_properties_once: Error: Parsing XML at 4:9: Module 'ui/lifecycle/pages/button-counter' not found for element 'ui/li |
| `CSS-ANIMATION` | `ui/animation/css-animation-tests.ts` | **failed** | 34/35 | test_ExecuteCSSAnimation: Error: Expected green to equal #008000 |
| `TRANSITIONS` | `navigation/transition-tests.ts` | **failed** | 0/~3 | exports: SharedTransition |
| `SEARCH-BAR` | `ui/search-bar/search-bar-tests.ts` | **skipped** | — (~6) | platform-native-ui: Imports platform-specific *-tests-native.{android,ios}.ts native widget assertions |
| `NAVIGATION` | `navigation/navigation-tests.ts` | **failed** | 14/15 | test_backAndForwardParentPage_nestedFrames: Error: There should be only one frame left in the stack |
| `LIVESYNC` | `livesync/livesync-tests.ts` | **skipped** | — (~19) | upstream-disabled: Commented out / disabled in upstream @nativescript/core test-runner.ts |
| `TAB-VIEW-ROOT` | `ui/tab-view/tab-view-root-tests.ts` | **failed** | 2/3 | test_offset_zero_should_raise_same_events: AssertionError: expected [ Array(3) ] to deeply equal [ Array(3) ] |
| `RESET-ROOT-VIEW` | `ui/root-view/reset-root-view-tests.ts` | **passed** | 6/6 | All tests passed unmodified |
| `ROOT-VIEW` | `ui/root-view/root-view-tests.ts` | **failed** | 2/6 | test_custom_component_rootview_css_applied: Error: Parsing XML at 1:1: Module 'ui/root-view/mymodule' not found for element 'ui/root-view/my |
| `UTILS` | `utils/utils-tests.ts` | **failed** | 5/6 | test_releaseNativeObject_canBeCalledWithNativeObject: ReferenceError: java is not defined |
| `CONSOLE (standalone)` | `console/console-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `FPS-METER (standalone)` | `fps-meter/fps-meter-tests.ts` | **passed** | 1/1 | All tests passed unmodified |
| `TRACE (standalone)` | `trace/trace-tests.ts` | **passed** | 3/3 | All tests passed unmodified |
| `DIALOG (standalone)` | `ui/dialogs/dialog-tests.ts` | **passed** | 5/5 | All tests passed unmodified |
| `GESTURES (standalone)` | `ui/gestures/gestures-tests.ts` | **passed** | 9/9 | All tests passed unmodified |

