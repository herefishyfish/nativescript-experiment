/**
 * `@nativescript/core`-compatible `DockLayout`.
 * Backed by `org.nativescript.experiment.NsDockLayout` on Android and pure-TS layout headlessly.
 */

import { Property, booleanConverter } from '../properties.js';
import { View, dockProperty, resolveDimensionPx, type DockValue, type ViewBase } from '../view.js';
import { getAndroidExperimentNamespace, mapAndroidDock } from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { alignChildX, alignChildY, clampMinMax, isViewCollapsed } from './layout-utils.js';

export const stretchLastChildProperty = new Property<DockLayout, boolean>({
  name: 'stretchLastChild',
  defaultValue: true,
  affectsLayout: true,
  valueConverter: booleanConverter,
});

export { dockProperty, type DockValue };

export class DockLayout extends LayoutBase {
  declare stretchLastChild: boolean;

  static getDock(view: View): DockValue {
    return view.dock;
  }

  static setDock(view: View, value: DockValue): void {
    view.dock = value;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsDockLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as
      | { setStretchLastChild?: (stretch: boolean) => void }
      | undefined;
    native?.setStretchLastChild?.(this.stretchLastChild);
  }

  [stretchLastChildProperty.setNative](value: boolean): void {
    const native = this.nativeViewProtected as
      | { setStretchLastChild?: (stretch: boolean) => void }
      | undefined;
    native?.setStretchLastChild?.(value);
  }

  private _syncChildAndroidDock(child: ViewBase): void {
    if (!(child instanceof View)) return;
    const native = this.nativeViewProtected as
      | { setChildDock?: (c: unknown, dock: number) => void }
      | undefined;
    if (native && typeof native.setChildDock === 'function' && child.nativeViewProtected !== undefined) {
      native.setChildDock(child.nativeViewProtected, mapAndroidDock(child.dock));
    }
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidDock(child);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidDock(child);
    this.requestLayout();
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    let accW = 0;
    let accH = 0;
    let maxW = 0;
    let maxH = 0;

    const visible: View[] = [];
    for (const child of this._children) {
      if (child instanceof View && !isViewCollapsed(child)) {
        visible.push(child);
      }
    }

    for (let i = 0; i < visible.length; i++) {
      const child = visible[i]!;
      const remW = Number.isFinite(availW) ? Math.max(0, availW - accW) : Number.NaN;
      const remH = Number.isFinite(availH) ? Math.max(0, availH - accH) : Number.NaN;
      const measured = child._measure(remW, remH);
      const outerW = measured.width + child.marginLeft + child.marginRight;
      const outerH = measured.height + child.marginTop + child.marginBottom;

      const isLast = i === visible.length - 1;
      if (isLast && this.stretchLastChild) {
        maxW = Math.max(maxW, accW + outerW);
        maxH = Math.max(maxH, accH + outerH);
      } else {
        const dock = DockLayout.getDock(child);
        if (dock === 'left' || dock === 'right') {
          accW += outerW;
          maxW = Math.max(maxW, accW);
          maxH = Math.max(maxH, accH + outerH);
        } else {
          accH += outerH;
          maxW = Math.max(maxW, accW + outerW);
          maxH = Math.max(maxH, accH);
        }
      }
    }

    return { width: maxW, height: maxH };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const padR = this.paddingRight;
    const padB = this.paddingBottom;

    const visible: View[] = [];
    for (const child of this._children) {
      if (!(child instanceof View)) continue;
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }
      visible.push(child);
    }

    let left = padL;
    let top = padT;
    let right = Math.max(padL, width - padR);
    let bottom = Math.max(padT, height - padB);

    const lastIndex = visible.length - 1;
    for (let i = 0; i < visible.length; i++) {
      const child = visible[i]!;
      const isLast = i === lastIndex;
      const availW = Math.max(0, right - left);
      const availH = Math.max(0, bottom - top);

      const mLeft = child.marginLeft;
      const mRight = child.marginRight;
      const mTop = child.marginTop;
      const mBottom = child.marginBottom;

      if (isLast && this.stretchLastChild) {
        const innerSlotW = Math.max(0, availW - mLeft - mRight);
        const innerSlotH = Math.max(0, availH - mTop - mBottom);

        const explicitW = resolveDimensionPx(child.width, innerSlotW);
        const explicitH = resolveDimensionPx(child.height, innerSlotH);

        const childW =
          explicitW !== null
            ? clampMinMax(explicitW, child.minWidth, child.maxWidth, innerSlotW)
            : child.horizontalAlignment === 'stretch'
              ? clampMinMax(innerSlotW, child.minWidth, child.maxWidth, innerSlotW)
              : Math.min(innerSlotW, child._measure(innerSlotW, innerSlotH).width);

        const childH =
          explicitH !== null
            ? clampMinMax(explicitH, child.minHeight, child.maxHeight, innerSlotH)
            : child.verticalAlignment === 'stretch'
              ? clampMinMax(innerSlotH, child.minHeight, child.maxHeight, innerSlotH)
              : Math.min(innerSlotH, child._measure(childW, innerSlotH).height);

        const x = alignChildX(left, availW, childW, mLeft, mRight, child.horizontalAlignment);
        const y = alignChildY(top, availH, childH, mTop, mBottom, child.verticalAlignment);
        child._arrange(x, y, childW, childH);
        continue;
      }

      const dock = DockLayout.getDock(child);
      if (dock === 'left' || dock === 'right') {
        const innerSlotH = Math.max(0, availH - mTop - mBottom);
        const explicitW = resolveDimensionPx(child.width, availW);
        const explicitH = resolveDimensionPx(child.height, innerSlotH);

        const measured =
          explicitW === null || (explicitH === null && child.verticalAlignment !== 'stretch')
            ? child._measure(Number.NaN, innerSlotH)
            : null;

        const childW = clampMinMax(
          explicitW ?? measured?.width ?? 0,
          child.minWidth,
          child.maxWidth,
          availW,
        );
        const childH =
          explicitH !== null
            ? clampMinMax(explicitH, child.minHeight, child.maxHeight, innerSlotH)
            : child.verticalAlignment === 'stretch'
              ? clampMinMax(innerSlotH, child.minHeight, child.maxHeight, innerSlotH)
              : Math.min(innerSlotH, measured?.height ?? 0);

        const slotW = Math.min(availW, childW + mLeft + mRight);
        const slotX = dock === 'left' ? left : Math.max(left, right - slotW);
        const x = slotX + mLeft;
        const y = alignChildY(top, availH, childH, mTop, mBottom, child.verticalAlignment);
        child._arrange(x, y, childW, childH);

        if (dock === 'left') {
          left = Math.min(right, left + slotW);
        } else {
          right = Math.max(left, right - slotW);
        }
      } else {
        const innerSlotW = Math.max(0, availW - mLeft - mRight);
        const explicitW = resolveDimensionPx(child.width, innerSlotW);
        const explicitH = resolveDimensionPx(child.height, availH);

        const measured =
          explicitH === null || (explicitW === null && child.horizontalAlignment !== 'stretch')
            ? child._measure(innerSlotW, Number.NaN)
            : null;

        const childH = clampMinMax(
          explicitH ?? measured?.height ?? 0,
          child.minHeight,
          child.maxHeight,
          availH,
        );
        const childW =
          explicitW !== null
            ? clampMinMax(explicitW, child.minWidth, child.maxWidth, innerSlotW)
            : child.horizontalAlignment === 'stretch'
              ? clampMinMax(innerSlotW, child.minWidth, child.maxWidth, innerSlotW)
              : Math.min(innerSlotW, measured?.width ?? 0);

        const slotH = Math.min(availH, childH + mTop + mBottom);
        const slotY = dock === 'top' ? top : Math.max(top, bottom - slotH);
        const x = alignChildX(left, availW, childW, mLeft, mRight, child.horizontalAlignment);
        const y = slotY + mTop;
        child._arrange(x, y, childW, childH);

        if (dock === 'top') {
          top = Math.min(bottom, top + slotH);
        } else {
          bottom = Math.max(top, bottom - slotH);
        }
      }
    }
  }
}

stretchLastChildProperty.register(DockLayout);
