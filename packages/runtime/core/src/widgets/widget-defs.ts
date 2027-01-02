import { defineNativeWidget, type NodeId } from '@ns-experiment/kernel';

/* ============================================================================
 * Qualified Widget Names & Dynamic Wire Definitions
 * ============================================================================ */

export const TEXT_VIEW_WIDGET_NAME = 'ns/TextView' as const;
export const ACTIVITY_INDICATOR_WIDGET_NAME = 'ns/ActivityIndicator' as const;
export const PROGRESS_WIDGET_NAME = 'ns/Progress' as const;
export const WEB_VIEW_WIDGET_NAME = 'ns/WebView' as const;
export const BOTTOM_SHEET_WIDGET_NAME = 'ns/BottomSheet' as const;
export const LIST_PICKER_WIDGET_NAME = 'ns/ListPicker' as const;
export const DATE_PICKER_WIDGET_NAME = 'ns/DatePicker' as const;

export const TextViewWidget = defineNativeWidget(TEXT_VIEW_WIDGET_NAME, {
  props: {
    text: 'str',
    hint: 'str',
    textColor: 'color',
    hintColor: 'color',
    fontSize: 'f32',
    minLines: 'i32',
    maxLines: 'i32',
    editable: 'bool',
    backgroundColor: 'color',
    cornerRadius: 'f32',
    maxLength: 'i32',
    focus: 'bool',
  },
  events: ['textChange', 'focusChange'] as const,
});

export const ActivityIndicatorWidget = defineNativeWidget(ACTIVITY_INDICATOR_WIDGET_NAME, {
  props: {
    busy: 'bool',
    color: 'color',
  },
  events: [] as const,
});

export const ProgressWidget = defineNativeWidget(PROGRESS_WIDGET_NAME, {
  props: {
    value: 'f32',
    maxValue: 'f32',
    color: 'color',
    backgroundColor: 'color',
  },
  events: [] as const,
});

export const WebViewWidget = defineNativeWidget(WEB_VIEW_WIDGET_NAME, {
  props: {
    src: 'str',
    html: 'str',
    javascriptEnabled: 'bool',
    goBack: 'i32',
    goForward: 'i32',
    reload: 'i32',
  },
  events: ['loadStarted', 'loadFinished', 'loadError'] as const,
});

export const BottomSheetWidget = defineNativeWidget(BOTTOM_SHEET_WIDGET_NAME, {
  props: {
    open: 'bool',
    title: 'str',
    subtitle: 'str',
    actionsJson: 'json',
    cancelText: 'str',
    backgroundColor: 'color',
    textColor: 'color',
    cancelable: 'bool',
  },
  events: ['actionTap', 'dismiss'] as const,
});

export const ListPickerWidget = defineNativeWidget(LIST_PICKER_WIDGET_NAME, {
  props: {
    itemsJson: 'json',
    selectedIndex: 'i32',
    color: 'color',
    wrapSelectorWheel: 'bool',
    enabled: 'bool',
  },
  events: ['selectedIndexChange'] as const,
});

export const DatePickerWidget = defineNativeWidget(DATE_PICKER_WIDGET_NAME, {
  props: {
    year: 'i32',
    month: 'i32',
    day: 'i32',
    minDateMs: 'str',
    maxDateMs: 'str',
    enabled: 'bool',
  },
  events: ['dateChange'] as const,
});

/* ============================================================================
 * Global Event Dispatcher for All Live Core Widget Controllers
 * ============================================================================ */

export interface NativeEventCapableController {
  handleNativeEvent(eventName: string, rawValue?: string): boolean;
}

const activeCoreWidgets = new Map<number, NativeEventCapableController>();

export function registerActiveCoreWidget(
  nodeId: NodeId | number,
  controller: NativeEventCapableController,
): void {
  activeCoreWidgets.set(Number(nodeId), controller);
}

export function unregisterActiveCoreWidget(nodeId: NodeId | number): void {
  activeCoreWidgets.delete(Number(nodeId));
}

/**
 * Routes a native `NsUiEventListener.onNodeValueEvent(nodeId, eventName, rawValue)` callback
 * to any live core widget controller (`TextViewController`, `WebViewController`,
 * `BottomSheetController`, `ListPickerController`, `DatePickerController`).
 */
export function dispatchCoreWidgetEvent(
  nodeId: NodeId | number,
  eventName: string,
  rawValue = '',
): boolean {
  const ctrl = activeCoreWidgets.get(Number(nodeId));
  if (!ctrl) return false;
  return ctrl.handleNativeEvent(eventName, rawValue);
}
