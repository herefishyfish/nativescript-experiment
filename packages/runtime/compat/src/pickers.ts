/**
 * Zero-opcode `@nativescript/core`-compatible Android picker widgets:
 * `ListPicker`, `DatePicker`, and `TimePicker`.
 *
 * Built strictly over `@ns-experiment/kernel`'s Dynamic Wire Registry
 * (`defineNativeWidget()` + `syncWireRegistry()`) with ZERO static opcodes:
 * - Android SAB Dynamic Wire mode: auto-syncs the wire registry, emits `CREATE_DYNAMIC`
 *   and `WIDGET_DYNAMIC` props in the active `StandardSabSession` batch, and wires
 *   `NsUiEventListener` value callbacks back to reactive property changes.
 * - Headless Node/Vitest mode: full pure-TS state, validation, clamping, and Date/Time
 *   synchronization with zero Android globals required.
 */

import {
  defineNativeWidget,
  getActiveWireRegistry,
  syncWireRegistry,
  type CommandRingBuffer,
  type NativeWidgetHandle,
  type WirePropSchema,
  type WirePropValueMap,
} from '@ns-experiment/kernel';
import type { CompatKernelHost } from './kernel-host.js';
import { colorToAndroidArgb } from './layouts/index.js';
import { ObservableArray, type ChangedData } from './observable.js';
import { CoercibleProperty, Property, booleanConverter } from './properties.js';
import { getActiveStandardSabSession, type StandardSabSession } from './sab-android.js';
import { View, colorProperty, isEnabledProperty } from './view.js';
import { addWeakEventListener, removeWeakEventListener } from './weak-event-listener.js';
import type { ItemsSource } from './widgets.js';

/* ============================================================================
 * Dynamic Wire Widget Definitions (ZERO static opcodes)
 * ============================================================================ */

export const LIST_PICKER_WIDGET = defineNativeWidget('standard/ListPicker', {
  props: {
    itemsJson: 'str',
    selectedIndex: 'i32',
    color: 'i32',
    wrapSelectorWheel: 'i32',
    enabled: 'i32',
  },
  events: ['selectedIndexChange'],
});

export const DATE_PICKER_WIDGET = defineNativeWidget('standard/DatePicker', {
  props: {
    year: 'i32',
    month: 'i32',
    day: 'i32',
    minDateMs: 'str',
    maxDateMs: 'str',
    enabled: 'i32',
  },
  events: ['dateChange'],
});

export const TIME_PICKER_WIDGET = defineNativeWidget('standard/TimePicker', {
  props: {
    hour: 'i32',
    minute: 'i32',
    minHour: 'i32',
    minMinute: 'i32',
    maxHour: 'i32',
    maxMinute: 'i32',
    minuteInterval: 'i32',
    is24HourView: 'i32',
    enabled: 'i32',
  },
  events: ['timeChange'],
});

/* ============================================================================
 * Shared SAB Dynamic Target Adapter & Base Class
 * ============================================================================ */

const sabDynamicTargets = new WeakMap<StandardSabSession, CommandRingBuffer>();

/**
 * Wraps a `StandardSabSession` into a structural `CommandRingBuffer` target for
 * `NativeWidgetHandle.create()` / `.set()` with automatic overflow flush and
 * microtask flush scheduling (cached per session for 0 hot-path allocations).
 */
function getSabDynamicTarget(session: StandardSabSession): CommandRingBuffer {
  let target = sabDynamicTargets.get(session);
  if (target !== undefined) {
    return target;
  }
  const adapter = {
    push(
      opcode: number,
      nodeId: number,
      arg0 = 0,
      arg1 = 0,
      propId = 0,
      flags = 0,
    ): boolean {
      let ok = session.ring.push(opcode, nodeId, arg0, arg1, propId, flags);
      if (!ok) {
        session.flush();
        ok = session.ring.push(opcode, nodeId, arg0, arg1, propId, flags);
      }
      session.scheduleFlush();
      return ok;
    },
    pushString(
      opcode: number,
      nodeId: number,
      propId: number,
      value: string,
      extraFlags = 0,
    ): boolean {
      let ok = session.ring.pushString(opcode, nodeId, propId, value, extraFlags);
      if (!ok) {
        session.flush();
        ok = session.ring.pushString(opcode, nodeId, propId, value, extraFlags);
      }
      session.scheduleFlush();
      return ok;
    },
  } as unknown as CommandRingBuffer;
  sabDynamicTargets.set(session, adapter);
  return adapter;
}

abstract class DynamicPickerBase<
  TProps extends WirePropSchema & { readonly enabled: 'i32' },
> extends View {
  [key: symbol]: any;

  protected abstract readonly _dynamicWidget: NativeWidgetHandle<TProps, readonly string[]>;

  protected _emitDynamicProp<K extends keyof TProps & string>(
    prop: K,
    value: WirePropValueMap[TProps[K]],
  ): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._dynamicWidget.set(getSabDynamicTarget(this._sabSession), this._sabNodeId, prop, value);
    }
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
    const sabSession =
      host === null ? (this.parent?._sabSession ?? getActiveStandardSabSession()) : null;

    let beganDynamicBatch = false;
    if (sabSession !== null && this._sabNodeId === 0) {
      if (getActiveWireRegistry() === null) {
        syncWireRegistry();
      }
      sabSession.beginBatch();
      beganDynamicBatch = true;
      const nodeId = sabSession.allocateNodeId();
      this._sabSession = sabSession;
      this._sabNodeId = nodeId;
      this._sabHosted = false;
      this._hasNativeView = true;
      this._dynamicWidget.create(getSabDynamicTarget(sabSession), nodeId);
    }

    try {
      super._setupUI(context, atIndex);
    } finally {
      if (beganDynamicBatch && sabSession !== null) {
        sabSession.endBatch(false);
      }
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  [isEnabledProperty.setNative](value: boolean): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._emitDynamicProp(
        'enabled' as keyof TProps & string,
        (value ? 1 : 0) as WirePropValueMap[TProps[keyof TProps & string]],
      );
      return;
    }
    super[isEnabledProperty.setNative](value);
  }
}

/* ============================================================================
 * Pure-TS Helpers (ItemsSource, Date/Time Validation & Clamping)
 * ============================================================================ */

function isItemsSource(value: unknown): value is ItemsSource {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as ItemsSource).length === 'number' &&
    typeof (value as ItemsSource).getItem === 'function'
  );
}

function getItemsLength(items: readonly any[] | ItemsSource | undefined): number {
  if (items === undefined || items === null) {
    return 0;
  }
  const len = items.length;
  return Number.isFinite(len) && len > 0 ? Math.trunc(len) : 0;
}

function getItemAt(items: readonly any[] | ItemsSource | undefined, index: number): any {
  if (items === undefined || items === null || index < 0) {
    return undefined;
  }
  const len = getItemsLength(items);
  if (index >= len) {
    return undefined;
  }
  if (isItemsSource(items)) {
    return items.getItem(index);
  }
  return items[index];
}

function serializeItemsJson(items: readonly any[] | ItemsSource | undefined): string {
  const len = getItemsLength(items);
  if (len === 0) {
    return '[]';
  }
  const out = new Array<string>(len);
  for (let i = 0; i < len; i++) {
    const item = getItemAt(items, i);
    out[i] = item === undefined || item === null ? '' : String(item);
  }
  return JSON.stringify(out);
}

function clampInt(value: number, min: number, max: number): number {
  const n = Number.isFinite(value) ? Math.trunc(value) : min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function daysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function dateEquals(a: Date | undefined, b: Date | undefined): boolean {
  if (a === b) return true;
  if (!(a instanceof Date) || !(b instanceof Date)) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function optionalDateEquals(a: Date | undefined, b: Date | undefined): boolean {
  if (a === b) return true;
  if (!(a instanceof Date) || !(b instanceof Date)) return false;
  return a.getTime() === b.getTime();
}

function timeEquals(a: Date | undefined, b: Date | undefined): boolean {
  if (a === b) return true;
  if (!(a instanceof Date) || !(b instanceof Date)) return false;
  return a.getHours() === b.getHours() && a.getMinutes() === b.getMinutes();
}

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const TIME_ONLY_RE = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/;

function parseDateValue(raw: string): Date {
  const trimmed = raw.trim();
  const ymd = ISO_DATE_ONLY_RE.exec(trimmed);
  if (ymd) {
    const y = Number.parseInt(ymd[1]!, 10);
    const m = clampInt(Number.parseInt(ymd[2]!, 10), 1, 12);
    const d = clampInt(Number.parseInt(ymd[3]!, 10), 1, daysInMonth(y, m));
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date value: "${raw}"`);
  }
  return parsed;
}

function parseOptionalDateValue(raw: string): Date | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  return parseDateValue(trimmed);
}

function parseTimeValue(raw: string): Date {
  const trimmed = raw.trim();
  const hm = TIME_ONLY_RE.exec(trimmed);
  if (hm) {
    const h = clampInt(Number.parseInt(hm[1]!, 10), 0, 23);
    const m = clampInt(Number.parseInt(hm[2]!, 10), 0, 59);
    return new Date(1970, 0, 1, h, m, 0, 0);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid time value: "${raw}"`);
  }
  return parsed;
}

function toDayStartMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/* ============================================================================
 * ListPicker ("standard/ListPicker")
 * ============================================================================ */

export const selectedIndexProperty = new CoercibleProperty<ListPicker, number>({
  name: 'selectedIndex',
  defaultValue: 0,
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (target, value) => {
    const n = Number.isFinite(value) ? Math.trunc(value) : 0;
    if (n < 0) return 0;
    const items = target.items;
    if (items === undefined || items === null) {
      return n;
    }
    const len = getItemsLength(items);
    if (len === 0) {
      return 0;
    }
    return n >= len ? len - 1 : n;
  },
});

export const itemsProperty = new Property<ListPicker, any[] | ItemsSource | undefined>({
  name: 'items',
  valueChanged: (target, oldValue, newValue) => {
    target._onItemsChanged(oldValue, newValue);
  },
});

export const wrapSelectorWheelProperty = new Property<ListPicker, boolean>({
  name: 'wrapSelectorWheel',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export class ListPicker extends DynamicPickerBase<typeof LIST_PICKER_WIDGET.schema.props> {
  static readonly selectedIndexChangeEvent = 'selectedIndexChange';

  declare items: any[] | ItemsSource | undefined;
  declare selectedIndex: number;
  declare wrapSelectorWheel: boolean;

  protected readonly _dynamicWidget = LIST_PICKER_WIDGET;

  private _observedItems: ObservableArray<any> | null = null;
  private readonly _onObservableItemsChange = (_args: ChangedData<any>): void => {
    selectedIndexProperty.coerce(this);
    this._emitDynamicProp('itemsJson', serializeItemsJson(this.items));
  };

  get selectedValue(): any {
    const len = getItemsLength(this.items);
    if (len === 0) {
      return undefined;
    }
    return getItemAt(this.items, this.selectedIndex);
  }

  _onItemsChanged(
    oldValue: any[] | ItemsSource | undefined,
    newValue: any[] | ItemsSource | undefined,
  ): void {
    if (this._observedItems !== null && oldValue === this._observedItems) {
      removeWeakEventListener(
        this._observedItems,
        ObservableArray.changeEvent,
        this._onObservableItemsChange,
        this,
      );
      this._observedItems = null;
    }
    if (newValue instanceof ObservableArray) {
      this._observedItems = newValue;
      addWeakEventListener(
        newValue,
        ObservableArray.changeEvent,
        this._onObservableItemsChange,
        this,
      );
    }
    selectedIndexProperty.coerce(this);
  }

  override _tearDownUI(force?: boolean): void {
    if (this._observedItems !== null) {
      removeWeakEventListener(
        this._observedItems,
        ObservableArray.changeEvent,
        this._onObservableItemsChange,
        this,
      );
      this._observedItems = null;
    }
    super._tearDownUI(force);
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === ListPicker.selectedIndexChangeEvent) {
      const idx = Number.parseInt(value ?? '', 10);
      if (Number.isFinite(idx)) {
        selectedIndexProperty.nativeValueChange(this, idx);
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  [itemsProperty.setNative](value: any[] | ItemsSource | undefined): void {
    this._emitDynamicProp('itemsJson', serializeItemsJson(value));
  }

  [selectedIndexProperty.setNative](value: number): void {
    this._emitDynamicProp('selectedIndex', value | 0);
  }

  [wrapSelectorWheelProperty.setNative](value: boolean): void {
    this._emitDynamicProp('wrapSelectorWheel', value ? 1 : 0);
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (value !== undefined) {
      this._emitDynamicProp('color', colorToAndroidArgb(value));
    }
  }
}

selectedIndexProperty.register(ListPicker);
itemsProperty.register(ListPicker);
wrapSelectorWheelProperty.register(ListPicker);

/* ============================================================================
 * DatePicker ("standard/DatePicker")
 * ============================================================================ */

export const yearProperty = new Property<DatePicker, number>({
  name: 'year',
  valueConverter: (v) => Number.parseInt(v, 10),
  valueChanged: (target) => {
    target._onYearMonthDayChanged();
  },
});

export const monthProperty = new CoercibleProperty<DatePicker, number>({
  name: 'month',
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 1, 12),
  valueChanged: (target) => {
    target._onYearMonthDayChanged();
  },
});

export const dayProperty = new CoercibleProperty<DatePicker, number>({
  name: 'day',
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (target, value) => {
    const maxDay = daysInMonth(target.year, clampInt(target.month, 1, 12));
    return clampInt(value, 1, maxDay);
  },
  valueChanged: (target) => {
    target._onYearMonthDayChanged();
  },
});

export const dateProperty = new Property<DatePicker, Date>({
  name: 'date',
  equalityComparer: dateEquals,
  valueConverter: parseDateValue,
  valueChanged: (target, _oldValue, newValue) => {
    target._onDateChanged(newValue);
  },
});

export const minDateProperty = new Property<DatePicker, Date | undefined>({
  name: 'minDate',
  equalityComparer: optionalDateEquals,
  valueConverter: parseOptionalDateValue,
  valueChanged: (target) => {
    target._clampCurrentDateToBounds();
  },
});

export const maxDateProperty = new Property<DatePicker, Date | undefined>({
  name: 'maxDate',
  equalityComparer: optionalDateEquals,
  valueConverter: parseOptionalDateValue,
  valueChanged: (target) => {
    target._clampCurrentDateToBounds();
  },
});

export class DatePicker extends DynamicPickerBase<typeof DATE_PICKER_WIDGET.schema.props> {
  static readonly dateChangeEvent = 'dateChange';
  static readonly yearChangeEvent = 'yearChange';
  static readonly monthChangeEvent = 'monthChange';
  static readonly dayChangeEvent = 'dayChange';

  declare year: number;
  declare month: number;
  declare day: number;
  declare date: Date;
  declare minDate: Date | undefined;
  declare maxDate: Date | undefined;

  protected readonly _dynamicWidget = DATE_PICKER_WIDGET;

  private _syncingDate = false;

  constructor() {
    super();
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    this._syncingDate = true;
    try {
      this.year = y;
      this.month = m;
      this.day = d;
      this.date = new Date(y, m - 1, d);
    } finally {
      this._syncingDate = false;
    }
  }

  private _clampDate(candidate: Date): Date {
    let ms = toDayStartMs(candidate);
    const min = this.minDate;
    const max = this.maxDate;
    if (min instanceof Date && !Number.isNaN(min.getTime())) {
      const minMs = toDayStartMs(min);
      if (ms < minMs) {
        ms = minMs;
      }
    }
    if (max instanceof Date && !Number.isNaN(max.getTime())) {
      const maxMs = toDayStartMs(max);
      if (ms > maxMs) {
        ms = maxMs;
      }
    }
    const clamped = new Date(ms);
    return new Date(clamped.getFullYear(), clamped.getMonth(), clamped.getDate());
  }

  _onDateChanged(newValue: Date): void {
    if (this._syncingDate || !(newValue instanceof Date) || Number.isNaN(newValue.getTime())) {
      return;
    }
    const clamped = this._clampDate(newValue);
    this._syncingDate = true;
    try {
      const y = clamped.getFullYear();
      const m = clamped.getMonth() + 1;
      const d = clamped.getDate();
      if (!dateEquals(clamped, newValue)) {
        this.date = clamped;
      }
      if (this.year !== y) this.year = y;
      if (this.month !== m) this.month = m;
      if (this.day !== d) this.day = d;
    } finally {
      this._syncingDate = false;
    }
  }

  _onYearMonthDayChanged(): void {
    if (this._syncingDate) {
      return;
    }
    this._syncingDate = true;
    try {
      const y = Number.isFinite(this.year) ? Math.trunc(this.year) : new Date().getFullYear();
      const m = clampInt(this.month, 1, 12);
      const maxDay = daysInMonth(y, m);
      const d = clampInt(this.day, 1, maxDay);
      const clamped = this._clampDate(new Date(y, m - 1, d));
      const cy = clamped.getFullYear();
      const cm = clamped.getMonth() + 1;
      const cd = clamped.getDate();
      if (this.year !== cy) this.year = cy;
      if (this.month !== cm) this.month = cm;
      if (this.day !== cd) this.day = cd;
      if (!dateEquals(this.date, clamped)) {
        this.date = clamped;
      }
    } finally {
      this._syncingDate = false;
    }
  }

  _clampCurrentDateToBounds(): void {
    if (this._syncingDate) {
      return;
    }
    const current = this.date;
    if (!(current instanceof Date) || Number.isNaN(current.getTime())) {
      return;
    }
    const clamped = this._clampDate(current);
    if (!dateEquals(current, clamped)) {
      this._onDateChanged(clamped);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === DatePicker.dateChangeEvent && value) {
      const parts = value.split('-');
      if (parts.length === 3) {
        const y = Number.parseInt(parts[0]!, 10);
        const m = Number.parseInt(parts[1]!, 10);
        const d = Number.parseInt(parts[2]!, 10);
        if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
          const cm = clampInt(m, 1, 12);
          const cd = clampInt(d, 1, daysInMonth(y, cm));
          const nextDate = new Date(y, cm - 1, cd);
          this._syncingDate = true;
          try {
            yearProperty.nativeValueChange(this, y);
            monthProperty.nativeValueChange(this, cm);
            dayProperty.nativeValueChange(this, cd);
            dateProperty.nativeValueChange(this, nextDate);
          } finally {
            this._syncingDate = false;
          }
        }
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  [yearProperty.setNative](value: number): void {
    this._emitDynamicProp('year', value | 0);
  }

  [monthProperty.setNative](value: number): void {
    this._emitDynamicProp('month', clampInt(value, 1, 12));
  }

  [dayProperty.setNative](value: number): void {
    this._emitDynamicProp('day', clampInt(value, 1, 31));
  }

  [minDateProperty.setNative](value: Date | undefined): void {
    const msStr =
      value instanceof Date && !Number.isNaN(value.getTime()) ? String(value.getTime()) : '';
    this._emitDynamicProp('minDateMs', msStr);
  }

  [maxDateProperty.setNative](value: Date | undefined): void {
    const msStr =
      value instanceof Date && !Number.isNaN(value.getTime()) ? String(value.getTime()) : '';
    this._emitDynamicProp('maxDateMs', msStr);
  }
}

yearProperty.register(DatePicker);
monthProperty.register(DatePicker);
dayProperty.register(DatePicker);
dateProperty.register(DatePicker);
minDateProperty.register(DatePicker);
maxDateProperty.register(DatePicker);

/* ============================================================================
 * TimePicker ("standard/TimePicker")
 * ============================================================================ */

export const hourProperty = new CoercibleProperty<TimePicker, number>({
  name: 'hour',
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 0, 23),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const minuteProperty = new CoercibleProperty<TimePicker, number>({
  name: 'minute',
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 0, 59),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const timeProperty = new Property<TimePicker, Date>({
  name: 'time',
  equalityComparer: timeEquals,
  valueConverter: parseTimeValue,
  valueChanged: (target, _oldValue, newValue) => {
    target._onTimeChanged(newValue);
  },
});

export const minHourProperty = new CoercibleProperty<TimePicker, number>({
  name: 'minHour',
  defaultValue: 0,
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 0, 23),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const minMinuteProperty = new CoercibleProperty<TimePicker, number>({
  name: 'minMinute',
  defaultValue: 0,
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 0, 59),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const maxHourProperty = new CoercibleProperty<TimePicker, number>({
  name: 'maxHour',
  defaultValue: 23,
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 0, 23),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const maxMinuteProperty = new CoercibleProperty<TimePicker, number>({
  name: 'maxMinute',
  defaultValue: 59,
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => clampInt(value, 0, 59),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const minuteIntervalProperty = new CoercibleProperty<TimePicker, number>({
  name: 'minuteInterval',
  defaultValue: 1,
  valueConverter: (v) => Number.parseInt(v, 10),
  coerceValue: (_target, value) => (Number.isFinite(value) && value >= 1 ? Math.trunc(value) : 1),
  valueChanged: (target) => {
    target._onHourMinuteChanged();
  },
});

export const is24HourViewProperty = new Property<TimePicker, boolean>({
  name: 'is24HourView',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export class TimePicker extends DynamicPickerBase<typeof TIME_PICKER_WIDGET.schema.props> {
  static readonly timeChangeEvent = 'timeChange';
  static readonly hourChangeEvent = 'hourChange';
  static readonly minuteChangeEvent = 'minuteChange';

  declare hour: number;
  declare minute: number;
  declare time: Date;
  declare minHour: number;
  declare minMinute: number;
  declare maxHour: number;
  declare maxMinute: number;
  declare minuteInterval: number;
  declare is24HourView: boolean;

  protected readonly _dynamicWidget = TIME_PICKER_WIDGET;

  private _syncingTime = false;

  constructor() {
    super();
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    this._syncingTime = true;
    try {
      this.hour = h;
      this.minute = m;
      this.time = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
    } finally {
      this._syncingTime = false;
    }
  }

  private _normalizeTime(rawHour: number, rawMinute: number): readonly [number, number] {
    let h = clampInt(rawHour, 0, 23);
    let m = clampInt(rawMinute, 0, 59);
    const interval =
      Number.isFinite(this.minuteInterval) && this.minuteInterval >= 1
        ? Math.trunc(this.minuteInterval)
        : 1;
    if (interval > 1) {
      const maxSnap = Math.floor(59 / interval) * interval;
      m = clampInt(Math.round(m / interval) * interval, 0, maxSnap);
    }
    const minTotal = clampInt(this.minHour, 0, 23) * 60 + clampInt(this.minMinute, 0, 59);
    const maxTotal = clampInt(this.maxHour, 0, 23) * 60 + clampInt(this.maxMinute, 0, 59);
    if (minTotal <= maxTotal) {
      const total = clampInt(h * 60 + m, minTotal, maxTotal);
      h = Math.floor(total / 60);
      m = total % 60;
    }
    return [h, m] as const;
  }

  private _buildTimeDate(h: number, m: number): Date {
    const base = this.time instanceof Date && !Number.isNaN(this.time.getTime())
      ? this.time
      : new Date(1970, 0, 1);
    return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
  }

  _onTimeChanged(newValue: Date): void {
    if (this._syncingTime || !(newValue instanceof Date) || Number.isNaN(newValue.getTime())) {
      return;
    }
    const [nh, nm] = this._normalizeTime(newValue.getHours(), newValue.getMinutes());
    const normalizedDate = new Date(
      newValue.getFullYear(),
      newValue.getMonth(),
      newValue.getDate(),
      nh,
      nm,
      0,
      0,
    );
    this._syncingTime = true;
    try {
      if (!timeEquals(newValue, normalizedDate)) {
        this.time = normalizedDate;
      }
      if (this.hour !== nh) this.hour = nh;
      if (this.minute !== nm) this.minute = nm;
    } finally {
      this._syncingTime = false;
    }
  }

  _onHourMinuteChanged(): void {
    if (this._syncingTime) {
      return;
    }
    const [nh, nm] = this._normalizeTime(this.hour, this.minute);
    const nextTime = this._buildTimeDate(nh, nm);
    this._syncingTime = true;
    try {
      if (this.hour !== nh) this.hour = nh;
      if (this.minute !== nm) this.minute = nm;
      if (!timeEquals(this.time, nextTime)) {
        this.time = nextTime;
      }
    } finally {
      this._syncingTime = false;
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === TimePicker.timeChangeEvent && value) {
      const parts = value.split(':');
      if (parts.length >= 2) {
        const rawH = Number.parseInt(parts[0]!, 10);
        const rawM = Number.parseInt(parts[1]!, 10);
        if (Number.isFinite(rawH) && Number.isFinite(rawM)) {
          const [nh, nm] = this._normalizeTime(rawH, rawM);
          const nextTime = this._buildTimeDate(nh, nm);
          this._syncingTime = true;
          try {
            hourProperty.nativeValueChange(this, nh);
            minuteProperty.nativeValueChange(this, nm);
            timeProperty.nativeValueChange(this, nextTime);
          } finally {
            this._syncingTime = false;
          }
        }
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  [hourProperty.setNative](value: number): void {
    this._emitDynamicProp('hour', clampInt(value, 0, 23));
  }

  [minuteProperty.setNative](value: number): void {
    this._emitDynamicProp('minute', clampInt(value, 0, 59));
  }

  [minHourProperty.setNative](value: number): void {
    this._emitDynamicProp('minHour', clampInt(value, 0, 23));
  }

  [minMinuteProperty.setNative](value: number): void {
    this._emitDynamicProp('minMinute', clampInt(value, 0, 59));
  }

  [maxHourProperty.setNative](value: number): void {
    this._emitDynamicProp('maxHour', clampInt(value, 0, 23));
  }

  [maxMinuteProperty.setNative](value: number): void {
    this._emitDynamicProp('maxMinute', clampInt(value, 0, 59));
  }

  [minuteIntervalProperty.setNative](value: number): void {
    this._emitDynamicProp(
      'minuteInterval',
      Number.isFinite(value) && value >= 1 ? Math.trunc(value) : 1,
    );
  }

  [is24HourViewProperty.setNative](value: boolean): void {
    this._emitDynamicProp('is24HourView', value ? 1 : 0);
  }
}

hourProperty.register(TimePicker);
minuteProperty.register(TimePicker);
timeProperty.register(TimePicker);
minHourProperty.register(TimePicker);
minMinuteProperty.register(TimePicker);
maxHourProperty.register(TimePicker);
maxMinuteProperty.register(TimePicker);
minuteIntervalProperty.register(TimePicker);
is24HourViewProperty.register(TimePicker);
