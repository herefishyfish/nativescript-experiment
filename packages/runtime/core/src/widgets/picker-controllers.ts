import type { DynamicCommandTarget, NodeId } from '@ns-experiment/kernel';
import {
  createDynamicWidget,
  type CoreWidgetBaseOptions,
  type DynamicWidgetInstance,
} from './dynamic-widget.js';
import {
  DatePickerWidget,
  ListPickerWidget,
  registerActiveCoreWidget,
  unregisterActiveCoreWidget,
} from './widget-defs.js';

/* ============================================================================
 * 6. ListPickerController ("ns/ListPicker") & DatePickerController ("ns/DatePicker")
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
    registerActiveCoreWidget(this.nodeId, this);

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
    unregisterActiveCoreWidget(this.nodeId);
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
    registerActiveCoreWidget(this.nodeId, this);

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
    unregisterActiveCoreWidget(this.nodeId);
    this.widget.dispose();
    this.listeners.clear();
  }
}
