/**
 * Core container, text, image, and scroll Mason views (`MasonView`, `MasonText`,
 * `MasonImage`, `MasonScroll`) plus their reactive `Property` descriptors.
 */

import { getMasonPreflight, setMasonPreflight } from '../css/ua-styles.js';
import { queueMasonCssSync, syncMasonViewCssNow } from '../mason-css.js';
import type { EventData, EventHandler } from '../observable.js';
import { Property, booleanConverter } from '../properties.js';
import {
  MasonImageProp,
  MasonSabOpcode,
  MasonTextProp,
  type StandardSabSession,
} from '../sab-android.js';
import { MasonContainerBase, MasonElementBase } from './element-base.js';
import {
  resolveAndroidDisplayDensity,
  resolveAndroidScrollListenerCtor,
} from './platform-globals.js';
import { getMasonBinding, getMasonHtmlHooks, type MasonHostAdapter } from './types.js';

export { MasonContainerBase, MasonElementBase };

/* ============================================================================
 * Reactive Properties (Text, Image, Scroll)
 * ============================================================================ */

export const masonTextProperty = new Property<MasonText, string>({
  name: 'text',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonImageSrcProperty = new Property<MasonImage, unknown>({
  name: 'src',
  defaultValue: undefined,
});

export const masonImageStretchProperty = new Property<MasonImage, string>({
  name: 'stretch',
  defaultValue: 'aspectFit',
  valueConverter: (v) => (v == null ? 'aspectFit' : String(v)),
});

export const masonScrollOrientationProperty = new Property<
  MasonScroll,
  'vertical' | 'horizontal' | 'both'
>({
  name: 'orientation',
  defaultValue: 'vertical',
  valueConverter: (v) => {
    const s = String(v ?? 'vertical').trim().toLowerCase();
    return s === 'horizontal' || s === 'both' ? s : 'vertical';
  },
});

export const masonScrollBarIndicatorVisibleProperty = new Property<MasonScroll, boolean>({
  name: 'scrollBarIndicatorVisible',
  defaultValue: true,
  valueConverter: booleanConverter,
});

/* ============================================================================
 * Core View Classes
 * ============================================================================ */

/**
 * Cross-platform headless Rust Mason container (`<div>`, `<main>`, `<header>`, `<nav>`,
 * `<section>`, `<footer>`, `<article>`, `<aside>`, `<View>`, etc.).
 */
export class MasonView extends MasonContainerBase {
  static get preflight(): boolean {
    return getMasonPreflight();
  }

  static set preflight(value: boolean) {
    setMasonPreflight(value);
  }

  private _inlineTextChild: MasonText | null = null;
  private _directText = '';

  get text(): string {
    return this._directText;
  }

  set text(value: string) {
    const next = value == null ? '' : String(value);
    if (this._directText === next) return;
    this._directText = next;
    const trimmed = next.trim();
    if (trimmed.length === 0) {
      if (this._inlineTextChild && this._inlineTextChild.parent === this) {
        this.removeChild(this._inlineTextChild);
      }
      return;
    }
    if (!this._inlineTextChild) {
      this._inlineTextChild = new MasonText();
    }
    this._inlineTextChild.text = next;
    if (this._inlineTextChild.parent !== this) {
      this.insertChild(this._inlineTextChild, 0);
    }
  }

  get textContent(): string {
    const hooks = getMasonHtmlHooks();
    return hooks ? hooks.getTextContent(this) : this.text;
  }

  set textContent(value: string) {
    const next = value == null ? '' : String(value);
    const hooks = getMasonHtmlHooks();
    if (hooks) {
      hooks.setTextContent(this, next);
      return;
    }
    this.text = next;
  }

  get innerHTML(): string {
    const hooks = getMasonHtmlHooks();
    return hooks ? hooks.getInnerHtml(this) : this.textContent;
  }

  set innerHTML(value: string) {
    const next = value == null ? '' : String(value);
    const hooks = getMasonHtmlHooks();
    if (hooks) {
      hooks.setInnerHtml(this, next);
      return;
    }
    this.textContent = next;
  }
}

MasonView.prototype._standardSabOpcode = MasonSabOpcode.VIEW;

/**
 * Cross-platform headless Rust Mason text element (`<span>`, `<p>`, `<label>`, `<a>`,
 * `<h1>`–`<h6>`, `<code>`, `<pre>`, `<b>`, `<strong>`, `<em>`, `<i>`, `<blockquote>`, `<li>`, `<Text>`).
 */
export class MasonText extends MasonElementBase {
  declare text: string;

  get textContent(): string {
    return this.text ?? '';
  }

  set textContent(value: string) {
    this.text = value == null ? '' : String(value);
  }

  get innerHTML(): string {
    const hooks = getMasonHtmlHooks();
    return hooks ? hooks.getInnerHtml(this) : (this.text ?? '');
  }

  set innerHTML(value: string) {
    const next = value == null ? '' : String(value);
    const hooks = getMasonHtmlHooks();
    if (hooks) {
      hooks.setInnerHtml(this, next);
      return;
    }
    this.text = next;
  }

  [masonTextProperty.setNative](value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.TEXT, MasonTextProp.TEXT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setText(this, b.nodeId, str);
    }
  }

  override _syncMasonAdapterProps(adapter: MasonHostAdapter, nodeId: number): void {
    if (masonTextProperty.isSet(this) && this.text) {
      adapter.setText(this, nodeId, this.text);
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    if (masonTextProperty.isSet(this) && this.text) {
      session.setWidgetStr(nodeId, MasonSabOpcode.TEXT, MasonTextProp.TEXT, this.text);
    }
  }
}

MasonText.prototype._standardSabOpcode = MasonSabOpcode.TEXT;
masonTextProperty.register(MasonText);

/**
 * Cross-platform headless Rust Mason image element (`<img>`, `<Img>`).
 */
export class MasonImage extends MasonElementBase {
  declare src: unknown;
  declare stretch: string;
  declare objectFit: string | undefined;
  loadMode: 'sync' | 'async' = 'async';

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
    if (propName === 'objectFit') {
      const b = getMasonBinding(this);
      if (b && b.nodeId !== 0 && this.objectFit) {
        b.adapter.setImageStretch?.(this, b.nodeId, String(this.objectFit));
      }
    }
  };

  private _resolveSrcString(value: unknown): string {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object' && 'android' in value) {
      const native = this.nativeViewProtected as { setImageBitmap?: (b: unknown) => void } | undefined;
      if (native && typeof native.setImageBitmap === 'function') {
        native.setImageBitmap((value as { android: unknown }).android);
      }
      return '';
    }
    return String(value);
  }

  [masonImageSrcProperty.setNative](value: unknown): void {
    const str = this._resolveSrcString(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.IMAGE, MasonImageProp.SRC, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setImageSrc(this, b.nodeId, str);
    }
  }

  [masonImageStretchProperty.setNative](value: string): void {
    queueMasonCssSync(this, 'stretch');
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setImageStretch?.(this, b.nodeId, value || 'aspectFit');
    }
  }

  override _syncMasonAdapterProps(adapter: MasonHostAdapter, nodeId: number): void {
    if (masonImageSrcProperty.isSet(this)) {
      const str = this._resolveSrcString(this.src);
      if (str) adapter.setImageSrc(this, nodeId, str);
    }
    const fitOrStretch = this.objectFit || this.stretch;
    if (fitOrStretch) {
      adapter.setImageStretch?.(this, nodeId, String(fitOrStretch));
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    if (masonImageSrcProperty.isSet(this)) {
      const str = this._resolveSrcString(this.src);
      if (str) {
        session.setWidgetStr(nodeId, MasonSabOpcode.IMAGE, MasonImageProp.SRC, str);
      }
    }
  }
}

MasonImage.prototype._standardSabOpcode = MasonSabOpcode.IMAGE;
masonImageSrcProperty.register(MasonImage);
masonImageStretchProperty.register(MasonImage);

/**
 * Cross-platform headless Rust Mason scroll container (`<scroll>`, `<Scroll>`).
 */
export class MasonScroll extends MasonContainerBase {
  static readonly scrollEvent = 'scroll';
  override readonly _isMasonScroll = true;
  declare orientation: 'vertical' | 'horizontal' | 'both';
  declare scrollBarIndicatorVisible: boolean;
  private _scrollWired = false;
  private _verticalOffset = 0;
  private _horizontalOffset = 0;

  private _readAdapterScrollOffset(): { x: number; y: number } | null {
    const b = getMasonBinding(this);
    if (!b || b.nodeId === 0) return null;
    if (b.adapter.scroll) return b.adapter.scroll.getScrollOffset(this, b.nodeId);
    return b.adapter.getScrollOffset?.(this, b.nodeId) ?? null;
  }

  get verticalOffset(): number {
    const off = this._readAdapterScrollOffset();
    if (off) {
      this._horizontalOffset = off.x;
      this._verticalOffset = off.y;
      return off.y;
    }
    const sv = this.nativeViewProtected as { getScrollY?: () => number } | undefined;
    if (sv && typeof sv.getScrollY === 'function') {
      return sv.getScrollY() / resolveAndroidDisplayDensity();
    }
    return this._verticalOffset;
  }

  get horizontalOffset(): number {
    const off = this._readAdapterScrollOffset();
    if (off) {
      this._horizontalOffset = off.x;
      this._verticalOffset = off.y;
      return off.x;
    }
    const sv = this.nativeViewProtected as { getScrollX?: () => number } | undefined;
    if (sv && typeof sv.getScrollX === 'function') {
      return sv.getScrollX() / resolveAndroidDisplayDensity();
    }
    return this._horizontalOffset;
  }

  get scrollTop(): number {
    return this.verticalOffset;
  }

  set scrollTop(value: number) {
    this.scrollTo(this._horizontalOffset, value, false);
  }

  get scrollLeft(): number {
    return this.horizontalOffset;
  }

  set scrollLeft(value: number) {
    this.scrollTo(value, this._verticalOffset, false);
  }

  scrollTo(options: { top?: number; left?: number; behavior?: 'auto' | 'smooth' | 'instant' | string }): void;
  scrollTo(x: number, y: number, animated?: boolean): void;
  scrollTo(
    xOrOptions: number | { top?: number; left?: number; behavior?: 'auto' | 'smooth' | 'instant' | string },
    y?: number,
    animated = false,
  ): void {
    let targetX: number;
    let targetY: number;
    let isAnimated: boolean;
    if (xOrOptions !== null && typeof xOrOptions === 'object') {
      targetX = xOrOptions.left !== undefined ? Number(xOrOptions.left) : this._horizontalOffset;
      targetY = xOrOptions.top !== undefined ? Number(xOrOptions.top) : this._verticalOffset;
      isAnimated = xOrOptions.behavior === 'smooth';
    } else {
      targetX = Number(xOrOptions);
      targetY = Number(y);
      isAnimated = Boolean(animated);
    }
    this._horizontalOffset = Math.max(0, Number.isFinite(targetX) ? targetX : 0);
    this._verticalOffset = Math.max(0, Number.isFinite(targetY) ? targetY : 0);

    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      if (b.adapter.scroll) {
        b.adapter.scroll.scrollTo(this, b.nodeId, this._horizontalOffset, this._verticalOffset, isAnimated);
      } else {
        b.adapter.scrollTo?.(this, b.nodeId, this._horizontalOffset, this._verticalOffset, isAnimated);
      }
      return;
    }

    const sv = this.nativeViewProtected as
      | { scrollTo?: (x: number, y: number) => void; smoothScrollTo?: (x: number, y: number) => void }
      | undefined;
    if (!sv) return;
    const d = resolveAndroidDisplayDensity();
    const pxX = Math.round(this._horizontalOffset * d);
    const pxY = Math.round(this._verticalOffset * d);
    if (isAnimated && typeof sv.smoothScrollTo === 'function') {
      sv.smoothScrollTo(pxX, pxY);
    } else if (typeof sv.scrollTo === 'function') {
      sv.scrollTo(pxX, pxY);
    }
  }

  scrollToVerticalOffset(value: number, animated = false): void {
    this.scrollTo(this._horizontalOffset, value, animated);
  }

  scrollToHorizontalOffset(value: number, animated = false): void {
    this.scrollTo(value, this._verticalOffset, animated);
  }

  /** @internal Called by native WinUI 3 / GTK4 / Android / iOS scroll callbacks. */
  override _onNativeScrollOffset(scrollX: number, scrollY: number): void {
    this._horizontalOffset = scrollX;
    this._verticalOffset = scrollY;
    this.notify({
      eventName: MasonScroll.scrollEvent,
      object: this,
      scrollX,
      scrollY,
    });
  }

  private _applyScrollOptions(orientation: string, showIndicator: boolean): void {
    const b = getMasonBinding(this);
    if (!b || b.nodeId === 0) return;
    if (b.adapter.scroll) {
      b.adapter.scroll.setScrollOptions(this, b.nodeId, orientation, showIndicator);
    } else {
      b.adapter.setScrollOptions?.(this, b.nodeId, orientation, showIndicator);
    }
  }

  [masonScrollOrientationProperty.setNative](value: 'vertical' | 'horizontal' | 'both'): void {
    queueMasonCssSync(this, 'orientation');
    this._applyScrollOptions(value, this.scrollBarIndicatorVisible);
  }

  [masonScrollBarIndicatorVisibleProperty.setNative](value: boolean): void {
    this._applyScrollOptions(this.orientation, value);
  }

  override _syncMasonAdapterProps(adapter: MasonHostAdapter, nodeId: number): void {
    if (adapter.scroll) {
      adapter.scroll.setScrollOptions(this, nodeId, this.orientation, this.scrollBarIndicatorVisible);
      if (this._horizontalOffset > 0 || this._verticalOffset > 0) {
        adapter.scroll.scrollTo(this, nodeId, this._horizontalOffset, this._verticalOffset, false);
      }
    } else {
      adapter.setScrollOptions?.(this, nodeId, this.orientation, this.scrollBarIndicatorVisible);
      if (this._horizontalOffset > 0 || this._verticalOffset > 0) {
        adapter.scrollTo?.(this, nodeId, this._horizontalOffset, this._verticalOffset, false);
      }
    }
  }

  private _wireScrollListenerIfNeeded(): void {
    if (this._scrollWired || !this.hasListeners(MasonScroll.scrollEvent)) return;
    if (this._sabNodeId === 0 || this._sabSession === null) return;
    const sv = this.nativeViewProtected as { setOnScrollChangeListener?: (l: unknown) => void } | undefined;
    const ListenerCtor = resolveAndroidScrollListenerCtor();
    if (!sv || typeof sv.setOnScrollChangeListener !== 'function' || !ListenerCtor) {
      return;
    }
    this._scrollWired = true;
    const owner = this;
    const d = resolveAndroidDisplayDensity();
    sv.setOnScrollChangeListener(
      new ListenerCtor({
        onScrollChange(_v: unknown, scrollX: number, scrollY: number) {
          owner._onNativeScrollOffset(scrollX / d, scrollY / d);
        },
      }),
    );
  }

  override addEventListener<T extends EventData = EventData>(
    arg: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(arg, callback, thisArg, once);
    if (arg === MasonScroll.scrollEvent || arg.includes('scroll')) {
      this._wireScrollListenerIfNeeded();
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    this._wireScrollListenerIfNeeded();
  }

  override _tearDownUI(force?: boolean): void {
    this._scrollWired = false;
    super._tearDownUI(force);
  }
}

MasonScroll.prototype._standardSabOpcode = MasonSabOpcode.SCROLL;
masonScrollOrientationProperty.register(MasonScroll);
masonScrollBarIndicatorVisibleProperty.register(MasonScroll);
