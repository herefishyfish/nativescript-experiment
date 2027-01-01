import { getPhysicalTextAlignment } from '../core-types.js';
import { CompatWidgetOpcode, compatF32ToU32, parseColorToRgba } from '../kernel-host.js';
import { getAndroidCompatHelpers } from '../layouts/android-legacy.js';
import { colorToAndroidArgb, getAndroidNamespace } from '../layouts/index.js';
import { Observable, type EventData } from '../observable.js';
import { Property, booleanConverter } from '../properties.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  mapStandardSabFontStyle,
  mapStandardSabFontWeight,
  mapStandardSabTextAlignment,
  mapStandardSabTextDecoration,
  mapStandardSabTextTransform,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import {
  View,
  colorProperty,
  directionProperty,
  fontFamilyProperty,
  fontSizeProperty,
  fontStyleProperty,
  fontWeightProperty,
  letterSpacingProperty,
  lineHeightProperty,
  textAlignmentProperty,
  textDecorationProperty,
  textTransformProperty,
  type TextAlignmentValue,
} from '../view.js';
import { FormattedString, Span, serializeFormattedStringSpans } from './formatted-string.js';
import { TextWidgetProp, getTextAlignmentDirection, mapTextAlignment } from './shared.js';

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
      const androidNs = getAndroidNamespace();
      const Ctor = androidNs?.widget?.TextView;
      if (typeof Ctor === 'function') {
        const tv = new Ctor(this._context) as { setGravity?: (g: number) => void };
        const Gravity = androidNs?.view?.Gravity;
        tv.setGravity?.((Gravity?.START ?? 0x00800003) | (Gravity?.CENTER_VERTICAL ?? 16));
        return tv;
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
