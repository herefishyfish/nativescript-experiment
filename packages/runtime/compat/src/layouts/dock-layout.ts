/**
 * `@nativescript/core`-compatible `DockLayout`.
 * Backed by `org.nativescript.experiment.NsDockLayout` on Android and pure-TS layout headlessly.
 */

import { Property, booleanConverter } from '../properties.js';
import {
  MEASURE_AT_MOST,
  MEASURE_UNSPECIFIED,
  View,
  dockProperty,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  type DockValue,
  type ViewBase,
} from '../view.js';
import {
  StandardLayoutI32Prop,
  StandardSabOpcode,
  markSabBuiltin,
} from '../sab-android.js';
import { getAndroidExperimentNamespace, mapAndroidDock } from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { isViewCollapsed } from './layout-utils.js';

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
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this._nativeView as
      | { setStretchLastChild?: (stretch: boolean) => void }
      | undefined;
    native?.setStretchLastChild?.(this.stretchLastChild);
  }

  [stretchLastChildProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.STRETCH_LAST_CHILD,
        value ? 1 : 0,
      );
      return;
    }
    const native = this._nativeView as
      | { setStretchLastChild?: (stretch: boolean) => void }
      | undefined;
    native?.setStretchLastChild?.(value);
  }

  private _syncChildAndroidDock(child: ViewBase, onlyIfNonDefault = false): void {
    if (!(child instanceof View)) return;
    if (child._sabNodeId !== 0 && child._sabSession !== null) {
      const mapped = mapAndroidDock(child.dock);
      if (!onlyIfNonDefault || mapped !== 0) {
        child._sabSession.setLayoutI32(child._sabNodeId, StandardLayoutI32Prop.DOCK, mapped);
      }
      return;
    }
    const native = this._nativeView as
      | { setChildDock?: (c: unknown, dock: number) => void }
      | undefined;
    if (native && typeof native.setChildDock === 'function' && child._nativeView !== undefined) {
      native.setChildDock(child._nativeView, mapAndroidDock(child.dock));
    }
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidDock(child, true);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidDock(child, false);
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

    let remW = Math.max(0, w - padX);
    let remH = Math.max(0, h - padY);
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

    const lastIdx = visible.length - 1;
    for (let i = 0; i < visible.length; i++) {
      const child = visible[i]!;
      const isLast = i === lastIdx;
      const dock = DockLayout.getDock(child);

      let childWMode = wMode;
      let childHMode = hMode;
      if (!(isLast && this.stretchLastChild)) {
        if (dock === 'left' || dock === 'right') {
          childWMode = wMode === MEASURE_UNSPECIFIED ? MEASURE_UNSPECIFIED : MEASURE_AT_MOST;
        } else {
          childHMode = hMode === MEASURE_UNSPECIFIED ? MEASURE_UNSPECIFIED : MEASURE_AT_MOST;
        }
      }

      const childWSpec = makeMeasureSpec(remW, childWMode);
      const childHSpec = makeMeasureSpec(remH, childHMode);
      const size = View.measureChild(this, child, childWSpec, childHSpec);

      if (isLast && this.stretchLastChild) {
        maxW = Math.max(maxW, accW + size.measuredWidth);
        maxH = Math.max(maxH, accH + size.measuredHeight);
      } else if (dock === 'left' || dock === 'right') {
        accW += size.measuredWidth;
        remW = Math.max(0, remW - size.measuredWidth);
        maxW = Math.max(maxW, accW);
        maxH = Math.max(maxH, accH + size.measuredHeight);
      } else {
        accH += size.measuredHeight;
        remH = Math.max(0, remH - size.measuredHeight);
        maxW = Math.max(maxW, accW + size.measuredWidth);
        maxH = Math.max(maxH, accH);
      }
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
    const padR = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const padB = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;

    const visible: View[] = [];
    for (const child of this._children) {
      if (!(child instanceof View)) continue;
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }
      visible.push(child);
    }

    let dockLeft = padL;
    let dockTop = padT;
    let dockRight = Math.max(padL, right - left - padR);
    let dockBottom = Math.max(padT, bottom - top - padB);

    const lastIdx = visible.length - 1;
    for (let i = 0; i < visible.length; i++) {
      const child = visible[i]!;
      const isLast = i === lastIdx;

      if (isLast && this.stretchLastChild) {
        View.layoutChild(this, child, dockLeft, dockTop, dockRight, dockBottom);
        continue;
      }

      const dock = DockLayout.getDock(child);
      const childW =
        child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      const childH =
        child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;

      switch (dock) {
        case 'left':
          View.layoutChild(this, child, dockLeft, dockTop, dockLeft + childW, dockBottom);
          dockLeft = Math.min(dockRight, dockLeft + childW);
          break;
        case 'right':
          View.layoutChild(this, child, dockRight - childW, dockTop, dockRight, dockBottom);
          dockRight = Math.max(dockLeft, dockRight - childW);
          break;
        case 'top':
          View.layoutChild(this, child, dockLeft, dockTop, dockRight, dockTop + childH);
          dockTop = Math.min(dockBottom, dockTop + childH);
          break;
        case 'bottom':
          View.layoutChild(this, child, dockLeft, dockBottom - childH, dockRight, dockBottom);
          dockBottom = Math.max(dockTop, dockBottom - childH);
          break;
      }
    }
  }
}

stretchLastChildProperty.register(DockLayout);
(DockLayout.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.DOCK_LAYOUT;
markSabBuiltin(DockLayout.prototype.createNativeView);
markSabBuiltin(DockLayout.prototype.initNativeView);
