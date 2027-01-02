/**
 * `@nativescript/core`-compatible `AbsoluteLayout`.
 * Backed by `org.nativescript.experiment.NsAbsoluteLayout` on Android and pure-TS layout headlessly.
 */

import {
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  leftProperty,
  makeMeasureSpec,
  resolveEdgePx,
  topProperty,
  type ViewBase,
} from '../view.js';
import { StandardLayoutF32Prop, StandardSabOpcode, markSabBuiltin } from '../sab-android.js';
import { dipToAndroidPx, getAndroidExperimentNamespace } from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { isViewCollapsed } from './layout-utils.js';

export { leftProperty, topProperty };

export class AbsoluteLayout extends LayoutBase {
  static getLeft(view: View): number {
    return view.left;
  }

  static setLeft(view: View, value: number): void {
    view.left = value;
  }

  static getTop(view: View): number {
    return view.top;
  }

  static setTop(view: View, value: number): void {
    view.top = value;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsAbsoluteLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  private _syncChildAndroidPosition(child: ViewBase, onlyIfNonDefault = false): void {
    if (!(child instanceof View)) {
      return;
    }
    if (child._sabNodeId !== 0 && child._sabSession !== null) {
      if (!onlyIfNonDefault || child.left !== 0) {
        child._sabSession.setLayoutF32(child._sabNodeId, StandardLayoutF32Prop.ABS_LEFT, child.left);
      }
      if (!onlyIfNonDefault || child.top !== 0) {
        child._sabSession.setLayoutF32(child._sabNodeId, StandardLayoutF32Prop.ABS_TOP, child.top);
      }
      return;
    }
    const native = this._nativeView as
      | { setChildPosition?: (c: unknown, l: number, t: number) => void }
      | undefined;
    if (native && typeof native.setChildPosition === 'function' && child._nativeView !== undefined) {
      native.setChildPosition(
        child._nativeView,
        dipToAndroidPx(child.left, this._context),
        dipToAndroidPx(child.top, this._context),
      );
    }
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidPosition(child, true);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidPosition(child, false);
    this.requestLayout();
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

    const childSpec = makeMeasureSpec(0, MEASURE_UNSPECIFIED);
    let maxW = 0;
    let maxH = 0;

    for (const child of this._children) {
      if (!(child instanceof View) || isViewCollapsed(child)) {
        continue;
      }
      const size = View.measureChild(this, child, childSpec, childSpec);
      const childLeft = resolveEdgePx(child.left, w);
      const childTop = resolveEdgePx(child.top, h);
      const right = childLeft + size.measuredWidth;
      const bottom = childTop + size.measuredHeight;
      if (right > maxW) maxW = right;
      if (bottom > maxH) maxH = bottom;
    }

    const measureW = Math.min(Math.max(maxW + padX, this.effectiveMinWidth), this.effectiveMaxWidth);
    const measureH = Math.min(Math.max(maxH + padY, this.effectiveMinHeight), this.effectiveMaxHeight);

    const widthAndState = View.resolveSizeAndState(measureW, w, wMode, 0);
    const heightAndState = View.resolveSizeAndState(measureH, h, hMode, 0);
    this.setMeasuredDimension(widthAndState, heightAndState);
  }

  override onLayout(left: number, top: number, right: number, bottom: number): void {
    const padL = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const padT = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const availW = Math.max(0, right - left);
    const availH = Math.max(0, bottom - top);

    for (const child of this._children) {
      if (!(child instanceof View)) {
        continue;
      }
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }
      const childLeft = padL + resolveEdgePx(child.left, availW);
      const childTop = padT + resolveEdgePx(child.top, availH);
      const childW =
        child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      const childH =
        child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;

      View.layoutChild(this, child, childLeft, childTop, childLeft + childW, childTop + childH);
    }
  }
}

(AbsoluteLayout.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.ABSOLUTE_LAYOUT;
markSabBuiltin(AbsoluteLayout.prototype.createNativeView);
