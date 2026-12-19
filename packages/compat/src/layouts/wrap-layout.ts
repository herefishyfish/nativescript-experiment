/**
 * `@nativescript/core`-compatible `WrapLayout`.
 * Backed by `org.nativescript.experiment.NsWrapLayout` on Android and pure-TS layout headlessly.
 */

import { Property } from '../properties.js';
import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  resolveEdgePx,
} from '../view.js';
import {
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  StandardLayoutUnit,
  StandardSabOpcode,
  markSabBuiltin,
} from '../sab-android.js';
import {
  AndroidLegacyOrientation,
  dipToAndroidPx,
  getAndroidExperimentNamespace,
} from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { isViewCollapsed } from './layout-utils.js';
import type { OrientationValue } from './stack-layout.js';

function parseWrapOrientation(value: string): OrientationValue {
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'vertical' || normalized === 'horizontal') {
    return normalized;
  }
  throw new Error(`Invalid orientation value: ${String(value)}`);
}

function resolveOptionalItemSize(value: unknown): number {
  if (value === undefined || value === null || value === '' || value === 'auto') {
    return Number.NaN;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
  }
  if (typeof value === 'object' && 'value' in (value as object)) {
    const v = (value as { value: number }).value;
    return Number.isFinite(v) && v >= 0 ? v : Number.NaN;
  }
  const trimmed = String(value).trim().toLowerCase();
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

export const itemWidthProperty = new Property<WrapLayout, any>({
  name: 'itemWidth',
  defaultValue: Number.NaN,
  affectsLayout: true,
  equalityComparer: Object.is,
  valueConverter: resolveOptionalItemSize,
});

export const itemHeightProperty = new Property<WrapLayout, any>({
  name: 'itemHeight',
  defaultValue: Number.NaN,
  affectsLayout: true,
  equalityComparer: Object.is,
  valueConverter: resolveOptionalItemSize,
});

export class WrapLayout extends LayoutBase {
  declare orientation: OrientationValue;
  declare itemWidth: any;
  declare itemHeight: any;

  private _lengths: number[] = [];

  protected override _getStandardSabSubtype(): number {
    return this.orientation === 'vertical'
      ? AndroidLegacyOrientation.VERTICAL
      : AndroidLegacyOrientation.HORIZONTAL;
  }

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
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this._nativeView as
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
    const itemW = resolveOptionalItemSize(this.itemWidth);
    const itemH = resolveOptionalItemSize(this.itemHeight);
    if (Number.isFinite(itemW) && itemW > 0) {
      native.setItemWidth?.(dipToAndroidPx(itemW, this._context));
    }
    if (Number.isFinite(itemH) && itemH > 0) {
      native.setItemHeight?.(dipToAndroidPx(itemH, this._context));
    }
  }

  [wrapOrientationProperty.setNative](value: OrientationValue): void {
    const orient =
      value === 'vertical'
        ? AndroidLegacyOrientation.VERTICAL
        : AndroidLegacyOrientation.HORIZONTAL;
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(this._sabNodeId, StandardLayoutI32Prop.ORIENTATION, orient);
      return;
    }
    const native = this._nativeView as { setOrientation?: (o: number) => void } | undefined;
    native?.setOrientation?.(orient);
  }

  [itemWidthProperty.setNative](value: any): void {
    const num = resolveOptionalItemSize(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (Number.isFinite(num) && num > 0) {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.WRAP_ITEM_WIDTH,
          num,
          StandardLayoutUnit.DIP,
        );
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.WRAP_ITEM_WIDTH,
          0,
          StandardLayoutUnit.AUTO,
        );
      }
      return;
    }
    const native = this._nativeView as { setItemWidth?: (w: number) => void } | undefined;
    native?.setItemWidth?.(
      Number.isFinite(num) && num > 0 ? dipToAndroidPx(num, this._context) : -1,
    );
  }

  [itemHeightProperty.setNative](value: any): void {
    const num = resolveOptionalItemSize(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (Number.isFinite(num) && num > 0) {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.WRAP_ITEM_HEIGHT,
          num,
          StandardLayoutUnit.DIP,
        );
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.WRAP_ITEM_HEIGHT,
          0,
          StandardLayoutUnit.AUTO,
        );
      }
      return;
    }
    const native = this._nativeView as { setItemHeight?: (h: number) => void } | undefined;
    native?.setItemHeight?.(
      Number.isFinite(num) && num > 0 ? dipToAndroidPx(num, this._context) : -1,
    );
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

    const availW = wMode === MEASURE_UNSPECIFIED ? Number.POSITIVE_INFINITY : Math.max(0, w - padX);
    const availH = hMode === MEASURE_UNSPECIFIED ? Number.POSITIVE_INFINITY : Math.max(0, h - padY);

    const effectiveItemW = resolveOptionalItemSize(this.itemWidth);
    const effectiveItemH = resolveOptionalItemSize(this.itemHeight);
    const hasFixedW = Number.isFinite(effectiveItemW) && effectiveItemW > 0;
    const hasFixedH = Number.isFinite(effectiveItemH) && effectiveItemH > 0;

    const childWSpec = hasFixedW
      ? makeMeasureSpec(effectiveItemW, MEASURE_EXACTLY)
      : wMode === MEASURE_UNSPECIFIED
        ? makeMeasureSpec(0, MEASURE_UNSPECIFIED)
        : makeMeasureSpec(Math.max(0, w - padX), MEASURE_AT_MOST);

    const childHSpec = hasFixedH
      ? makeMeasureSpec(effectiveItemH, MEASURE_EXACTLY)
      : hMode === MEASURE_UNSPECIFIED
        ? makeMeasureSpec(0, MEASURE_UNSPECIFIED)
        : makeMeasureSpec(Math.max(0, h - padY), MEASURE_AT_MOST);

    const isHorizontal = this.orientation === 'horizontal';
    const rowGap = this.rowGap || this.gap || 0;
    const colGap = this.columnGap || this.gap || 0;

    this._lengths.length = 0;

    let measureW = 0;
    let measureH = 0;

    if (isHorizontal) {
      let lineW = 0;
      let lineH = 0;
      let itemsInLine = 0;

      for (const child of this._children) {
        if (!(child instanceof View) || isViewCollapsed(child)) continue;
        const size = View.measureChild(this, child, childWSpec, childHSpec);
        const slotW = hasFixedW ? effectiveItemW : size.measuredWidth;
        const slotH = hasFixedH ? effectiveItemH : size.measuredHeight;

        const needed = itemsInLine > 0 ? lineW + colGap + slotW : slotW;
        if (itemsInLine > 0 && needed > availW) {
          this._lengths.push(lineH);
          if (lineW > measureW) measureW = lineW;
          measureH += lineH + rowGap;
          lineW = slotW;
          lineH = slotH;
          itemsInLine = 1;
        } else {
          lineW = needed;
          if (slotH > lineH) lineH = slotH;
          itemsInLine++;
        }
      }
      if (itemsInLine > 0) {
        this._lengths.push(lineH);
        if (lineW > measureW) measureW = lineW;
        measureH += lineH;
      }
    } else {
      let colW = 0;
      let colH = 0;
      let itemsInCol = 0;

      for (const child of this._children) {
        if (!(child instanceof View) || isViewCollapsed(child)) continue;
        const size = View.measureChild(this, child, childWSpec, childHSpec);
        const slotW = hasFixedW ? effectiveItemW : size.measuredWidth;
        const slotH = hasFixedH ? effectiveItemH : size.measuredHeight;

        const needed = itemsInCol > 0 ? colH + rowGap + slotH : slotH;
        if (itemsInCol > 0 && needed > availH) {
          this._lengths.push(colW);
          if (colH > measureH) measureH = colH;
          measureW += colW + colGap;
          colW = slotW;
          colH = slotH;
          itemsInCol = 1;
        } else {
          colH = needed;
          if (slotW > colW) colW = slotW;
          itemsInCol++;
        }
      }
      if (itemsInCol > 0) {
        this._lengths.push(colW);
        if (colH > measureH) measureH = colH;
        measureW += colW;
      }
    }

    const totalW = Math.min(Math.max(measureW + padX, this.effectiveMinWidth), this.effectiveMaxWidth);
    const totalH = Math.min(Math.max(measureH + padY, this.effectiveMinHeight), this.effectiveMaxHeight);

    const widthAndState = View.resolveSizeAndState(totalW, w, wMode, 0);
    const heightAndState = View.resolveSizeAndState(totalH, h, hMode, 0);
    this.setMeasuredDimension(widthAndState, heightAndState);
  }

  override onLayout(left: number, top: number, right: number, bottom: number): void {
    const padL = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const padT = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const padR = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const padB = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;

    const innerW = Math.max(0, right - left - padL - padR);
    const innerH = Math.max(0, bottom - top - padT - padB);

    const effectiveItemW = resolveOptionalItemSize(this.itemWidth);
    const effectiveItemH = resolveOptionalItemSize(this.itemHeight);
    const hasFixedW = Number.isFinite(effectiveItemW) && effectiveItemW > 0;
    const hasFixedH = Number.isFinite(effectiveItemH) && effectiveItemH > 0;
    const isHorizontal = this.orientation === 'horizontal';
    const rowGap = this.rowGap || this.gap || 0;
    const colGap = this.columnGap || this.gap || 0;

    if (isHorizontal) {
      let lineX = 0;
      let lineY = 0;
      let lineMaxH = 0;
      let itemsInLine = 0;

      for (const child of this._children) {
        if (!(child instanceof View)) continue;
        if (isViewCollapsed(child)) {
          child._zeroSubtreeRects();
          continue;
        }
        const childOuterW =
          child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
        const childOuterH =
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
        const slotW = hasFixedW ? effectiveItemW : childOuterW;
        const slotH = hasFixedH ? effectiveItemH : childOuterH;

        const needed = itemsInLine > 0 ? lineX + colGap + slotW : slotW;
        if (itemsInLine > 0 && needed > innerW) {
          lineY += lineMaxH + rowGap;
          lineX = 0;
          lineMaxH = 0;
          itemsInLine = 0;
        } else if (itemsInLine > 0) {
          lineX += colGap;
        }

        const layoutW = hasFixedW ? Math.min(slotW, childOuterW) : childOuterW;
        const layoutH = hasFixedH ? Math.min(slotH, childOuterH) : childOuterH;
        // When itemWidth/itemHeight is explicitly set, lay out inside the fixed cell if child has no explicit size
        const boxW = hasFixedW && child.effectiveWidth < 0 ? slotW : layoutW;
        const boxH = hasFixedH && child.effectiveHeight < 0 ? slotH : layoutH;
        View.layoutChild(this, child, padL + lineX, padT + lineY, padL + lineX + boxW, padT + lineY + boxH);

        lineX += slotW;
        if (slotH > lineMaxH) lineMaxH = slotH;
        itemsInLine++;
      }
    } else {
      let colX = 0;
      let colY = 0;
      let colMaxW = 0;
      let itemsInCol = 0;

      for (const child of this._children) {
        if (!(child instanceof View)) continue;
        if (isViewCollapsed(child)) {
          child._zeroSubtreeRects();
          continue;
        }
        const childOuterW =
          child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
        const childOuterH =
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
        const slotW = hasFixedW ? effectiveItemW : childOuterW;
        const slotH = hasFixedH ? effectiveItemH : childOuterH;

        const needed = itemsInCol > 0 ? colY + rowGap + slotH : slotH;
        if (itemsInCol > 0 && needed > innerH) {
          colX += colMaxW + colGap;
          colY = 0;
          colMaxW = 0;
          itemsInCol = 0;
        } else if (itemsInCol > 0) {
          colY += rowGap;
        }

        const layoutW = hasFixedW ? Math.min(slotW, childOuterW) : childOuterW;
        const layoutH = hasFixedH ? Math.min(slotH, childOuterH) : childOuterH;
        const boxW = hasFixedW && child.effectiveWidth < 0 ? slotW : layoutW;
        const boxH = hasFixedH && child.effectiveHeight < 0 ? slotH : layoutH;
        View.layoutChild(this, child, padL + colX, padT + colY, padL + colX + boxW, padT + colY + boxH);

        colY += slotH;
        if (slotW > colMaxW) colMaxW = slotW;
        itemsInCol++;
      }
    }
  }
}

wrapOrientationProperty.register(WrapLayout);
itemWidthProperty.register(WrapLayout);
itemHeightProperty.register(WrapLayout);
(WrapLayout.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.WRAP_LAYOUT;
markSabBuiltin(WrapLayout.prototype.createNativeView);
markSabBuiltin(WrapLayout.prototype.initNativeView);
