/**
 * Framework-agnostic TypeScript controllers for universal core Android native widgets:
 * - `TextViewController` (`"ns/TextView"`)
 * - `ActivityIndicatorController` (`"ns/ActivityIndicator"`)
 * - `ProgressController` (`"ns/Progress"`)
 * - `WebViewController` (`"ns/WebView"`)
 * - `BottomSheetController` (`"ns/BottomSheet"`)
 * - `ListPickerController` (`"ns/ListPicker"`)
 * - `DatePickerController` (`"ns/DatePicker"`)
 *
 * Works across Angular, Vue, Solid, React, XML, and headless Vitest tests.
 */

export {
  ACTIVITY_INDICATOR_WIDGET_NAME,
  ActivityIndicatorWidget,
  BOTTOM_SHEET_WIDGET_NAME,
  BottomSheetWidget,
  DATE_PICKER_WIDGET_NAME,
  DatePickerWidget,
  LIST_PICKER_WIDGET_NAME,
  ListPickerWidget,
  PROGRESS_WIDGET_NAME,
  ProgressWidget,
  TEXT_VIEW_WIDGET_NAME,
  TextViewWidget,
  WEB_VIEW_WIDGET_NAME,
  WebViewWidget,
  dispatchCoreWidgetEvent,
} from './widget-defs.js';

export {
  ActivityIndicatorController,
  ProgressController,
  TextViewController,
  type ActivityIndicatorOptions,
  type ProgressOptions,
  type TextViewOptions,
} from './input-controllers.js';

export {
  BottomSheetController,
  WebViewController,
  type BottomSheetAction,
  type BottomSheetDismissReason,
  type BottomSheetOptions,
  type BottomSheetPresentOptions,
  type WebViewLoadError,
  type WebViewOptions,
} from './web-sheet-controllers.js';

export {
  DatePickerController,
  ListPickerController,
  type DatePickerOptions,
  type DatePickerValue,
  type ListPickerOptions,
} from './picker-controllers.js';
