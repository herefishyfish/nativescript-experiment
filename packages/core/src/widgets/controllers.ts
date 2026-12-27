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

import { defineNativeWidget, type DynamicCommandTarget, type NodeId } from '@ns-experiment/kernel';
import {
  createDynamicWidget,
  type CoreWidgetBaseOptions,
  type DynamicWidgetInstance,
} from './dynamic-widget.js';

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

interface NativeEventCapableController {
  handleNativeEvent(eventName: string, rawValue?: string): boolean;
}

const activeCoreWidgets = new Map<number, NativeEventCapableController>();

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

/* ============================================================================
 * 1. TextViewController ("ns/TextView")
 * ============================================================================ */

export interface TextViewOptions extends CoreWidgetBaseOptions {
  readonly text?: string | undefined;
  readonly hint?: string | undefined;
  readonly textColor?: number | string | undefined;
  readonly hintColor?: number | string | undefined;
  readonly fontSize?: number | undefined;
  readonly minLines?: number | undefined;
  readonly maxLines?: number | undefined;
  readonly editable?: boolean | undefined;
  readonly backgroundColor?: number | string | undefined;
  readonly cornerRadius?: number | undefined;
  readonly maxLength?: number | undefined;
  readonly focus?: boolean | undefined;
  readonly onTextChange?: ((text: string) => void) | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
}

export class TextViewController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof TextViewWidget.schema.props>;
  private readonly textListeners = new Set<(text: string) => void>();
  private readonly focusListeners = new Set<(focused: boolean) => void>();
  private currentText = '';
  private currentFocused = false;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: TextViewOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, TextViewWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    activeCoreWidgets.set(Number(this.nodeId), this);

    if (options.onTextChange) this.textListeners.add(options.onTextChange);
    if (options.onFocusChange) this.focusListeners.add(options.onFocusChange);

    if (options.hint !== undefined) this.setHint(options.hint);
    if (options.textColor !== undefined) this.setTextColor(options.textColor);
    if (options.hintColor !== undefined) this.setHintColor(options.hintColor);
    if (options.fontSize !== undefined) this.setFontSize(options.fontSize);
    if (options.minLines !== undefined) this.setMinLines(options.minLines);
    if (options.maxLines !== undefined) this.setMaxLines(options.maxLines);
    if (options.editable !== undefined) this.setEditable(options.editable);
    if (options.backgroundColor !== undefined) this.setBackgroundColor(options.backgroundColor);
    if (options.cornerRadius !== undefined) this.setCornerRadius(options.cornerRadius);
    if (options.maxLength !== undefined) this.setMaxLength(options.maxLength);
    if (options.text !== undefined) this.setText(options.text);
    if (options.focus !== undefined) this.setFocus(options.focus);
  }

  get text(): string {
    return this.currentText;
  }

  get focused(): boolean {
    return this.currentFocused;
  }

  setText(value: string): this {
    if (!this.destroyed) {
      this.currentText = value;
      this.widget.set('text', value);
    }
    return this;
  }

  setHint(value: string): this {
    if (!this.destroyed) this.widget.set('hint', value);
    return this;
  }

  setTextColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('textColor', color);
    return this;
  }

  setHintColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('hintColor', color);
    return this;
  }

  setFontSize(sp: number): this {
    if (!this.destroyed) this.widget.set('fontSize', sp);
    return this;
  }

  setMinLines(lines: number): this {
    if (!this.destroyed) this.widget.set('minLines', Math.max(1, Math.trunc(lines)));
    return this;
  }

  setMaxLines(lines: number): this {
    if (!this.destroyed) this.widget.set('maxLines', Math.max(0, Math.trunc(lines)));
    return this;
  }

  setEditable(editable: boolean): this {
    if (!this.destroyed) this.widget.set('editable', editable);
    return this;
  }

  setBackgroundColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('backgroundColor', color);
    return this;
  }

  setCornerRadius(dp: number): this {
    if (!this.destroyed) this.widget.set('cornerRadius', Math.max(0, dp));
    return this;
  }

  setMaxLength(maxLen: number): this {
    if (!this.destroyed) this.widget.set('maxLength', Math.max(0, Math.trunc(maxLen)));
    return this;
  }

  setFocus(focus: boolean): this {
    if (!this.destroyed) {
      this.currentFocused = focus;
      this.widget.set('focus', focus);
    }
    return this;
  }

  onTextChange(listener: (text: string) => void): () => void {
    this.textListeners.add(listener);
    return () => {
      this.textListeners.delete(listener);
    };
  }

  onFocusChange(listener: (focused: boolean) => void): () => void {
    this.focusListeners.add(listener);
    return () => {
      this.focusListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    if (eventName === 'textChange') {
      this.currentText = rawValue;
      for (const fn of [...this.textListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'focusChange') {
      const focused = rawValue === 'true' || rawValue === '1';
      this.currentFocused = focused;
      for (const fn of [...this.focusListeners]) fn(focused);
      return true;
    }
    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeCoreWidgets.delete(Number(this.nodeId));
    this.widget.dispose();
    this.textListeners.clear();
    this.focusListeners.clear();
  }
}

/* ============================================================================
 * 2. ActivityIndicatorController ("ns/ActivityIndicator")
 * ============================================================================ */

export interface ActivityIndicatorOptions extends CoreWidgetBaseOptions {
  readonly busy?: boolean | undefined;
  readonly color?: number | string | undefined;
}

export class ActivityIndicatorController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof ActivityIndicatorWidget.schema.props>;
  private currentBusy = true;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: ActivityIndicatorOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, ActivityIndicatorWidget, options);
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    if (options.busy !== undefined) this.setBusy(options.busy);
    if (options.color !== undefined) this.setColor(options.color);
  }

  get busy(): boolean {
    return this.currentBusy;
  }

  setBusy(busy: boolean): this {
    if (!this.destroyed) {
      this.currentBusy = Boolean(busy);
      this.widget.set('busy', this.currentBusy);
    }
    return this;
  }

  setColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('color', color);
    return this;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.widget.dispose();
  }
}

/* ============================================================================
 * 3. ProgressController ("ns/Progress")
 * ============================================================================ */

export interface ProgressOptions extends CoreWidgetBaseOptions {
  readonly value?: number | undefined;
  readonly maxValue?: number | undefined;
  readonly color?: number | string | undefined;
  readonly backgroundColor?: number | string | undefined;
}

export class ProgressController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof ProgressWidget.schema.props>;
  private currentValue = 0;
  private currentMaxValue = 100;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: ProgressOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, ProgressWidget, options);
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    if (options.maxValue !== undefined) this.setMaxValue(options.maxValue);
    if (options.value !== undefined) this.setValue(options.value);
    if (options.color !== undefined) this.setColor(options.color);
    if (options.backgroundColor !== undefined) this.setBackgroundColor(options.backgroundColor);
  }

  get value(): number {
    return this.currentValue;
  }

  get maxValue(): number {
    return this.currentMaxValue;
  }

  get progress(): number {
    if (this.currentMaxValue <= 0) return 0;
    return Math.min(1, Math.max(0, this.currentValue / this.currentMaxValue));
  }

  setValue(value: number): this {
    if (!this.destroyed) {
      this.currentValue = Number.isFinite(value) ? Math.max(0, value) : 0;
      this.widget.set('value', this.currentValue);
    }
    return this;
  }

  setMaxValue(maxValue: number): this {
    if (!this.destroyed) {
      this.currentMaxValue = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 100;
      this.widget.set('maxValue', this.currentMaxValue);
    }
    return this;
  }

  setColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('color', color);
    return this;
  }

  setBackgroundColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('backgroundColor', color);
    return this;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.widget.dispose();
  }
}

/* ============================================================================
 * 4. WebViewController ("ns/WebView")
 * ============================================================================ */

export interface WebViewLoadError {
  readonly url: string;
  readonly code: number;
  readonly message: string;
}

export interface WebViewOptions extends CoreWidgetBaseOptions {
  readonly src?: string | undefined;
  readonly html?: string | undefined;
  readonly javascriptEnabled?: boolean | undefined;
  readonly onLoadStarted?: ((url: string) => void) | undefined;
  readonly onLoadFinished?: ((url: string) => void) | undefined;
  readonly onLoadError?: ((error: WebViewLoadError) => void) | undefined;
}

export class WebViewController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof WebViewWidget.schema.props>;
  private readonly loadStartedListeners = new Set<(url: string) => void>();
  private readonly loadFinishedListeners = new Set<(url: string) => void>();
  private readonly loadErrorListeners = new Set<(error: WebViewLoadError) => void>();
  private currentSrc = '';
  private goBackSeq = 0;
  private goForwardSeq = 0;
  private reloadSeq = 0;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: WebViewOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, WebViewWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    activeCoreWidgets.set(Number(this.nodeId), this);

    if (options.onLoadStarted) this.loadStartedListeners.add(options.onLoadStarted);
    if (options.onLoadFinished) this.loadFinishedListeners.add(options.onLoadFinished);
    if (options.onLoadError) this.loadErrorListeners.add(options.onLoadError);

    if (options.javascriptEnabled !== undefined) {
      this.setJavascriptEnabled(options.javascriptEnabled);
    }
    if (options.src !== undefined) {
      this.setSrc(options.src);
    } else if (options.html !== undefined) {
      this.setHtml(options.html);
    }
  }

  get src(): string {
    return this.currentSrc;
  }

  setSrc(url: string): this {
    if (!this.destroyed) {
      this.currentSrc = url;
      this.widget.set('src', url);
    }
    return this;
  }

  setHtml(html: string): this {
    if (!this.destroyed) {
      this.currentSrc = '';
      this.widget.set('html', html);
    }
    return this;
  }

  setJavascriptEnabled(enabled: boolean): this {
    if (!this.destroyed) this.widget.set('javascriptEnabled', enabled);
    return this;
  }

  goBack(): this {
    if (!this.destroyed) this.widget.set('goBack', ++this.goBackSeq);
    return this;
  }

  goForward(): this {
    if (!this.destroyed) this.widget.set('goForward', ++this.goForwardSeq);
    return this;
  }

  reload(): this {
    if (!this.destroyed) this.widget.set('reload', ++this.reloadSeq);
    return this;
  }

  onLoadStarted(listener: (url: string) => void): () => void {
    this.loadStartedListeners.add(listener);
    return () => {
      this.loadStartedListeners.delete(listener);
    };
  }

  onLoadFinished(listener: (url: string) => void): () => void {
    this.loadFinishedListeners.add(listener);
    return () => {
      this.loadFinishedListeners.delete(listener);
    };
  }

  onLoadError(listener: (error: WebViewLoadError) => void): () => void {
    this.loadErrorListeners.add(listener);
    return () => {
      this.loadErrorListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    if (eventName === 'loadStarted') {
      if (rawValue) this.currentSrc = rawValue;
      for (const fn of [...this.loadStartedListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'loadFinished') {
      if (rawValue) this.currentSrc = rawValue;
      for (const fn of [...this.loadFinishedListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'loadError') {
      let parsed: WebViewLoadError;
      try {
        const obj = JSON.parse(rawValue) as Record<string, unknown>;
        parsed = {
          url: typeof obj['url'] === 'string' ? obj['url'] : '',
          code: typeof obj['code'] === 'number' ? obj['code'] : -1,
          message: typeof obj['message'] === 'string' ? obj['message'] : rawValue,
        };
      } catch {
        parsed = { url: this.currentSrc, code: -1, message: rawValue || 'WebView load error' };
      }
      for (const fn of [...this.loadErrorListeners]) fn(parsed);
      return true;
    }
    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeCoreWidgets.delete(Number(this.nodeId));
    this.widget.dispose();
    this.loadStartedListeners.clear();
    this.loadFinishedListeners.clear();
    this.loadErrorListeners.clear();
  }
}

/* ============================================================================
 * 5. BottomSheetController ("ns/BottomSheet")
 * ============================================================================ */

export interface BottomSheetAction {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly icon?: string | undefined;
  readonly destructive?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

export type BottomSheetDismissReason = 'action' | 'cancel' | 'programmatic';

export interface BottomSheetPresentOptions {
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly actions?: readonly BottomSheetAction[] | undefined;
  readonly cancelText?: string | undefined;
  readonly backgroundColor?: number | string | undefined;
  readonly textColor?: number | string | undefined;
  readonly cancelable?: boolean | undefined;
}

export interface BottomSheetOptions extends CoreWidgetBaseOptions, BottomSheetPresentOptions {
  readonly open?: boolean | undefined;
  readonly onActionTap?: ((actionId: string) => void) | undefined;
  readonly onDismiss?: ((reason: BottomSheetDismissReason) => void) | undefined;
}

export class BottomSheetController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof BottomSheetWidget.schema.props>;
  private readonly actionListeners = new Set<(actionId: string) => void>();
  private readonly dismissListeners = new Set<(reason: BottomSheetDismissReason) => void>();
  private currentOpen = false;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: BottomSheetOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, BottomSheetWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    activeCoreWidgets.set(Number(this.nodeId), this);

    if (options.onActionTap) this.actionListeners.add(options.onActionTap);
    if (options.onDismiss) this.dismissListeners.add(options.onDismiss);

    this.applyContentOptions(options);
    if (options.open) {
      this.setOpen(true);
    }
  }

  get isOpen(): boolean {
    return this.currentOpen;
  }

  private applyContentOptions(options: BottomSheetPresentOptions): void {
    if (options.title !== undefined) this.setTitle(options.title);
    if (options.subtitle !== undefined) this.setSubtitle(options.subtitle);
    if (options.actions !== undefined) this.setActions(options.actions);
    if (options.cancelText !== undefined) this.setCancelText(options.cancelText);
    if (options.backgroundColor !== undefined) this.setBackgroundColor(options.backgroundColor);
    if (options.textColor !== undefined) this.setTextColor(options.textColor);
    if (options.cancelable !== undefined) this.setCancelable(options.cancelable);
  }

  setTitle(title: string): this {
    if (!this.destroyed) this.widget.set('title', title);
    return this;
  }

  setSubtitle(subtitle: string): this {
    if (!this.destroyed) this.widget.set('subtitle', subtitle);
    return this;
  }

  setActions(actions: readonly BottomSheetAction[]): this {
    if (!this.destroyed) this.widget.set('actionsJson', actions);
    return this;
  }

  setCancelText(text: string): this {
    if (!this.destroyed) this.widget.set('cancelText', text);
    return this;
  }

  setBackgroundColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('backgroundColor', color);
    return this;
  }

  setTextColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('textColor', color);
    return this;
  }

  setCancelable(cancelable: boolean): this {
    if (!this.destroyed) this.widget.set('cancelable', cancelable);
    return this;
  }

  setOpen(open: boolean): this {
    if (!this.destroyed) {
      this.currentOpen = Boolean(open);
      this.widget.set('open', this.currentOpen);
    }
    return this;
  }

  show(options?: BottomSheetPresentOptions): this {
    if (this.destroyed) return this;
    if (options) this.applyContentOptions(options);
    return this.setOpen(true);
  }

  hide(): this {
    return this.setOpen(false);
  }

  onActionTap(listener: (actionId: string) => void): () => void {
    this.actionListeners.add(listener);
    return () => {
      this.actionListeners.delete(listener);
    };
  }

  onDismiss(listener: (reason: BottomSheetDismissReason) => void): () => void {
    this.dismissListeners.add(listener);
    return () => {
      this.dismissListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    if (eventName === 'actionTap') {
      for (const fn of [...this.actionListeners]) fn(rawValue);
      return true;
    }
    if (eventName === 'dismiss') {
      this.currentOpen = false;
      const reason: BottomSheetDismissReason =
        rawValue === 'action' || rawValue === 'programmatic' ? rawValue : 'cancel';
      for (const fn of [...this.dismissListeners]) fn(reason);
      return true;
    }
    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    if (this.currentOpen) {
      this.widget.set('open', false);
      this.currentOpen = false;
    }
    this.destroyed = true;
    activeCoreWidgets.delete(Number(this.nodeId));
    this.widget.dispose();
    this.actionListeners.clear();
    this.dismissListeners.clear();
  }
}

/* ============================================================================
 * 6. Universal ListPickerController ("ns/ListPicker") & DatePickerController ("ns/DatePicker")
 * ============================================================================ */

export interface ListPickerOptions extends CoreWidgetBaseOptions {
  readonly items?: readonly string[] | undefined;
  readonly selectedIndex?: number | undefined;
  readonly color?: number | string | undefined;
  readonly wrapSelectorWheel?: boolean | undefined;
  readonly enabled?: boolean | undefined;
  readonly onSelectedIndexChange?: ((index: number) => void) | undefined;
}

export class ListPickerController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof ListPickerWidget.schema.props>;
  private readonly listeners = new Set<(index: number) => void>();
  private currentIndex = 0;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: ListPickerOptions = {},
  ) {
    this.widget = createDynamicWidget(producer, ListPickerWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    activeCoreWidgets.set(Number(this.nodeId), this);

    if (options.onSelectedIndexChange) this.listeners.add(options.onSelectedIndexChange);
    if (options.items !== undefined) this.setItems(options.items);
    if (options.selectedIndex !== undefined) this.setSelectedIndex(options.selectedIndex);
    if (options.color !== undefined) this.setColor(options.color);
    if (options.wrapSelectorWheel !== undefined) {
      this.setWrapSelectorWheel(options.wrapSelectorWheel);
    }
    if (options.enabled !== undefined) this.setEnabled(options.enabled);
  }

  get selectedIndex(): number {
    return this.currentIndex;
  }

  setItems(items: readonly string[]): this {
    if (!this.destroyed) this.widget.set('itemsJson', items);
    return this;
  }

  setSelectedIndex(index: number): this {
    if (!this.destroyed) {
      this.currentIndex = Math.max(0, Math.trunc(index));
      this.widget.set('selectedIndex', this.currentIndex);
    }
    return this;
  }

  setColor(color: number | string): this {
    if (!this.destroyed) this.widget.set('color', color);
    return this;
  }

  setWrapSelectorWheel(wrap: boolean): this {
    if (!this.destroyed) this.widget.set('wrapSelectorWheel', wrap);
    return this;
  }

  setEnabled(enabled: boolean): this {
    if (!this.destroyed) this.widget.set('enabled', enabled);
    return this;
  }

  onSelectedIndexChange(listener: (index: number) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed || eventName !== 'selectedIndexChange') return false;
    const idx = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(idx)) return false;
    this.currentIndex = idx;
    for (const fn of [...this.listeners]) fn(idx);
    return true;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeCoreWidgets.delete(Number(this.nodeId));
    this.widget.dispose();
    this.listeners.clear();
  }
}

export interface DatePickerValue {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export interface DatePickerOptions extends CoreWidgetBaseOptions {
  readonly year?: number | undefined;
  readonly month?: number | undefined;
  readonly day?: number | undefined;
  readonly minDate?: Date | number | undefined;
  readonly maxDate?: Date | number | undefined;
  readonly enabled?: boolean | undefined;
  readonly onDateChange?: ((date: DatePickerValue) => void) | undefined;
}

export class DatePickerController {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  private readonly widget: DynamicWidgetInstance<typeof DatePickerWidget.schema.props>;
  private readonly listeners = new Set<(date: DatePickerValue) => void>();
  private currentYear: number;
  private currentMonth: number;
  private currentDay: number;
  private destroyed = false;

  constructor(
    producer?: DynamicCommandTarget | null,
    options: DatePickerOptions = {},
  ) {
    const now = new Date();
    this.currentYear = options.year ?? now.getFullYear();
    this.currentMonth = options.month ?? now.getMonth() + 1;
    this.currentDay = options.day ?? now.getDate();

    this.widget = createDynamicWidget(producer, DatePickerWidget, {
      ...options,
      onValueEvent: (eventName, rawValue) => {
        this.handleNativeEvent(eventName, rawValue);
      },
    });
    this.nodeId = this.widget.nodeId;
    this.headless = this.widget.headless;
    activeCoreWidgets.set(Number(this.nodeId), this);

    if (options.onDateChange) this.listeners.add(options.onDateChange);
    if (options.year !== undefined) this.setYear(options.year);
    if (options.month !== undefined) this.setMonth(options.month);
    if (options.day !== undefined) this.setDay(options.day);
    if (options.minDate !== undefined) this.setMinDate(options.minDate);
    if (options.maxDate !== undefined) this.setMaxDate(options.maxDate);
    if (options.enabled !== undefined) this.setEnabled(options.enabled);
  }

  get value(): DatePickerValue {
    return { year: this.currentYear, month: this.currentMonth, day: this.currentDay };
  }

  setYear(year: number): this {
    if (!this.destroyed) {
      this.currentYear = Math.trunc(year);
      this.widget.set('year', this.currentYear);
    }
    return this;
  }

  setMonth(month: number): this {
    if (!this.destroyed) {
      this.currentMonth = Math.min(12, Math.max(1, Math.trunc(month)));
      this.widget.set('month', this.currentMonth);
    }
    return this;
  }

  setDay(day: number): this {
    if (!this.destroyed) {
      this.currentDay = Math.min(31, Math.max(1, Math.trunc(day)));
      this.widget.set('day', this.currentDay);
    }
    return this;
  }

  setMinDate(date: Date | number | null): this {
    if (!this.destroyed) {
      const ms = date instanceof Date ? date.getTime() : typeof date === 'number' ? date : null;
      this.widget.set('minDateMs', ms !== null && Number.isFinite(ms) ? String(Math.trunc(ms)) : '');
    }
    return this;
  }

  setMaxDate(date: Date | number | null): this {
    if (!this.destroyed) {
      const ms = date instanceof Date ? date.getTime() : typeof date === 'number' ? date : null;
      this.widget.set('maxDateMs', ms !== null && Number.isFinite(ms) ? String(Math.trunc(ms)) : '');
    }
    return this;
  }

  setEnabled(enabled: boolean): this {
    if (!this.destroyed) this.widget.set('enabled', enabled);
    return this;
  }

  onDateChange(listener: (date: DatePickerValue) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed || eventName !== 'dateChange') return false;
    const parts = rawValue.split('-');
    if (parts.length !== 3) return false;
    const year = Number.parseInt(parts[0] ?? '', 10);
    const month = Number.parseInt(parts[1] ?? '', 10);
    const day = Number.parseInt(parts[2] ?? '', 10);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return false;
    this.currentYear = year;
    this.currentMonth = month;
    this.currentDay = day;
    const next: DatePickerValue = { year, month, day };
    for (const fn of [...this.listeners]) fn(next);
    return true;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeCoreWidgets.delete(Number(this.nodeId));
    this.widget.dispose();
    this.listeners.clear();
  }
}
