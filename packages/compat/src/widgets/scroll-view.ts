import {
  CompatFlexDirection,
  CompatStyleProp,
  CompatWidgetOpcode,
  compatF32ToU32,
} from '../kernel-host.js';
import { getAndroidCompatHelpers } from '../layouts/android-legacy.js';
import {
  ContentView,
  dipToAndroidPx,
  getAndroidExperimentNamespace,
  getAndroidNamespace,
  type OrientationValue,
} from '../layouts/index.js';
import {
  alignChildX,
  alignChildY,
  clampMinMax,
  isViewCollapsed,
} from '../layouts/layout-utils.js';
import type { EventData } from '../observable.js';
import { Property, booleanConverter } from '../properties.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import { View, resolveDimensionPx } from '../view.js';
import { ScrollWidgetProp } from './shared.js';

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
