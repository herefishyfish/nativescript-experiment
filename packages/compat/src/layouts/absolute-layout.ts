/**
 * `@nativescript/core`-compatible `AbsoluteLayout`.
 * Backed by `org.nativescript.experiment.NsAbsoluteLayout` on Android and pure-TS layout headlessly.
 */

import { View, leftProperty, resolveDimensionPx, topProperty, type ViewBase } from '../view.js';
import { dipToAndroidPx, getAndroidExperimentNamespace } from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { clampMinMax, isViewCollapsed } from './layout-utils.js';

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

  private _syncChildAndroidPosition(child: ViewBase): void {
    if (!(child instanceof View)) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setChildPosition?: (c: unknown, l: number, t: number) => void }
      | undefined;
    if (native && typeof native.setChildPosition === 'function' && child.nativeViewProtected !== undefined) {
      native.setChildPosition(
        child.nativeViewProtected,
        dipToAndroidPx(child.left, this._context),
        dipToAndroidPx(child.top, this._context),
      );
    }
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidPosition(child);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidPosition(child);
    this.requestLayout();
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    let maxRight = 0;
    let maxBottom = 0;
    for (const child of this._children) {
      if (!(child instanceof View) || isViewCollapsed(child)) {
        continue;
      }
      const measured = child._measure(availW, availH);
      const right = child.left + child.marginLeft + measured.width + child.marginRight;
      const bottom = child.top + child.marginTop + measured.height + child.marginBottom;
      if (right > maxRight) maxRight = right;
      if (bottom > maxBottom) maxBottom = bottom;
    }
    return { width: maxRight, height: maxBottom };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

    for (const child of this._children) {
      if (!(child instanceof View)) {
        continue;
      }
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }
      const explicitW = resolveDimensionPx(child.width, innerW);
      const explicitH = resolveDimensionPx(child.height, innerH);
      const measured =
        explicitW === null || explicitH === null
          ? child._measure(explicitW ?? Number.NaN, explicitH ?? Number.NaN)
          : null;

      const childW =
        explicitW !== null
          ? clampMinMax(explicitW, child.minWidth, child.maxWidth, innerW)
          : (measured?.width ?? 0);
      const childH =
        explicitH !== null
          ? clampMinMax(explicitH, child.minHeight, child.maxHeight, innerH)
          : (measured?.height ?? 0);

      child._arrange(
        padL + child.left + child.marginLeft,
        padT + child.top + child.marginTop,
        childW,
        childH,
      );
    }
  }
}
