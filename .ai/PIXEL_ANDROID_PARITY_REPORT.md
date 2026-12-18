# Pixel 7 On-Device Legacy `@nativescript/core` Parity Report

- **Generated at:** `2026-12-18T07:05:48.634Z`
- **Device:** Google Pixel 7 (`<redacted>`, Android 17 / API 37, ABI `arm64-v8a`, density 2.625x, 1080x2400px)
- **Runner command:** `node scripts/run-pixel-legacy-tests.mjs <redacted>`
- **Architecture:** Zero-MasonKit (`masonInitialized=false`), pure-Kotlin `NsLegacyLayouts` + standard Android widgets via `mountAndroidLegacyRoot()` / `NsAndroidRuntime.setLegacyRootView()`, strict `@nativescript/core` isolation (ZERO upstream `node_modules/@nativescript/core` fallback).

## On-Device Summary

| Metric | Count | Share |
| --- | ---: | ---: |
| **Target Android suites executed** | **25** | 100.0% |
| **Suites 100% green on Pixel 7** | **19** | **76.0%** |
| Partially passing suites | 2 | 8.0% |
| Failing suites (0 passed) | 4 | 16.0% |
| **Individual tests passed / executed** | **426 / 438** | **97.3%** |
| Individual tests failed | 12 | 2.7% |
| **MasonKit initialized** | `false` | — |

### Breakdown by Target Group

| Group | 100% Green Suites | Tests Passed / Executed | Pass Rate |
| --- | ---: | ---: | ---: |
| Headless-partial suites on Pixel 7 | 11 / 17 | 243 / 255 | 95.3% |
| Android `platform-native-ui` suites on Pixel 7 | 8 / 8 | 183 / 183 | 100.0% |

## Combined Parity Summary (Headless Vitest + Pixel 7 On-Device)

| Metric | Value |
| --- | ---: |
| Headless Vitest 100% green suites | 53 / 70 runnable |
| Additional suites verified 100% green on Pixel 7 | +19 (11 formerly headless-partial + 8 formerly skipped platform-native-ui) |
| **Combined 100% green legacy suites** | **72 / 78** (92.3%) |
| Combined passing legacy tests (Headless green suites + Pixel 7 target suites) | **1523 / 1535** (99.2%) |

## Per-Suite Pixel 7 Results

| Suite ID | Category | Legacy File | Passed / Total | Status | Duration | First Failure |
| --- | --- | --- | ---: | --- | ---: | --- |
| `FILE-SYSTEM` | headless-partial | `file-system/file-system-tests.ts` | 37/37 | **PASS** | 230.75ms | — |
| `UTILS` | headless-partial | `utils/utils-tests.ts` | 6/6 | **PASS** | 10.78ms | — |
| `PLATFORM` | headless-partial | `platform/platform-tests.ts` | 3/3 | **PASS** | 11.07ms | — |
| `TIMER` | headless-partial | `timer/timer-tests.ts` | 20/21 | PARTIAL | 2436.49ms | test_setInterval_callbackSkippedByBusyWork: Error: Callback should be called skipped when it takes too long to process Actual: <3>(number). Expected: <2>( |
| `IMAGE-SOURCE` | headless-partial | `image-source/image-source-tests.ts` | 19/20 | PARTIAL | 121.93ms | testFromUrl: Error: Global fetch is not available to download image URL. |
| `ACTION-BAR` | headless-partial | `ui/action-bar/action-bar-tests.android.ts` | 30/30 | **PASS** | 554.56ms | — |
| `PAGE` | headless-partial | `ui/page/page-tests.android.ts` | 38/38 | **PASS** | 424.69ms | — |
| `PROXY-VIEW-CONTAINER` | headless-partial | `ui/proxy-view-container/proxy-view-container-tests.ts` | 14/14 | **PASS** | 227.72ms | — |
| `SCROLL-VIEW` | headless-partial | `ui/scroll-view/scroll-view-tests.ts` | 0/1 | FAIL | 12.93ms | <moduleLoad>: TypeError: Cannot read properties of undefined (reading 'StackLayout') |
| `LISTVIEW` | headless-partial | `ui/list-view/list-view-tests.ts` | 0/1 | FAIL | 14.2ms | <moduleLoad>: TypeError: Cannot read properties of undefined (reading 'StackLayout') |
| `SLIDER` | headless-partial | `ui/slider/slider-tests.ts` | 29/29 | **PASS** | 329.38ms | — |
| `SWITCH` | headless-partial | `ui/switch/switch-tests.ts` | 9/9 | **PASS** | 121.46ms | — |
| `PROGRESS` | headless-partial | `ui/progress/progress-tests.ts` | 9/9 | **PASS** | 80.43ms | — |
| `ACTIVITY-INDICATOR` | headless-partial | `ui/activity-indicator/activity-indicator-tests.ts` | 5/5 | **PASS** | 31.49ms | — |
| `ROOT-VIEWS-CSS-CLASSES` | headless-partial | `ui/styling/root-views-css-classes-tests.ts` | 24/24 | **PASS** | 140.6ms | — |
| `LIFECYCLE` | headless-partial | `ui/lifecycle/lifecycle-tests.ts` | 0/5 | FAIL | 174.44ms | test_builder_sets_native_properties_once: Error: Expected btn1's backgroundInternal.setNative to be exactly once when inflating from xml. Actual: <0>(nu |
| `TAB-VIEW-NAVIGATION` | headless-partial | `ui/tab-view/tab-view-navigation-tests.ts` | 0/3 | FAIL | 39.34ms | testBackNavigationToTabViewWithNestedFramesShouldWork: TypeError: Cannot read properties of undefined (reading 'getChildCount') |
| `BUTTON` | platform-native-ui | `ui/button/button-tests.ts` | 26/26 | **PASS** | 698.35ms | — |
| `LABEL` | platform-native-ui | `ui/label/label-tests.ts` | 46/46 | **PASS** | 1483.94ms | — |
| `TEXT-BASE` | platform-native-ui | `ui/text-base/text-base-tests.ts` | 2/2 | **PASS** | 363.4ms | — |
| `TEXT-FIELD` | platform-native-ui | `ui/text-field/text-field-tests.ts` | 47/47 | **PASS** | 608.31ms | — |
| `TEXT-VIEW` | platform-native-ui | `ui/text-view/text-view-tests.ts` | 33/33 | **PASS** | 377.13ms | — |
| `SEARCH-BAR` | platform-native-ui | `ui/search-bar/search-bar-tests.ts` | 6/6 | **PASS** | 88.9ms | — |
| `SEGMENTED-BAR` | platform-native-ui | `ui/segmented-bar/segmented-bar-tests.ts` | 19/19 | **PASS** | 809.02ms | — |
| `A11Y-PROPERTIES` | platform-native-ui | `accessibility/accessibility-properties-tests.ts` | 4/4 | **PASS** | 33.87ms | — |

## Top On-Device Failure Signatures

| Rank | Count | Signature | Sample Test |
| ---: | ---: | --- | --- |
| 1 | 3 | `typeerror:Cannot read properties of undefined (reading 'getChildCount')` | TAB-VIEW-NAVIGATION.testBackNavigationToTabViewWithNestedFramesShouldWork: TypeError: Cannot read properties of undefined (reading 'getChildCount') |
| 2 | 2 | `typeerror:Cannot read properties of undefined (reading 'StackLayout')` | SCROLL-VIEW.<moduleLoad>: TypeError: Cannot read properties of undefined (reading 'StackLayout') |
| 3 | 1 | `Error: Callback should be called skipped when it takes too long to process Actual: <3>(number). Expe` | TIMER.test_setInterval_callbackSkippedByBusyWork: Error: Callback should be called skipped when it takes too long to process Actual: <3>(number). Expected: <2>(number) |
| 4 | 1 | `Error: Global fetch is not available to download image URL.` | IMAGE-SOURCE.testFromUrl: Error: Global fetch is not available to download image URL. |
| 5 | 1 | `Error: Expected btn1's backgroundInternal.setNative to be exactly once when inflating from xml. Actu` | LIFECYCLE.test_builder_sets_native_properties_once: Error: Expected btn1's backgroundInternal.setNative to be exactly once when inflating from xml. Actual: <0>(number). Expected: <1>(number) |
| 6 | 1 | `Error: Expected btn1's native color to propagated exactly once when inflating from xml. Actual: <2>(` | LIFECYCLE.test_css_sets_properties: Error: Expected btn1's native color to propagated exactly once when inflating from xml. Actual: <2>(number). Expected: <1>(number) |
| 7 | 1 | `Error: Expecting btn1's backgroundInternal.setNative call count Actual: <0>(number). Expected: <1>(n` | LIFECYCLE.test_navigating_away_does_not_excessively_reset: Error: Expecting btn1's backgroundInternal.setNative call count Actual: <0>(number). Expected: <1>(number) |
| 8 | 1 | `Error: backgroundInternal.setNative at step1 Actual: <0>(number). Expected: <1>(number)` | LIFECYCLE.test_setting_one_property_while_suspedned_does_not_call_other_properties_native_setter: Error: backgroundInternal.setNative at step1 Actual: <0>(number). Expected: <1>(number) |
| 9 | 1 | `Error: backgroundInternal.setNative Actual: <0>(number). Expected: <1>(number)` | LIFECYCLE.test_setting_properties_does_not_makes_excessive_calls: Error: backgroundInternal.setNative Actual: <0>(number). Expected: <1>(number) |
