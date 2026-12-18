/**
 * Minimal `@nativescript/core`-compatible UI widget facades (`TextBase`, `Label`,
 * `Button`, `Image`, `ScrollView`).
 *
 * - On Android (zero-MasonKit compat mode): instantiates standard Android widgets
 *   (`android.widget.TextView`, `android.widget.Button`, `android.widget.ImageView`,
 *   `android.widget.ScrollView` / `HorizontalScrollView`) and applies properties directly.
 * - On a kernel host (when mounted via `mount(kernel)`): dispatches canonical widget opcodes.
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
import { CssProperty, Property, booleanConverter } from './properties.js';
import { registerElement } from './registry.js';
import {
  View,
  colorProperty,
  fontSizeProperty,
  textAlignmentProperty,
  type TextAlignmentValue,
} from './view.js';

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

export const textProperty = new Property<TextBase, string>({
  name: 'text',
  defaultValue: '',
  affectsLayout: true,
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
  declare textWrap: boolean;
  declare maxLines: number;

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
}
