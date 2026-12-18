/**
 * `@nativescript/core`-compatible `StackLayout`.
 * Backed by `org.nativescript.experiment.NsStackLayout` on Android and pure-TS layout headlessly.
 */

import { Property } from '../properties.js';
import { View, resolveDimensionPx } from '../view.js';
import {
  AndroidLegacyOrientation,
  getAndroidExperimentNamespace,
} from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { alignChildX, alignChildY, clampMinMax, isViewCollapsed } from './layout-utils.js';

export type OrientationValue = 'vertical' | 'horizontal';

function parseOrientation(value: string): OrientationValue {
  return value.trim().toLowerCase() === 'horizontal' ? 'horizontal' : 'vertical';
}

export const orientationProperty = new Property<StackLayout, OrientationValue>({
  name: 'orientation',
  defaultValue: 'vertical',
  affectsLayout: true,
  valueConverter: parseOrientation,
});

export class StackLayout extends LayoutBase {
  declare orientation: OrientationValue;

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
    const native = this.nativeViewProtected as { setOrientation?: (o: number) => void } | undefined;
    native?.setOrientation?.(
      this.orientation === 'horizontal'
        ? AndroidLegacyOrientation.HORIZONTAL
        : AndroidLegacyOrientation.VERTICAL,
    );
  }

  [orientationProperty.setNative](value: OrientationValue): void {
    const native = this.nativeViewProtected as { setOrientation?: (o: number) => void } | undefined;
    native?.setOrientation?.(
      value === 'horizontal'
        ? AndroidLegacyOrientation.HORIZONTAL
        : AndroidLegacyOrientation.VERTICAL,
    );
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    const isHorizontal = this.orientation === 'horizontal';
    const gap = isHorizontal ? this.columnGap || this.gap || 0 : this.rowGap || this.gap || 0;

    let mainTotal = 0;
    let crossMax = 0;
    let count = 0;

    for (const child of this._children) {
      if (!(child instanceof View) || isViewCollapsed(child)) {
        continue;
      }
      const childAvailW = isHorizontal
        ? Number.NaN
        : Number.isFinite(availW)
          ? Math.max(0, availW - child.marginLeft - child.marginRight)
          : Number.NaN;
      const childAvailH = isHorizontal
        ? Number.isFinite(availH)
          ? Math.max(0, availH - child.marginTop - child.marginBottom)
          : Number.NaN
        : Number.NaN;

      const measured = child._measure(childAvailW, childAvailH);
      const outerW = measured.width + child.marginLeft + child.marginRight;
      const outerH = measured.height + child.marginTop + child.marginBottom;

      if (isHorizontal) {
        mainTotal += outerW;
        if (outerH > crossMax) crossMax = outerH;
      } else {
        mainTotal += outerH;
        if (outerW > crossMax) crossMax = outerW;
      }
      count++;
    }

    if (count > 1) {
      mainTotal += gap * (count - 1);
    }

    return isHorizontal
      ? { width: mainTotal, height: crossMax }
      : { width: crossMax, height: mainTotal };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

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
        const availH = Math.max(0, innerH - child.marginTop - child.marginBottom);
        const explicitW = resolveDimensionPx(child.width, innerW);
        const explicitH = resolveDimensionPx(child.height, availH);
        const measured =
          explicitW === null || (explicitH === null && child.verticalAlignment !== 'stretch')
            ? child._measure(explicitW ?? Number.NaN, explicitH ?? availH)
            : null;

        const childW =
          explicitW !== null
            ? clampMinMax(explicitW, child.minWidth, child.maxWidth, innerW)
            : (measured?.width ?? 0);
        const childH =
          explicitH !== null
            ? clampMinMax(explicitH, child.minHeight, child.maxHeight, availH)
            : child.verticalAlignment === 'stretch'
              ? clampMinMax(availH, child.minHeight, child.maxHeight, availH)
              : (measured?.height ?? 0);

        const x = cursor + child.marginLeft;
        const y = alignChildY(padT, innerH, childH, child.marginTop, child.marginBottom, child.verticalAlignment);
        child._arrange(x, y, childW, childH);
        cursor += child.marginLeft + childW + child.marginRight;
      } else {
        const availW = Math.max(0, innerW - child.marginLeft - child.marginRight);
        const explicitW = resolveDimensionPx(child.width, availW);
        const explicitH = resolveDimensionPx(child.height, innerH);
        const measured =
          explicitH === null || (explicitW === null && child.horizontalAlignment !== 'stretch')
            ? child._measure(explicitW ?? availW, explicitH ?? Number.NaN)
            : null;

        const childW =
          explicitW !== null
            ? clampMinMax(explicitW, child.minWidth, child.maxWidth, availW)
            : child.horizontalAlignment === 'stretch'
              ? clampMinMax(availW, child.minWidth, child.maxWidth, availW)
              : (measured?.width ?? 0);
        const childH =
          explicitH !== null
            ? clampMinMax(explicitH, child.minHeight, child.maxHeight, innerH)
            : (measured?.height ?? 0);

        const x = alignChildX(padL, innerW, childW, child.marginLeft, child.marginRight, child.horizontalAlignment);
        const y = cursor + child.marginTop;
        child._arrange(x, y, childW, childH);
        cursor += child.marginTop + childH + child.marginBottom;
      }

      visibleIndex++;
    }
  }
}

orientationProperty.register(StackLayout);
