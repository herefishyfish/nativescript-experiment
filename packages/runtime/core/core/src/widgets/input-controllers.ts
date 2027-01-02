import type { DynamicCommandTarget, NodeId } from '@ns-experiment/kernel';
import {
  createDynamicWidget,
  type CoreWidgetBaseOptions,
  type DynamicWidgetInstance,
} from './dynamic-widget.js';
import {
  ActivityIndicatorWidget,
  ProgressWidget,
  TextViewWidget,
  registerActiveCoreWidget,
  unregisterActiveCoreWidget,
} from './widget-defs.js';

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
    registerActiveCoreWidget(this.nodeId, this);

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
    unregisterActiveCoreWidget(this.nodeId);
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
