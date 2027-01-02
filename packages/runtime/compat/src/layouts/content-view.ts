/**
 * `@nativescript/core`-compatible single-child `ContentView` container.
 * Uses `org.nativescript.experiment.NsContentView` on Android and pure-TS layout headlessly.
 */

import {
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  type ViewBase,
} from '../view.js';
import { StandardSabOpcode, markSabBuiltin } from '../sab-android.js';
import { getAndroidExperimentNamespace } from './android-legacy.js';
import { isViewCollapsed } from './layout-utils.js';

export class ContentView extends View {
  private _content: ViewBase | null = null;

  /**
   * Whether an auto-height child stretches to fill `ContentView`'s height.
   * `ScrollView` overrides this to `false` so scrollable content keeps its intrinsic size.
   */
  protected _stretchContentVertically = true;

  get content(): ViewBase | null {
    return this._content;
  }

  set content(value: ViewBase | null | undefined) {
    const next = value ?? null;
    if (this._content === next) {
      return;
    }
    if (this._content !== null) {
      this.removeChild(this._content);
    }
    this._content = next;
    if (next !== null) {
      this.addChild(next);
    }
  }

  get layoutView(): ViewBase | null {
    return this._content;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsContentView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  protected override _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    if (this._sabNodeId !== 0 && !this._sabHosted && child._sabNodeId !== 0) {
      return;
    }
    const native = this._nativeView as
      | { setContent?: (c: unknown) => void; addView?: (c: unknown, i?: number) => void }
      | undefined;
    if (native && typeof native.setContent === 'function') {
      native.setContent(child.nativeViewProtected ?? null);
      return;
    }
    super._attachChildNativeView(child, atIndex);
  }

  protected override _detachChildNativeView(child: ViewBase): void {
    if (this._sabNodeId !== 0 && !this._sabHosted && child._sabNodeId !== 0) {
      return;
    }
    const native = this._nativeView as
      | { setContent?: (c: unknown) => void; removeView?: (c: unknown) => void }
      | undefined;
    if (native && typeof native.setContent === 'function') {
      native.setContent(null);
      return;
    }
    super._detachChildNativeView(child);
  }

  override addChild(child: ViewBase): void {
    if (this._content !== null && this._content !== child) {
      this.removeChild(this._content);
    }
    this._content = child;
    super.addChild(child);
  }

  override removeChild(child: ViewBase): void {
    if (this._content === child) {
      this._content = null;
    }
    super.removeChild(child);
  }

  override onMeasure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    const w = getMeasureSpecSize(widthMeasureSpec);
    const wMode = getMeasureSpecMode(widthMeasureSpec);
    const h = getMeasureSpecSize(heightMeasureSpec);
    const hMode = getMeasureSpecMode(heightMeasureSpec);

    const padX =
      this.effectivePaddingLeft +
      this.effectivePaddingRight +
      this.effectiveBorderLeftWidth +
      this.effectiveBorderRightWidth;
    const padY =
      this.effectivePaddingTop +
      this.effectivePaddingBottom +
      this.effectiveBorderTopWidth +
      this.effectiveBorderBottomWidth;

    let measureW = 0;
    let measureH = 0;

    const child = this._content;
    if (child instanceof View && !isViewCollapsed(child)) {
      let childWSpec = makeMeasureSpec(Math.max(0, w - padX), wMode);
      let childHSpec = makeMeasureSpec(Math.max(0, h - padY), hMode);
      if (!this._stretchContentVertically) {
        const isHorizontal =
          (this as unknown as { orientation?: string }).orientation === 'horizontal';
        if (isHorizontal) {
          childWSpec = makeMeasureSpec(0, MEASURE_UNSPECIFIED);
        } else {
          childHSpec = makeMeasureSpec(0, MEASURE_UNSPECIFIED);
        }
      }
      const result = View.measureChild(this, child, childWSpec, childHSpec);
      measureW = result.measuredWidth;
      measureH = result.measuredHeight;
    }

    measureW = Math.min(Math.max(measureW + padX, this.effectiveMinWidth), this.effectiveMaxWidth);
    measureH = Math.min(
      Math.max(measureH + padY, this.effectiveMinHeight),
      this.effectiveMaxHeight,
    );

    const widthAndState = View.resolveSizeAndState(measureW, w, wMode, 0);
    const heightAndState = View.resolveSizeAndState(measureH, h, hMode, 0);
    this.setMeasuredDimension(widthAndState, heightAndState);
  }

  override onLayout(left: number, top: number, right: number, bottom: number): void {
    const child = this._content;
    if (!(child instanceof View)) {
      return;
    }
    if (isViewCollapsed(child)) {
      child._zeroSubtreeRects();
      return;
    }

    const padL = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const padT = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const padR = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const padB = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;

    const innerW = Math.max(0, right - left - padL - padR);
    const innerH = Math.max(0, bottom - top - padT - padB);

    let childRight = padL + innerW;
    let childBottom = padT + innerH;

    if (!this._stretchContentVertically) {
      const isHorizontal =
        (this as unknown as { orientation?: string }).orientation === 'horizontal';
      if (isHorizontal) {
        const contentW =
          child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
        childRight = padL + Math.max(innerW, contentW);
      } else {
        const contentH =
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
        childBottom = padT + Math.max(innerH, contentH);
      }
    }

    View.layoutChild(this, child, padL, padT, childRight, childBottom);
  }
}

(ContentView.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.CONTENT_VIEW;
markSabBuiltin(ContentView.prototype.createNativeView);
