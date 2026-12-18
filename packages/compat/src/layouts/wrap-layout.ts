/**
 * `@nativescript/core`-compatible `WrapLayout`.
 * Backed by `org.nativescript.experiment.NsWrapLayout` on Android and pure-TS layout headlessly.
 */

import { Property } from '../properties.js';
import { View } from '../view.js';
import {
  AndroidLegacyOrientation,
  dipToAndroidPx,
  getAndroidExperimentNamespace,
} from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { isViewCollapsed } from './layout-utils.js';
import type { OrientationValue } from './stack-layout.js';

function parseWrapOrientation(value: string): OrientationValue {
  return value.trim().toLowerCase() === 'vertical' ? 'vertical' : 'horizontal';
}

function parseOptionalItemSize(value: string | number): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
  }
  const trimmed = value.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto') {
    return Number.NaN;
  }
  const parsed = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Number.NaN;
}

export const wrapOrientationProperty = new Property<WrapLayout, OrientationValue>({
  name: 'orientation',
  defaultValue: 'horizontal',
  affectsLayout: true,
  valueConverter: parseWrapOrientation,
});

export const itemWidthProperty = new Property<WrapLayout, number>({
  name: 'itemWidth',
  defaultValue: Number.NaN,
  affectsLayout: true,
  equalityComparer: Object.is,
  valueConverter: parseOptionalItemSize,
});

export const itemHeightProperty = new Property<WrapLayout, number>({
  name: 'itemHeight',
  defaultValue: Number.NaN,
  affectsLayout: true,
  equalityComparer: Object.is,
  valueConverter: parseOptionalItemSize,
});

export class WrapLayout extends LayoutBase {
  declare orientation: OrientationValue;
  declare itemWidth: number;
  declare itemHeight: number;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsWrapLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    const native = this.nativeViewProtected as
      | {
          setOrientation?: (o: number) => void;
          setItemWidth?: (w: number) => void;
          setItemHeight?: (h: number) => void;
        }
      | undefined;
    if (!native) return;
    native.setOrientation?.(
      this.orientation === 'vertical'
        ? AndroidLegacyOrientation.VERTICAL
        : AndroidLegacyOrientation.HORIZONTAL,
    );
    if (Number.isFinite(this.itemWidth) && this.itemWidth > 0) {
      native.setItemWidth?.(dipToAndroidPx(this.itemWidth, this._context));
    }
    if (Number.isFinite(this.itemHeight) && this.itemHeight > 0) {
      native.setItemHeight?.(dipToAndroidPx(this.itemHeight, this._context));
    }
  }

  [wrapOrientationProperty.setNative](value: OrientationValue): void {
    const native = this.nativeViewProtected as { setOrientation?: (o: number) => void } | undefined;
    native?.setOrientation?.(
      value === 'vertical'
        ? AndroidLegacyOrientation.VERTICAL
        : AndroidLegacyOrientation.HORIZONTAL,
    );
  }

  [itemWidthProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as { setItemWidth?: (w: number) => void } | undefined;
    native?.setItemWidth?.(
      Number.isFinite(value) && value > 0 ? dipToAndroidPx(value, this._context) : -1,
    );
  }

  [itemHeightProperty.setNative](value: number): void {
    const native = this.nativeViewProtected as { setItemHeight?: (h: number) => void } | undefined;
    native?.setItemHeight?.(
      Number.isFinite(value) && value > 0 ? dipToAndroidPx(value, this._context) : -1,
    );
  }

  private _runWrapPass(
    availW: number,
    availH: number,
    padL: number,
    padT: number,
    arrange: boolean,
  ): { width: number; height: number } {
    const fixedW = Number.isFinite(this.itemWidth) && this.itemWidth > 0 ? this.itemWidth : null;
    const fixedH = Number.isFinite(this.itemHeight) && this.itemHeight > 0 ? this.itemHeight : null;
    const rowGap = this.rowGap || this.gap || 0;
    const colGap = this.columnGap || this.gap || 0;

    if (this.orientation === 'horizontal') {
      let lineX = 0;
      let lineY = 0;
      let lineMaxH = 0;
      let maxW = 0;
      let itemsInLine = 0;

      for (const child of this._children) {
        if (!(child instanceof View)) continue;
        if (isViewCollapsed(child)) {
          if (arrange) child._zeroSubtreeRects();
          continue;
        }
        const measured =
          fixedW === null || fixedH === null ? child._measure(availW, availH) : null;
        const w = fixedW ?? measured?.width ?? 0;
        const h = fixedH ?? measured?.height ?? 0;
        const outerW = w + child.marginLeft + child.marginRight;
        const outerH = h + child.marginTop + child.marginBottom;

        const neededX = itemsInLine > 0 ? lineX + colGap + outerW : outerW;
        if (itemsInLine > 0 && Number.isFinite(availW) && neededX > availW) {
          if (lineX > maxW) maxW = lineX;
          lineY += lineMaxH + rowGap;
          lineX = 0;
          lineMaxH = 0;
          itemsInLine = 0;
        } else if (itemsInLine > 0) {
          lineX += colGap;
        }

        if (arrange) {
          child._arrange(padL + lineX + child.marginLeft, padT + lineY + child.marginTop, w, h);
        }

        lineX += outerW;
        if (outerH > lineMaxH) lineMaxH = outerH;
        itemsInLine++;
      }

      if (lineX > maxW) maxW = lineX;
      return { width: maxW, height: itemsInLine > 0 ? lineY + lineMaxH : lineY };
    }

    // Vertical orientation: flow top-to-bottom, wrap into columns left-to-right
    let colX = 0;
    let colY = 0;
    let colMaxW = 0;
    let maxH = 0;
    let itemsInCol = 0;

    for (const child of this._children) {
      if (!(child instanceof View)) continue;
      if (isViewCollapsed(child)) {
        if (arrange) child._zeroSubtreeRects();
        continue;
      }
      const measured =
        fixedW === null || fixedH === null ? child._measure(availW, availH) : null;
      const w = fixedW ?? measured?.width ?? 0;
      const h = fixedH ?? measured?.height ?? 0;
      const outerW = w + child.marginLeft + child.marginRight;
      const outerH = h + child.marginTop + child.marginBottom;

      const neededY = itemsInCol > 0 ? colY + rowGap + outerH : outerH;
      if (itemsInCol > 0 && Number.isFinite(availH) && neededY > availH) {
        if (colY > maxH) maxH = colY;
        colX += colMaxW + colGap;
        colY = 0;
        colMaxW = 0;
        itemsInCol = 0;
      } else if (itemsInCol > 0) {
        colY += rowGap;
      }

      if (arrange) {
        child._arrange(padL + colX + child.marginLeft, padT + colY + child.marginTop, w, h);
      }

      colY += outerH;
      if (outerW > colMaxW) colMaxW = outerW;
      itemsInCol++;
    }

    if (colY > maxH) maxH = colY;
    return { width: itemsInCol > 0 ? colX + colMaxW : colX, height: maxH };
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    return this._runWrapPass(availW, availH, 0, 0, false);
  }

  protected override _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);
    this._runWrapPass(innerW, innerH, padL, padT, true);
  }
}

wrapOrientationProperty.register(WrapLayout);
itemWidthProperty.register(WrapLayout);
itemHeightProperty.register(WrapLayout);
