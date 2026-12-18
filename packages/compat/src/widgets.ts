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
  getAndroidNamespace,
  type OrientationValue,
} from './layouts/index.js';
import {
  Observable,
  ObservableArray,
  type ChangedData,
  type EventData,
  type PropertyChangeData,
} from './observable.js';
import { CoercibleProperty, CssProperty, Property, booleanConverter } from './properties.js';
import { registerElement } from './registry.js';
import {
  View,
  ViewBase,
  colorProperty,
  fontSizeProperty,
  textAlignmentProperty,
  type LengthValue,
  type TextAlignmentValue,
} from './view.js';
import { addWeakEventListener, removeWeakEventListener } from './weak-event-listener.js';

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

export interface BindingOptions {
  sourceProperty: string;
  targetProperty: string;
  twoWay?: boolean | undefined;
  expression?: string | undefined;
}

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

/**
 * Minimal `@nativescript/core` `bind()` / `unbind()` support for compat widgets
 * (used by legacy `observable-array-tests`, `switch-tests`, `slider-tests`, etc.).
 */
const widgetBindings = new WeakMap<ViewBase, Map<string, () => void>>();

function applyBoundValue(target: ViewBase, prop: string, value: unknown): void {
  const proto = Object.getPrototypeOf(target);
  const desc = findPropertyDescriptor(proto, prop);
  if (desc && typeof desc.set === 'function') {
    (target as unknown as Record<string, unknown>)[prop] = value;
  } else {
    target.set(prop, value);
  }
}

function findPropertyDescriptor(obj: object | null, key: string): PropertyDescriptor | undefined {
  let cur = obj;
  while (cur && cur !== Object.prototype) {
    const d = Object.getOwnPropertyDescriptor(cur, key);
    if (d) {
      return d;
    }
    cur = Object.getPrototypeOf(cur);
  }
  return undefined;
}

function bindWidgetProperty(target: ViewBase, options: BindingOptions, source?: unknown): void {
  unbindWidgetProperty(target, options.targetProperty);

  const resolvedSource =
    source !== undefined ? source : (target as unknown as { bindingContext?: unknown }).bindingContext;
  if (resolvedSource === undefined || resolvedSource === null) {
    return;
  }

  const readSource = (): unknown => {
    if (!options.sourceProperty || options.sourceProperty === '$value') {
      return resolvedSource;
    }
    if (resolvedSource instanceof Observable) {
      const fromGet = resolvedSource.get(options.sourceProperty);
      if (fromGet !== undefined) {
        return fromGet;
      }
      return (resolvedSource as unknown as Record<string, unknown>)[options.sourceProperty];
    }
    return (resolvedSource as Record<string, unknown>)[options.sourceProperty];
  };

  let updating = false;
  const syncFromSource = (): void => {
    if (updating) return;
    updating = true;
    try {
      applyBoundValue(target, options.targetProperty, readSource());
    } finally {
      updating = false;
    }
  };

  syncFromSource();

  const cleanups: Array<() => void> = [];
  if (resolvedSource instanceof Observable && options.sourceProperty && options.sourceProperty !== '$value') {
    const onSourceChange = (data: PropertyChangeData): void => {
      if (data.propertyName === options.sourceProperty) {
        syncFromSource();
      }
    };
    resolvedSource.on<PropertyChangeData>(Observable.propertyChangeEvent, onSourceChange);
    cleanups.push(() => resolvedSource.off(Observable.propertyChangeEvent, onSourceChange));
  }

  if (options.twoWay && resolvedSource instanceof Observable && options.sourceProperty) {
    const specificEvent = `${options.targetProperty}Change`;
    const onTargetChange = (data: PropertyChangeData): void => {
      if (updating) return;
      updating = true;
      try {
        resolvedSource.set(options.sourceProperty, data.value);
      } finally {
        updating = false;
      }
    };
    target.on<PropertyChangeData>(specificEvent, onTargetChange);
    cleanups.push(() => target.off(specificEvent, onTargetChange));
  }

  let map = widgetBindings.get(target);
  if (!map) {
    map = new Map();
    widgetBindings.set(target, map);
  }
  map.set(options.targetProperty, () => {
    for (const fn of cleanups) {
      fn();
    }
  });
}

function unbindWidgetProperty(target: ViewBase, property: string): void {
  const map = widgetBindings.get(target);
  const cleanup = map?.get(property);
  if (cleanup) {
    cleanup();
    map?.delete(property);
  }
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
  const scaleTypes = getAndroidNamespace()?.widget?.ImageView?.ScaleType;
  if (!scaleTypes) return undefined;
  switch ((value ?? 'aspectFit').trim().toLowerCase()) {
    case 'none':
      return scaleTypes.CENTER;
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

export class TextBase extends View {
  declare text: string;
  declare formattedText: FormattedString | undefined;
  declare textWrap: boolean;
  declare maxLines: number;

  bindingContext: unknown = undefined;

  bind(options: BindingOptions, source?: unknown): void {
    bindWidgetProperty(this, options, source);
  }

  unbind(property: string): void {
    unbindWidgetProperty(this, property);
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
    }
  }

  private _onFormattedStringPropertyChange(): void {
    const current = this.formattedText;
    if (current) {
      this[formattedTextProperty.setNative](current);
    }
  }

  [textProperty.setNative](value: string): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetStringProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.TEXT,
        value ?? '',
      );
      return;
    }
    const native = this.nativeViewProtected as { setText?: (t: string) => void } | undefined;
    native?.setText?.(value ?? '');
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
    const native = this.nativeViewProtected as { setText?: (t: string) => void } | undefined;
    native?.setText?.(rendered);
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
    const native = this.nativeViewProtected as { setTextSize?: (s: number) => void } | undefined;
    native?.setTextSize?.(value);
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
    const native = this.nativeViewProtected as { setTextColor?: (c: number) => void } | undefined;
    if (native && typeof native.setTextColor === 'function' && value !== undefined) {
      native.setTextColor(colorToAndroidArgb(value));
    }
  }

  [textAlignmentProperty.setNative](value: TextAlignmentValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        TextWidgetProp.TEXT_ALIGN,
        mapTextAlignment(value),
      );
      return;
    }
    const native = this.nativeViewProtected as { setGravity?: (g: number) => void } | undefined;
    native?.setGravity?.(mapAndroidGravity(value));
  }

  [textWrapProperty.setNative](value: boolean): void {
    if (this.kernelHost !== null) return;
    const native = this.nativeViewProtected as { setSingleLine?: (single: boolean) => void } | undefined;
    native?.setSingleLine?.(!value);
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
    const native = this.nativeViewProtected as { setMaxLines?: (n: number) => void } | undefined;
    if (native && typeof native.setMaxLines === 'function') {
      native.setMaxLines(value > 0 ? value : 0x7fffffff);
    }
  }
}

textProperty.register(TextBase);
formattedTextProperty.register(TextBase);
textWrapProperty.register(TextBase);
maxLinesProperty.register(TextBase);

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

export class Button extends TextBase {
  static readonly tapEvent = 'tap';

  override _widgetOpcode: number = CompatWidgetOpcode.BUTTON;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.Button;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  /** Dispatch a legacy `'tap'` event on this button. */
  _emitTap(): void {
    this.notify({
      eventName: Button.tapEvent,
      object: this,
    });
  }
}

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

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.EditText;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  dismissSoftInput(): void {
    const native = this.nativeViewProtected as { clearFocus?: () => void } | undefined;
    native?.clearFocus?.();
  }

  setSelection(start: number, stop?: number): void {
    this._selectionStart = start;
    this._selectionStop = stop ?? start;
    const native = this.nativeViewProtected as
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
    const native = this.nativeViewProtected as { setInputType?: (t: number) => void } | undefined;
    native?.setInputType?.(inputType);
  }

  get _currentInputType(): number {
    return this._inputType;
  }

  _onNativeTextChange(text: string): void {
    textProperty.nativeValueChange(this, text);
  }

  [hintProperty.setNative](value: string): void {
    const native = this.nativeViewProtected as { setHint?: (h: string) => void } | undefined;
    native?.setHint?.(value ?? '');
  }

  [editableProperty.setNative](value: boolean): void {
    const native = this.nativeViewProtected as
      | { setFocusable?: (v: boolean) => void; setFocusableInTouchMode?: (v: boolean) => void; setEnabled?: (v: boolean) => void }
      | undefined;
    native?.setFocusable?.(value);
    native?.setFocusableInTouchMode?.(value);
    native?.setEnabled?.(value);
  }

  [placeholderColorProperty.setNative](value: string | number | undefined): void {
    const native = this.nativeViewProtected as { setHintTextColor?: (c: number) => void } | undefined;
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

  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as { setSingleLine?: (v: boolean) => void } | undefined;
    native?.setSingleLine?.(true);
  }

  [secureProperty.setNative](value: boolean): void {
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

export class TextView extends EditableTextBase {
  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as { setSingleLine?: (v: boolean) => void } | undefined;
    native?.setSingleLine?.(false);
  }
}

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
  bindingContext: unknown = undefined;

  bind(options: BindingOptions, source?: unknown): void {
    bindWidgetProperty(this, options, source);
  }

  unbind(property: string): void {
    unbindWidgetProperty(this, property);
  }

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
    const native = this.nativeViewProtected as
      | { setOnCheckedChangeListener?: (listener: unknown) => void }
      | undefined;
    if (native && typeof native.setOnCheckedChangeListener === 'function') {
      const ListenerCtor = getAndroidGlobals()?.widget?.CompoundButton?.OnCheckedChangeListener;
      const impl = {
        onCheckedChanged: (_view: unknown, isChecked: boolean) => {
          this._onNativeCheckedChange(Boolean(isChecked));
        },
      };
      native.setOnCheckedChangeListener(
        typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl,
      );
    }
  }

  _onNativeCheckedChange(isChecked: boolean): void {
    checkedProperty.nativeValueChange(this, isChecked);
  }

  [checkedProperty.getDefault](): boolean {
    return false;
  }

  [checkedProperty.setNative](value: boolean): void {
    const native = this.nativeViewProtected as { setChecked?: (v: boolean) => void } | undefined;
    native?.setChecked?.(value);
  }
}

checkedProperty.register(Switch);
offBackgroundColorProperty.register(Switch);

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
  bindingContext: unknown = undefined;

  bind(options: BindingOptions, source?: unknown): void {
    bindWidgetProperty(this, options, source);
  }

  unbind(property: string): void {
    unbindWidgetProperty(this, property);
  }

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
    const native = this.nativeViewProtected as
      | { setOnSeekBarChangeListener?: (listener: unknown) => void }
      | undefined;
    if (native && typeof native.setOnSeekBarChangeListener === 'function') {
      const ListenerCtor = getAndroidGlobals()?.widget?.SeekBar?.OnSeekBarChangeListener;
      const impl = {
        onProgressChanged: (_seekBar: unknown, progress: number, _fromUser: boolean) => {
          this._onNativeProgressChange(progress);
        },
        onStartTrackingTouch: () => {},
        onStopTrackingTouch: () => {},
      };
      native.setOnSeekBarChangeListener(
        typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl,
      );
    }
    this._syncNativeSeekBar();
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
    native.setMax?.(range);
    native.setProgress?.(progress);
  }

  [sliderValueProperty.setNative](_value: number): void {
    this._syncNativeSeekBar();
  }

  [sliderMinValueProperty.setNative](_value: number): void {
    this._syncNativeSeekBar();
  }

  [sliderMaxValueProperty.setNative](_value: number): void {
    this._syncNativeSeekBar();
  }
}

sliderValueProperty.register(Slider);
sliderMinValueProperty.register(Slider);
sliderMaxValueProperty.register(Slider);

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
  bindingContext: unknown = undefined;

  bind(options: BindingOptions, source?: unknown): void {
    bindWidgetProperty(this, options, source);
  }

  unbind(property: string): void {
    unbindWidgetProperty(this, property);
  }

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
    const native = this.nativeViewProtected as
      | { setMax?: (max: number) => void; setProgress?: (p: number) => void }
      | undefined;
    native?.setMax?.(this.maxValue);
    native?.setProgress?.(this.value);
  }

  [progressMaxValueProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as { setMax?: (max: number) => void } | undefined;
    native?.setMax?.(value);
  }

  [progressValueProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as { setProgress?: (p: number) => void } | undefined;
    native?.setProgress?.(value);
  }
}

progressValueProperty.register(Progress);
progressMaxValueProperty.register(Progress);

export const busyProperty = new Property<ActivityIndicator, boolean>({
  name: 'busy',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export class ActivityIndicator extends View {
  declare busy: boolean;
  bindingContext: unknown = undefined;

  bind(options: BindingOptions, source?: unknown): void {
    bindWidgetProperty(this, options, source);
  }

  unbind(property: string): void {
    unbindWidgetProperty(this, property);
  }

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
    const native = this.nativeViewProtected as
      | { setIndeterminate?: (v: boolean) => void; setVisibility?: (vis: number) => void }
      | undefined;
    native?.setIndeterminate?.(true);
    native?.setVisibility?.(this.busy ? AndroidVisibility.VISIBLE : AndroidVisibility.INVISIBLE);
  }

  [busyProperty.setNative](value: boolean): void {
    const native = this.nativeViewProtected as { setVisibility?: (vis: number) => void } | undefined;
    native?.setVisibility?.(value ? AndroidVisibility.VISIBLE : AndroidVisibility.INVISIBLE);
  }
}

busyProperty.register(ActivityIndicator);

/* ============================================================================
 * ListView
 * ============================================================================ */

export interface ItemsSource {
  readonly length: number;
  getItem(index: number): any;
}

export interface KeyedTemplate {
  key: string;
  createView: () => View;
}

export interface ItemEventData extends EventData {
  index: number;
  view: View | undefined;
  ios?: any;
  android?: any;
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
    target.refresh();
  },
});

export const itemTemplatesProperty = new Property<ListView, string | KeyedTemplate[] | undefined>({
  name: 'itemTemplates',
  defaultValue: undefined,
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

  iosScrollEdgeEffect = 'automatic';
  bindingContext: unknown = undefined;

  private _itemIdGenerator: (item: any, index: number, items: any) => number = (_item, index) =>
    index;
  private _itemTemplateSelector:
    | ((item: any, index: number, items: any) => string)
    | undefined = undefined;
  private _realizedViews: View[] = [];
  private _scrollIndex = 0;

  readonly _defaultTemplate: KeyedTemplate = {
    key: 'default',
    createView: () => {
      if (typeof this.itemTemplate === 'function') {
        return this.itemTemplate();
      }
      return undefined as unknown as View;
    },
  };

  _itemTemplatesInternal: KeyedTemplate[] = [this._defaultTemplate];

  bind(options: BindingOptions, source?: unknown): void {
    bindWidgetProperty(this, options, source);
  }

  unbind(property: string): void {
    unbindWidgetProperty(this, property);
  }

  get itemIdGenerator(): (item: any, index: number, items: any) => number {
    return this._itemIdGenerator;
  }

  set itemIdGenerator(fn: (item: any, index: number, items: any) => number) {
    this._itemIdGenerator = fn;
  }

  get itemTemplateSelector():
    | ((item: any, index: number, items: any) => string)
    | undefined {
    return this._itemTemplateSelector;
  }

  set itemTemplateSelector(
    fn: ((item: any, index: number, items: any) => string) | undefined,
  ) {
    this._itemTemplateSelector = fn;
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

  _updateItemTemplates(templates: string | KeyedTemplate[] | undefined): void {
    this._itemTemplatesInternal = [this._defaultTemplate];
    if (Array.isArray(templates)) {
      for (const tpl of templates) {
        if (tpl && typeof tpl.key === 'string' && typeof tpl.createView === 'function') {
          this._itemTemplatesInternal.push(tpl);
        }
      }
    }
  }

  _getItemTemplate(index: number): KeyedTemplate {
    let key = 'default';
    if (typeof this._itemTemplateSelector === 'function') {
      key = this._itemTemplateSelector(this._getDataItem(index), index, this.items);
    }
    for (const tpl of this._itemTemplatesInternal) {
      if (tpl.key === key) {
        return tpl;
      }
    }
    return this._defaultTemplate;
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
    this.refresh();
  }

  private _onItemsCollectionChanged(): void {
    this.refresh();
  }

  /**
   * Re-materialize items for the current `items` source and emit `itemLoadingEvent`
   * for each row. Works identically in headless Node/Vitest and on Android.
   */
  refresh(): void {
    // Clear previous realized views if items were emptied/cleared
    const source = this.items;
    const count = source && typeof source.length === 'number' ? source.length : 0;

    if (count === 0) {
      for (const view of this._realizedViews) {
        if (view.parent === this) {
          this.removeChild(view);
        }
      }
      this._realizedViews = [];
      this._notifyAndroidAdapter();
      return;
    }

    const nextRealized: View[] = [];
    for (let i = 0; i < count; i++) {
      const dataItem = this._getDataItem(i);
      let view: View | undefined = this._realizedViews[i];

      if (!view) {
        const template = this._getItemTemplate(i);
        view = template.createView();
      }

      if (view) {
        (view as unknown as { bindingContext?: unknown }).bindingContext = dataItem;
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

      (finalView as unknown as { bindingContext?: unknown }).bindingContext = dataItem;
      if (finalView.parent !== this) {
        this.addChild(finalView);
      }
      nextRealized.push(finalView);
    }

    // Detach any surplus views from previous longer item lists
    for (let i = count; i < this._realizedViews.length; i++) {
      const stale = this._realizedViews[i];
      if (stale && stale.parent === this) {
        this.removeChild(stale);
      }
    }

    this._realizedViews = nextRealized;
    this._notifyAndroidAdapter();
  }

  private _notifyAndroidAdapter(): void {
    const native = this.nativeViewProtected as
      | { getAdapter?: () => { notifyDataSetChanged?: () => void } | null }
      | undefined;
    native?.getAdapter?.()?.notifyDataSetChanged?.();
  }

  getItemView(index: number): View | undefined {
    return this._realizedViews[index];
  }

  get realizedItemCount(): number {
    return this._realizedViews.length;
  }

  scrollToIndex(index: number): void {
    this._scrollIndex = index;
    const native = this.nativeViewProtected as { setSelection?: (i: number) => void } | undefined;
    native?.setSelection?.(index);
  }

  scrollToIndexAnimated(index: number): void {
    this._scrollIndex = index;
    const native = this.nativeViewProtected as
      | { smoothScrollToPosition?: (i: number) => void }
      | undefined;
    native?.smoothScrollToPosition?.(index);
  }

  get currentScrollIndex(): number {
    return this._scrollIndex;
  }

  _emitItemTap(index: number): void {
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

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const widget = getAndroidGlobals()?.widget;
      const Ctor = widget?.SearchView ?? widget?.EditText;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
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
    const native = this.nativeViewProtected as
      | { setQuery?: (q: string, submit: boolean) => void; setText?: (t: string) => void }
      | undefined;
    if (typeof native?.setQuery === 'function') {
      native.setQuery(value ?? '', false);
    } else {
      native?.setText?.(value ?? '');
    }
  }

  [searchBarHintProperty.setNative](value: string): void {
    const native = this.nativeViewProtected as
      | { setQueryHint?: (h: string) => void; setHint?: (h: string) => void }
      | undefined;
    if (typeof native?.setQueryHint === 'function') {
      native.setQueryHint(value ?? '');
    } else {
      native?.setHint?.(value ?? '');
    }
  }
}

searchBarTextProperty.register(SearchBar);
searchBarHintProperty.register(SearchBar);
textFieldBackgroundColorProperty.register(SearchBar);
textFieldHintColorProperty.register(SearchBar);
clearButtonColorProperty.register(SearchBar);

/* ============================================================================
 * SegmentedBar & SegmentedBarItem
 * ============================================================================ */

export interface SelectedIndexChangedEventData extends EventData {
  oldIndex: number;
  newIndex: number;
}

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
  string | number | undefined
>({
  name: 'selectedBackgroundColor',
  cssName: 'selected-background-color',
  defaultValue: undefined,
});

export const selectedTextColorProperty = new CssProperty<
  SegmentedBar,
  string | number | undefined
>({
  name: 'selectedTextColor',
  cssName: 'selected-text-color',
  defaultValue: undefined,
});

export class SegmentedBar extends View {
  static readonly selectedIndexChangedEvent = 'selectedIndexChanged';

  declare selectedIndex: number;
  declare items: SegmentedBarItem[] | undefined;
  declare selectedBackgroundColor: string | number | undefined;
  declare selectedTextColor: string | number | undefined;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const widget = getAndroidGlobals()?.widget;
      const Ctor = widget?.TabHost ?? widget?.RadioGroup ?? widget?.LinearLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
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

  _onItemUpdated(_item: SegmentedBarItem): void {
    // Hook for native segment title refresh.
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

  [segmentedBarSelectedIndexProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as
      | { setCurrentTab?: (index: number) => void }
      | undefined;
    if (value >= 0) {
      native?.setCurrentTab?.(value);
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

export const srcProperty = new Property<Image, string>({
  name: 'src',
  defaultValue: '',
  affectsLayout: true,
});

export const stretchProperty = new Property<Image, ImageStretchValue>({
  name: 'stretch',
  defaultValue: 'aspectFit',
  affectsLayout: true,
});

export const tintColorProperty = new CssProperty<Image, string | number | undefined>({
  name: 'tintColor',
  cssName: 'tint-color',
  defaultValue: undefined,
});

export const loadModeProperty = new Property<Image, ImageLoadModeValue>({
  name: 'loadMode',
  defaultValue: 'sync',
});

export class Image extends View {
  declare src: string;
  declare stretch: ImageStretchValue;
  declare tintColor: string | number | undefined;
  declare loadMode: ImageLoadModeValue;

  override _widgetOpcode: number = CompatWidgetOpcode.IMAGE;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.ImageView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  [srcProperty.setNative](value: string): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetStringProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.SRC,
        value ?? '',
      );
      return;
    }
    const native = this.nativeViewProtected as { setImageURI?: (uri: unknown) => void } | undefined;
    if (native && typeof native.setImageURI === 'function') {
      native.setImageURI(value ?? '');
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
    const native = this.nativeViewProtected as { setScaleType?: (st: unknown) => void } | undefined;
    const scaleType = mapAndroidScaleType(value);
    if (native && typeof native.setScaleType === 'function' && scaleType !== undefined) {
      native.setScaleType(scaleType);
    }
  }

  [tintColorProperty.setNative](value: string | number | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.TINT_COLOR,
        parseColorToRgba(value),
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setColorFilter?: (c: number) => void; clearColorFilter?: () => void }
      | undefined;
    if (!native) return;
    if (value === undefined) {
      native.clearColorFilter?.();
    } else {
      native.setColorFilter?.(colorToAndroidArgb(value));
    }
  }
}

srcProperty.register(Image);
stretchProperty.register(Image);
tintColorProperty.register(Image);
loadModeProperty.register(Image);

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

export class ScrollView extends ContentView {
  static readonly scrollEvent = 'scroll';

  declare orientation: OrientationValue;
  declare scrollBarIndicatorVisible: boolean;

  override _widgetOpcode: number = CompatWidgetOpcode.SCROLL;
  protected override _stretchContentVertically = false;

  private _horizontalOffset = 0;
  private _verticalOffset = 0;

  get horizontalOffset(): number {
    return this._horizontalOffset;
  }

  get verticalOffset(): number {
    return this._verticalOffset;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const widget = getAndroidNamespace()?.widget;
      const Ctor =
        this.orientation === 'horizontal' && typeof widget?.HorizontalScrollView === 'function'
          ? widget.HorizontalScrollView
          : widget?.ScrollView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  scrollToVerticalOffset(value: number, animated = false): void {
    this._verticalOffset = value;
    this._dispatchScrollTo(this._horizontalOffset, this._verticalOffset, animated);
  }

  scrollToHorizontalOffset(value: number, animated = false): void {
    this._horizontalOffset = value;
    this._dispatchScrollTo(this._horizontalOffset, this._verticalOffset, animated);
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
    this.notify({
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
    }
  }

  [scrollOrientationProperty.setNative](value: OrientationValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const isHorizontal = value === 'horizontal';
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
    const native = this.nativeViewProtected as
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
}
