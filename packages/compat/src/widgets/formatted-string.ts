import { colorToAndroidArgb } from '../layouts/index.js';
import {
  Observable,
  ObservableArray,
  type ChangedData,
  type EventData,
  type PropertyChangeData,
} from '../observable.js';
import {
  mapStandardSabFontWeight,
  mapStandardSabTextDecoration,
} from '../sab-android.js';
import { ViewBase } from '../view.js';
import { toCompatColor, type CompatColorValue } from './shared.js';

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

export function serializeFormattedStringSpans(value: FormattedString): string {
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
