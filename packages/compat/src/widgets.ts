/**
 * Zero-MasonKit `@nativescript/core`-compatible UI widget facades:
 * `TextBase`, `Label`, `Button`, `Image`, `ScrollView`, `FormattedString`, `Span`,
 * `EditableTextBase`, `TextField`, `TextView`, `Switch`, `Slider`, `ListView`,
 * `ActivityIndicator`, `Progress`, `HtmlView`, `WebView`, `SearchBar`,
 * `SegmentedBar`, `SegmentedBarItem`.
 *
 * - On Android (zero-MasonKit compat mode): instantiates standard Android widgets
 *   (`android.widget.TextView`, `Button`, `EditText`, `Switch`/`SwitchCompat`,
 *   `SeekBar`, `ListView`, `ProgressBar`, `ImageView`, `ScrollView`,
 *   `HorizontalScrollView`, `SearchView`, `android.webkit.WebView`, etc.)
 *   and applies properties directly.
 * - On a kernel host (when mounted via `mount(kernel)`): dispatches canonical widget opcodes
 *   for kernel-backed widgets (`Label`, `Button`, `Image`, `ScrollView`).
 * - Headlessly in Node/Vitest: works standalone with pure-TS layout and zero MasonKit dependency.
 */

import {
  ensureViewBaseBindingSupport,
  type BindingOptions,
} from './builder/binding-builder.js';
import type { KeyedTemplate } from './builder/builder.js';
import { loadRegisteredModule } from './builder/module-name-resolver.js';
import { CoreTypes, getPhysicalTextAlignment } from './core-types.js';
import {
  CompatFlexDirection,
  CompatStyleProp,
  CompatWidgetOpcode,
  compatF32ToU32,
  parseColorToRgba,
} from './kernel-host.js';
import {
  AbsoluteLayout,
  AndroidVisibility,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  LayoutBase,
  StackLayout,
  WrapLayout,
  colorToAndroidArgb,
  dipToAndroidPx,
  getAndroidExperimentNamespace,
  getAndroidNamespace,
  parseAndroidLengthParam,
  type OrientationValue,
} from './layouts/index.js';
import {
  alignChildX,
  alignChildY,
  clampMinMax,
  isViewCollapsed,
} from './layouts/layout-utils.js';
import type { SelectedIndexChangedEventData } from './navigation/tab-view.js';
import {
  Observable,
  ObservableArray,
  type ChangedData,
  type EventData,
  type EventHandler,
  type PropertyChangeData,
} from './observable.js';
import { CoercibleProperty, CssProperty, Property, booleanConverter } from './properties.js';
import { registerElement } from './registry.js';
import {
  AndroidHelper,
  View,
  ViewBase,
  colorProperty,
  directionProperty,
  fontFamilyProperty,
  fontSizeProperty,
  fontStyleProperty,
  fontWeightProperty,
  letterSpacingProperty,
  lineHeightProperty,
  resolveDimensionPx,
  textAlignmentProperty,
  textDecorationProperty,
  textTransformProperty,
  type LengthValue,
  type TextAlignmentValue,
} from './view.js';
import {
  getAndroidCompatHelpers,
  getAndroidImageHelper,
} from './layouts/android-legacy.js';
import {
  StandardLayoutF32Prop,
  StandardSabOpcode,
  StandardWidgetProp,
  mapStandardSabFontStyle,
  mapStandardSabFontWeight,
  mapStandardSabKeyboardType,
  mapStandardSabReturnKeyType,
  mapStandardSabTextAlignment,
  mapStandardSabTextDecoration,
  mapStandardSabTextTransform,
  markSabBuiltin,
  type StandardSabSession,
} from './sab-android.js';
import { addWeakEventListener, removeWeakEventListener } from './weak-event-listener.js';
import { DatePicker, ListPicker, TimePicker } from './pickers.js';

ensureViewBaseBindingSupport();

export { DatePicker, ListPicker, TimePicker };
export type { BindingOptions, KeyedTemplate, SelectedIndexChangedEventData };

/** Canonical prop IDs aligned with `@ns-experiment/widget-text`. */
const TextWidgetProp = {
  TEXT: 1,
  FONT_SIZE: 2,
  COLOR: 3,
  TEXT_ALIGN: 4,
  MAX_LINES: 5,
} as const;

/** Canonical prop IDs aligned with `@ns-experiment/widget-image`. */
const ImageWidgetProp = {
  SRC: 1,
  STRETCH: 2,
  TINT_COLOR: 3,
} as const;

/** Canonical prop IDs aligned with `@ns-experiment/widget-scroll`. */
const ScrollWidgetProp = {
  ORIENTATION: 1,
  SCROLL_OFFSET_X: 2,
  SCROLL_OFFSET_Y: 3,
  SCROLL_TO: 4,
  SHOWS_SCROLL_INDICATOR: 5,
} as const;

export type ImageStretchValue = 'none' | 'aspectFit' | 'aspectFill' | 'fill';
export type ImageLoadModeValue = 'sync' | 'async';

export interface CompatColorValue {
  readonly name: string | undefined;
  readonly hex: string;
  readonly argb: number;
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  toString(): string;
}

function toCompatColor(value: string | number | CompatColorValue | undefined): CompatColorValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'object') {
    return value;
  }
  const rgba = parseColorToRgba(value) >>> 0;
  const r = (rgba >>> 24) & 0xff;
  const g = (rgba >>> 16) & 0xff;
  const b = (rgba >>> 8) & 0xff;
  const a = rgba & 0xff;
  const argb = (((a << 24) | (r << 16) | (g << 8) | b) >>> 0);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  const hex =
    a === 255
      ? `#${toHex(r)}${toHex(g)}${toHex(b)}`
      : `#${toHex(a)}${toHex(r)}${toHex(g)}${toHex(b)}`;
  const name = typeof value === 'string' && !value.trim().startsWith('#') ? value.trim() : undefined;
  return {
    name,
    hex,
    argb,
    a,
    r,
    g,
    b,
    toString() {
      return name ?? hex;
    },
  };
}

function getAndroidGlobals(): Record<string, any> | null {
  const g = globalThis as Record<string, any>;
  return g.android ?? null;
}

function getAndroidXWidget(): Record<string, any> | null {
  const g = globalThis as Record<string, any>;
  return g.androidx?.appcompat?.widget ?? null;
}

export { getPhysicalTextAlignment };

export function getTextAlignmentDirection(view: View): CoreTypes.LayoutDirectionType {
  const dir = view.direction;
  if (dir === CoreTypes.LayoutDirection.ltr || dir === CoreTypes.LayoutDirection.rtl) {
    return dir;
  }
  const winDir = (view as { getNativeWindow?: () => { layoutDirection?: () => CoreTypes.LayoutDirectionType } | undefined })
    .getNativeWindow?.()
    ?.layoutDirection?.();
  if (winDir === CoreTypes.LayoutDirection.ltr || winDir === CoreTypes.LayoutDirection.rtl) {
    return winDir;
  }
  return CoreTypes.LayoutDirection.ltr;
}

function mapTextAlignment(value: TextAlignmentValue | string | undefined): number {
  switch ((value ?? 'left').trim().toLowerCase()) {
    case 'center':
      return 1;
    case 'right':
      return 2;
    case 'left':
    case 'initial':
    default:
      return 0;
  }
}

function mapAndroidGravity(value: TextAlignmentValue | string | undefined): number {
  const gravity = getAndroidNamespace()?.view?.Gravity;
  switch ((value ?? 'left').trim().toLowerCase()) {
    case 'center':
      return gravity?.CENTER_HORIZONTAL ?? 1;
    case 'right':
      return gravity?.RIGHT ?? 5;
    case 'left':
    case 'initial':
    default:
      return gravity?.LEFT ?? 3;
  }
}

function mapImageStretch(value: ImageStretchValue | string | undefined): number {
  switch ((value ?? 'aspectFit').trim().toLowerCase()) {
    case 'none':
      return 0;
    case 'aspectfill':
      return 2;
    case 'fill':
      return 3;
    case 'aspectfit':
    default:
      return 1;
  }
}

function mapAndroidScaleType(value: ImageStretchValue | string | undefined): unknown {
  const scaleTypes = getAndroidNamespace()?.widget?.ImageView?.ScaleType as
    | { MATRIX?: unknown; CENTER?: unknown; FIT_CENTER?: unknown; CENTER_CROP?: unknown; FIT_XY?: unknown }
    | undefined;
  if (!scaleTypes) return undefined;
  switch ((value ?? 'aspectFit').trim().toLowerCase()) {
    case 'none':
      return scaleTypes.MATRIX ?? scaleTypes.CENTER;
    case 'aspectfill':
      return scaleTypes.CENTER_CROP;
    case 'fill':
      return scaleTypes.FIT_XY;
    case 'aspectfit':
    default:
      return scaleTypes.FIT_CENTER;
  }
}

/* ============================================================================
 * Span & FormattedString
 * ============================================================================ */

export class Span extends ViewBase {
  static readonly linkTapEvent = 'linkTap';

  private _text = '';
  private _fontFamily: string | undefined = undefined;
  private _fontSize: number | undefined = undefined;
  private _fontStyle: string | undefined = undefined;
  private _fontWeight: string | undefined = undefined;
  private _textDecoration: string | undefined = undefined;
  private _color: CompatColorValue | undefined = undefined;
  private _backgroundColor: CompatColorValue | undefined = undefined;
  private _tappable = false;

  get text(): string {
    return this._text;
  }

  set text(value: string) {
    const next =
      value === null || value === undefined
        ? ''
        : typeof value === 'string'
          ? value.replace('\\n', '\n').replace('\\t', '\t')
          : `${String(value)}`;
    if (this._text !== next) {
      const old = this._text;
      this._text = next;
      this.notifyPropertyChange('text', this._text, old);
    }
  }

  get fontFamily(): string | undefined {
    return this._fontFamily;
  }

  set fontFamily(value: string | undefined) {
    if (this._fontFamily !== value) {
      const old = this._fontFamily;
      this._fontFamily = value;
      this.notifyPropertyChange('fontFamily', value, old);
    }
  }

  get fontSize(): number | undefined {
    return this._fontSize;
  }

  set fontSize(value: number | undefined) {
    if (this._fontSize !== value) {
      const old = this._fontSize;
      this._fontSize = value;
      this.notifyPropertyChange('fontSize', value, old);
    }
  }

  get fontStyle(): string | undefined {
    return this._fontStyle;
  }

  set fontStyle(value: string | undefined) {
    if (this._fontStyle !== value) {
      const old = this._fontStyle;
      this._fontStyle = value;
      this.notifyPropertyChange('fontStyle', value, old);
    }
  }

  get fontWeight(): string | undefined {
    return this._fontWeight;
  }

  set fontWeight(value: string | undefined) {
    if (this._fontWeight !== value) {
      const old = this._fontWeight;
      this._fontWeight = value;
      this.notifyPropertyChange('fontWeight', value, old);
    }
  }

  get textDecoration(): string | undefined {
    return this._textDecoration;
  }

  set textDecoration(value: string | undefined) {
    if (this._textDecoration !== value) {
      const old = this._textDecoration;
      this._textDecoration = value;
      this.notifyPropertyChange('textDecoration', value, old);
    }
  }

  get color(): CompatColorValue | undefined {
    return this._color;
  }

  set color(value: string | number | CompatColorValue | undefined) {
    const next = toCompatColor(value);
    if (this._color !== next) {
      const old = this._color;
      this._color = next;
      this.notifyPropertyChange('color', next, old);
    }
  }

  get backgroundColor(): CompatColorValue | undefined {
    return this._backgroundColor;
  }

  set backgroundColor(value: string | number | CompatColorValue | undefined) {
    const next = toCompatColor(value);
    if (this._backgroundColor !== next) {
      const old = this._backgroundColor;
      this._backgroundColor = next;
      this.notifyPropertyChange('backgroundColor', next, old);
    }
  }

  get tappable(): boolean {
    return this._tappable;
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);
    this._setTappable(this.hasListeners(Span.linkTapEvent));
  }

  override removeEventListener(
    eventName: string,
    callback?: (data: any) => void,
    thisArg?: unknown,
  ): void {
    super.removeEventListener(eventName, callback, thisArg);
    this._setTappable(this.hasListeners(Span.linkTapEvent));
  }

  _setTextInternal(value: string): void {
    this._text = value;
  }

  private _setTappable(value: boolean): void {
    if (this._tappable !== value) {
      this._tappable = value;
      this.notifyPropertyChange('tappable', value);
    }
  }
}

export class FormattedString extends ViewBase {
  private readonly _spans: ObservableArray<Span>;
  private _fontFamily: string | undefined = undefined;
  private _fontSize: number | undefined = undefined;
  private _fontStyle: string | undefined = undefined;
  private _fontWeight: string | undefined = undefined;
  private _textDecoration: string | undefined = undefined;
  private _color: CompatColorValue | undefined = undefined;
  private _backgroundColor: CompatColorValue | undefined = undefined;

  constructor() {
    super();
    this._spans = new ObservableArray<Span>();
    this._spans.addEventListener(
      ObservableArray.changeEvent,
      this._onSpansCollectionChanged,
      this,
    );
  }

  get spans(): ObservableArray<Span> {
    return this._spans;
  }

  get fontFamily(): string | undefined {
    return this._fontFamily;
  }

  set fontFamily(value: string | undefined) {
    if (this._fontFamily !== value) {
      const old = this._fontFamily;
      this._fontFamily = value;
      this.notifyPropertyChange('fontFamily', value, old);
    }
  }

  get fontSize(): number | undefined {
    return this._fontSize;
  }

  set fontSize(value: number | undefined) {
    if (this._fontSize !== value) {
      const old = this._fontSize;
      this._fontSize = value;
      this.notifyPropertyChange('fontSize', value, old);
    }
  }

  get fontStyle(): string | undefined {
    return this._fontStyle;
  }

  set fontStyle(value: string | undefined) {
    if (this._fontStyle !== value) {
      const old = this._fontStyle;
      this._fontStyle = value;
      this.notifyPropertyChange('fontStyle', value, old);
    }
  }

  get fontWeight(): string | undefined {
    return this._fontWeight;
  }

  set fontWeight(value: string | undefined) {
    if (this._fontWeight !== value) {
      const old = this._fontWeight;
      this._fontWeight = value;
      this.notifyPropertyChange('fontWeight', value, old);
    }
  }

  get textDecoration(): string | undefined {
    return this._textDecoration;
  }

  set textDecoration(value: string | undefined) {
    if (this._textDecoration !== value) {
      const old = this._textDecoration;
      this._textDecoration = value;
      this.notifyPropertyChange('textDecoration', value, old);
    }
  }

  get color(): CompatColorValue | undefined {
    return this._color;
  }

  set color(value: string | number | CompatColorValue | undefined) {
    const next = toCompatColor(value);
    if (this._color !== next) {
      const old = this._color;
      this._color = next;
      this.notifyPropertyChange('color', next, old);
    }
  }

  get backgroundColor(): CompatColorValue | undefined {
    return this._backgroundColor;
  }

  set backgroundColor(value: string | number | CompatColorValue | undefined) {
    const next = toCompatColor(value);
    if (this._backgroundColor !== next) {
      const old = this._backgroundColor;
      this._backgroundColor = next;
      this.notifyPropertyChange('backgroundColor', next, old);
    }
  }

  override toString(): string {
    let result = '';
    for (let i = 0; i < this._spans.length; i++) {
      const span = this._spans.getItem(i);
      if (span) {
        result += span.text;
      }
    }
    return result;
  }

  _addArrayFromBuilder(name: string, value: Span[]): void {
    if (name === 'spans' && Array.isArray(value)) {
      this._spans.push(...value);
    }
  }

  _addChildFromBuilder(_name: string, value: unknown): void {
    if (value instanceof Span) {
      this._spans.push(value);
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    for (let i = 0; i < this._spans.length; i++) {
      const span = this._spans.getItem(i);
      if (span && callback(span) === false) {
        break;
      }
    }
  }

  private _onSpansCollectionChanged(eventData: ChangedData<Span>): void {
    if (eventData.addedCount > 0) {
      const source = eventData.object as ObservableArray<Span>;
      for (let i = 0; i < eventData.addedCount; i++) {
        const span = source.getItem(eventData.index + i);
        if (span) {
          this.addChild(span);
          span.on(Observable.propertyChangeEvent, this._onSpanPropertyChange, this);
        }
      }
    }

    if (eventData.removed && eventData.removed.length > 0) {
      for (let i = 0; i < eventData.removed.length; i++) {
        const span = eventData.removed[i];
        if (span) {
          span.off(Observable.propertyChangeEvent, this._onSpanPropertyChange, this);
          this.removeChild(span);
        }
      }
    }

    this.notifyPropertyChange('.', this);
  }

  private _onSpanPropertyChange(data: PropertyChangeData): void {
    this.notifyPropertyChange(data.propertyName, this);
  }
}

/* ============================================================================
 * TextBase, Label, Button
 * ============================================================================ */

export const textProperty = new Property<TextBase, string>({
  name: 'text',
  defaultValue: '',
  affectsLayout: true,
});

export const formattedTextProperty = new Property<TextBase, FormattedString | undefined>({
  name: 'formattedText',
  defaultValue: undefined,
  affectsLayout: true,
  valueChanged(target, oldValue, newValue) {
    target._onFormattedTextChanged(oldValue, newValue);
  },
});

export const textWrapProperty = new Property<TextBase, boolean>({
  name: 'textWrap',
  defaultValue: false,
  affectsLayout: true,
  valueConverter: booleanConverter,
});

export const maxLinesProperty = new Property<TextBase, number>({
  name: 'maxLines',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: (v) => {
    const parsed = Number.parseInt(v, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  },
});

export const includeFontPaddingProperty = new Property<TextBase, boolean>({
  name: 'includeFontPadding',
  defaultValue: true,
  affectsLayout: true,
  valueConverter: booleanConverter,
});

export const lineSpacingExtraProperty = new Property<TextBase, number>({
  name: 'lineSpacingExtra',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  },
});

export type TextEllipsizeValue = 'none' | 'start' | 'middle' | 'end' | 'marquee';

export const ellipsizeProperty = new Property<TextBase, TextEllipsizeValue>({
  name: 'ellipsize',
  defaultValue: 'none',
});

function serializeFormattedStringSpans(value: FormattedString): string {
  const spans = value.spans;
  const len = spans.length;
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < len; i++) {
    const span = spans.getItem(i) as any;
    const text = span?.text != null ? String(span.text) : '';
    if (!text) continue;
    const entry: Record<string, unknown> = { t: text };
    const spanColor = span.color;
    if (spanColor !== undefined) {
      entry['c'] =
        typeof spanColor === 'object' && spanColor !== null && typeof spanColor.argb === 'number'
          ? spanColor.argb | 0
          : colorToAndroidArgb(spanColor);
    }
    const spanBg = span.backgroundColor;
    if (spanBg !== undefined) {
      entry['bg'] =
        typeof spanBg === 'object' && spanBg !== null && typeof spanBg.argb === 'number'
          ? spanBg.argb | 0
          : colorToAndroidArgb(spanBg);
    }
    const spanSize = span.fontSize;
    if (typeof spanSize === 'number' && Number.isFinite(spanSize) && spanSize > 0) {
      entry['fs'] = spanSize;
    }
    if (span.fontWeight !== undefined) {
      entry['fw'] = mapStandardSabFontWeight(span.fontWeight);
    }
    if (span.fontStyle === 'italic') {
      entry['fi'] = true;
    }
    const td = mapStandardSabTextDecoration(span.textDecoration);
    if (td !== 0) {
      entry['td'] = td;
    }
    if (typeof span.fontFamily === 'string' && span.fontFamily.length > 0) {
      entry['ff'] = span.fontFamily;
    }
    out.push(entry);
  }
  return JSON.stringify(out);
}

export class TextBase extends View {
  declare text: string;
  declare formattedText: FormattedString | undefined;
  declare textWrap: boolean;
  declare maxLines: number;
  declare includeFontPadding: boolean;
  declare lineSpacingExtra: number;
  declare ellipsize: TextEllipsizeValue;
  private _androidTransformationMethod: unknown = undefined;

  get nativeTextViewProtected(): unknown {
    return this.nativeViewProtected;
  }

  _addChildFromBuilder(name: string, value: unknown): void {
    if (name === 'FormattedString' || value instanceof FormattedString) {
      this.formattedText = value as FormattedString;
    } else if (name === 'Span' || value instanceof Span) {
      if (!this.formattedText) {
        this.formattedText = new FormattedString();
      }
      this.formattedText.spans.push(value as Span);
    }
  }

  _onFormattedTextChanged(
    oldValue: FormattedString | undefined,
    newValue: FormattedString | undefined,
  ): void {
    if (oldValue) {
      oldValue.off(Observable.propertyChangeEvent, this._onFormattedStringPropertyChange, this);
      if (oldValue.parent === this) {
        this.removeChild(oldValue);
      }
    }
    if (newValue) {
      if (newValue.parent !== this) {
        this.addChild(newValue);
      }
      newValue.on(Observable.propertyChangeEvent, this._onFormattedStringPropertyChange, this);
      this.text = newValue.toString();
    } else if (oldValue) {
      this.text = '';
    }
  }

  private _onFormattedStringPropertyChange(): void {
    const current = this.formattedText;
    if (current) {
      this.text = current.toString();
      this[formattedTextProperty.setNative](current);
    }
  }

  [textProperty.setNative](value: string): void {
    if (this.formattedText !== undefined) {
      return;
    }
    const str = value === null || value === undefined ? '' : String(value);
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetStringProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.TEXT,
        str,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.TEXT,
        str,
      );
      return;
    }
    const native = this.nativeTextViewProtected as { setText?: (t: string) => void } | undefined;
    native?.setText?.(str);
  }

  [formattedTextProperty.setNative](value: FormattedString | undefined): void {
    const rendered = value ? value.toString() : this.text ?? '';
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetStringProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.TEXT,
        rendered,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value) {
        this._sabSession.setWidgetStr(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.LABEL,
          StandardWidgetProp.FORMATTED_SPANS_JSON,
          serializeFormattedStringSpans(value),
        );
      } else {
        this._sabSession.setWidgetStr(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.LABEL,
          StandardWidgetProp.TEXT,
          String(rendered),
        );
      }
      return;
    }
    const native = this.nativeTextViewProtected as
      | { setText?: (t: unknown) => void; setTransformationMethod?: (m: unknown) => void }
      | undefined;
    if (value && this.kernelHost === null && native) {
      const helpers = getAndroidCompatHelpers();
      if (helpers && typeof helpers.applyFormattedSpans === 'function') {
        helpers.applyFormattedSpans(native, serializeFormattedStringSpans(value));
        return;
      }
    }
    const g = globalThis as Record<string, any>;
    if (
      value &&
      this.kernelHost === null &&
      native &&
      typeof native.setText === 'function' &&
      typeof g.android?.text?.SpannableStringBuilder === 'function'
    ) {
      const ssb = new g.android.text.SpannableStringBuilder();
      const SPAN_EXCLUSIVE_EXCLUSIVE = g.android.text.Spanned?.SPAN_EXCLUSIVE_EXCLUSIVE ?? 33;
      const ForegroundColorSpan = g.android.text.style?.ForegroundColorSpan;
      const BackgroundColorSpan = g.android.text.style?.BackgroundColorSpan;
      const StyleSpan = g.android.text.style?.StyleSpan;
      const AbsoluteSizeSpan = g.android.text.style?.AbsoluteSizeSpan;
      const UnderlineSpan = g.android.text.style?.UnderlineSpan;
      const StrikethroughSpan = g.android.text.style?.StrikethroughSpan;
      const Typeface = g.android.graphics?.Typeface;

      const spans = value.spans;
      const len = spans.length;
      for (let i = 0; i < len; i++) {
        const span = spans.getItem(i);
        const spanText = span?.text ? String(span.text) : '';
        if (!spanText) continue;
        const start = Number(ssb.length());
        ssb.append(spanText);
        const end = start + spanText.length;

        const spanColor = (span as any).color;
        if (spanColor !== undefined && ForegroundColorSpan) {
          const argb =
            typeof spanColor === 'object' && spanColor !== null && typeof spanColor.argb === 'number'
              ? spanColor.argb | 0
              : colorToAndroidArgb(spanColor);
          ssb.setSpan(new ForegroundColorSpan(argb), start, end, SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        const spanBg = (span as any).backgroundColor;
        if (spanBg !== undefined && BackgroundColorSpan) {
          const bgArgb =
            typeof spanBg === 'object' && spanBg !== null && typeof spanBg.argb === 'number'
              ? spanBg.argb | 0
              : colorToAndroidArgb(spanBg);
          ssb.setSpan(new BackgroundColorSpan(bgArgb), start, end, SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        const spanSize = (span as any).fontSize;
        if (typeof spanSize === 'number' && Number.isFinite(spanSize) && spanSize > 0 && AbsoluteSizeSpan) {
          ssb.setSpan(new AbsoluteSizeSpan(Math.round(spanSize), true), start, end, SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        const fw = (span as any).fontWeight;
        const fs = (span as any).fontStyle;
        const isBold = fw === 'bold' || fw === '700' || fw === '800' || fw === '900' || Number(fw) >= 600;
        const isItalic = fs === 'italic';
        if ((isBold || isItalic) && StyleSpan && Typeface) {
          const style = isBold && isItalic ? Typeface.BOLD_ITALIC : isBold ? Typeface.BOLD : Typeface.ITALIC;
          ssb.setSpan(new StyleSpan(style), start, end, SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        const td = String((span as any).textDecoration ?? '');
        if (td.includes('underline') && UnderlineSpan) {
          ssb.setSpan(new UnderlineSpan(), start, end, SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        if (td.includes('line-through') && StrikethroughSpan) {
          ssb.setSpan(new StrikethroughSpan(), start, end, SPAN_EXCLUSIVE_EXCLUSIVE);
        }
      }
      native.setText(ssb);
    } else {
      native?.setText?.(String(rendered));
    }
    if (
      value &&
      this.kernelHost === null &&
      native &&
      typeof native.setTransformationMethod === 'function' &&
      !this._androidTransformationMethod
    ) {
      if (g.android?.text?.method?.TransformationMethod) {
        this._androidTransformationMethod = new g.android.text.method.TransformationMethod({
          getTransformation(source: unknown) {
            return source;
          },
          onFocusChanged() {
            // no-op
          },
        });
        native.setTransformationMethod(this._androidTransformationMethod);
      }
    }
  }

  [fontSizeProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.FONT_SIZE,
        compatF32ToU32(value),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (Number.isFinite(value)) {
        this._sabSession.setWidgetF32(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.LABEL,
          StandardWidgetProp.FONT_SIZE,
          value,
        );
      }
      return;
    }
    const native = this.nativeTextViewProtected as
      | { setTextSize?: (...args: number[]) => void }
      | undefined;
    if (native && typeof native.setTextSize === 'function' && Number.isFinite(value)) {
      const g = globalThis as Record<string, any>;
      if (g.android?.util?.TypedValue?.COMPLEX_UNIT_DIP !== undefined) {
        native.setTextSize(g.android.util.TypedValue.COMPLEX_UNIT_DIP, value);
      } else {
        native.setTextSize(value);
      }
    }
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.COLOR,
        parseColorToRgba(value),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.LABEL,
          StandardWidgetProp.TEXT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const native = this.nativeTextViewProtected as { setTextColor?: (c: number) => void } | undefined;
    if (native && typeof native.setTextColor === 'function' && value !== undefined) {
      native.setTextColor(colorToAndroidArgb(value));
    }
  }

  [fontWeightProperty.setNative](value: string | number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.FONT_WEIGHT,
        mapStandardSabFontWeight(value),
      );
      return;
    }
    super[fontWeightProperty.setNative](value);
  }

  [fontStyleProperty.setNative](value: string): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.FONT_STYLE,
        mapStandardSabFontStyle(value),
      );
    }
  }

  [fontFamilyProperty.setNative](value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.FONT_FAMILY,
        value ?? '',
      );
    }
  }

  [letterSpacingProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (Number.isFinite(value)) {
        this._sabSession.setWidgetF32(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.LABEL,
          StandardWidgetProp.LETTER_SPACING,
          value,
        );
      }
      return;
    }
    const native = this._nativeView as { setLetterSpacing?: (s: number) => void } | undefined;
    if (native && typeof native.setLetterSpacing === 'function' && Number.isFinite(value)) {
      native.setLetterSpacing(value);
    }
  }

  [lineHeightProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      const encoded = Number.isFinite(value) && value > 0 ? value : -1;
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.LINE_HEIGHT,
        encoded,
      );
      return;
    }
    const native = this._nativeView as
      | { setLineSpacing?: (add: number, mult: number) => void }
      | undefined;
    if (native && typeof native.setLineSpacing === 'function' && Number.isFinite(value) && value > 0) {
      native.setLineSpacing(value * this._getAndroidDensity(), 1.0);
    }
  }

  [textDecorationProperty.setNative](value: string): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.TEXT_DECORATION,
        mapStandardSabTextDecoration(value),
      );
    }
  }

  [textAlignmentProperty.setNative](value: TextAlignmentValue): void {
    const physicalValue = getPhysicalTextAlignment(
      value ?? 'initial',
      getTextAlignmentDirection(this),
    ) as TextAlignmentValue;
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.TEXT_ALIGN,
        mapTextAlignment(physicalValue),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.TEXT_ALIGNMENT,
        mapStandardSabTextAlignment(physicalValue),
      );
      return;
    }
    const native = this.nativeTextViewProtected as
      | {
          setGravity?: (g: number) => void;
          getGravity?: () => number;
          setTextAlignment?: (a: number) => void;
          setJustificationMode?: (mode: number) => void;
        }
      | undefined;
    if (!native) return;
    const helpers = getAndroidCompatHelpers();
    if (helpers && typeof helpers.applyTextAlignment === 'function' && physicalValue !== 'justify') {
      helpers.applyTextAlignment(native, mapStandardSabTextAlignment(physicalValue));
      return;
    }
    const g = globalThis as Record<string, any>;
    const Gravity = g.android?.view?.Gravity;
    const AndroidView = g.android?.view?.View;
    const normalized = (physicalValue ?? 'initial').trim().toLowerCase();
    const verticalGravity =
      typeof native.getGravity === 'function' && Gravity?.VERTICAL_GRAVITY_MASK
        ? Number(native.getGravity()) & Gravity.VERTICAL_GRAVITY_MASK
        : 0;

    if (normalized === 'justify') {
      const LayoutClass = g.android?.text?.Layout;
      const LineBreaker = g.android?.graphics?.text?.LineBreaker;
      const mode = LineBreaker?.JUSTIFICATION_MODE_INTER_WORD ?? LayoutClass?.JUSTIFICATION_MODE_INTER_WORD ?? 1;
      native.setJustificationMode?.(mode);
      native.setGravity?.(verticalGravity | (Gravity?.LEFT ?? 3));
    } else if (normalized === 'initial') {
      native.setJustificationMode?.(0);
      native.setGravity?.(verticalGravity | (Gravity?.START ?? 0x00800003));
      if (typeof native.setTextAlignment === 'function' && AndroidView?.TEXT_ALIGNMENT_VIEW_START !== undefined) {
        native.setTextAlignment(AndroidView.TEXT_ALIGNMENT_VIEW_START);
      }
    } else if (normalized === 'center') {
      native.setJustificationMode?.(0);
      native.setGravity?.(verticalGravity | (Gravity?.CENTER_HORIZONTAL ?? 1));
      if (typeof native.setTextAlignment === 'function' && AndroidView?.TEXT_ALIGNMENT_CENTER !== undefined) {
        native.setTextAlignment(AndroidView.TEXT_ALIGNMENT_CENTER);
      }
    } else if (normalized === 'right') {
      native.setJustificationMode?.(0);
      native.setGravity?.(verticalGravity | (Gravity?.RIGHT ?? 5));
      if (typeof native.setTextAlignment === 'function' && AndroidView?.TEXT_ALIGNMENT_GRAVITY !== undefined) {
        native.setTextAlignment(AndroidView.TEXT_ALIGNMENT_GRAVITY);
      }
    } else {
      native.setJustificationMode?.(0);
      native.setGravity?.(verticalGravity | (Gravity?.LEFT ?? 3));
      if (typeof native.setTextAlignment === 'function' && AndroidView?.TEXT_ALIGNMENT_GRAVITY !== undefined) {
        native.setTextAlignment(AndroidView.TEXT_ALIGNMENT_GRAVITY);
      }
    }
  }

  [directionProperty.setNative](value: string): void {
    super[directionProperty.setNative]?.(value);
    const currentAlign = this.textAlignment;
    if (currentAlign === 'start' || currentAlign === 'end') {
      this[textAlignmentProperty.setNative](currentAlign);
    }
  }

  [textWrapProperty.setNative](value: boolean): void {
    if (this.kernelHost !== null) return;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.TEXT_WRAP,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeTextViewProtected as
      | { setSingleLine?: (single: boolean) => void; setEllipsize?: (where: unknown) => void }
      | undefined;
    if (!native) return;
    native.setSingleLine?.(!value);
    if (typeof native.setEllipsize === 'function') {
      const g = globalThis as Record<string, any>;
      native.setEllipsize(value ? null : (g.android?.text?.TextUtils?.TruncateAt?.END ?? null));
    }
  }

  [textTransformProperty.setNative](value: string): void {
    if (this.kernelHost !== null) return;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.TEXT_TRANSFORM,
        mapStandardSabTextTransform(value),
      );
      return;
    }
    const native = this.nativeTextViewProtected as
      | { setTransformationMethod?: (m: unknown) => void }
      | undefined;
    if (!native) {
      return;
    }
    const helpers = getAndroidCompatHelpers();
    if (helpers && typeof helpers.applyTextTransform === 'function') {
      helpers.applyTextTransform(native, mapStandardSabTextTransform(value));
      return;
    }
    if (typeof native.setTransformationMethod !== 'function') {
      return;
    }
    const g = globalThis as Record<string, any>;
    const norm = (value ?? 'none').trim().toLowerCase();
    if (norm === 'none' || norm === 'initial') {
      this._androidTransformationMethod = undefined;
      native.setTransformationMethod(null);
      return;
    }
    if (g.android?.text?.method?.TransformationMethod) {
      const transformStr = (src: unknown): string => {
        const s = src != null ? String(src) : '';
        if (norm === 'uppercase') return s.toUpperCase();
        if (norm === 'lowercase') return s.toLowerCase();
        if (norm === 'capitalize') {
          return s.replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
        }
        return s;
      };
      this._androidTransformationMethod = new g.android.text.method.TransformationMethod({
        getTransformation(source: unknown) {
          return transformStr(source);
        },
        onFocusChanged() {
          // no-op
        },
      });
      native.setTransformationMethod(this._androidTransformationMethod);
    }
  }

  [maxLinesProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.MAX_LINES,
        (value | 0) >>> 0,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.MAX_LINES,
        (value | 0) >>> 0,
      );
      return;
    }
    const native = this.nativeTextViewProtected as { setMaxLines?: (n: number) => void } | undefined;
    if (native && typeof native.setMaxLines === 'function') {
      native.setMaxLines(value > 0 ? value : 0x7fffffff);
    }
  }

  [includeFontPaddingProperty.setNative](value: boolean): void {
    if (this.kernelHost !== null) return;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.INCLUDE_FONT_PADDING,
        value ? 1 : 0,
      );
      return;
    }
    const native = this._nativeView as { setIncludeFontPadding?: (v: boolean) => void } | undefined;
    native?.setIncludeFontPadding?.(Boolean(value));
  }

  [lineSpacingExtraProperty.setNative](value: number): void {
    if (this.kernelHost !== null) return;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.LINE_SPACING_EXTRA,
        Number.isFinite(value) && value > 0 ? value : 0,
      );
      return;
    }
    const native = this._nativeView as { setLineSpacing?: (add: number, mult: number) => void } | undefined;
    if (native && typeof native.setLineSpacing === 'function') {
      native.setLineSpacing(value > 0 ? value * this._getAndroidDensity() : 0, 1.0);
    }
  }

  [ellipsizeProperty.setNative](value: TextEllipsizeValue): void {
    if (this.kernelHost !== null) return;
    const norm = (value ?? 'none').trim().toLowerCase();
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      const code =
        norm === 'start' ? 1 : norm === 'middle' ? 2 : norm === 'end' ? 3 : norm === 'marquee' ? 4 : 0;
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.LABEL,
        StandardWidgetProp.ELLIPSIZE,
        code,
      );
      return;
    }
    const native = this._nativeView as { setEllipsize?: (where: unknown) => void } | undefined;
    if (native && typeof native.setEllipsize === 'function') {
      const g = globalThis as Record<string, any>;
      const TruncateAt = g.android?.text?.TextUtils?.TruncateAt;
      const where =
        norm === 'start'
          ? TruncateAt?.START ?? null
          : norm === 'middle'
            ? TruncateAt?.MIDDLE ?? null
            : norm === 'end'
              ? TruncateAt?.END ?? null
              : norm === 'marquee'
                ? TruncateAt?.MARQUEE ?? null
                : null;
      native.setEllipsize(where);
    }
  }

  override disposeNativeView(): void {
    this._androidTransformationMethod = undefined;
    super.disposeNativeView();
  }
}

textProperty.register(TextBase);
formattedTextProperty.register(TextBase);
textWrapProperty.register(TextBase);
maxLinesProperty.register(TextBase);
includeFontPaddingProperty.register(TextBase);
lineSpacingExtraProperty.register(TextBase);
ellipsizeProperty.register(TextBase);

export class Label extends TextBase {
  override _widgetOpcode: number = CompatWidgetOpcode.TEXT;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.TextView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }
}

(Label.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.LABEL;
markSabBuiltin(Label.prototype.createNativeView);

export class Button extends TextBase {
  static readonly tapEvent = 'tap';

  override _widgetOpcode: number = CompatWidgetOpcode.BUTTON;
  private _androidClickListener: unknown = undefined;
  private _sabTapEnabled = false;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.Button;
      if (typeof Ctor === 'function') {
        const btn = new Ctor(this._context) as { setAllCaps?: (v: boolean) => void };
        btn.setAllCaps?.(false);
        return btn;
      }
    }
    return super.createNativeView();
  }

  private _syncSabTapEnabled(): void {
    if (this._sabNodeId === 0 || this._sabSession === null || this._sabHosted) {
      return;
    }
    const want = this.hasListeners(Button.tapEvent);
    if (want === this._sabTapEnabled) {
      return;
    }
    this._sabTapEnabled = want;
    if (want) {
      this._sabSession.registerEventTarget(this._sabNodeId, this);
    } else {
      this._sabSession.unregisterEventTarget(this._sabNodeId);
    }
    this._sabSession.setWidgetProp(
      this._sabNodeId,
      StandardSabOpcode.BUTTON,
      StandardWidgetProp.TAP_ENABLED,
      want ? 1 : 0,
    );
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    this._sabTapEnabled = false;
    this._syncSabTapEnabled();
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);
    if (eventName === Button.tapEvent) {
      this._syncSabTapEnabled();
    }
  }

  override removeEventListener(
    eventName: string,
    callback?: (data: any) => void,
    thisArg?: unknown,
  ): void {
    super.removeEventListener(eventName, callback, thisArg);
    if (eventName === Button.tapEvent) {
      this._syncSabTapEnabled();
    }
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this._nativeView as
      | { setOnClickListener?: (l: unknown) => void }
      | undefined;
    const g = globalThis as Record<string, any>;
    if (
      this.kernelHost === null &&
      native &&
      typeof native.setOnClickListener === 'function' &&
      typeof g.android?.view?.View?.OnClickListener === 'function'
    ) {
      const owner = this;
      this._androidClickListener = new g.android.view.View.OnClickListener({
        onClick() {
          owner._emitTap();
        },
      });
      native.setOnClickListener(this._androidClickListener);
    }
  }

  override disposeNativeView(): void {
    const native = this._nativeView as
      | { setOnClickListener?: (l: unknown) => void }
      | undefined;
    if (native && typeof native.setOnClickListener === 'function') {
      native.setOnClickListener(null);
    }
    this._androidClickListener = undefined;
    this._sabTapEnabled = false;
    super.disposeNativeView();
  }

  /** Dispatch a legacy `'tap'` event on this button. */
  _emitTap(): void {
    this.notify({
      eventName: Button.tapEvent,
      object: this,
    });
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === Button.tapEvent) {
      this._emitTap();
      return;
    }
    super._onSabUiEvent(eventName, value);
  }
}

(Button.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.BUTTON;
markSabBuiltin(Button.prototype.createNativeView);
markSabBuiltin(Button.prototype.initNativeView);

/* ============================================================================
 * EditableTextBase, TextField, TextView
 * ============================================================================ */

export const hintProperty = new Property<EditableTextBase, string>({
  name: 'hint',
  defaultValue: '',
});

export const editableProperty = new Property<EditableTextBase, boolean>({
  name: 'editable',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const keyboardTypeProperty = new Property<EditableTextBase, string | undefined>({
  name: 'keyboardType',
  defaultValue: undefined,
});

export const returnKeyTypeProperty = new Property<EditableTextBase, string | undefined>({
  name: 'returnKeyType',
  defaultValue: undefined,
});

export const updateTextTriggerProperty = new Property<EditableTextBase, string>({
  name: 'updateTextTrigger',
  defaultValue: 'textChanged',
});

export const autocapitalizationTypeProperty = new Property<EditableTextBase, string>({
  name: 'autocapitalizationType',
  defaultValue: 'sentences',
});

export const autocorrectProperty = new Property<EditableTextBase, boolean | undefined>({
  name: 'autocorrect',
  defaultValue: undefined,
  valueConverter: booleanConverter,
});

export const maxLengthProperty = new Property<EditableTextBase, number>({
  name: 'maxLength',
  defaultValue: Number.POSITIVE_INFINITY,
  valueConverter: (v) => Number.parseInt(v, 10),
});

export const placeholderColorProperty = new CssProperty<
  EditableTextBase,
  string | number | undefined
>({
  name: 'placeholderColor',
  cssName: 'placeholder-color',
  defaultValue: undefined,
});

export class EditableTextBase extends TextBase {
  static readonly blurEvent = 'blur';
  static readonly focusEvent = 'focus';
  static readonly textChangeEvent = 'textChange';

  declare hint: string;
  declare editable: boolean;
  declare keyboardType: string | undefined;
  declare returnKeyType: string | undefined;
  declare updateTextTrigger: string;
  declare autocapitalizationType: string;
  declare autocorrect: boolean | undefined;
  declare maxLength: number;
  declare placeholderColor: string | number | undefined;

  private _selectionStart = 0;
  private _selectionStop = 0;
  private _inputType = 1;
  private _savedKeyListener: unknown = undefined;
  private _androidTextWatcher: unknown = undefined;
  private _isSyncingNativeText = false;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.EditText;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeTextViewProtected as any;
    const g = globalThis as Record<string, any>;
    if (this.kernelHost === null && native) {
      if (typeof native.getKeyListener === 'function') {
        this._savedKeyListener = native.getKeyListener();
      }
      if (
        typeof native.addTextChangedListener === 'function' &&
        typeof g.android?.text?.TextWatcher === 'function'
      ) {
        const owner = this;
        this._androidTextWatcher = new g.android.text.TextWatcher({
          beforeTextChanged() {
            // no-op
          },
          onTextChanged() {
            // no-op
          },
          afterTextChanged(editable: any) {
            if (owner._isSyncingNativeText || owner._suspendNativeUpdatesCount > 0) return;
            const nextText = editable != null ? String(editable.toString()) : '';
            if (owner.text !== nextText) {
              owner._onNativeTextChange(nextText);
            }
          },
        });
        native.addTextChangedListener(this._androidTextWatcher);
      }
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === EditableTextBase.textChangeEvent) {
      const nextText = value ?? '';
      if (this.text !== nextText) {
        this._onNativeTextChange(nextText);
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override disposeNativeView(): void {
    const native = this._nativeView as any;
    if (native && this._androidTextWatcher && typeof native.removeTextChangedListener === 'function') {
      native.removeTextChangedListener(this._androidTextWatcher);
    }
    this._androidTextWatcher = undefined;
    this._savedKeyListener = undefined;
    super.disposeNativeView();
  }

  focus(): boolean {
    const native = this.nativeTextViewProtected as { requestFocus?: () => boolean } | undefined;
    if (native && typeof native.requestFocus === 'function') {
      return Boolean(native.requestFocus());
    }
    return false;
  }

  dismissSoftInput(): void {
    const native = this.nativeTextViewProtected as { clearFocus?: () => void } | undefined;
    native?.clearFocus?.();
  }

  setSelection(start: number, stop?: number): void {
    this._selectionStart = start;
    this._selectionStop = stop ?? start;
    const native = this.nativeTextViewProtected as
      | { setSelection?: (s: number, e?: number) => void }
      | undefined;
    if (native && typeof native.setSelection === 'function') {
      if (stop !== undefined) {
        native.setSelection(start, stop);
      } else {
        native.setSelection(start);
      }
    }
  }

  get selectionStart(): number {
    return this._selectionStart;
  }

  get selectionStop(): number {
    return this._selectionStop;
  }

  _setInputType(inputType: number): void {
    this._inputType = inputType;
    const native = this.nativeTextViewProtected as { setInputType?: (t: number) => void } | undefined;
    native?.setInputType?.(inputType);
  }

  get _currentInputType(): number {
    return this._inputType;
  }

  _onNativeTextChange(text: string): void {
    textProperty.nativeValueChange(this, text);
  }

  [textProperty.setNative](value: string): void {
    this._isSyncingNativeText = true;
    try {
      super[textProperty.setNative](value);
    } finally {
      this._isSyncingNativeText = false;
    }
  }

  [hintProperty.setNative](value: string): void {
    const str = value === null || value === undefined ? '' : String(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.HINT,
        str,
      );
      return;
    }
    const native = this.nativeTextViewProtected as { setHint?: (h: string) => void } | undefined;
    native?.setHint?.(str);
  }

  [editableProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.EDITABLE,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeTextViewProtected as
      | {
          setKeyListener?: (kl: unknown) => void;
          getKeyListener?: () => unknown;
          setFocusable?: (v: boolean) => void;
          setFocusableInTouchMode?: (v: boolean) => void;
        }
      | undefined;
    if (!native) return;
    if (typeof native.setKeyListener === 'function') {
      if (value) {
        if (this._savedKeyListener) {
          native.setKeyListener(this._savedKeyListener);
        }
      } else {
        if (!this._savedKeyListener && typeof native.getKeyListener === 'function') {
          this._savedKeyListener = native.getKeyListener();
        }
        native.setKeyListener(null);
      }
    }
    native.setFocusable?.(value);
    native.setFocusableInTouchMode?.(value);
  }

  [keyboardTypeProperty.setNative](value: string | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.KEYBOARD_TYPE,
        mapStandardSabKeyboardType(value),
      );
    }
  }

  [returnKeyTypeProperty.setNative](value: string | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.RETURN_KEY_TYPE,
        mapStandardSabReturnKeyType(value),
      );
    }
  }

  [maxLengthProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      const limit = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.MAX_LENGTH,
        limit,
      );
    }
  }

  [placeholderColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          this._standardSabOpcode || StandardSabOpcode.TEXT_FIELD,
          StandardWidgetProp.HINT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const native = this.nativeTextViewProtected as { setHintTextColor?: (c: number) => void } | undefined;
    if (native && typeof native.setHintTextColor === 'function' && value !== undefined) {
      native.setHintTextColor(colorToAndroidArgb(value));
    }
  }
}

hintProperty.register(EditableTextBase);
editableProperty.register(EditableTextBase);
keyboardTypeProperty.register(EditableTextBase);
returnKeyTypeProperty.register(EditableTextBase);
updateTextTriggerProperty.register(EditableTextBase);
autocapitalizationTypeProperty.register(EditableTextBase);
autocorrectProperty.register(EditableTextBase);
maxLengthProperty.register(EditableTextBase);
placeholderColorProperty.register(EditableTextBase);
markSabBuiltin(EditableTextBase.prototype.createNativeView);
markSabBuiltin(EditableTextBase.prototype.initNativeView);

export const secureProperty = new Property<TextField, boolean>({
  name: 'secure',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const closeOnReturnProperty = new Property<TextField, boolean>({
  name: 'closeOnReturn',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export class TextField extends EditableTextBase {
  static readonly returnPressEvent = 'returnPress';

  declare secure: boolean;
  declare closeOnReturn: boolean;
  secureWithoutAutofill = false;
  private _androidEditorActionListener: unknown = undefined;

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeTextViewProtected as any;
    const g = globalThis as Record<string, any>;
    native?.setSingleLine?.(true);
    if (
      this.kernelHost === null &&
      native &&
      typeof native.setOnEditorActionListener === 'function' &&
      typeof g.android?.widget?.TextView?.OnEditorActionListener === 'function'
    ) {
      const owner = this;
      this._androidEditorActionListener = new g.android.widget.TextView.OnEditorActionListener({
        onEditorAction(_textView: any, actionId: number): boolean {
          const EditorInfo = g.android?.view?.inputmethod?.EditorInfo;
          const id = Number(actionId);
          const isImeAction =
            id === (EditorInfo?.IME_ACTION_DONE ?? 6) ||
            id === (EditorInfo?.IME_ACTION_NEXT ?? 5) ||
            id === (EditorInfo?.IME_ACTION_PREVIOUS ?? 7) ||
            id === (EditorInfo?.IME_ACTION_GO ?? 2) ||
            id === (EditorInfo?.IME_ACTION_SEARCH ?? 3) ||
            id === (EditorInfo?.IME_ACTION_SEND ?? 4) ||
            id === (EditorInfo?.IME_NULL ?? 0);
          if (isImeAction) {
            owner._emitReturnPress();
          }
          // Return false so Android EditText still performs default IME focus movement (NEXT/PREVIOUS)
          return false;
        },
      });
      native.setOnEditorActionListener(this._androidEditorActionListener);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === TextField.returnPressEvent) {
      this._emitReturnPress();
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override disposeNativeView(): void {
    const native = this._nativeView as any;
    if (native && typeof native.setOnEditorActionListener === 'function') {
      native.setOnEditorActionListener(null);
    }
    this._androidEditorActionListener = undefined;
    super.disposeNativeView();
  }

  [secureProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.TEXT_FIELD,
        StandardWidgetProp.SECURE,
        value ? 1 : 0,
      );
      return;
    }
    // Android InputType: TYPE_CLASS_TEXT (0x1) | TYPE_TEXT_VARIATION_PASSWORD (0x80) = 0x81
    this._setInputType(value ? 0x81 : 0x01);
  }

  _emitReturnPress(): void {
    this.notify({
      eventName: TextField.returnPressEvent,
      object: this,
    });
  }
}

secureProperty.register(TextField);
closeOnReturnProperty.register(TextField);
(TextField.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.TEXT_FIELD;
markSabBuiltin(TextField.prototype.initNativeView);

export class TextView extends EditableTextBase {
  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeTextViewProtected as { setSingleLine?: (v: boolean) => void } | undefined;
    native?.setSingleLine?.(false);
  }
}

(TextView.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.TEXT_VIEW;
markSabBuiltin(TextView.prototype.initNativeView);

/* ============================================================================
 * Switch
 * ============================================================================ */

export const checkedProperty = new Property<Switch, boolean>({
  name: 'checked',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const offBackgroundColorProperty = new CssProperty<Switch, string | number | undefined>({
  name: 'offBackgroundColor',
  cssName: 'off-background-color',
  defaultValue: undefined,
});

export class Switch extends View {
  static readonly checkedChangeEvent = 'checkedChange';

  declare checked: boolean;
  declare offBackgroundColor: string | number | undefined;

  private _suppressNativeChecked = false;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const SwitchCompatCtor = getAndroidXWidget()?.SwitchCompat;
      if (typeof SwitchCompatCtor === 'function') {
        return new SwitchCompatCtor(this._context);
      }
      const SwitchCtor = getAndroidGlobals()?.widget?.Switch;
      if (typeof SwitchCtor === 'function') {
        return new SwitchCtor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | {
          setOnCheckedChangeListener?: (listener: unknown) => void;
          setChecked?: (v: boolean) => void;
        }
      | undefined;
    if (native && typeof native.setOnCheckedChangeListener === 'function') {
      const ListenerCtor = getAndroidGlobals()?.widget?.CompoundButton?.OnCheckedChangeListener;
      const impl = {
        onCheckedChanged: (_view: unknown, isChecked: boolean) => {
          if (!this._suppressNativeChecked) {
            this._onNativeCheckedChange(Boolean(isChecked));
          }
        },
      };
      native.setOnCheckedChangeListener(
        typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl,
      );
    }
    if (native && typeof native.setChecked === 'function') {
      this._suppressNativeChecked = true;
      try {
        native.setChecked(Boolean(this.checked));
      } finally {
        this._suppressNativeChecked = false;
      }
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === Switch.checkedChangeEvent) {
      this._onNativeCheckedChange(value === 'true' || value === '1');
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  _onNativeCheckedChange(isChecked: boolean): void {
    checkedProperty.nativeValueChange(this, isChecked);
  }

  [checkedProperty.getDefault](): boolean {
    return false;
  }

  [checkedProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.SWITCH,
        StandardWidgetProp.CHECKED,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeViewProtected as { setChecked?: (v: boolean) => void } | undefined;
    if (native && typeof native.setChecked === 'function') {
      this._suppressNativeChecked = true;
      try {
        native.setChecked(value);
      } finally {
        this._suppressNativeChecked = false;
      }
    }
  }

  [offBackgroundColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SWITCH,
          StandardWidgetProp.OFF_BACKGROUND_COLOR,
          colorToAndroidArgb(value),
        );
      }
    }
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SWITCH,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

checkedProperty.register(Switch);
offBackgroundColorProperty.register(Switch);
(Switch.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SWITCH;
markSabBuiltin(Switch.prototype.createNativeView);
markSabBuiltin(Switch.prototype.initNativeView);

/* ============================================================================
 * Slider
 * ============================================================================ */

export const sliderValueProperty = new CoercibleProperty<Slider, number>({
  name: 'value',
  defaultValue: 0,
  coerceValue: (target, value) => {
    let clamped = Math.max(value, target.minValue);
    clamped = Math.min(clamped, target.maxValue);
    return clamped;
  },
  valueConverter: (v) => Number.parseFloat(v),
});

export const sliderMaxValueProperty = new CoercibleProperty<Slider, number>({
  name: 'maxValue',
  defaultValue: 100,
  coerceValue: (target, value) => {
    const minValue = target.minValue;
    return value < minValue ? minValue : value;
  },
  valueChanged: (target) => {
    sliderValueProperty.coerce(target);
  },
  valueConverter: (v) => Number.parseFloat(v),
});

export const sliderMinValueProperty = new Property<Slider, number>({
  name: 'minValue',
  defaultValue: 0,
  valueChanged: (target) => {
    sliderMaxValueProperty.coerce(target);
    sliderValueProperty.coerce(target);
  },
  valueConverter: (v) => Number.parseFloat(v),
});

export class Slider extends View {
  static readonly valueChangeEvent = 'valueChange';
  static readonly accessibilityIncrementEvent = 'accessibilityIncrement';
  static readonly accessibilityDecrementEvent = 'accessibilityDecrement';

  declare value: number;
  declare minValue: number;
  declare maxValue: number;

  private _suppressNativeProgress = false;
  private _lastNativeMaxRange = -1;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.SeekBar;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setOnSeekBarChangeListener?: (listener: unknown) => void }
      | undefined;
    if (native && typeof native.setOnSeekBarChangeListener === 'function') {
      const ListenerCtor = getAndroidGlobals()?.widget?.SeekBar?.OnSeekBarChangeListener;
      const impl = {
        onProgressChanged: (_seekBar: unknown, progress: number, _fromUser: boolean) => {
          if (!this._suppressNativeProgress) {
            this._onNativeProgressChange(progress);
          }
        },
        onStartTrackingTouch: () => {},
        onStopTrackingTouch: () => {},
      };
      native.setOnSeekBarChangeListener(
        typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl,
      );
    }
    this._lastNativeMaxRange = -1;
    this._syncNativeSeekBar();
  }

  override disposeNativeView(): void {
    this._lastNativeMaxRange = -1;
    super.disposeNativeView();
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === Slider.valueChangeEvent) {
      const num = Number.parseFloat(value ?? '0');
      if (Number.isFinite(num)) {
        sliderValueProperty.nativeValueChange(this, num);
      }
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  _onNativeProgressChange(progress: number): void {
    sliderValueProperty.nativeValueChange(this, progress + this.minValue);
  }

  private _syncNativeSeekBar(): void {
    const native = this.nativeViewProtected as
      | { setMax?: (max: number) => void; setProgress?: (p: number) => void }
      | undefined;
    if (!native) return;
    const range = Math.max(0, this.maxValue - this.minValue);
    const progress = Math.max(0, this.value - this.minValue);
    this._suppressNativeProgress = true;
    try {
      if (range !== this._lastNativeMaxRange) {
        this._lastNativeMaxRange = range;
        native.setMax?.(range);
      }
      native.setProgress?.(progress);
    } finally {
      this._suppressNativeProgress = false;
    }
  }

  [sliderValueProperty.getDefault](): number {
    return 0;
  }

  [sliderMinValueProperty.getDefault](): number {
    return 0;
  }

  [sliderMaxValueProperty.getDefault](): number {
    return 100;
  }

  [sliderValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.SLIDER,
        StandardWidgetProp.SLIDER_VALUE,
        value,
      );
      return;
    }
    this._syncNativeSeekBar();
  }

  [sliderMinValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.SLIDER,
        StandardWidgetProp.SLIDER_MIN,
        value,
      );
      return;
    }
    this._syncNativeSeekBar();
  }

  [sliderMaxValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.SLIDER,
        StandardWidgetProp.SLIDER_MAX,
        value,
      );
      return;
    }
    this._syncNativeSeekBar();
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SLIDER,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

sliderValueProperty.register(Slider);
sliderMinValueProperty.register(Slider);
sliderMaxValueProperty.register(Slider);
(Slider.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SLIDER;
markSabBuiltin(Slider.prototype.createNativeView);
markSabBuiltin(Slider.prototype.initNativeView);

/* ============================================================================
 * Progress & ActivityIndicator
 * ============================================================================ */

export const progressValueProperty = new CoercibleProperty<Progress, number>({
  name: 'value',
  defaultValue: 0,
  coerceValue: (target, value) => {
    if (value < 0) return 0;
    return Math.min(value, target.maxValue);
  },
  valueConverter: (v) => Number.parseInt(v, 10),
});

export const progressMaxValueProperty = new Property<Progress, number>({
  name: 'maxValue',
  defaultValue: 100,
  valueChanged: (target) => {
    progressValueProperty.coerce(target);
  },
  valueConverter: (v) => Number.parseInt(v, 10),
});

export class Progress extends View {
  declare value: number;
  declare maxValue: number;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const androidNs = getAndroidGlobals();
      const Ctor = androidNs?.widget?.ProgressBar;
      if (typeof Ctor === 'function') {
        const horizAttr = androidNs?.R?.attr?.progressBarStyleHorizontal;
        if (horizAttr !== undefined) {
          return new Ctor(this._context, null, horizAttr);
        }
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setMax?: (max: number) => void; setProgress?: (p: number) => void }
      | undefined;
    native?.setMax?.(this.maxValue);
    native?.setProgress?.(this.value);
  }

  [progressValueProperty.getDefault](): number {
    return 0;
  }

  [progressMaxValueProperty.getDefault](): number {
    return 100;
  }

  [progressMaxValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.PROGRESS,
        StandardWidgetProp.SLIDER_MAX,
        value,
      );
      return;
    }
    const native = this.nativeViewProtected as { setMax?: (max: number) => void } | undefined;
    native?.setMax?.(value);
  }

  [progressValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.PROGRESS,
        StandardWidgetProp.SLIDER_VALUE,
        value,
      );
      return;
    }
    const native = this.nativeViewProtected as { setProgress?: (p: number) => void } | undefined;
    native?.setProgress?.(value);
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.PROGRESS,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

progressValueProperty.register(Progress);
progressMaxValueProperty.register(Progress);
(Progress.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.PROGRESS;
markSabBuiltin(Progress.prototype.createNativeView);
markSabBuiltin(Progress.prototype.initNativeView);

export const busyProperty = new Property<ActivityIndicator, boolean>({
  name: 'busy',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export class ActivityIndicator extends View {
  declare busy: boolean;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.ProgressBar;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setIndeterminate?: (v: boolean) => void; setVisibility?: (vis: number) => void }
      | undefined;
    native?.setIndeterminate?.(true);
    native?.setVisibility?.(this.busy ? AndroidVisibility.VISIBLE : AndroidVisibility.INVISIBLE);
  }

  [busyProperty.getDefault](): boolean {
    return false;
  }

  [busyProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.ACTIVITY_INDICATOR,
        StandardWidgetProp.BUSY,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeViewProtected as { setVisibility?: (vis: number) => void } | undefined;
    native?.setVisibility?.(value ? AndroidVisibility.VISIBLE : AndroidVisibility.INVISIBLE);
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.ACTIVITY_INDICATOR,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

busyProperty.register(ActivityIndicator);
(ActivityIndicator.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.ACTIVITY_INDICATOR;
markSabBuiltin(ActivityIndicator.prototype.createNativeView);
markSabBuiltin(ActivityIndicator.prototype.initNativeView);

/* ============================================================================
 * ListView
 * ============================================================================ */

export interface ItemsSource {
  readonly length: number;
  getItem(index: number): any;
}

export interface ItemEventData extends EventData {
  index: number;
  view: View | undefined;
  ios?: any;
  android?: any;
}

type ListViewTemplateParseFn = (value: string, context?: unknown) => View;
type ListViewMultiTemplateParseFn = (value: string, context?: unknown) => KeyedTemplate[];

let listViewParseTemplate: ListViewTemplateParseFn | null = null;
let listViewParseMultipleTemplates: ListViewMultiTemplateParseFn | null = null;

/**
 * Registers XML template parsers used by `ListView` (`itemTemplate` / `itemTemplates`).
 * Wired automatically by `./builder/builder.ts` to avoid circular module initialization.
 */
export function setListViewTemplateParsers(
  parseFn: ListViewTemplateParseFn,
  parseMultipleFn: ListViewMultiTemplateParseFn,
): void {
  listViewParseTemplate = parseFn;
  listViewParseMultipleTemplates = parseMultipleFn;
}

export const listViewItemsProperty = new Property<ListView, any[] | ItemsSource | null | undefined>({
  name: 'items',
  defaultValue: undefined,
  valueChanged(target, oldValue, newValue) {
    target._onItemsPropertyChanged(oldValue, newValue);
  },
});

export const itemTemplateProperty = new Property<ListView, string | (() => View) | undefined>({
  name: 'itemTemplate',
  defaultValue: undefined,
  valueChanged(target) {
    target._onTemplatePropertyChanged();
  },
});

export const itemTemplatesProperty = new Property<ListView, string | KeyedTemplate[] | undefined>({
  name: 'itemTemplates',
  defaultValue: undefined,
  valueConverter: function (this: ListView, value: string): KeyedTemplate[] {
    if (typeof value === 'string' && listViewParseMultipleTemplates) {
      return listViewParseMultipleTemplates(value, this);
    }
    return [];
  },
  valueChanged(target, _oldVal, newVal) {
    target._updateItemTemplates(newVal);
  },
});

export const rowHeightProperty = new Property<ListView, LengthValue>({
  name: 'rowHeight',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const separatorColorProperty = new CssProperty<ListView, string | number | undefined>({
  name: 'separatorColor',
  cssName: 'separator-color',
  defaultValue: undefined,
});

export const sectionedProperty = new Property<ListView, boolean>({
  name: 'sectioned',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const stickyHeaderProperty = new Property<ListView, boolean>({
  name: 'stickyHeader',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const stickyHeaderTemplateProperty = new Property<
  ListView,
  string | (() => View) | undefined
>({
  name: 'stickyHeaderTemplate',
  defaultValue: undefined,
});

export const stickyHeaderHeightProperty = new Property<ListView, LengthValue>({
  name: 'stickyHeaderHeight',
  defaultValue: 'auto',
});

export class ListView extends View {
  static readonly itemLoadingEvent = 'itemLoading';
  static readonly itemTapEvent = 'itemTap';
  static readonly loadMoreItemsEvent = 'loadMoreItems';
  static readonly knownFunctions = ['itemTemplateSelector', 'itemIdGenerator'];

  declare items: any[] | ItemsSource | null | undefined;
  declare itemTemplate: string | (() => View) | undefined;
  declare itemTemplates: string | KeyedTemplate[] | undefined;
  declare rowHeight: LengthValue;
  declare separatorColor: string | number | undefined;
  declare sectioned: boolean;
  declare stickyHeader: boolean;
  declare stickyHeaderTemplate: string | (() => View) | undefined;
  declare stickyHeaderHeight: LengthValue;

  iosScrollEdgeEffect = 'automatic';

  private _itemIdGenerator: (item: any, index: number, items: any) => number = (_item, index) =>
    index;
  private _hasCustomItemId = false;
  private _itemTemplateSelector:
    | ((item: any, index: number, items: any) => string)
    | undefined = undefined;
  private _itemTemplateSelectorBindable: ViewBase | undefined = undefined;
  private _realizedViews: View[] = [];
  private _realizedTemplateKeys: string[] = [];
  private _androidAdapter: any = undefined;
  private _androidAdapterDelegate: any = undefined;
  private _androidItemClickListener: any = undefined;
  private _androidViewTypeCount = 1;
  private _realizedTemplateKeysByNative = new Map<unknown, string>();
  private _wrapperLpSig = new Map<unknown, string>();
  private _wrapperBoundNodeId = new Map<unknown, number>();
  _stickyHeaderView: View | undefined = undefined;
  private _stickyHeaderGlobalLayoutListener: any = undefined;
  private _stickyHeaderObserverView: any = undefined;
  private _stickyHeaderOverlayParent: any = undefined;

  protected override _attachChildNativeView(_child: ViewBase, _atIndex?: number): void {
    // Android android.widget.ListView extends AdapterView and forbids direct addView() calls.
  }

  protected override _detachChildNativeView(_child: ViewBase): void {
    // Android android.widget.ListView extends AdapterView and forbids direct removeView() calls.
  }

  private _isAndroidNativeListView(): boolean {
    return (
      this.kernelHost === null &&
      this.nativeViewProtected != null &&
      typeof (this.nativeViewProtected as { setAdapter?: unknown }).setAdapter === 'function'
    );
  }
  private readonly _recycledPools = new Map<string, View[]>();
  private _scrollIndex = 0;
  private _dataDirty = false;
  private _microtaskScheduled = false;
  private _reachedEnd = false;
  private _loadMoreEmittedForDataset = false;
  private _isLayingOutDirtyChild = false;

  /** Compatibility maps for inspecting realized item/template reuse. */
  readonly _realizedItems = new Map<unknown, View>();
  readonly _realizedTemplates = new Map<string, Map<unknown, View>>();

  readonly _defaultTemplate: KeyedTemplate = {
    key: 'default',
    createView: () => {
      if (typeof this.itemTemplate === 'function') {
        return this.itemTemplate();
      }
      if (typeof this.itemTemplate === 'string' && this.itemTemplate.trim().length > 0) {
        if (listViewParseTemplate) {
          return listViewParseTemplate(this.itemTemplate, this);
        }
      }
      return undefined as unknown as View;
    },
  };

  _itemTemplatesInternal: KeyedTemplate[] = [this._defaultTemplate];

  get itemIdGenerator(): (item: any, index: number, items: any) => number {
    return this._itemIdGenerator;
  }

  set itemIdGenerator(fn: (item: any, index: number, items: any) => number) {
    this._itemIdGenerator = fn;
    this._hasCustomItemId = true;
    if (this._androidAdapter) {
      if (typeof this._androidAdapter.setHasCustomItemId === 'function') {
        this._androidAdapter.setHasCustomItemId(true);
      } else {
        this._androidAdapter.hasCustomItemId = true;
      }
    }
  }

  get itemTemplateSelector():
    | string
    | ((item: any, index: number, items: any) => string)
    | undefined {
    return this._itemTemplateSelector;
  }

  set itemTemplateSelector(
    value: string | ((item: any, index: number, items: any) => string) | undefined,
  ) {
    if (typeof value === 'string') {
      if (!this._itemTemplateSelectorBindable) {
        this._itemTemplateSelectorBindable = new ViewBase();
      }
      this._itemTemplateSelectorBindable.bind({
        sourceProperty: null as unknown as string,
        targetProperty: 'templateKey',
        expression: value,
      });
      this._itemTemplateSelector = (item: any, index: number, _items: any): string => {
        if (item !== null && item !== undefined && typeof item === 'object') {
          item['$index'] = index;
        }
        const bindable = this._itemTemplateSelectorBindable!;
        if (bindable.bindingContext === item) {
          bindable.bindingContext = null;
        }
        bindable.bindingContext = item;
        return bindable.get('templateKey');
      };
    } else if (typeof value === 'function') {
      this._itemTemplateSelector = value;
    } else {
      this._itemTemplateSelector = undefined;
    }

    if (this._isAndroidNativeListView() && this._androidAdapter) {
      const newCount = Math.max(1, this._itemTemplatesInternal.length);
      if (newCount !== this._androidViewTypeCount) {
        this._androidViewTypeCount = newCount;
        this._realizedItems.clear();
        this._realizedTemplates.clear();
        this._realizedTemplateKeysByNative.clear();
        (this.nativeViewProtected as any).setAdapter(this._androidAdapter);
      }
    }
    this._onTemplatePropertyChanged();
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.ListView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (!this._isAndroidNativeListView()) {
      return;
    }
    const native = this.nativeViewProtected as any;
    const g = globalThis as Record<string, any>;
    const nsExp = getAndroidExperimentNamespace() as any;

    if (nsExp?.NsListViewAdapter && nsExp?.NsListViewAdapterDelegate) {
      const owner = this;
      this._androidAdapterDelegate = new nsExp.NsListViewAdapterDelegate({
        getCount(): number {
          return owner._getItemsCount();
        },
        getItemId(position: number): any {
          const item = owner._getDataItem(position);
          const rawId = Number(owner._itemIdGenerator(item, position, owner.items));
          const safeId = Number.isFinite(rawId) ? Math.trunc(rawId) : position;
          return typeof g.long === 'function' ? g.long(safeId) : safeId;
        },
        getViewTypeCount(): number {
          return Math.max(1, owner._itemTemplatesInternal.length);
        },
        getItemViewType(position: number): number {
          const tpl = owner._getItemTemplate(position);
          const idx = owner._itemTemplatesInternal.indexOf(tpl);
          return idx >= 0 ? idx : 0;
        },
        getView(position: number, convertView: any, _parent: any): any {
          return owner._getAndroidRowView(position, convertView);
        },
      });
      this._androidAdapter = new nsExp.NsListViewAdapter(this._androidAdapterDelegate);
      if (typeof this._androidAdapter.setHasCustomItemId === 'function') {
        this._androidAdapter.setHasCustomItemId(this._hasCustomItemId);
      } else {
        this._androidAdapter.hasCustomItemId = this._hasCustomItemId;
      }
      this._androidViewTypeCount = Math.max(1, this._itemTemplatesInternal.length);
      native.setAdapter(this._androidAdapter);
    }

    const OnItemClickListener = g.android?.widget?.AdapterView?.OnItemClickListener;
    if (OnItemClickListener && typeof native.setOnItemClickListener === 'function') {
      const owner = this;
      this._androidItemClickListener = new OnItemClickListener({
        onItemClick(_parent: any, view: any, position: number, _id: number) {
          const realized = owner._realizedItems.get(view) ?? owner._realizedViews[position];
          owner.notify<ItemEventData>({
            eventName: ListView.itemTapEvent,
            object: owner,
            index: position,
            view: realized,
            android: view,
            ios: undefined,
          });
        },
      });
      native.setOnItemClickListener(this._androidItemClickListener);
    }

    if (this.sectioned && this.stickyHeader && this._getItemsCount() > 0) {
      this._ensureAndroidStickyHeader();
    }
  }

  override _tearDownUI(force?: boolean): void {
    this._teardownAndroidStickyHeader();
    super._tearDownUI(force);
  }

  override disposeNativeView(): void {
    this._teardownAndroidStickyHeader();
    const native = this.nativeViewProtected as any;
    if (native && typeof native.setOnItemClickListener === 'function') {
      try {
        native.setOnItemClickListener(null);
      } catch {
        // ignore
      }
    }
    if (native && typeof native.setAdapter === 'function') {
      try {
        native.setAdapter(null);
      } catch {
        // ignore
      }
    }
    this._androidAdapter = undefined;
    this._androidAdapterDelegate = undefined;
    this._androidItemClickListener = undefined;
    this._realizedItems.clear();
    this._realizedTemplates.clear();
    this._realizedTemplateKeysByNative.clear();
    this._wrapperLpSig.clear();
    this._wrapperBoundNodeId.clear();
    super.disposeNativeView();
  }

  private _syncRowChildToWrapper(child: View, wrapper: any): void {
    const childNative = child.nativeViewProtected;
    if (!childNative || !wrapper) {
      return;
    }
    const density = this._getAndroidDensity();
    const w = parseAndroidLengthParam(child.width, density);
    const h = parseAndroidLengthParam(child.height, density);
    const rowH =
      this.rowHeight !== 'auto' && this.rowHeight !== undefined
        ? parseAndroidLengthParam(this.rowHeight, density)
        : null;
    const effHPx = rowH && rowH.px >= 0 ? rowH.px : h.px;

    const mL = typeof child.marginLeft === 'number' ? Math.round(child.marginLeft * density) : 0;
    const mT = typeof child.marginTop === 'number' ? Math.round(child.marginTop * density) : 0;
    const mR = typeof child.marginRight === 'number' ? Math.round(child.marginRight * density) : 0;
    const mB = typeof child.marginBottom === 'number' ? Math.round(child.marginBottom * density) : 0;
    const hAlign =
      child.horizontalAlignment === 'left'
        ? 1
        : child.horizontalAlignment === 'center'
          ? 2
          : child.horizontalAlignment === 'right'
            ? 3
            : 0;
    const vAlign =
      child.verticalAlignment === 'top'
        ? 1
        : child.verticalAlignment === 'middle' || child.verticalAlignment === 'center'
          ? 2
          : child.verticalAlignment === 'bottom'
            ? 3
            : 0;
    const minWDip = child.minWidth !== 'auto' ? resolveDimensionPx(child.minWidth, Number.NaN) : null;
    const minHDip = child.minHeight !== 'auto' ? resolveDimensionPx(child.minHeight, Number.NaN) : null;
    const minW = minWDip !== null ? Math.max(0, Math.round(minWDip * density)) : 0;
    const minH = minHDip !== null ? Math.max(0, Math.round(minHDip * density)) : 0;

    const parseMax = (raw: LengthValue | undefined): { px: number; pct: number } => {
      if (raw === undefined || raw === 'auto' || raw === 'none' || raw === '') {
        return { px: -1, pct: -1 };
      }
      const parsed = parseAndroidLengthParam(raw, density);
      return { px: parsed.px >= 0 ? parsed.px : -1, pct: parsed.percent };
    };
    const mxW = parseMax(child.maxWidth);
    const mxH = parseMax(child.maxHeight);

    const sig = `${child._sabNodeId}|${w.px}|${effHPx}|${w.percent}|${h.percent}|${mL}|${mT}|${mR}|${mB}|${hAlign}|${vAlign}|${minW}|${minH}|${mxW.px}|${mxH.px}|${mxW.pct}|${mxH.pct}`;
    if (this._wrapperLpSig.get(wrapper) === sig) {
      return;
    }
    this._wrapperLpSig.set(wrapper, sig);

    if (typeof wrapper.applyChildLayoutParams === 'function') {
      wrapper.applyChildLayoutParams(
        childNative,
        w.px,
        effHPx,
        w.percent,
        h.percent,
        mL,
        mT,
        mR,
        mB,
        hAlign,
        vAlign,
        minW,
        minH,
      );
    }
    if (typeof wrapper.setChildMaxSize === 'function') {
      if (mxW.px >= 0 || mxH.px >= 0 || mxW.pct >= 0 || mxH.pct >= 0) {
        wrapper.setChildMaxSize(childNative, mxW.px, mxH.px, mxW.pct, mxH.pct);
      }
    }
  }

  private _getAndroidRowView(position: number, convertView: any): any {
    const g = globalThis as Record<string, any>;
    const nsExp = getAndroidExperimentNamespace();
    const dataItem = this._getDataItem(position);
    const template = this._getItemTemplate(position);
    const templateKey = template.key;

    let wrapper = convertView;
    let view: View | undefined;
    let isReused = false;

    if (wrapper != null) {
      const existing = this._realizedItems.get(wrapper);
      if (existing) {
        view = existing;
        isReused = true;
      }
    } else {
      const NsStack = nsExp?.NsStackLayout;
      wrapper =
        typeof NsStack === 'function'
          ? new NsStack(this._context)
          : new g.android.widget.LinearLayout(this._context);
    }

    if (!view) {
      view = template.createView();
    }

    if (view) {
      if (isReused && view.bindingContext === dataItem) {
        view.bindingContext = null;
      }
      view.bindingContext = dataItem;
    }

    const args: ItemEventData = {
      eventName: ListView.itemLoadingEvent,
      object: this,
      index: position,
      view,
      android: wrapper,
      ios: undefined,
    };
    this.notify(args);

    let finalView = args.view;
    if (!finalView) {
      const fallback = new Label();
      fallback.text = dataItem === null || dataItem === undefined ? '' : String(dataItem);
      finalView = fallback;
    }

    if (finalView !== view) {
      if (view && view.parent === this) {
        this.removeChild(view);
      }
      if (finalView.bindingContext !== dataItem) {
        finalView.bindingContext = dataItem;
      }
    }

    if (finalView.parent !== this) {
      this.addChild(finalView);
    } else if (this._isAddedToNativeVisualTree && !finalView._isAddedToNativeVisualTree) {
      finalView._setupUI(this.kernelHost);
      if (this.isLoaded && !finalView.isLoaded) {
        finalView.onLoaded();
      }
    }

    const helpers = getAndroidCompatHelpers();
    const sabSession = finalView._sabSession;
    let boundViaNodeId = false;
    if (
      finalView._sabNodeId !== 0 &&
      !finalView._sabHosted &&
      finalView._nativeView === undefined &&
      sabSession !== null &&
      sabSession.provider != null &&
      helpers !== null &&
      typeof helpers.bindListRowByNodeId === 'function'
    ) {
      if (this.rowHeight !== 'auto' && this.rowHeight !== undefined) {
        sabSession.setLengthF32(finalView._sabNodeId, StandardLayoutF32Prop.HEIGHT, this.rowHeight);
      }
      sabSession.flushIfPending();
      if (this._wrapperBoundNodeId.get(wrapper) === finalView._sabNodeId) {
        boundViaNodeId = true;
      } else if (helpers.bindListRowByNodeId(sabSession.provider, wrapper, finalView._sabNodeId)) {
        this._wrapperBoundNodeId.set(wrapper, finalView._sabNodeId);
        this._wrapperLpSig.delete(wrapper);
        boundViaNodeId = true;
      }
    }

    if (!boundViaNodeId) {
      const childNative = finalView.nativeViewProtected as any;
      if (childNative) {
        const existingParent = childNative.getParent?.();
        if (existingParent !== wrapper) {
          if (existingParent && typeof existingParent.removeView === 'function') {
            existingParent.removeView(childNative);
          }
          wrapper.removeAllViews?.();
          wrapper.addView?.(childNative);
          this._wrapperLpSig.delete(wrapper);
          this._wrapperBoundNodeId.delete(wrapper);
        }
        this._syncRowChildToWrapper(finalView, wrapper);
      }
    }

    const prevKey = this._realizedTemplateKeysByNative.get(wrapper);
    if (prevKey !== undefined && prevKey !== templateKey) {
      this._realizedTemplates.get(prevKey)?.delete(wrapper);
    }
    this._realizedTemplateKeysByNative.set(wrapper, templateKey);
    this._realizedItems.set(wrapper, finalView);
    let tplMap = this._realizedTemplates.get(templateKey);
    if (!tplMap) {
      tplMap = new Map<unknown, View>();
      this._realizedTemplates.set(templateKey, tplMap);
    }
    tplMap.set(wrapper, finalView);
    this._realizedViews[position] = finalView;

    const count = this._getItemsCount();
    if (count > 0 && position === count - 1) {
      this._reachedEnd = true;
      if (!this._loadMoreEmittedForDataset && this.hasListeners(ListView.loadMoreItemsEvent)) {
        this._loadMoreEmittedForDataset = true;
        this._emitLoadMoreItems();
      }
    }

    return wrapper;
  }

  private _removeStickyHeaderGlobalListener(): void {
    const listener = this._stickyHeaderGlobalLayoutListener;
    this._stickyHeaderGlobalLayoutListener = undefined;
    if (!listener) {
      this._stickyHeaderObserverView = undefined;
      return;
    }
    const candidates = [
      this._stickyHeaderObserverView,
      this._stickyHeaderView?.nativeViewProtected,
      this.nativeViewProtected,
      this._stickyHeaderOverlayParent,
    ];
    this._stickyHeaderObserverView = undefined;
    for (const v of candidates) {
      if (!v) continue;
      try {
        const vto = v.getViewTreeObserver?.();
        if (vto && vto.isAlive?.()) {
          vto.removeOnGlobalLayoutListener?.(listener);
        }
      } catch {
        // ignore disposed view
      }
    }
  }

  private _teardownAndroidStickyHeader(): void {
    this._removeStickyHeaderGlobalListener();
    const header = this._stickyHeaderView;
    this._stickyHeaderView = undefined;
    const overlayParent = this._stickyHeaderOverlayParent;
    this._stickyHeaderOverlayParent = undefined;
    if (header) {
      const headerNative = header.nativeViewProtected as any;
      if (headerNative && overlayParent) {
        try {
          overlayParent.removeView?.(headerNative);
        } catch {
          // ignore
        }
      }
      if (header.parent === this) {
        this.removeChild(header);
      } else if (header._isAddedToNativeVisualTree) {
        header._tearDownUI(true);
      }
    }
  }

  private _ensureAndroidStickyHeader(): void {
    if (!this._isAndroidNativeListView() || !this.sectioned || !this.stickyHeader) {
      return;
    }
    const count = this._getItemsCount();
    if (count === 0) {
      return;
    }
    if (!this._stickyHeaderView) {
      let headerView: View | undefined;
      if (typeof this.stickyHeaderTemplate === 'function') {
        headerView = this.stickyHeaderTemplate();
      } else if (
        typeof this.stickyHeaderTemplate === 'string' &&
        this.stickyHeaderTemplate.trim().length > 0 &&
        listViewParseTemplate
      ) {
        headerView = listViewParseTemplate(this.stickyHeaderTemplate, this);
      }
      if (!headerView) {
        headerView = new Label();
      }
      headerView.bindingContext = this._getDataItem(0);
      this._stickyHeaderView = headerView;
      this.addChild(headerView);

      const headerNative = headerView.nativeViewProtected as any;
      const listNative = this.nativeViewProtected as any;
      const parentNative = (listNative?.getParent?.() ?? this.parent?.nativeViewProtected) as any;
      if (headerNative && parentNative && typeof parentNative.addView === 'function') {
        if (headerNative.getParent?.() !== parentNative) {
          headerNative.getParent?.()?.removeView?.(headerNative);
          parentNative.addView(headerNative);
        }
        this._stickyHeaderOverlayParent = parentNative;
        const density = this._getAndroidDensity();
        const explicitH = parseAndroidLengthParam(this.stickyHeaderHeight, density);
        if (typeof parentNative.applyChildLayoutParams === 'function') {
          parentNative.applyChildLayoutParams(
            headerNative,
            -1, // MATCH_PARENT width
            explicitH.px,
            -1,
            -1,
            0,
            0,
            0,
            0,
            0,
            1, // ALIGN_START (top)
            0,
            0,
          );
        }
      }
      this._addListViewPadding();
    } else {
      this._updateStickyHeader(0);
    }
  }

  _addListViewPadding(): void {
    const header = this._stickyHeaderView;
    const headerNative = header?.nativeViewProtected as any;
    const listNative = this.nativeViewProtected as any;
    if (!headerNative || !listNative) {
      return;
    }
    const g = globalThis as Record<string, any>;
    const owner = this;
    let lastHeaderHeight = -1;
    const applyPadding = (): boolean => {
      try {
        if (
          owner._stickyHeaderView !== header ||
          header!.nativeViewProtected !== headerNative ||
          owner.nativeViewProtected !== listNative
        ) {
          return false;
        }
        const h = Number(headerNative.getMeasuredHeight?.()) || 0;
        if (h <= 0 || h === lastHeaderHeight) {
          return true;
        }
        lastHeaderHeight = h;
        const helpers = getAndroidCompatHelpers();
        if (helpers && typeof helpers.setTopPadding === 'function') {
          helpers.setTopPadding(listNative, h + 4);
        } else if (typeof listNative.setPadding === 'function') {
          listNative.setPadding(
            Number(listNative.getPaddingLeft?.()) || 0,
            h + 4,
            Number(listNative.getPaddingRight?.()) || 0,
            Number(listNative.getPaddingBottom?.()) || 0,
          );
        }
        return true;
      } catch {
        return false;
      }
    };
    applyPadding();

    this._removeStickyHeaderGlobalListener();
    const OnGlobalLayoutListener = g.android?.view?.ViewTreeObserver?.OnGlobalLayoutListener;
    if (OnGlobalLayoutListener) {
      const listener = new OnGlobalLayoutListener({
        onGlobalLayout() {
          if (!applyPadding()) {
            try {
              const vto = headerNative.getViewTreeObserver?.();
              if (vto && vto.isAlive?.()) {
                vto.removeOnGlobalLayoutListener?.(listener);
              }
            } catch {
              // ignore disposed view
            }
            if (owner._stickyHeaderGlobalLayoutListener === listener) {
              owner._stickyHeaderGlobalLayoutListener = undefined;
              owner._stickyHeaderObserverView = undefined;
            }
          }
        },
      });
      this._stickyHeaderGlobalLayoutListener = listener;
      this._stickyHeaderObserverView = headerNative;
      headerNative.getViewTreeObserver?.()?.addOnGlobalLayoutListener?.(listener);
    }
  }

  _updateStickyHeader(sectionIndex: number): void {
    if (!this._stickyHeaderView) {
      return;
    }
    const sectionItem = this._getDataItem(sectionIndex);
    if (this._stickyHeaderView.bindingContext === sectionItem) {
      this._stickyHeaderView.bindingContext = null;
    }
    this._stickyHeaderView.bindingContext = sectionItem;
  }

  private _hasTemplateOrLoadingHandler(): boolean {
    return (
      this.hasListeners(ListView.itemLoadingEvent) ||
      this.itemTemplate !== undefined ||
      (Array.isArray(this.itemTemplates) && this.itemTemplates.length > 0) ||
      this.stickyHeaderTemplate !== undefined
    );
  }

  private _getItemsCount(): number {
    const source = this.items;
    return source && typeof source.length === 'number' ? source.length : 0;
  }

  private _scheduleDeferredRefresh(): void {
    this._dataDirty = true;
    if (!this._microtaskScheduled) {
      this._microtaskScheduled = true;
      queueMicrotask(() => {
        this._microtaskScheduled = false;
        if (this._dataDirty && this._getItemsCount() > 0) {
          this.refresh();
        }
      });
    }
  }

  /** @internal */
  _onTemplatePropertyChanged(): void {
    if (this._getItemsCount() > 0) {
      this.refresh();
    }
  }

  _updateItemTemplates(templates: string | KeyedTemplate[] | undefined): void {
    this._itemTemplatesInternal = [this._defaultTemplate];
    const parsed =
      typeof templates === 'string' && listViewParseMultipleTemplates
        ? listViewParseMultipleTemplates(templates, this)
        : Array.isArray(templates)
          ? templates
          : [];
    for (const tpl of parsed) {
      if (tpl && typeof tpl.key === 'string' && typeof tpl.createView === 'function') {
        this._itemTemplatesInternal.push(tpl);
      }
    }
    if (this._isAndroidNativeListView() && this._androidAdapter) {
      const newCount = Math.max(1, this._itemTemplatesInternal.length);
      if (newCount !== this._androidViewTypeCount) {
        this._androidViewTypeCount = newCount;
        this._realizedItems.clear();
        this._realizedTemplates.clear();
        this._realizedTemplateKeysByNative.clear();
        (this.nativeViewProtected as any).setAdapter(this._androidAdapter);
      }
    }
    this._onTemplatePropertyChanged();
  }

  private _resolveTemplateForItem(item: any, index: number, items: any): KeyedTemplate {
    let key = 'default';
    if (typeof this._itemTemplateSelector === 'function') {
      key = this._itemTemplateSelector(item, index, items);
    }
    for (const tpl of this._itemTemplatesInternal) {
      if (tpl.key === key) {
        return tpl;
      }
    }
    return this._defaultTemplate;
  }

  _getItemTemplate(index: number): KeyedTemplate {
    return this._resolveTemplateForItem(this._getDataItem(index), index, this.items);
  }

  _getItemTemplateInSection(section: number, index: number): KeyedTemplate {
    const sectionObj = this._getDataItem(section) as { items?: any } | undefined;
    const sectionItems = sectionObj?.items;
    const item = sectionItems
      ? typeof sectionItems.getItem === 'function'
        ? sectionItems.getItem(index)
        : sectionItems[index]
      : undefined;
    return this._resolveTemplateForItem(item, index, sectionItems);
  }

  _getDataItem(index: number): any {
    const source = this.items;
    if (!source) return undefined;
    if (typeof (source as ItemsSource).getItem === 'function') {
      return (source as ItemsSource).getItem(index);
    }
    return (source as any[])[index];
  }

  _onItemsPropertyChanged(
    oldValue: any[] | ItemsSource | null | undefined,
    newValue: any[] | ItemsSource | null | undefined,
  ): void {
    if (oldValue instanceof Observable) {
      removeWeakEventListener(
        oldValue,
        ObservableArray.changeEvent,
        this._onItemsCollectionChanged,
        this,
      );
    }
    if (newValue instanceof Observable) {
      addWeakEventListener(
        newValue,
        ObservableArray.changeEvent,
        this._onItemsCollectionChanged,
        this,
      );
    }
    this._scrollIndex = 0;
    this._reachedEnd = false;
    this._loadMoreEmittedForDataset = false;

    const count = this._getItemsCount();
    if (count === 0) {
      this.refresh();
      return;
    }

    if (this._isAndroidNativeListView() || this._hasTemplateOrLoadingHandler()) {
      this.refresh();
    } else {
      this._scheduleDeferredRefresh();
    }
  }

  private _onItemsCollectionChanged(): void {
    this._loadMoreEmittedForDataset = false;
    const count = this._getItemsCount();
    if (count === 0 || this._hasTemplateOrLoadingHandler()) {
      this.refresh();
    } else {
      this._scheduleDeferredRefresh();
    }
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);

    const names = typeof eventName === 'string' ? eventName.split(',').map((s) => s.trim()) : [];
    if (names.includes(ListView.itemLoadingEvent) && this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    if (
      names.includes(ListView.loadMoreItemsEvent) &&
      this._reachedEnd &&
      !this._loadMoreEmittedForDataset &&
      this._getItemsCount() > 0
    ) {
      this._loadMoreEmittedForDataset = true;
      this._emitLoadMoreItems();
    }
  }

  private _recycleView(key: string, view: View): void {
    if (view.parent === this) {
      this.removeChild(view);
    }
    let pool = this._recycledPools.get(key);
    if (!pool) {
      pool = [];
      this._recycledPools.set(key, pool);
    }
    if (!pool.includes(view)) {
      pool.push(view);
    }
  }

  private _dequeueRecycledView(key: string): View | undefined {
    const pool = this._recycledPools.get(key);
    if (pool && pool.length > 0) {
      return pool.pop();
    }
    return undefined;
  }

  private _estimateItemHeight(sampleView?: View): number {
    const explicitRow = resolveDimensionPx(this.rowHeight, Number.NaN);
    if (explicitRow !== null && explicitRow > 0) {
      return explicitRow;
    }
    if (sampleView) {
      const measured = sampleView.getMeasuredHeight();
      if (measured > 0) return measured;
      const explicitH = resolveDimensionPx(sampleView.height, Number.NaN);
      if (explicitH !== null && explicitH > 0) return explicitH;
      const minH = resolveDimensionPx(sampleView.minHeight, Number.NaN);
      if (minH !== null && minH > 0) return minH;
    }
    return 44;
  }

  private _getViewportHeight(): number {
    const measured = this.getMeasuredHeight();
    if (measured > 0) return measured;
    const explicit = resolveDimensionPx(this.height, Number.NaN);
    if (explicit !== null && explicit > 0) return explicit;
    return 800;
  }

  private _layoutItemView(view: View, index: number): void {
    const availW = this.getMeasuredWidth() || resolveDimensionPx(this.width, Number.NaN) || 400;
    const explicitRowH = resolveDimensionPx(this.rowHeight, Number.NaN);
    const measured = view._measure(availW, explicitRowH ?? Number.NaN);
    const itemH = explicitRowH ?? (measured.height || this._estimateItemHeight(view));
    const itemW = Math.max(measured.width, availW);
    view._arrange(0, index * itemH, itemW, itemH);
  }

  override requestLayout(): void {
    if (this._isAndroidNativeListView()) {
      super.requestLayout();
      return;
    }
    if (this._isLayingOutDirtyChild) {
      return;
    }
    super.requestLayout();
    if (this._realizedViews.length > 0) {
      this._isLayingOutDirtyChild = true;
      try {
        for (let i = 0; i < this._realizedViews.length; i++) {
          const itemView = this._realizedViews[i];
          if (itemView && !itemView.isLayoutValid) {
            this._layoutItemView(itemView, i);
          }
        }
      } finally {
        this._isLayingOutDirtyChild = false;
      }
    }
  }

  /** Remove a realized child view safely without throwing during teardown. */
  override _removeView(view: ViewBase): void {
    if (!view) return;
    if (view.parent === this) {
      this.removeChild(view);
    }
    if (view instanceof View) {
      const idx = this._realizedViews.indexOf(view);
      if (idx !== -1) {
        this._realizedViews.splice(idx, 1);
        this._realizedTemplateKeys.splice(idx, 1);
      }
    }
  }

  /**
   * Re-materialize items for the current `items` source and emit `itemLoadingEvent`
   * for each row. Works identically in headless Node/Vitest and on Android.
   */
  refresh(): void {
    this._dataDirty = false;
    const count = this._getItemsCount();

    if (this._isAndroidNativeListView()) {
      if (count === 0) {
        for (const view of Array.from(this._realizedItems.values())) {
          if (view.parent === this) {
            this.removeChild(view);
          }
        }
        this._realizedViews = [];
        this._realizedTemplateKeys = [];
        this._realizedItems.clear();
        this._realizedTemplates.clear();
        this._realizedTemplateKeysByNative.clear();
        this._reachedEnd = false;
        this._loadMoreEmittedForDataset = false;
      } else {
        const newTypeCount = Math.max(1, this._itemTemplatesInternal.length);
        if (this._androidAdapter && newTypeCount !== this._androidViewTypeCount) {
          this._androidViewTypeCount = newTypeCount;
          this._realizedItems.clear();
          this._realizedTemplates.clear();
          this._realizedTemplateKeysByNative.clear();
          (this.nativeViewProtected as any).setAdapter(this._androidAdapter);
        }
        if (this.sectioned && this.stickyHeader) {
          this._ensureAndroidStickyHeader();
        }
      }
      this._notifyAndroidAdapter();
      return;
    }

    if (count === 0) {
      for (let i = 0; i < this._realizedViews.length; i++) {
        const view = this._realizedViews[i]!;
        const key = this._realizedTemplateKeys[i] ?? 'default';
        this._recycleView(key, view);
      }
      this._realizedViews = [];
      this._realizedTemplateKeys = [];
      this._realizedItems.clear();
      this._realizedTemplates.clear();
      this._reachedEnd = false;
      this._notifyAndroidAdapter();
      return;
    }

    const prevViews = this._realizedViews;
    const prevKeys = this._realizedTemplateKeys;
    const nextRealized: View[] = [];
    const nextKeys: string[] = [];

    this._realizedItems.clear();
    this._realizedTemplates.clear();

    for (let i = 0; i < count; i++) {
      const dataItem = this._getDataItem(i);
      const template = this._getItemTemplate(i);
      const templateKey = template.key;

      let view: View | undefined;
      let isReused = false;
      if (i < prevViews.length && prevKeys[i] === templateKey) {
        view = prevViews[i];
        isReused = true;
      } else {
        if (i < prevViews.length && prevViews[i]) {
          this._recycleView(prevKeys[i] ?? 'default', prevViews[i]!);
        }
        const pooled = this._dequeueRecycledView(templateKey);
        if (pooled) {
          view = pooled;
          isReused = true;
        } else {
          view = template.createView();
        }
      }

      if (view) {
        if (isReused && view.bindingContext === dataItem) {
          view.bindingContext = null;
        }
        view.bindingContext = dataItem;
      }

      const args: ItemEventData = {
        eventName: ListView.itemLoadingEvent,
        object: this,
        index: i,
        view,
        android: view?.nativeViewProtected,
        ios: undefined,
      };
      this.notify(args);

      let finalView = args.view;
      if (!finalView) {
        const fallback = new Label();
        fallback.text = dataItem === null || dataItem === undefined ? '' : String(dataItem);
        finalView = fallback;
      }

      if (finalView !== view) {
        if (view && view.parent === this) {
          this._recycleView(templateKey, view);
        }
        finalView.bindingContext = dataItem;
      }

      if (finalView.parent !== this) {
        this.addChild(finalView);
      }

      this._layoutItemView(finalView, i);

      nextRealized.push(finalView);
      nextKeys.push(templateKey);

      const mapKey = finalView.nativeViewProtected ?? finalView;
      this._realizedItems.set(mapKey, finalView);
      let tplMap = this._realizedTemplates.get(templateKey);
      if (!tplMap) {
        tplMap = new Map<unknown, View>();
        this._realizedTemplates.set(templateKey, tplMap);
      }
      tplMap.set(mapKey, finalView);
    }

    // Recycle any surplus views from previous longer item lists
    for (let i = count; i < prevViews.length; i++) {
      const stale = prevViews[i];
      if (stale) {
        this._recycleView(prevKeys[i] ?? 'default', stale);
      }
    }

    this._realizedViews = nextRealized;
    this._realizedTemplateKeys = nextKeys;
    this._notifyAndroidAdapter();

    // Determine whether all items fit within the viewport (triggers loadMoreItems)
    const itemHeight = this._estimateItemHeight(nextRealized[0]);
    const viewportH = this._getViewportHeight();
    const visibleCapacity = Math.max(1, Math.ceil(viewportH / itemHeight));
    this._reachedEnd = count > 0 && count <= visibleCapacity;
    if (
      this._reachedEnd &&
      !this._loadMoreEmittedForDataset &&
      this.hasListeners(ListView.loadMoreItemsEvent)
    ) {
      this._loadMoreEmittedForDataset = true;
      this._emitLoadMoreItems();
    }
  }

  private _notifyAndroidAdapter(): void {
    const native = this.nativeViewProtected as
      | { getAdapter?: () => { notifyDataSetChanged?: () => void } | null }
      | undefined;
    native?.getAdapter?.()?.notifyDataSetChanged?.();
  }

  getItemView(index: number): View | undefined {
    if (this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    return this._realizedViews[index];
  }

  get realizedItemCount(): number {
    if (this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    return this._realizedViews.length;
  }

  isItemAtIndexVisible(index: number): boolean {
    const count = this._getItemsCount();
    if (count === 0 || index < 0 || index >= count) {
      return false;
    }
    if (this._isAndroidNativeListView()) {
      const native = this.nativeViewProtected as {
        getFirstVisiblePosition?: () => number;
        getLastVisiblePosition?: () => number;
      };
      const first = Number(native.getFirstVisiblePosition?.() ?? -1);
      const last = Number(native.getLastVisiblePosition?.() ?? -1);
      if (last >= first && last >= 0) {
        return index >= first && index <= last;
      }
    }
    if (this._dataDirty) {
      this.refresh();
    }
    const itemHeight = this._estimateItemHeight(this._realizedViews[0]);
    const viewportH = this._getViewportHeight();
    const visibleCount = Math.max(1, Math.ceil(viewportH / itemHeight));
    const start = Math.max(0, Math.min(this._scrollIndex, count - 1));
    const end = Math.min(count - 1, start + visibleCount - 1);
    return index >= start && index <= end;
  }

  scrollToIndex(index: number): void {
    const count = this._getItemsCount();
    if (count === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(index, count - 1));
    this._scrollIndex = clamped;
    const native = this.nativeViewProtected as { setSelection?: (i: number) => void } | undefined;
    native?.setSelection?.(clamped);

    if (clamped >= count - 1) {
      this._reachedEnd = true;
      if (!this._loadMoreEmittedForDataset && this.hasListeners(ListView.loadMoreItemsEvent)) {
        this._loadMoreEmittedForDataset = true;
        this._emitLoadMoreItems();
      }
    }
  }

  scrollToIndexAnimated(index: number): void {
    const count = this._getItemsCount();
    if (count === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(index, count - 1));
    this._scrollIndex = clamped;
    const native = this.nativeViewProtected as
      | { smoothScrollToPosition?: (i: number) => void }
      | undefined;
    native?.smoothScrollToPosition?.(clamped);

    if (clamped >= count - 1) {
      this._reachedEnd = true;
      if (!this._loadMoreEmittedForDataset && this.hasListeners(ListView.loadMoreItemsEvent)) {
        this._loadMoreEmittedForDataset = true;
        this._emitLoadMoreItems();
      }
    }
  }

  get currentScrollIndex(): number {
    return this._scrollIndex;
  }

  _emitItemTap(index: number): void {
    if (this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    const view = this._realizedViews[index];
    this.notify<ItemEventData>({
      eventName: ListView.itemTapEvent,
      object: this,
      index,
      view,
      android: view?.nativeViewProtected,
      ios: undefined,
    });
  }

  _emitLoadMoreItems(): void {
    this.notify({
      eventName: ListView.loadMoreItemsEvent,
      object: this,
    });
  }
}

listViewItemsProperty.register(ListView);
itemTemplateProperty.register(ListView);
itemTemplatesProperty.register(ListView);
rowHeightProperty.register(ListView);
separatorColorProperty.register(ListView);
sectionedProperty.register(ListView);
stickyHeaderProperty.register(ListView);
stickyHeaderTemplateProperty.register(ListView);
stickyHeaderHeightProperty.register(ListView);

/* ============================================================================
 * HtmlView & WebView
 * ============================================================================ */

export const htmlProperty = new Property<HtmlView, string>({
  name: 'html',
  defaultValue: '',
  affectsLayout: true,
});

export class HtmlView extends View {
  declare html: string;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.TextView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  [htmlProperty.setNative](value: string): void {
    const native = this.nativeViewProtected as { setText?: (t: unknown) => void } | undefined;
    if (!native || typeof native.setText !== 'function') {
      return;
    }
    const htmlHelper = getAndroidGlobals()?.text?.Html;
    if (htmlHelper && typeof htmlHelper.fromHtml === 'function') {
      native.setText(htmlHelper.fromHtml(value ?? ''));
    } else {
      native.setText(value ?? '');
    }
  }
}

htmlProperty.register(HtmlView);

export interface LoadEventData extends EventData {
  url: string;
  navigationType?: string | undefined;
  error?: string | undefined;
}

export const webViewSrcProperty = new Property<WebView, string>({
  name: 'src',
  defaultValue: '',
});

export const disableZoomProperty = new Property<WebView, boolean>({
  name: 'disableZoom',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export class WebView extends View {
  static readonly loadStartedEvent = 'loadStarted';
  static readonly loadFinishedEvent = 'loadFinished';

  declare src: string;
  declare disableZoom: boolean;

  private _history: string[] = [];
  private _historyIndex = -1;
  private _lastLoadedHtml: string | undefined = undefined;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.webkit?.WebView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  get canGoBack(): boolean {
    const native = this.nativeViewProtected as { canGoBack?: () => boolean } | undefined;
    if (native && typeof native.canGoBack === 'function') {
      return Boolean(native.canGoBack());
    }
    return this._historyIndex > 0;
  }

  get canGoForward(): boolean {
    const native = this.nativeViewProtected as { canGoForward?: () => boolean } | undefined;
    if (native && typeof native.canGoForward === 'function') {
      return Boolean(native.canGoForward());
    }
    return this._historyIndex >= 0 && this._historyIndex < this._history.length - 1;
  }

  get lastLoadedHtml(): string | undefined {
    return this._lastLoadedHtml;
  }

  goBack(): void {
    const native = this.nativeViewProtected as { goBack?: () => void } | undefined;
    if (native && typeof native.goBack === 'function') {
      native.goBack();
      return;
    }
    if (this._historyIndex > 0) {
      this._historyIndex--;
      const url = this._history[this._historyIndex]!;
      this._onLoadStarted(url, 'backForward');
      this._onLoadFinished(url);
    }
  }

  goForward(): void {
    const native = this.nativeViewProtected as { goForward?: () => void } | undefined;
    if (native && typeof native.goForward === 'function') {
      native.goForward();
      return;
    }
    if (this._historyIndex < this._history.length - 1) {
      this._historyIndex++;
      const url = this._history[this._historyIndex]!;
      this._onLoadStarted(url, 'backForward');
      this._onLoadFinished(url);
    }
  }

  reload(): void {
    const native = this.nativeViewProtected as { reload?: () => void } | undefined;
    if (native && typeof native.reload === 'function') {
      native.reload();
      return;
    }
    if (this._historyIndex >= 0) {
      const url = this._history[this._historyIndex]!;
      this._onLoadStarted(url, 'reload');
      this._onLoadFinished(url);
    }
  }

  stopLoading(): void {
    const native = this.nativeViewProtected as { stopLoading?: () => void } | undefined;
    native?.stopLoading?.();
  }

  _onLoadStarted(url: string, navigationType?: string): void {
    this.notify<LoadEventData>({
      eventName: WebView.loadStartedEvent,
      object: this,
      url,
      navigationType,
      error: undefined,
    });
  }

  _onLoadFinished(url: string, error?: string): void {
    this.notify<LoadEventData>({
      eventName: WebView.loadFinishedEvent,
      object: this,
      url,
      navigationType: undefined,
      error,
    });
  }

  _loadUrl(url: string): void {
    this._lastLoadedHtml = undefined;
    this._history = this._history.slice(0, this._historyIndex + 1);
    this._history.push(url);
    this._historyIndex = this._history.length - 1;

    const native = this.nativeViewProtected as { loadUrl?: (u: string) => void } | undefined;
    if (native && typeof native.loadUrl === 'function') {
      native.loadUrl(url);
    }
    this._onLoadStarted(url);
    this._onLoadFinished(url);
  }

  _loadData(html: string): void {
    this._lastLoadedHtml = html;
    const native = this.nativeViewProtected as
      | {
          loadDataWithBaseURL?: (
            baseUrl: string | null,
            data: string,
            mimeType: string,
            encoding: string,
            historyUrl: string | null,
          ) => void;
          loadData?: (data: string, mimeType: string, encoding: string) => void;
        }
      | undefined;
    if (native && typeof native.loadDataWithBaseURL === 'function') {
      native.loadDataWithBaseURL(null, html, 'text/html', 'utf-8', null);
    } else if (native && typeof native.loadData === 'function') {
      native.loadData(html, 'text/html', 'utf-8');
    }
    this._onLoadStarted(html);
    this._onLoadFinished(html);
  }

  [webViewSrcProperty.setNative](src: string): void {
    this.stopLoading();
    if (!src) return;
    const lower = src.toLowerCase();
    if (
      lower.startsWith('http://') ||
      lower.startsWith('https://') ||
      lower.startsWith('file://')
    ) {
      this._loadUrl(src);
    } else {
      this._loadData(src);
    }
  }

  [disableZoomProperty.setNative](value: boolean): void {
    const native = this.nativeViewProtected as
      | { getSettings?: () => { setBuiltInZoomControls?: (v: boolean) => void } | null }
      | undefined;
    native?.getSettings?.()?.setBuiltInZoomControls?.(!value);
  }
}

webViewSrcProperty.register(WebView);
disableZoomProperty.register(WebView);

/* ============================================================================
 * SearchBar
 * ============================================================================ */

export const searchBarTextProperty = new Property<SearchBar, string>({
  name: 'text',
  defaultValue: '',
});

export const searchBarHintProperty = new Property<SearchBar, string>({
  name: 'hint',
  defaultValue: '',
});

export const textFieldBackgroundColorProperty = new Property<
  SearchBar,
  string | number | undefined
>({
  name: 'textFieldBackgroundColor',
  defaultValue: undefined,
});

export const textFieldHintColorProperty = new Property<SearchBar, string | number | undefined>({
  name: 'textFieldHintColor',
  defaultValue: undefined,
});

export const clearButtonColorProperty = new Property<SearchBar, string | number | undefined>({
  name: 'clearButtonColor',
  defaultValue: undefined,
});

export class SearchBar extends View {
  static readonly submitEvent = 'submit';
  static readonly clearEvent = 'clear';

  declare text: string;
  declare hint: string;
  declare textFieldBackgroundColor: string | number | undefined;
  declare textFieldHintColor: string | number | undefined;
  declare clearButtonColor: string | number | undefined;

  private _searchTextView: any = undefined;
  private _searchTextViewNative: unknown = undefined;

  private _getAndroidSearchTextView(): any {
    const native = this.nativeViewProtected as any;
    if (!native || typeof native.findViewById !== 'function') {
      return undefined;
    }
    if (this._searchTextViewNative === native && this._searchTextView !== undefined) {
      return this._searchTextView;
    }
    try {
      const ctx = native.getContext?.();
      const pkg = ctx?.getPackageName?.();
      const res = ctx?.getResources?.();
      let found: any = undefined;
      if (res && pkg) {
        const id = Number(res.getIdentifier('search_src_text', 'id', pkg));
        if (id) {
          found = native.findViewById(id) ?? undefined;
        }
      }
      if (!found) {
        const sysId = Number(res?.getIdentifier?.('search_src_text', 'id', 'android') ?? 0);
        if (sysId) {
          found = native.findViewById(sysId) ?? undefined;
        }
      }
      if (found) {
        this._searchTextView = found;
        this._searchTextViewNative = native;
      }
      return found;
    } catch {
      // ignore
    }
    return undefined;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const appcompat = getAndroidXWidget();
      const widget = getAndroidGlobals()?.widget;
      const Ctor = appcompat?.SearchView ?? widget?.SearchView ?? widget?.EditText;
      if (typeof Ctor === 'function') {
        const sv = new Ctor(this._context);
        sv.setIconified?.(false);
        return sv;
      }
    }
    return super.createNativeView();
  }

  override disposeNativeView(): void {
    this._searchTextView = undefined;
    this._searchTextViewNative = undefined;
    super.disposeNativeView();
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === 'textChange') {
      const nextText = value ?? '';
      if (this.text !== nextText) {
        searchBarTextProperty.nativeValueChange(this, nextText);
      }
      return;
    }
    if (eventName === SearchBar.submitEvent) {
      this._emitSubmit();
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  dismissSoftInput(): void {
    const native = this.nativeViewProtected as { clearFocus?: () => void } | undefined;
    native?.clearFocus?.();
  }

  _emitSubmit(): void {
    this.notify({
      eventName: SearchBar.submitEvent,
      object: this,
    });
  }

  _emitClear(): void {
    this.text = '';
    this.notify({
      eventName: SearchBar.clearEvent,
      object: this,
    });
  }

  [searchBarTextProperty.setNative](value: string): void {
    const str = value === null || value === undefined ? '' : String(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.SEARCH_BAR,
        StandardWidgetProp.TEXT,
        str,
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setQuery?: (q: string, submit: boolean) => void; setText?: (t: string) => void }
      | undefined;
    if (typeof native?.setQuery === 'function') {
      native.setQuery(str, false);
    } else {
      native?.setText?.(str);
    }
  }

  [searchBarHintProperty.setNative](value: string): void {
    const str = value === null || value === undefined ? '' : String(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.SEARCH_BAR,
        StandardWidgetProp.HINT,
        str,
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setQueryHint?: (h: string) => void; setHint?: (h: string) => void }
      | undefined;
    if (typeof native?.setQueryHint === 'function') {
      native.setQueryHint(str);
    } else {
      native?.setHint?.(str);
    }
  }

  [fontSizeProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (Number.isFinite(value)) {
        this._sabSession.setWidgetF32(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.FONT_SIZE,
          value,
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setTextSize === 'function' && Number.isFinite(value)) {
      const g = globalThis as Record<string, any>;
      if (g.android?.util?.TypedValue?.COMPLEX_UNIT_DIP !== undefined) {
        tv.setTextSize(g.android.util.TypedValue.COMPLEX_UNIT_DIP, value);
      } else {
        tv.setTextSize(value);
      }
    }
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.TEXT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setTextColor === 'function' && value !== undefined) {
      tv.setTextColor(colorToAndroidArgb(value));
    }
  }

  [textFieldHintColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.HINT_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setHintTextColor === 'function' && value !== undefined) {
      tv.setHintTextColor(colorToAndroidArgb(value));
    }
  }

  [textFieldBackgroundColorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.SEARCH_BAR,
          StandardWidgetProp.TEXT_FIELD_BG_COLOR,
          colorToAndroidArgb(value),
        );
      }
      return;
    }
    const tv = this._getAndroidSearchTextView();
    if (tv && typeof tv.setBackgroundColor === 'function' && value !== undefined) {
      tv.setBackgroundColor(colorToAndroidArgb(value));
    }
  }
}

searchBarTextProperty.register(SearchBar);
searchBarHintProperty.register(SearchBar);
textFieldBackgroundColorProperty.register(SearchBar);
textFieldHintColorProperty.register(SearchBar);
clearButtonColorProperty.register(SearchBar);
(SearchBar.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SEARCH_BAR;
markSabBuiltin(SearchBar.prototype.createNativeView);

/* ============================================================================
 * SegmentedBar & SegmentedBarItem
 * ============================================================================ */

export class SegmentedBarItem extends ViewBase {
  private _title = '';

  get title(): string {
    return this._title;
  }

  set title(value: string) {
    const strValue = value !== null && value !== undefined ? String(value) : '';
    if (this._title !== strValue) {
      const old = this._title;
      this._title = strValue;
      this._update();
      this.notifyPropertyChange('title', strValue, old);
    }
  }

  _update(): void {
    const parent = this.parent as SegmentedBar | null;
    parent?._onItemUpdated?.(this);
  }
}

export const segmentedBarSelectedIndexProperty = new CoercibleProperty<SegmentedBar, number>({
  name: 'selectedIndex',
  defaultValue: -1,
  valueChanged: (target, oldValue, newValue) => {
    target.notify<SelectedIndexChangedEventData>({
      eventName: SegmentedBar.selectedIndexChangedEvent,
      object: target,
      oldIndex: oldValue,
      newIndex: newValue,
    });
  },
  coerceValue: (target, value) => {
    const items = target.items;
    if (items && items.length > 0) {
      const max = items.length - 1;
      if (value < 0) return 0;
      if (value > max) return max;
      return value;
    }
    return -1;
  },
  valueConverter: (v) => Number.parseInt(v, 10),
});

export const segmentedBarItemsProperty = new Property<
  SegmentedBar,
  SegmentedBarItem[] | undefined
>({
  name: 'items',
  defaultValue: undefined,
  valueChanged(target, oldValue, newValue) {
    target.onItemsChanged(oldValue, newValue);
    segmentedBarSelectedIndexProperty.coerce(target);
  },
});

export const selectedBackgroundColorProperty = new CssProperty<
  SegmentedBar,
  CompatColorValue | undefined
>({
  name: 'selectedBackgroundColor',
  cssName: 'selected-background-color',
  defaultValue: undefined,
});

export const selectedTextColorProperty = new CssProperty<
  SegmentedBar,
  CompatColorValue | undefined
>({
  name: 'selectedTextColor',
  cssName: 'selected-text-color',
  defaultValue: undefined,
});

export class SegmentedBar extends View {
  static readonly selectedIndexChangedEvent = 'selectedIndexChanged';

  declare selectedIndex: number;
  declare items: SegmentedBarItem[] | undefined;
  declare selectedBackgroundColor: CompatColorValue | undefined;
  declare selectedTextColor: CompatColorValue | undefined;

  private _androidTabChangeListener: unknown = undefined;
  private _androidTabContentFactory: unknown = undefined;
  private _suppressTabChange = false;

  protected override _attachChildNativeView(_child: ViewBase, _atIndex?: number): void {
    // SegmentedBar manages tab indicator TextViews via TabHost.addTab(), never direct addView().
  }

  protected override _detachChildNativeView(_child: ViewBase): void {
    // SegmentedBar clears tabs via TabHost.clearAllTabs(), never direct removeView().
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const g = globalThis as Record<string, any>;
      const widget = g.android?.widget;
      const R = g.android?.R;
      if (typeof widget?.TabHost === 'function' && typeof widget?.TabWidget === 'function') {
        const tabHost = new widget.TabHost(this._context, null);
        const linearLayout = new widget.LinearLayout(this._context);
        linearLayout.setOrientation(widget.LinearLayout.VERTICAL);

        const tabWidget = new widget.TabWidget(this._context);
        tabWidget.setId(R.id.tabs);
        linearLayout.addView(tabWidget);

        const frameLayout = new widget.FrameLayout(this._context);
        frameLayout.setId(R.id.tabcontent);
        frameLayout.setVisibility(8); // View.GONE
        linearLayout.addView(frameLayout);

        tabHost.addView(linearLayout);
        tabHost.setup();
        return tabHost;
      }
      const Ctor = widget?.TabHost ?? widget?.RadioGroup ?? widget?.LinearLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as any;
    const g = globalThis as Record<string, any>;
    if (this.kernelHost === null && native && typeof native.setOnTabChangedListener === 'function') {
      const TabHost = g.android?.widget?.TabHost;
      if (typeof TabHost?.OnTabChangeListener === 'function') {
        const owner = this;
        this._androidTabChangeListener = new TabHost.OnTabChangeListener({
          onTabChanged(tabId: string) {
            if (owner._suppressTabChange) return;
            const idx = Number.parseInt(String(tabId), 10);
            if (Number.isFinite(idx) && idx >= 0) {
              segmentedBarSelectedIndexProperty.nativeValueChange(owner, idx);
              owner._syncAndroidTabColors();
            }
          },
        });
        native.setOnTabChangedListener(this._androidTabChangeListener);
      }
      if (typeof TabHost?.TabContentFactory === 'function') {
        const ctx = this._context;
        this._androidTabContentFactory = new TabHost.TabContentFactory({
          createTabContent() {
            const v = new g.android.view.View(ctx);
            v.setVisibility(8);
            return v;
          },
        });
      }
    }
  }

  override disposeNativeView(): void {
    const native = this.nativeViewProtected as any;
    if (native && typeof native.setOnTabChangedListener === 'function') {
      native.setOnTabChangedListener(null);
    }
    this._androidTabChangeListener = undefined;
    this._androidTabContentFactory = undefined;
    super.disposeNativeView();
  }

  private _syncAndroidTabs(items: SegmentedBarItem[] | undefined): void {
    const native = this.nativeViewProtected as any;
    if (this.kernelHost !== null || !native || typeof native.clearAllTabs !== 'function') {
      return;
    }
    const helpers = getAndroidCompatHelpers();
    if (helpers && typeof helpers.applySegmentedBarItems === 'function') {
      const titles = items ? items.map((it) => it.title ?? '') : [];
      const targetIdx =
        items && items.length > 0
          ? this.selectedIndex >= 0 && this.selectedIndex < items.length
            ? this.selectedIndex
            : 0
          : -1;
      const hasSelBg = this.selectedBackgroundColor !== undefined;
      const selBg = hasSelBg ? colorToAndroidArgb(this.selectedBackgroundColor) : 0;
      const hasTextColor = this.color !== undefined;
      const textColor = hasTextColor ? colorToAndroidArgb(this.color) : 0;
      this._suppressTabChange = true;
      try {
        const indicatorViews = helpers.applySegmentedBarItems(
          native,
          titles,
          targetIdx,
          selBg,
          hasSelBg,
          textColor,
          hasTextColor,
        );
        if (items && indicatorViews) {
          const count = Math.min(items.length, Number(indicatorViews.length) || 0);
          for (let i = 0; i < count; i++) {
            const tv = indicatorViews[i];
            if (tv != null) {
              items[i]!.nativeViewProtected = tv;
            }
          }
          if (
            this.selectedTextColor !== undefined &&
            targetIdx >= 0 &&
            targetIdx < count &&
            typeof indicatorViews[targetIdx]?.setTextColor === 'function'
          ) {
            indicatorViews[targetIdx].setTextColor(colorToAndroidArgb(this.selectedTextColor));
          }
        }
      } finally {
        this._suppressTabChange = false;
      }
      return;
    }
    const g = globalThis as Record<string, any>;
    this._suppressTabChange = true;
    try {
      native.clearAllTabs();
      const tabWidget = typeof native.getTabWidget === 'function' ? native.getTabWidget() : null;
      if (tabWidget && typeof tabWidget.removeAllViews === 'function') {
        tabWidget.removeAllViews();
      }
      const tabContent = typeof native.getTabContentView === 'function' ? native.getTabContentView() : null;
      if (tabContent && typeof tabContent.removeAllViews === 'function') {
        tabContent.removeAllViews();
      }
      if (items && items.length > 0 && this._context) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!;
          const tv = new g.android.widget.TextView(this._context);
          tv.setText(item.title ?? '');
          tv.setGravity(g.android?.view?.Gravity?.CENTER ?? 17);
          item.nativeViewProtected = tv;

          const spec = native.newTabSpec(String(i));
          spec.setIndicator(tv);
          if (this._androidTabContentFactory) {
            spec.setContent(this._androidTabContentFactory);
          }
          native.addTab(spec);
        }
        const targetIdx =
          this.selectedIndex >= 0 && this.selectedIndex < items.length ? this.selectedIndex : 0;
        native.setCurrentTab(targetIdx);
        this._syncAndroidTabColors();
      }
    } finally {
      this._suppressTabChange = false;
    }
  }

  private _syncAndroidTabColors(): void {
    const native = this.nativeViewProtected as any;
    const items = this.items;
    if (this.kernelHost !== null || !native || !items || typeof native.getTabWidget !== 'function') {
      return;
    }
    const g = globalThis as Record<string, any>;
    const tabWidget = native.getTabWidget();
    const baseColor = this.color;
    const selTextColor = this.selectedTextColor;
    const selBgColor = this.selectedBackgroundColor;

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const tv = item.nativeViewProtected as any;
      const isSelected = i === this.selectedIndex;
      if (tv && typeof tv.setTextColor === 'function') {
        if (isSelected && selTextColor !== undefined) {
          tv.setTextColor(colorToAndroidArgb(selTextColor));
        } else if (baseColor !== undefined) {
          tv.setTextColor(colorToAndroidArgb(baseColor));
        }
      }
      if (tabWidget && typeof tabWidget.getChildTabViewAt === 'function') {
        const tabView = tabWidget.getChildTabViewAt(i);
        if (tabView && isSelected && selBgColor !== undefined) {
          const bg = tabView.getBackground?.();
          if (bg && g.android?.graphics?.Paint) {
            const copy = AndroidHelper.getCopyOrDrawable(bg, tabView.getResources?.());
            copy.setColorFilter(new g.android.graphics.Paint(colorToAndroidArgb(selBgColor)).getColorFilter());
            tabView.setBackground(copy);
          }
        }
      }
    }
  }

  _addArrayFromBuilder(name: string, value: SegmentedBarItem[]): void {
    if (name === 'items') {
      this.items = value;
    }
  }

  _addChildFromBuilder(name: string, value: unknown): void {
    if (name === 'SegmentedBarItem' || value instanceof SegmentedBarItem) {
      const item = value as SegmentedBarItem;
      const current = this.items ? this.items.slice() : [];
      current.push(item);
      this.items = current;
    }
  }

  onItemsChanged(
    oldItems: SegmentedBarItem[] | undefined,
    newItems: SegmentedBarItem[] | undefined,
  ): void {
    if (oldItems) {
      for (const item of oldItems) {
        if (item.parent === this) {
          this.removeChild(item);
        }
      }
    }
    if (newItems) {
      for (const item of newItems) {
        if (item.parent !== this) {
          this.addChild(item);
        }
      }
    }
  }

  _onItemUpdated(item: SegmentedBarItem): void {
    const tv = item.nativeViewProtected as { setText?: (t: string) => void } | undefined;
    if (tv && typeof tv.setText === 'function') {
      tv.setText(item.title ?? '');
    } else if (this.items) {
      this._syncAndroidTabs(this.items);
    }
  }

  override eachChild(callback: (child: ViewBase) => boolean): void {
    if (this.items) {
      for (const item of this.items) {
        if (callback(item) === false) {
          break;
        }
      }
    }
  }

  [segmentedBarItemsProperty.setNative](value: SegmentedBarItem[] | undefined): void {
    this._syncAndroidTabs(value);
  }

  [colorProperty.setNative](_value: CompatColorValue | undefined): void {
    this._syncAndroidTabColors();
  }

  [selectedTextColorProperty.setNative](_value: CompatColorValue | undefined): void {
    this._syncAndroidTabColors();
  }

  [selectedBackgroundColorProperty.setNative](_value: string | number | undefined): void {
    this._syncAndroidTabColors();
  }

  [segmentedBarSelectedIndexProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as
      | { setCurrentTab?: (index: number) => void }
      | undefined;
    if (value >= 0) {
      this._suppressTabChange = true;
      try {
        native?.setCurrentTab?.(value);
      } finally {
        this._suppressTabChange = false;
      }
      this._syncAndroidTabColors();
    }
  }
}

segmentedBarSelectedIndexProperty.register(SegmentedBar);
segmentedBarItemsProperty.register(SegmentedBar);
selectedBackgroundColorProperty.register(SegmentedBar);
selectedTextColorProperty.register(SegmentedBar);

/* ============================================================================
 * Image & ScrollView
 * ============================================================================ */

export interface ImageSourceLike {
  readonly width: number;
  readonly height: number;
  android?: unknown;
  ios?: unknown;
}

function decodeBase64ToBytes(raw: string): Uint8Array | null {
  let cleaned = raw.trim();
  const commaIdx = cleaned.indexOf(',');
  if (cleaned.startsWith('data:') && commaIdx !== -1) {
    cleaned = cleaned.slice(commaIdx + 1);
  }
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned) {
    return null;
  }
  if (typeof Buffer !== 'undefined') {
    try {
      const buf = Buffer.from(cleaned, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    } catch {
      return null;
    }
  }
  if (typeof globalThis.atob === 'function') {
    try {
      const binary = globalThis.atob(cleaned);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    } catch {
      return null;
    }
  }
  return null;
}

function parseImageHeaderDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length >= 24) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    ) {
      const width =
        ((bytes[16]! << 24) | (bytes[17]! << 16) | (bytes[18]! << 8) | bytes[19]!) >>> 0;
      const height =
        ((bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]!) >>> 0;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
  }

  // GIF87a / GIF89a
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    const width = (bytes[6]! | (bytes[7]! << 8)) >>> 0;
    const height = (bytes[8]! | (bytes[9]! << 8)) >>> 0;
    if (width > 0 && height > 0) {
      return { width, height };
    }
  }

  // JPEG SOF markers
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) {
        offset++;
      }
      if (offset >= bytes.length) break;
      const marker = bytes[offset++]!;
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (offset + 1 >= bytes.length) break;
      const segLen = ((bytes[offset]! << 8) | bytes[offset + 1]!) >>> 0;
      if (segLen < 2) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= bytes.length) {
        const height = ((bytes[offset + 3]! << 8) | bytes[offset + 4]!) >>> 0;
        const width = ((bytes[offset + 5]! << 8) | bytes[offset + 6]!) >>> 0;
        if (width > 0 && height > 0) {
          return { width, height };
        }
        return null;
      }
      offset += segLen;
    }
  }

  // WebP (RIFF....WEBP)
  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x20) {
      const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
      const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    } else if (
      bytes[12] === 0x56 &&
      bytes[13] === 0x50 &&
      bytes[14] === 0x38 &&
      bytes[15] === 0x4c &&
      bytes[20] === 0x2f
    ) {
      const bits =
        (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>> 0;
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    } else if (
      bytes[12] === 0x56 &&
      bytes[13] === 0x50 &&
      bytes[14] === 0x38 &&
      bytes[15] === 0x58
    ) {
      const width = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
      const height = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
  }

  return null;
}

function tryReadNodeFileBytes(filePath: string): Uint8Array | null {
  try {
    const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => any } }).process;
    const fs = proc?.getBuiltinModule?.('node:fs');
    if (fs && typeof fs.existsSync === 'function' && fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (buf && typeof buf.byteLength === 'number') {
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
      }
    }
  } catch {
    // Ignore when running outside Node or file is inaccessible
  }
  return null;
}

function tryLoadImageBytesFromGlobal(cleanPath: string): Uint8Array | ImageSourceLike | null {
  const extractImage = (loaded: unknown): Uint8Array | ImageSourceLike | null => {
    if (loaded instanceof Uint8Array) {
      return loaded;
    }
    if (loaded instanceof ArrayBuffer) {
      return new Uint8Array(loaded);
    }
    if (ArrayBuffer.isView(loaded)) {
      return new Uint8Array(loaded.buffer, loaded.byteOffset, loaded.byteLength).slice();
    }
    if (
      loaded &&
      typeof loaded === 'object' &&
      typeof (loaded as ImageSourceLike).width === 'number' &&
      typeof (loaded as ImageSourceLike).height === 'number'
    ) {
      return loaded as ImageSourceLike;
    }
    return null;
  };

  const candidates = [cleanPath, `./${cleanPath}`];
  for (const candidate of candidates) {
    try {
      const fromRegistered = extractImage(loadRegisteredModule(candidate));
      if (fromRegistered) {
        return fromRegistered;
      }
    } catch {
      // Ignore loader misses
    }
  }

  const g = globalThis as {
    loadModule?: (name: string, isExtension?: boolean) => unknown;
    moduleExists?: (name: string) => boolean;
  };
  if (typeof g.loadModule === 'function') {
    for (const candidate of candidates) {
      if (typeof g.moduleExists === 'function' && !g.moduleExists(candidate)) {
        continue;
      }
      try {
        const fromGlobal = extractImage(g.loadModule(candidate, true));
        if (fromGlobal) {
          return fromGlobal;
        }
      } catch {
        // Ignore loader misses
      }
    }
  }
  return null;
}

export const srcProperty = new Property<Image, any>({
  name: 'src',
  defaultValue: undefined,
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._createImageSourceFromSrc(newValue);
  },
});

export const imageSourceProperty = new Property<Image, ImageSourceLike | null | undefined>({
  name: 'imageSource',
  defaultValue: undefined,
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    if (newValue && Number.isFinite(newValue.width) && Number.isFinite(newValue.height)) {
      target._setIntrinsicImageSize(newValue.width, newValue.height);
    } else if (!newValue) {
      target._setIntrinsicImageSize(0, 0);
    }
  },
});

export const isLoadingProperty = new Property<Image, boolean>({
  name: 'isLoading',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const stretchProperty = new Property<Image, ImageStretchValue>({
  name: 'stretch',
  defaultValue: 'aspectFit',
  affectsLayout: true,
});

export const tintColorProperty = new CssProperty<Image, string | number | CompatColorValue | undefined>({
  name: 'tintColor',
  cssName: 'tint-color',
  defaultValue: undefined,
});

export const loadModeProperty = new Property<Image, ImageLoadModeValue>({
  name: 'loadMode',
  defaultValue: 'sync',
});

export class Image extends View {
  declare src: any;
  declare imageSource: ImageSourceLike | null | undefined;
  declare isLoading: boolean;
  declare stretch: ImageStretchValue;
  declare tintColor: string | number | CompatColorValue | undefined;
  declare loadMode: ImageLoadModeValue;

  decodeWidth = 0;
  decodeHeight = 0;
  useCache = true;

  override _widgetOpcode: number = CompatWidgetOpcode.IMAGE;

  private _intrinsicWidth = 0;
  private _intrinsicHeight = 0;
  private _loadToken = 0;

  /** @internal */
  _setIntrinsicImageSize(width: number, height: number): void {
    this._intrinsicWidth = Number.isFinite(width) && width > 0 ? width : 0;
    this._intrinsicHeight = Number.isFinite(height) && height > 0 ? height : 0;
  }

  private _resolveDimensionsForSrc(src: string): { width: number; height: number } | null {
    const trimmed = src.trim();
    if (!trimmed) {
      return null;
    }

    if (trimmed.startsWith('data:')) {
      const bytes = decodeBase64ToBytes(trimmed);
      if (bytes) {
        return parseImageHeaderDimensions(bytes) ?? { width: 1, height: 1 };
      }
      return null;
    }

    if (trimmed.startsWith('res://')) {
      const resName = trimmed.slice('res://'.length).trim();
      const loaded = resName ? tryLoadImageBytesFromGlobal(resName) : null;
      if (loaded instanceof Uint8Array) {
        return parseImageHeaderDimensions(loaded) ?? { width: 48, height: 48 };
      }
      if (loaded && typeof loaded === 'object') {
        return { width: loaded.width, height: loaded.height };
      }
      // Resource icon/drawable intrinsic size fallback when running headlessly
      return resName ? { width: 48, height: 48 } : null;
    }

    if (trimmed.startsWith('font://')) {
      const fs = typeof this.fontSize === 'number' && this.fontSize > 0 ? this.fontSize : 16;
      return { width: fs, height: fs };
    }

    const cleanRel = trimmed.startsWith('~/')
      ? trimmed.slice(2)
      : trimmed.startsWith('./')
        ? trimmed.slice(2)
        : trimmed;
    const fromGlobal = tryLoadImageBytesFromGlobal(cleanRel);
    if (fromGlobal instanceof Uint8Array) {
      return parseImageHeaderDimensions(fromGlobal);
    }
    if (fromGlobal && typeof fromGlobal === 'object') {
      return { width: fromGlobal.width, height: fromGlobal.height };
    }

    let diskPath = trimmed;
    if (diskPath.startsWith('file://')) {
      diskPath = diskPath.slice('file://'.length);
      if (/^\/[A-Za-z]:\//.test(diskPath)) {
        diskPath = diskPath.slice(1);
      }
    } else if (diskPath.startsWith('~/')) {
      diskPath = diskPath.slice(2);
    }
    const bytes = tryReadNodeFileBytes(diskPath);
    if (bytes) {
      return parseImageHeaderDimensions(bytes);
    }
    return null;
  }

  /** @internal */
  _createImageSourceFromSrc(value: unknown): void {
    const token = ++this._loadToken;

    if (value === null || value === undefined || value === '') {
      this.imageSource = null;
      this._setIntrinsicImageSize(0, 0);
      this.isLoading = false;
      return;
    }

    if (typeof value === 'object') {
      const srcObj = value as ImageSourceLike;
      if (typeof srcObj.width === 'number' && typeof srcObj.height === 'number') {
        this.imageSource = srcObj;
        this._setIntrinsicImageSize(srcObj.width, srcObj.height);
      }
      this.isLoading = false;
      return;
    }

    if (typeof value !== 'string') {
      this.isLoading = false;
      return;
    }

    const src = value.trim();
    if (!src) {
      this.imageSource = null;
      this._setIntrinsicImageSize(0, 0);
      this.isLoading = false;
      return;
    }

    const isHttpUrl = /^https?:\/\//i.test(src);
    // On Android (SAB or native context), let native NsStandardBackend / NsHttpHelper load http(s):// ONCE
    // instead of firing a duplicate JS fetch()!
    if (isHttpUrl && (this._sabNodeId !== 0 || this._context != null || getAndroidNamespace() !== null)) {
      this.isLoading = false;
      return;
    }
    const shouldLoadAsync = this.loadMode === 'async' || isHttpUrl;

    if (shouldLoadAsync) {
      this.isLoading = true;

      const finish = (dims: { width: number; height: number } | null): void => {
        if (this._loadToken !== token) {
          return;
        }
        if (dims && dims.width > 0 && dims.height > 0) {
          this.imageSource = { width: dims.width, height: dims.height };
          this._setIntrinsicImageSize(dims.width, dims.height);
        } else {
          this._setIntrinsicImageSize(0, 0);
        }
        this.requestLayout();
        this.isLoading = false;
      };

      if (isHttpUrl && typeof globalThis.fetch === 'function') {
        const controller =
          typeof AbortController !== 'undefined' ? new AbortController() : undefined;
        const timer = controller ? setTimeout(() => controller.abort(), 350) : undefined;
        globalThis
          .fetch(src, controller ? { signal: controller.signal } : undefined)
          .then(async (res) => {
            if (!res.ok) return null;
            const buf = await res.arrayBuffer();
            return parseImageHeaderDimensions(new Uint8Array(buf));
          })
          .catch(() => null)
          .then((dims) => {
            if (timer !== undefined) clearTimeout(timer);
            finish(dims);
          });
      } else {
        Promise.resolve().then(() => {
          if (this._loadToken !== token) {
            return;
          }
          const dims = this._resolveDimensionsForSrc(src);
          finish(dims);
        });
      }
      return;
    }

    // Synchronous load mode
    const dims = this._resolveDimensionsForSrc(src);
    if (dims && dims.width > 0 && dims.height > 0) {
      this.imageSource = { width: dims.width, height: dims.height };
      this._setIntrinsicImageSize(dims.width, dims.height);
    }
    this.isLoading = false;
  }

  protected override _measureContent(
    availW: number,
    availH: number,
  ): { width: number; height: number } {
    const srcW =
      this.imageSource && Number.isFinite(this.imageSource.width) && this.imageSource.width > 0
        ? this.imageSource.width
        : this._intrinsicWidth;
    const srcH =
      this.imageSource && Number.isFinite(this.imageSource.height) && this.imageSource.height > 0
        ? this.imageSource.height
        : this._intrinsicHeight;

    if (srcW <= 0 || srcH <= 0) {
      return super._measureContent(availW, availH);
    }

    const stretch = (this.stretch ?? 'aspectFit').trim().toLowerCase();
    const hasW = Number.isFinite(availW) && availW >= 0;
    const hasH = Number.isFinite(availH) && availH >= 0;

    if (stretch === 'none') {
      return { width: Math.round(srcW), height: Math.round(srcH) };
    }

    if (stretch === 'fill') {
      return {
        width: Math.round(hasW ? availW : srcW),
        height: Math.round(hasH ? availH : srcH),
      };
    }

    if (stretch === 'aspectfill') {
      if (hasW && hasH) {
        const scale = Math.max(availW / srcW, availH / srcH);
        return {
          width: Math.round(Math.min(availW, srcW * scale)),
          height: Math.round(Math.min(availH, srcH * scale)),
        };
      }
      if (hasW) {
        const scale = availW / srcW;
        return { width: Math.round(availW), height: Math.round(srcH * scale) };
      }
      if (hasH) {
        const scale = availH / srcH;
        return { width: Math.round(srcW * scale), height: Math.round(availH) };
      }
      return { width: Math.round(srcW), height: Math.round(srcH) };
    }

    // Default: 'aspectFit'
    if (hasW && hasH) {
      const scale = Math.min(availW / srcW, availH / srcH);
      return {
        width: Math.round(srcW * scale),
        height: Math.round(srcH * scale),
      };
    }
    if (hasW) {
      const scale = availW / srcW;
      return {
        width: Math.round(availW),
        height: Math.round(srcH * scale),
      };
    }
    if (hasH) {
      const scale = availH / srcH;
      return {
        width: Math.round(srcW * scale),
        height: Math.round(availH),
      };
    }
    return { width: Math.round(srcW), height: Math.round(srcH) };
  }

  private _computeFallbackMeasure(): { width: number; height: number } {
    let availW = Number.NaN;
    let availH = Number.NaN;
    const parent = this.parent;
    if (parent instanceof View) {
      const parentW =
        parent.getMeasuredWidth() || resolveDimensionPx(parent.width, Number.NaN) || Number.NaN;
      const parentH =
        parent.getMeasuredHeight() || resolveDimensionPx(parent.height, Number.NaN) || Number.NaN;
      const padX = parent.paddingLeft + parent.paddingRight;
      const padY = parent.paddingTop + parent.paddingBottom;
      if (parent instanceof StackLayout) {
        if (parent.orientation === 'horizontal') {
          availH = Number.isFinite(parentH)
            ? Math.max(0, parentH - padY - this.marginTop - this.marginBottom)
            : Number.NaN;
        } else {
          availW = Number.isFinite(parentW)
            ? Math.max(0, parentW - padX - this.marginLeft - this.marginRight)
            : Number.NaN;
        }
      } else {
        if (Number.isFinite(parentW)) {
          availW = Math.max(0, parentW - padX - this.marginLeft - this.marginRight);
        }
        if (Number.isFinite(parentH)) {
          availH = Math.max(0, parentH - padY - this.marginTop - this.marginBottom);
        }
      }
    }
    return this._measure(availW, availH);
  }

  override getMeasuredWidth(): number {
    const w = super.getMeasuredWidth();
    if (w === 0 && this.kernelHost === null && !this.isLayoutValid) {
      return this._computeFallbackMeasure().width;
    }
    return w;
  }

  override getMeasuredHeight(): number {
    const h = super.getMeasuredHeight();
    if (h === 0 && this.kernelHost === null && !this.isLayoutValid) {
      return this._computeFallbackMeasure().height;
    }
    return h;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.ImageView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  [srcProperty.setNative](value: unknown): void {
    const strVal = typeof value === 'string' ? value : '';
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetStringProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.SRC,
        strVal,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.IMAGE,
        StandardWidgetProp.IMAGE_SRC,
        strVal,
      );
      return;
    }
    const native = this.nativeViewProtected as
      | {
          setImageURI?: (uri: unknown) => void;
          setImageDrawable?: (d: unknown) => void;
          setImageResource?: (id: number) => void;
          getContext?: () => any;
        }
      | undefined;
    if (native && strVal) {
      const g = globalThis as Record<string, any>;
      if (strVal.startsWith('res://')) {
        const resName = strVal.slice('res://'.length).trim();
        const imgHelper = getAndroidImageHelper();
        if (resName && imgHelper && typeof imgHelper.loadResourceInto === 'function') {
          imgHelper.loadResourceInto(native, resName);
          return;
        }
        const ctx = native.getContext?.() ?? this._context;
        const res = ctx?.getResources?.();
        const pkg = ctx?.getPackageName?.();
        if (res && pkg && resName) {
          const id = Number(res.getIdentifier?.(resName, 'drawable', pkg)) || 0;
          if (id > 0) {
            const appCompatRes = g.androidx?.appcompat?.content?.res?.AppCompatResources;
            const drawable =
              appCompatRes && typeof appCompatRes.getDrawable === 'function'
                ? appCompatRes.getDrawable(ctx, id)
                : ctx.getDrawable?.(id);
            if (drawable && typeof native.setImageDrawable === 'function') {
              native.setImageDrawable(drawable);
              return;
            }
            if (typeof native.setImageResource === 'function') {
              native.setImageResource(id);
              return;
            }
          }
        }
        return;
      }
      if (/^https?:\/\//i.test(strVal) && typeof g.org?.nativescript?.experiment?.NsHttpHelper?.loadImageInto === 'function') {
        g.org.nativescript.experiment.NsHttpHelper.loadImageInto(native, strVal);
        return;
      }
      if (typeof native.setImageURI === 'function') {
        if (typeof g.android?.net?.Uri?.parse === 'function') {
          native.setImageURI(g.android.net.Uri.parse(strVal));
        } else {
          native.setImageURI(strVal);
        }
      }
    }
  }

  [imageSourceProperty.setNative](value: ImageSourceLike | null | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value?.android !== undefined && value?.android !== null) {
        const native = this.nativeViewProtected as
          | { setImageBitmap?: (bmp: unknown) => void }
          | undefined;
        native?.setImageBitmap?.(value.android);
        return;
      }
      if ((value === null || value === undefined) && !this.src && this._nativeView !== undefined) {
        const native = this._nativeView as { setImageBitmap?: (bmp: unknown) => void };
        native.setImageBitmap?.(null);
      }
      return;
    }
    const native = this._nativeView as
      | { setImageBitmap?: (bmp: unknown) => void }
      | undefined;
    if (!native || typeof native.setImageBitmap !== 'function') {
      return;
    }
    if (value?.android !== undefined && value?.android !== null) {
      native.setImageBitmap(value.android);
      return;
    }
    if ((value === null || value === undefined) && !this.src) {
      native.setImageBitmap(null);
    }
  }

  [stretchProperty.setNative](value: ImageStretchValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.STRETCH,
        mapImageStretch(value),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.IMAGE,
        StandardWidgetProp.IMAGE_STRETCH,
        mapImageStretch(value),
      );
      return;
    }
    const native = this._nativeView as { setScaleType?: (st: unknown) => void } | undefined;
    const scaleType = mapAndroidScaleType(value);
    if (native && typeof native.setScaleType === 'function' && scaleType !== undefined) {
      native.setScaleType(scaleType);
    }
  }

  [tintColorProperty.setNative](value: string | number | CompatColorValue | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const primitive =
        value && typeof value === 'object' && 'hex' in value ? value.hex : (value as string | number | undefined);
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.TINT_COLOR,
        parseColorToRgba(primitive),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.IMAGE,
        StandardWidgetProp.IMAGE_TINT_COLOR,
        value === undefined ? 0 : colorToAndroidArgb(value),
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setColorFilter?: (...args: any[]) => void; clearColorFilter?: () => void }
      | undefined;
    if (!native) return;
    const imgHelper = getAndroidImageHelper();
    if (value === undefined || value === null || value === '') {
      if (imgHelper && typeof imgHelper.clearTint === 'function') {
        imgHelper.clearTint(native);
      } else {
        native.clearColorFilter?.();
      }
    } else {
      const argb =
        typeof value === 'object' && value !== null && 'argb' in value
          ? (value.argb | 0)
          : colorToAndroidArgb(value as string | number);
      if (imgHelper && typeof imgHelper.setTint === 'function') {
        imgHelper.setTint(native, argb);
      } else {
        const g = globalThis as Record<string, any>;
        const mode = g.android?.graphics?.PorterDuff?.Mode?.SRC_IN;
        if (mode !== undefined) {
          native.setColorFilter?.(argb, mode);
        } else {
          native.setColorFilter?.(argb);
        }
      }
    }
  }
}

srcProperty.register(Image);
imageSourceProperty.register(Image);
isLoadingProperty.register(Image);
stretchProperty.register(Image);
tintColorProperty.register(Image);
loadModeProperty.register(Image);
(Image.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.IMAGE;
markSabBuiltin(Image.prototype.createNativeView);

export interface ScrollEventData extends EventData {
  scrollX: number;
  scrollY: number;
}

export type ScrollEdgeEffectValue = 'automatic' | 'hard' | 'soft' | 'none';

export const scrollOrientationProperty = new Property<ScrollView, OrientationValue>({
  name: 'orientation',
  defaultValue: 'vertical',
  affectsLayout: true,
  valueConverter: (v) => (v.trim().toLowerCase() === 'horizontal' ? 'horizontal' : 'vertical'),
});

export const scrollBarIndicatorVisibleProperty = new Property<ScrollView, boolean>({
  name: 'scrollBarIndicatorVisible',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const iosScrollEdgeEffectProperty = new Property<ScrollView, ScrollEdgeEffectValue>({
  name: 'iosScrollEdgeEffect',
  defaultValue: 'automatic',
});

export class ScrollView extends ContentView {
  static readonly scrollEvent = 'scroll';

  declare orientation: OrientationValue;
  declare scrollBarIndicatorVisible: boolean;
  declare iosScrollEdgeEffect: ScrollEdgeEffectValue;

  override _widgetOpcode: number = CompatWidgetOpcode.SCROLL;
  protected override _stretchContentVertically = false;

  private _horizontalOffset = 0;
  private _verticalOffset = 0;
  private _savedAndroidScrollX = 0;
  private _savedAndroidScrollY = 0;
  private _androidScrollChangeListener: any = undefined;
  private _sabScrollListenerEnabled = false;
  private _scrollEventFiredInCall = false;
  private readonly _scrollEdgeContainers = new Map<View, string>();

  private _isAndroidNativeScrollView(materialize = false): boolean {
    if (this.kernelHost !== null) {
      return false;
    }
    const native = materialize ? this.nativeViewProtected : this._nativeView;
    const ok =
      native != null && typeof (native as { getScrollY?: unknown }).getScrollY === 'function';
    if (ok && materialize && this._sabNodeId !== 0 && !this._androidScrollChangeListener && !this._sabScrollListenerEnabled) {
      this._attachAndroidScrollListener(native);
    }
    return ok;
  }

  protected override _getStandardSabSubtype(): number {
    return this.orientation === 'horizontal' ? 1 : 0;
  }

  private _syncSabScrollListener(): void {
    if (this._sabNodeId === 0 || this._sabSession === null || this._sabHosted) {
      return;
    }
    const want = this.hasListeners(ScrollView.scrollEvent);
    if (want === this._sabScrollListenerEnabled) {
      return;
    }
    this._sabScrollListenerEnabled = want;
    if (want) {
      this._sabSession.registerEventTarget(this._sabNodeId, this);
    }
    this._sabSession.setWidgetProp(
      this._sabNodeId,
      StandardSabOpcode.SCROLL_VIEW,
      StandardWidgetProp.SCROLL_LISTENER_ENABLED,
      want ? 1 : 0,
    );
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);
    if (
      typeof eventName === 'string' &&
      (eventName === ScrollView.scrollEvent || eventName.includes(ScrollView.scrollEvent))
    ) {
      this._syncSabScrollListener();
    }
  }

  override removeEventListener(
    eventName: string,
    callback?: (data: any) => void,
    thisArg?: unknown,
  ): void {
    super.removeEventListener(eventName, callback, thisArg);
    if (
      typeof eventName === 'string' &&
      (eventName === ScrollView.scrollEvent || eventName.includes(ScrollView.scrollEvent))
    ) {
      this._syncSabScrollListener();
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    this._sabScrollListenerEnabled = false;
    this._syncSabScrollListener();
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === ScrollView.scrollEvent) {
      const parts = (value ?? '0,0').split(',');
      const xPx = Number.parseFloat(parts[0] ?? '0') || 0;
      const yPx = Number.parseFloat(parts[1] ?? '0') || 0;
      const d = this._getAndroidDensity();
      const sx = d > 0 ? xPx / d : xPx;
      const sy = d > 0 ? yPx / d : yPx;
      this._horizontalOffset = sx;
      this._verticalOffset = sy;
      this._scrollEventFiredInCall = true;
      this.notify<ScrollEventData>({
        eventName: ScrollView.scrollEvent,
        object: this,
        scrollX: sx,
        scrollY: sy,
      });
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  get horizontalOffset(): number {
    if (this._isAndroidNativeScrollView(true)) {
      const native = this._nativeView as { getScrollX: () => number };
      const d = this._getAndroidDensity();
      const px = Number(native.getScrollX()) || 0;
      return d > 0 ? px / d : px;
    }
    return this._horizontalOffset;
  }

  get verticalOffset(): number {
    if (this._isAndroidNativeScrollView(true)) {
      const native = this._nativeView as { getScrollY: () => number };
      const d = this._getAndroidDensity();
      const px = Number(native.getScrollY()) || 0;
      return d > 0 ? px / d : px;
    }
    return this._verticalOffset;
  }

  get scrollableWidth(): number {
    if (this.orientation !== 'horizontal') {
      return 0;
    }
    if (this._isAndroidNativeScrollView(true)) {
      const native = this._nativeView as any;
      const helpers = getAndroidCompatHelpers();
      if (helpers && typeof helpers.getScrollMetrics === 'function') {
        const metrics = helpers.getScrollMetrics(native);
        if (metrics && metrics.length >= 4) {
          const d = this._getAndroidDensity();
          const diffPx = Math.max(0, Number(metrics[2]) || 0);
          return d > 0 ? diffPx / d : diffPx;
        }
      }
      const childNative = this.content?.nativeViewProtected as any;
      const svW = Number(native.getMeasuredWidth?.()) || 0;
      const chW = Number(childNative?.getMeasuredWidth?.()) || 0;
      if (svW > 0 || chW > 0) {
        const innerW = Math.max(
          0,
          svW - (Number(native.getPaddingLeft?.()) || 0) - (Number(native.getPaddingRight?.()) || 0),
        );
        const d = this._getAndroidDensity();
        const diffPx = Math.max(0, chW - innerW);
        return d > 0 ? diffPx / d : diffPx;
      }
    }
    const { scrollW, contentW } = this._computeScrollBounds();
    return Math.max(0, contentW - scrollW);
  }

  get scrollableHeight(): number {
    if (this.orientation === 'horizontal') {
      return 0;
    }
    if (this._isAndroidNativeScrollView(true)) {
      const native = this._nativeView as any;
      const helpers = getAndroidCompatHelpers();
      if (helpers && typeof helpers.getScrollMetrics === 'function') {
        const metrics = helpers.getScrollMetrics(native);
        if (metrics && metrics.length >= 4) {
          const d = this._getAndroidDensity();
          const diffPx = Math.max(0, Number(metrics[3]) || 0);
          return d > 0 ? diffPx / d : diffPx;
        }
      }
      const childNative = this.content?.nativeViewProtected as any;
      const svH = Number(native.getMeasuredHeight?.()) || 0;
      const chH = Number(childNative?.getMeasuredHeight?.()) || 0;
      if (svH > 0 || chH > 0) {
        const innerH = Math.max(
          0,
          svH - (Number(native.getPaddingTop?.()) || 0) - (Number(native.getPaddingBottom?.()) || 0),
        );
        const d = this._getAndroidDensity();
        const diffPx = Math.max(0, chH - innerH);
        return d > 0 ? diffPx / d : diffPx;
      }
    }
    const { scrollH, contentH } = this._computeScrollBounds();
    return Math.max(0, contentH - scrollH);
  }

  addScrollEdgeContainer(view: View, edge = 'top'): void {
    if (!view) {
      return;
    }
    this._scrollEdgeContainers.set(view, edge);
  }

  removeScrollEdgeContainer(view: View): void {
    if (!view) {
      return;
    }
    this._scrollEdgeContainers.delete(view);
  }

  private _computeScrollBounds(): {
    scrollW: number;
    scrollH: number;
    contentW: number;
    contentH: number;
  } {
    const child = this.content;
    if (!(child instanceof View) || isViewCollapsed(child)) {
      return { scrollW: 0, scrollH: 0, contentW: 0, contentH: 0 };
    }

    const explicitSelfW = resolveDimensionPx(this.width, Number.NaN);
    const explicitSelfH = resolveDimensionPx(this.height, Number.NaN);
    const scrollW = explicitSelfW ?? this.getMeasuredWidth();
    const scrollH = explicitSelfH ?? this.getMeasuredHeight();

    const innerW = Math.max(0, scrollW - this.paddingLeft - this.paddingRight);
    const innerH = Math.max(0, scrollH - this.paddingTop - this.paddingBottom);

    const explicitChildW = resolveDimensionPx(child.width, innerW > 0 ? innerW : Number.NaN);
    const explicitChildH = resolveDimensionPx(child.height, innerH > 0 ? innerH : Number.NaN);

    let contentW = explicitChildW ?? child.getMeasuredWidth();
    let contentH = explicitChildH ?? child.getMeasuredHeight();

    if (
      (explicitChildW === null && contentW === 0) ||
      (explicitChildH === null && contentH === 0)
    ) {
      const measured = child._measure(
        this.orientation === 'horizontal' ? Number.NaN : innerW > 0 ? innerW : Number.NaN,
        this.orientation === 'horizontal' ? (innerH > 0 ? innerH : Number.NaN) : Number.NaN,
      );
      if (explicitChildW === null && contentW === 0) {
        contentW = measured.width;
      }
      if (explicitChildH === null && contentH === 0) {
        contentH = measured.height;
      }
    }

    return {
      scrollW: innerW,
      scrollH: innerH,
      contentW: contentW + child.marginLeft + child.marginRight,
      contentH: contentH + child.marginTop + child.marginBottom,
    };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const child = this.content;
    if (!(child instanceof View)) {
      return;
    }
    if (isViewCollapsed(child)) {
      child._zeroSubtreeRects();
      return;
    }

    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

    const isHorizontal = this.orientation === 'horizontal';
    const availW = Math.max(0, innerW - child.marginLeft - child.marginRight);
    const availH = Math.max(0, innerH - child.marginTop - child.marginBottom);

    const explicitW = resolveDimensionPx(child.width, availW);
    const explicitH = resolveDimensionPx(child.height, availH);

    const measured =
      explicitW === null || explicitH === null
        ? child._measure(
            explicitW ?? (isHorizontal ? Number.NaN : availW),
            explicitH ?? (isHorizontal ? availH : Number.NaN),
          )
        : null;

    const childW =
      explicitW !== null
        ? clampMinMax(explicitW, child.minWidth, child.maxWidth, availW)
        : !isHorizontal && child.horizontalAlignment === 'stretch'
          ? clampMinMax(availW, child.minWidth, child.maxWidth, availW)
          : (measured?.width ?? 0);

    const childH =
      explicitH !== null
        ? clampMinMax(explicitH, child.minHeight, child.maxHeight, availH)
        : isHorizontal && child.verticalAlignment === 'stretch'
          ? clampMinMax(availH, child.minHeight, child.maxHeight, availH)
          : (measured?.height ?? 0);

    const x = isHorizontal
      ? padL + child.marginLeft
      : alignChildX(
          padL,
          innerW,
          childW,
          child.marginLeft,
          child.marginRight,
          child.horizontalAlignment,
        );
    const y = !isHorizontal
      ? padT + child.marginTop
      : alignChildY(
          padT,
          innerH,
          childH,
          child.marginTop,
          child.marginBottom,
          child.verticalAlignment,
        );
    child._arrange(x, y, childW, childH);
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const ns = getAndroidExperimentNamespace() as any;
      const widget = getAndroidNamespace()?.widget;
      const Ctor =
        this.orientation === 'horizontal'
          ? (ns?.NsHorizontalScrollView ?? widget?.HorizontalScrollView)
          : (ns?.NsVerticalScrollView ?? widget?.ScrollView);
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  private _attachAndroidScrollListener(native: any): void {
    const g = globalThis as Record<string, any>;
    const OnScrollChangeListener = g.android?.view?.View?.OnScrollChangeListener;
    if (OnScrollChangeListener && typeof native?.setOnScrollChangeListener === 'function') {
      const owner = this;
      this._androidScrollChangeListener = new OnScrollChangeListener({
        onScrollChange(_v: any, scrollX: number, scrollY: number) {
          const d = owner._getAndroidDensity();
          owner._scrollEventFiredInCall = true;
          owner.notify<ScrollEventData>({
            eventName: ScrollView.scrollEvent,
            object: owner,
            scrollX: d > 0 ? scrollX / d : scrollX,
            scrollY: d > 0 ? scrollY / d : scrollY,
          });
        },
      });
      native.setOnScrollChangeListener(this._androidScrollChangeListener);
    }
  }

  private _syncAndroidScrollBars(native: any): void {
    const vis = Boolean(this.scrollBarIndicatorVisible);
    native?.setVerticalScrollBarEnabled?.(vis);
    native?.setHorizontalScrollBarEnabled?.(vis);
  }

  scrollToVerticalOffset(value: number, animated = false): void {
    if (
      this.kernelHost === null &&
      this._sabNodeId !== 0 &&
      this._sabSession !== null &&
      !this._sabHosted &&
      this._nativeView === undefined
    ) {
      const yPx = dipToAndroidPx(value, this._context);
      this._verticalOffset = value;
      this._scrollEventFiredInCall = false;
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.SCROLL_VIEW,
        StandardWidgetProp.SCROLL_TO,
        yPx,
        animated ? 1 : 0,
      );
      this._sabSession.flushIfPending();
      if (!animated && !this._scrollEventFiredInCall) {
        this.notify<ScrollEventData>({
          eventName: ScrollView.scrollEvent,
          object: this,
          scrollX: this._horizontalOffset,
          scrollY: this._verticalOffset,
        });
      }
      return;
    }
    if (this._isAndroidNativeScrollView(true)) {
      const native = this._nativeView as any;
      const xPx = Number(native.getScrollX?.()) || 0;
      const yPx = dipToAndroidPx(value, this._context);
      this._scrollEventFiredInCall = false;
      if (animated && typeof native.smoothScrollTo === 'function') {
        native.smoothScrollTo(xPx, yPx);
      } else if (typeof native.scrollTo === 'function') {
        native.scrollTo(xPx, yPx);
        if (!this._scrollEventFiredInCall) {
          this.notify<ScrollEventData>({
            eventName: ScrollView.scrollEvent,
            object: this,
            scrollX: this.horizontalOffset,
            scrollY: this.verticalOffset,
          });
        }
      }
      return;
    }
    this._verticalOffset = value;
    this._dispatchScrollTo(this._horizontalOffset, this._verticalOffset, animated);
  }

  scrollToHorizontalOffset(value: number, animated = false): void {
    if (
      this.kernelHost === null &&
      this._sabNodeId !== 0 &&
      this._sabSession !== null &&
      !this._sabHosted &&
      this._nativeView === undefined
    ) {
      const xPx = dipToAndroidPx(value, this._context);
      this._horizontalOffset = value;
      this._scrollEventFiredInCall = false;
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.SCROLL_VIEW,
        StandardWidgetProp.SCROLL_TO,
        xPx,
        2 | (animated ? 1 : 0),
      );
      this._sabSession.flushIfPending();
      if (!animated && !this._scrollEventFiredInCall) {
        this.notify<ScrollEventData>({
          eventName: ScrollView.scrollEvent,
          object: this,
          scrollX: this._horizontalOffset,
          scrollY: this._verticalOffset,
        });
      }
      return;
    }
    if (this._isAndroidNativeScrollView(true)) {
      const native = this._nativeView as any;
      const xPx = dipToAndroidPx(value, this._context);
      const yPx = Number(native.getScrollY?.()) || 0;
      this._scrollEventFiredInCall = false;
      if (animated && typeof native.smoothScrollTo === 'function') {
        native.smoothScrollTo(xPx, yPx);
      } else if (typeof native.scrollTo === 'function') {
        native.scrollTo(xPx, yPx);
        if (!this._scrollEventFiredInCall) {
          this.notify<ScrollEventData>({
            eventName: ScrollView.scrollEvent,
            object: this,
            scrollX: this.horizontalOffset,
            scrollY: this.verticalOffset,
          });
        }
      }
      return;
    }
    this._horizontalOffset = value;
    this._dispatchScrollTo(this._horizontalOffset, this._verticalOffset, animated);
  }

  override onUnloaded(): void {
    if (this._isAndroidNativeScrollView(false)) {
      const native = this._nativeView as any;
      this._savedAndroidScrollX = Number(native.getScrollX?.()) || 0;
      this._savedAndroidScrollY = Number(native.getScrollY?.()) || 0;
    }
    super.onUnloaded();
  }

  override onLoaded(): void {
    super.onLoaded();
    if (
      (this._savedAndroidScrollX > 0 || this._savedAndroidScrollY > 0) &&
      this._isAndroidNativeScrollView(true)
    ) {
      const native = this._nativeView as any;
      const sx = this._savedAndroidScrollX;
      const sy = this._savedAndroidScrollY;
      native.scrollTo?.(sx, sy);
    }
  }

  override disposeNativeView(): void {
    const native = this._nativeView as any;
    if (native && typeof native.setOnScrollChangeListener === 'function') {
      try {
        native.setOnScrollChangeListener(null);
      } catch {
        // ignore
      }
    }
    this._androidScrollChangeListener = undefined;
    this._sabScrollListenerEnabled = false;
    super.disposeNativeView();
  }

  private _dispatchScrollTo(x: number, y: number, animated: boolean): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ScrollWidgetProp.SCROLL_OFFSET_X,
        compatF32ToU32(x),
      );
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ScrollWidgetProp.SCROLL_OFFSET_Y,
        compatF32ToU32(y),
      );
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ScrollWidgetProp.SCROLL_TO,
        animated ? 1 : 0,
      );
    } else {
      const native = this.nativeViewProtected as
        | { smoothScrollTo?: (px: number, py: number) => void; scrollTo?: (px: number, py: number) => void }
        | undefined;
      const xPx = dipToAndroidPx(x, this._context);
      const yPx = dipToAndroidPx(y, this._context);
      if (animated && typeof native?.smoothScrollTo === 'function') {
        native.smoothScrollTo(xPx, yPx);
      } else if (typeof native?.scrollTo === 'function') {
        native.scrollTo(xPx, yPx);
      }
    }
    this.notify<ScrollEventData>({
      eventName: ScrollView.scrollEvent,
      object: this,
      scrollX: x,
      scrollY: y,
    });
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const isHorizontal = this.orientation === 'horizontal';
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.FLEX_DIRECTION,
        isHorizontal ? CompatFlexDirection.ROW : CompatFlexDirection.COLUMN,
      );
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ScrollWidgetProp.ORIENTATION,
        isHorizontal ? 1 : 0,
      );
      return;
    }
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    if (this._isAndroidNativeScrollView(false)) {
      this._attachAndroidScrollListener(this._nativeView);
      this._syncAndroidScrollBars(this._nativeView);
    }
  }

  [scrollOrientationProperty.setNative](value: OrientationValue): void {
    const isHorizontal = value === 'horizontal';
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.FLEX_DIRECTION,
        isHorizontal ? CompatFlexDirection.ROW : CompatFlexDirection.COLUMN,
      );
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ScrollWidgetProp.ORIENTATION,
        isHorizontal ? 1 : 0,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.SCROLL_VIEW,
        StandardWidgetProp.SCROLL_ORIENTATION,
        isHorizontal ? 1 : 0,
      );
      // Native backend swaps NsVerticalScrollView <-> NsHorizontalScrollView; re-fetch lazily on next read.
      if (this._nativeView !== undefined) {
        this._nativeView = undefined;
        this._androidScrollChangeListener = undefined;
      }
      return;
    }
    if (this._isAndroidNativeScrollView(false) && this._context != null) {
      const ns = getAndroidExperimentNamespace() as any;
      const widget = getAndroidNamespace()?.widget;
      const TargetCtor =
        isHorizontal
          ? (ns?.NsHorizontalScrollView ?? widget?.HorizontalScrollView)
          : (ns?.NsVerticalScrollView ?? widget?.ScrollView);
      const oldNative = this._nativeView as any;
      if (typeof TargetCtor === 'function' && !(oldNative instanceof TargetCtor)) {
        const parentGroup = oldNative.getParent?.();
        const indexInParent =
          parentGroup && typeof parentGroup.indexOfChild === 'function'
            ? Number(parentGroup.indexOfChild(oldNative))
            : -1;
        const oldLp = oldNative.getLayoutParams?.();
        const childNative = this.content?.nativeViewProtected as any;

        oldNative.setOnScrollChangeListener?.(null);
        oldNative.removeAllViews?.();

        const newNative = new TargetCtor(this._context);
        this.nativeViewProtected = newNative;
        this._attachAndroidScrollListener(newNative);
        this._syncAndroidScrollBars(newNative);

        if (childNative) {
          childNative.getParent?.()?.removeView?.(childNative);
          newNative.addView?.(childNative);
          if (this.content instanceof View) {
            this._syncChildNativeLayoutParams(this.content);
          }
        }

        if (parentGroup && typeof parentGroup.removeView === 'function') {
          parentGroup.removeView(oldNative);
          if (indexInParent >= 0) {
            if (oldLp) {
              parentGroup.addView(newNative, indexInParent, oldLp);
            } else {
              parentGroup.addView(newNative, indexInParent);
            }
          } else if (oldLp) {
            parentGroup.addView(newNative, oldLp);
          } else {
            parentGroup.addView(newNative);
          }
          this._syncSelfToAndroidParent();
        }
        newNative.requestLayout?.();
      }
    }
  }

  [scrollBarIndicatorVisibleProperty.setNative](value: boolean): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ScrollWidgetProp.SHOWS_SCROLL_INDICATOR,
        value ? 1 : 0,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.SCROLL_VIEW,
        StandardWidgetProp.SCROLL_BAR_INDICATOR_VISIBLE,
        value ? 1 : 0,
      );
      return;
    }
    const native = this._nativeView as
      | {
          setVerticalScrollBarEnabled?: (v: boolean) => void;
          setHorizontalScrollBarEnabled?: (v: boolean) => void;
        }
      | undefined;
    native?.setVerticalScrollBarEnabled?.(value);
    native?.setHorizontalScrollBarEnabled?.(value);
  }
}

scrollOrientationProperty.register(ScrollView);
scrollBarIndicatorVisibleProperty.register(ScrollView);
iosScrollEdgeEffectProperty.register(ScrollView);
(ScrollView.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.SCROLL_VIEW;
markSabBuiltin(ScrollView.prototype.createNativeView);
markSabBuiltin(ScrollView.prototype.initNativeView);

/**
 * Opt-in helper registering all core compat layout containers and UI facades
 * into the `registerElement` registry with their canonical opcodes.
 */
export function registerCoreElements(): void {
  const layoutMeta = { widgetOpcode: CompatWidgetOpcode.VIEW, overrides: true } as const;
  const viewWidgetMeta = {
    widgetOpcode: CompatWidgetOpcode.VIEW,
    overrides: true,
    allowSharedOpcode: true,
  } as const;
  const textWidgetMeta = {
    widgetOpcode: CompatWidgetOpcode.TEXT,
    overrides: true,
    allowSharedOpcode: true,
  } as const;

  registerElement('View', () => View, layoutMeta);
  registerElement('LayoutBase', () => LayoutBase, layoutMeta);
  registerElement('ContentView', () => ContentView, layoutMeta);
  registerElement('StackLayout', () => StackLayout, layoutMeta);
  registerElement('GridLayout', () => GridLayout, layoutMeta);
  registerElement('FlexboxLayout', () => FlexboxLayout, layoutMeta);
  registerElement('DockLayout', () => DockLayout, layoutMeta);
  registerElement('WrapLayout', () => WrapLayout, layoutMeta);
  registerElement('AbsoluteLayout', () => AbsoluteLayout, layoutMeta);

  registerElement('Label', () => Label, {
    widgetOpcode: CompatWidgetOpcode.TEXT,
    overrides: true,
  });
  registerElement('Image', () => Image, {
    widgetOpcode: CompatWidgetOpcode.IMAGE,
    overrides: true,
  });
  registerElement('ScrollView', () => ScrollView, {
    widgetOpcode: CompatWidgetOpcode.SCROLL,
    overrides: true,
    allowSharedOpcode: true,
  });
  registerElement('Button', () => Button, {
    widgetOpcode: CompatWidgetOpcode.BUTTON,
    overrides: true,
    allowSharedOpcode: true,
  });

  registerElement('TextField', () => TextField, textWidgetMeta);
  registerElement('TextView', () => TextView, textWidgetMeta);
  registerElement('Switch', () => Switch, viewWidgetMeta);
  registerElement('Slider', () => Slider, viewWidgetMeta);
  registerElement('ListView', () => ListView, viewWidgetMeta);
  registerElement('ActivityIndicator', () => ActivityIndicator, viewWidgetMeta);
  registerElement('Progress', () => Progress, viewWidgetMeta);
  registerElement('HtmlView', () => HtmlView, textWidgetMeta);
  registerElement('WebView', () => WebView, viewWidgetMeta);
  registerElement('SearchBar', () => SearchBar, viewWidgetMeta);
  registerElement('SegmentedBar', () => SegmentedBar, viewWidgetMeta);
  registerElement('SegmentedBarItem', () => SegmentedBarItem, viewWidgetMeta);
  registerElement('FormattedString', () => FormattedString, viewWidgetMeta);
  registerElement('Span', () => Span, viewWidgetMeta);
  registerElement('ListPicker', () => ListPicker, viewWidgetMeta);
  registerElement('DatePicker', () => DatePicker, viewWidgetMeta);
  registerElement('TimePicker', () => TimePicker, viewWidgetMeta);
}
