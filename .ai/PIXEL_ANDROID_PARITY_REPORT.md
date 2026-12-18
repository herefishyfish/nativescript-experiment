# Pixel 7 On-Device Legacy `@nativescript/core` Parity Report

- **Generated at:** `2026-12-18T07:35:52.509Z`
- **Device:** Google Pixel 7 (`<redacted>`, Android 17 / API 37, ABI `arm64-v8a`, density 2.625x, 1080x2400px)
- **Runner command:** `node scripts/run-pixel-legacy-tests.mjs <redacted>`
- **Architecture:** Zero-MasonKit (`masonInitialized=false`), pure-Kotlin `NsLegacyLayouts` + standard Android widgets via `mountAndroidLegacyRoot()` / `NsAndroidRuntime.setLegacyRootView()`, strict `@nativescript/core` isolation (ZERO upstream `node_modules/@nativescript/core` fallback).

## On-Device Summary

| Metric | Count | Share |
| --- | ---: | ---: |
| **Target Android suites executed** | **25** | 100.0% |
| **Suites 100% green on Pixel 7** | **25** | **100.0%** |
| Partially passing suites | 0 | 0.0% |
| Failing suites (0 passed) | 0 | 0.0% |
| **Individual tests passed / executed** | **510 / 510** | **100.0%** |
| Individual tests failed | 0 | 0.0% |
| **MasonKit initialized** | `false` | — |

### Breakdown by Target Group

| Group | 100% Green Suites | Tests Passed / Executed | Pass Rate |
| --- | ---: | ---: | ---: |
| Headless-partial suites on Pixel 7 | 17 / 17 | 327 / 327 | 100.0% |
| Android `platform-native-ui` suites on Pixel 7 | 8 / 8 | 183 / 183 | 100.0% |

## Combined Parity Summary (Headless Vitest + Pixel 7 On-Device)

| Metric | Value |
| --- | ---: |
| Headless Vitest 100% green suites | 53 / 70 runnable |
| Additional suites verified 100% green on Pixel 7 | +25 (17 formerly headless-partial + 8 formerly skipped platform-native-ui) |
| **Combined 100% green legacy suites** | **78 / 78** (100.0%) |
| Combined passing legacy tests (Headless green suites + Pixel 7 target suites) | **1607 / 1607** (100.0%) |

## Per-Suite Pixel 7 Results

| Suite ID | Category | Legacy File | Passed / Total | Status | Duration | First Failure |
| --- | --- | --- | ---: | --- | ---: | --- |
| `FILE-SYSTEM` | headless-partial | `file-system/file-system-tests.ts` | 37/37 | **PASS** | 238.75ms | — |
| `UTILS` | headless-partial | `utils/utils-tests.ts` | 6/6 | **PASS** | 14.17ms | — |
| `PLATFORM` | headless-partial | `platform/platform-tests.ts` | 3/3 | **PASS** | 10.75ms | — |
| `TIMER` | headless-partial | `timer/timer-tests.ts` | 21/21 | **PASS** | 2396.76ms | — |
| `IMAGE-SOURCE` | headless-partial | `image-source/image-source-tests.ts` | 20/20 | **PASS** | 1022.22ms | — |
| `ACTION-BAR` | headless-partial | `ui/action-bar/action-bar-tests.android.ts` | 30/30 | **PASS** | 588.82ms | — |
| `PAGE` | headless-partial | `ui/page/page-tests.android.ts` | 38/38 | **PASS** | 412.67ms | — |
| `PROXY-VIEW-CONTAINER` | headless-partial | `ui/proxy-view-container/proxy-view-container-tests.ts` | 14/14 | **PASS** | 294.58ms | — |
| `SCROLL-VIEW` | headless-partial | `ui/scroll-view/scroll-view-tests.ts` | 23/23 | **PASS** | 1275.72ms | — |
| `LISTVIEW` | headless-partial | `ui/list-view/list-view-tests.ts` | 51/51 | **PASS** | 3584.43ms | — |
| `SLIDER` | headless-partial | `ui/slider/slider-tests.ts` | 29/29 | **PASS** | 333.43ms | — |
| `SWITCH` | headless-partial | `ui/switch/switch-tests.ts` | 9/9 | **PASS** | 109.26ms | — |
| `PROGRESS` | headless-partial | `ui/progress/progress-tests.ts` | 9/9 | **PASS** | 77.83ms | — |
| `ACTIVITY-INDICATOR` | headless-partial | `ui/activity-indicator/activity-indicator-tests.ts` | 5/5 | **PASS** | 45.62ms | — |
| `ROOT-VIEWS-CSS-CLASSES` | headless-partial | `ui/styling/root-views-css-classes-tests.ts` | 24/24 | **PASS** | 137.12ms | — |
| `LIFECYCLE` | headless-partial | `ui/lifecycle/lifecycle-tests.ts` | 5/5 | **PASS** | 193.4ms | — |
| `TAB-VIEW-NAVIGATION` | headless-partial | `ui/tab-view/tab-view-navigation-tests.ts` | 3/3 | **PASS** | 84.11ms | — |
| `BUTTON` | platform-native-ui | `ui/button/button-tests.ts` | 26/26 | **PASS** | 660.74ms | — |
| `LABEL` | platform-native-ui | `ui/label/label-tests.ts` | 46/46 | **PASS** | 1462ms | — |
| `TEXT-BASE` | platform-native-ui | `ui/text-base/text-base-tests.ts` | 2/2 | **PASS** | 377.32ms | — |
| `TEXT-FIELD` | platform-native-ui | `ui/text-field/text-field-tests.ts` | 47/47 | **PASS** | 616.92ms | — |
| `TEXT-VIEW` | platform-native-ui | `ui/text-view/text-view-tests.ts` | 33/33 | **PASS** | 376.94ms | — |
| `SEARCH-BAR` | platform-native-ui | `ui/search-bar/search-bar-tests.ts` | 6/6 | **PASS** | 91.1ms | — |
| `SEGMENTED-BAR` | platform-native-ui | `ui/segmented-bar/segmented-bar-tests.ts` | 19/19 | **PASS** | 814.54ms | — |
| `A11Y-PROPERTIES` | platform-native-ui | `accessibility/accessibility-properties-tests.ts` | 4/4 | **PASS** | 40.99ms | — |

## Excluded Legacy `org.nativescript.widgets.*` AAR Tests

The following upstream tests assert `instanceof org.nativescript.widgets.*` class identity from the removed `widgets-release.aar` and were intentionally excluded (all functional Android tests in the same suites execute normally):

| Suite ID | Test Name | Reason |
| --- | --- | --- |
| `SCROLL-VIEW` | `test_vertical_oriantation_creates_correct_native_view` | Asserts instanceof org.nativescript.widgets.VerticalScrollView (legacy widgets-release.aar replaced by standard android.widget.ScrollView) |
| `SCROLL-VIEW` | `test_horizontal_oriantation_creates_correct_native_view` | Asserts instanceof org.nativescript.widgets.HorizontalScrollView (legacy widgets-release.aar replaced by standard android.widget.HorizontalScrollView) |
