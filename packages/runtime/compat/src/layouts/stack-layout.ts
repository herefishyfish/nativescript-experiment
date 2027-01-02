/**
 * `@nativescript/core`-compatible `StackLayout`.
 * Backed by `org.nativescript.experiment.NsStackLayout` on Android and pure-TS layout headlessly.
 */

import { Property } from '../properties.js';
import {
  MEASURE_AT_MOST,
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
} from '../view.js';
import {
  StandardLayoutI32Prop,
  StandardSabOpcode,
  markSabBuiltin,
} from '../sab-android.js';
import {
  AndroidLegacyOrientation,
  getAndroidExperimentNamespace,
} from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { isViewCollapsed } from './layout-utils.js';

export type OrientationValue = 'vertical' | 'horizontal';

function parseOrientation(value: string): OrientationValue {
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'horizontal' || normalized === 'vertical') {
    return normalized;
  }
  throw new Error(`Invalid orientation value: ${String(value)}`);
}

export const orientationProperty = new Property<StackLayout, OrientationValue>({
  name: 'orientation',
  defaultValue: 'vertical',
  affectsLayout: true,
  valueConverter: parseOrientation,
});

export class StackLayout extends LayoutBase {
  declare orientation: OrientationValue;

  protected override _getStandardSabSubtype(): number {
    return this.orientation === 'horizontal'
      ? AndroidLegacyOrientation.HORIZONTAL
      : AndroidLegacyOrientation.VERTICAL;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsStackLayout;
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
    const native = this._nativeView as { setOrientation?: (o: number) => void } | undefined;
    native?.setOrientation?.(
      this.orientation === 'horizontal'
        ? AndroidLegacyOrientation.HORIZONTAL
        : AndroidLegacyOrientation.VERTICAL,
    );
  }

  [orientationProperty.setNative](value: OrientationValue): void {
    const orient =
      value === 'horizontal'
        ? AndroidLegacyOrientation.HORIZONTAL
        : AndroidLegacyOrientation.VERTICAL;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(this._sabNodeId, StandardLayoutI32Prop.ORIENTATION, orient);
      return;
    }
    const native = this._nativeView as { setOrientation?: (o: number) => void } | undefined;
    native?.setOrientation?.(orient);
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

    const innerW = Math.max(0, w - padX);
    const innerH = Math.max(0, h - padY);
    const isHorizontal = this.orientation === 'horizontal';
    const gap = isHorizontal ? this.columnGap || this.gap || 0 : this.rowGap || this.gap || 0;

    let mainTotal = 0;
    let crossMax = 0;
    let count = 0;

    const childWSpec = isHorizontal
      ? makeMeasureSpec(
          innerW,
          wMode === MEASURE_UNSPECIFIED ? MEASURE_UNSPECIFIED : MEASURE_AT_MOST,
        )
      : makeMeasureSpec(innerW, wMode);
    const childHSpec = isHorizontal
      ? makeMeasureSpec(innerH, hMode)
      : makeMeasureSpec(
          innerH,
          hMode === MEASURE_UNSPECIFIED ? MEASURE_UNSPECIFIED : MEASURE_AT_MOST,
        );

    for (const child of this._children) {
      if (!(child instanceof View) || isViewCollapsed(child)) {
        continue;
      }
      const size = View.measureChild(this, child, childWSpec, childHSpec);
      if (isHorizontal) {
        mainTotal += size.measuredWidth;
        if (size.measuredHeight > crossMax) crossMax = size.measuredHeight;
      } else {
        mainTotal += size.measuredHeight;
        if (size.measuredWidth > crossMax) crossMax = size.measuredWidth;
      }
      count++;
    }

    if (count > 1) {
      mainTotal += gap * (count - 1);
    }

    const totalW = (isHorizontal ? mainTotal : crossMax) + padX;
    const totalH = (isHorizontal ? crossMax : mainTotal) + padY;

    const measureW = Math.min(Math.max(totalW, this.effectiveMinWidth), this.effectiveMaxWidth);
    const measureH = Math.min(Math.max(totalH, this.effectiveMinHeight), this.effectiveMaxHeight);

    const widthAndState = View.resolveSizeAndState(measureW, w, wMode, 0);
    const heightAndState = View.resolveSizeAndState(measureH, h, hMode, 0);
    this.setMeasuredDimension(widthAndState, heightAndState);
  }

  override onLayout(left: number, top: number, right: number, bottom: number): void {
    const padL = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const padT = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const padR = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const padB = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;

    const innerW = Math.max(0, right - left - padL - padR);
    const innerH = Math.max(0, bottom - top - padT - padB);
    const isHorizontal = this.orientation === 'horizontal';
    const gap = isHorizontal ? this.columnGap || this.gap || 0 : this.rowGap || this.gap || 0;

    let cursor = isHorizontal ? padL : padT;
    let visibleIndex = 0;

    for (const child of this._children) {
      if (!(child instanceof View)) {
        continue;
      }
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }

      if (visibleIndex > 0) {
        cursor += gap;
      }

      if (isHorizontal) {
        const childW =
          child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
        View.layoutChild(this, child, cursor, padT, cursor + childW, padT + innerH);
        cursor += childW;
      } else {
        const childH =
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
        View.layoutChild(this, child, padL, cursor, padL + innerW, cursor + childH);
        cursor += childH;
      }

      visibleIndex++;
    }
  }
}

orientationProperty.register(StackLayout);
(StackLayout.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.STACK_LAYOUT;
markSabBuiltin(StackLayout.prototype.createNativeView);
markSabBuiltin(StackLayout.prototype.initNativeView);
