/**
 * `@nativescript/core`-compatible `FlexboxLayout`.
 * Backed by `org.nativescript.experiment.NsFlexboxLayout` on Android and pure-TS Flexbox headlessly.
 * Zero MasonKit dependency.
 */

import { Property, booleanConverter, type UnsetValue } from '../properties.js';
import {
  View,
  alignContentProperty,
  alignItemsProperty,
  alignSelfProperty,
  flexBasisProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  justifyContentProperty,
  mapJustifyContent,
  orderProperty,
  resolveDimensionPx,
  type AlignContentValue,
  type AlignItemsValue,
  type AlignSelfValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type JustifyContentValue,
  type LengthValue,
  type ViewBase,
} from '../view.js';
import {
  dipToAndroidPx,
  getAndroidExperimentNamespace,
  mapAndroidAlignContent,
  mapAndroidAlignItems,
  mapAndroidAlignSelf,
  mapAndroidFlexDirection,
  mapAndroidFlexWrap,
} from './android-legacy.js';
import { LayoutBase } from './layout-base.js';
import { clampMinMax, isViewCollapsed } from './layout-utils.js';

export const flexWrapBeforeProperty = new Property<View, boolean>({
  name: 'flexWrapBefore',
  defaultValue: false,
  affectsLayout: true,
  valueConverter: booleanConverter,
});
flexWrapBeforeProperty.register(View);

export {
  alignContentProperty,
  alignItemsProperty,
  alignSelfProperty,
  flexBasisProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  justifyContentProperty,
  orderProperty,
};

interface FlexItem {
  view: View;
  order: number;
  index: number;
  wrapBefore: boolean;
  baseMain: number;
  finalMain: number;
  finalCross: number;
  explicitCross: number | null;
  mMainStart: number;
  mMainEnd: number;
  mCrossStart: number;
  mCrossEnd: number;
  flexGrow: number;
  flexShrink: number;
  alignSelf: AlignSelfValue;
}

function resolveEffectiveAlign(parentAlign: AlignItemsValue, selfAlign: AlignSelfValue): AlignItemsValue {
  if (selfAlign === 'auto') {
    return parentAlign;
  }
  return selfAlign;
}

export class FlexboxLayout extends LayoutBase {
  static getOrder(view: View): number {
    return view.order;
  }

  static setOrder(view: View, value: number): void {
    view.order = value;
  }

  static getFlexGrow(view: View): number {
    return view.flexGrow;
  }

  static setFlexGrow(view: View, value: number): void {
    view.flexGrow = value;
  }

  static getFlexShrink(view: View): number {
    return view.flexShrink;
  }

  static setFlexShrink(view: View, value: number): void {
    view.flexShrink = value;
  }

  static getFlexBasis(view: View): LengthValue {
    return view.flexBasis;
  }

  static setFlexBasis(view: View, value: LengthValue): void {
    view.flexBasis = value;
  }

  static getAlignSelf(view: View): AlignSelfValue {
    return view.alignSelf;
  }

  static setAlignSelf(view: View, value: AlignSelfValue): void {
    view.alignSelf = value;
  }

  static getFlexWrapBefore(view: View): boolean {
    return (view as View & { flexWrapBefore?: boolean }).flexWrapBefore ?? false;
  }

  static setFlexWrapBefore(view: View, value: boolean): void {
    (view as View & { flexWrapBefore?: boolean }).flexWrapBefore = value;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsFlexboxLayout;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  private _syncAndroidContainerProps(): void {
    if (this.kernelHost !== null) return;
    const native = this.nativeViewProtected as
      | {
          setFlexDirection?: (d: number) => void;
          setFlexWrap?: (w: number) => void;
          setJustifyContent?: (j: number) => void;
          setAlignItems?: (a: number) => void;
          setAlignContent?: (a: number) => void;
        }
      | undefined;
    if (!native) return;
    native.setFlexDirection?.(mapAndroidFlexDirection(this.flexDirection));
    native.setFlexWrap?.(mapAndroidFlexWrap(this.flexWrap));
    native.setJustifyContent?.(mapJustifyContent(this.justifyContent));
    native.setAlignItems?.(mapAndroidAlignItems(this.alignItems));
    native.setAlignContent?.(mapAndroidAlignContent(this.alignContent));
  }

  private _syncChildAndroidFlex(child: ViewBase): void {
    if (this.kernelHost !== null || !(child instanceof View)) return;
    const native = this.nativeViewProtected as
      | {
          setChildFlex?: (c: unknown, grow: number, shrink: number, alignSelf: number) => void;
          setChildOrder?: (c: unknown, order: number) => void;
          setChildFlexBasis?: (c: unknown, basisPx: number) => void;
        }
      | undefined;
    if (!native || child.nativeViewProtected === undefined) return;
    native.setChildFlex?.(
      child.nativeViewProtected,
      child.flexGrow,
      child.flexShrink,
      mapAndroidAlignSelf(child.alignSelf),
    );
    native.setChildOrder?.(child.nativeViewProtected, child.order);
    const basisDip = resolveDimensionPx(child.flexBasis, Number.NaN);
    native.setChildFlexBasis?.(
      child.nativeViewProtected,
      basisDip !== null ? dipToAndroidPx(basisDip, this._context) : -1,
    );
  }

  override initNativeView(): void {
    super.initNativeView();
    this._syncAndroidContainerProps();
  }

  [flexDirectionProperty.setNative](value: FlexDirectionValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[flexDirectionProperty.setNative](value);
      return;
    }
    const native = this.nativeViewProtected as { setFlexDirection?: (d: number) => void } | undefined;
    native?.setFlexDirection?.(mapAndroidFlexDirection(value));
  }

  [flexWrapProperty.setNative](value: FlexWrapValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[flexWrapProperty.setNative](value);
      return;
    }
    const native = this.nativeViewProtected as { setFlexWrap?: (w: number) => void } | undefined;
    native?.setFlexWrap?.(mapAndroidFlexWrap(value));
  }

  [justifyContentProperty.setNative](value: JustifyContentValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[justifyContentProperty.setNative](value);
      return;
    }
    const native = this.nativeViewProtected as { setJustifyContent?: (j: number) => void } | undefined;
    native?.setJustifyContent?.(mapJustifyContent(value));
  }

  [alignItemsProperty.setNative](value: AlignItemsValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[alignItemsProperty.setNative](value);
      return;
    }
    const native = this.nativeViewProtected as { setAlignItems?: (a: number) => void } | undefined;
    native?.setAlignItems?.(mapAndroidAlignItems(value));
  }

  [alignContentProperty.setNative](value: AlignContentValue): void {
    const native = this.nativeViewProtected as { setAlignContent?: (a: number) => void } | undefined;
    native?.setAlignContent?.(mapAndroidAlignContent(value));
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidFlex(child);
  }

  override _onChildLayoutPropChanged(child: ViewBase): void {
    this._syncChildAndroidFlex(child);
    this.requestLayout();
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    const dir = this.flexDirection;
    const isRow = dir === 'row' || dir === 'row-reverse';
    const mainGap = isRow ? this.columnGap || this.gap || 0 : this.rowGap || this.gap || 0;
    const crossGap = isRow ? this.rowGap || this.gap || 0 : this.columnGap || this.gap || 0;
    const wraps = this.flexWrap !== 'nowrap';
    const innerMain = isRow ? availW : availH;

    let lineMain = 0;
    let lineCross = 0;
    let maxMain = 0;
    let totalCross = 0;
    let lineItems = 0;
    let lines = 0;

    for (const child of this._children) {
      if (!(child instanceof View) || isViewCollapsed(child)) continue;
      const measured = child._measure(availW, availH);
      const outerMain = isRow
        ? measured.width + child.marginLeft + child.marginRight
        : measured.height + child.marginTop + child.marginBottom;
      const outerCross = isRow
        ? measured.height + child.marginTop + child.marginBottom
        : measured.width + child.marginLeft + child.marginRight;

      const wrapBefore = wraps && FlexboxLayout.getFlexWrapBefore(child);
      const needed = lineItems > 0 ? lineMain + mainGap + outerMain : outerMain;
      if (wraps && lineItems > 0 && (wrapBefore || (Number.isFinite(innerMain) && needed > innerMain))) {
        if (lineMain > maxMain) maxMain = lineMain;
        totalCross += lineCross;
        lines++;
        lineMain = outerMain;
        lineCross = outerCross;
        lineItems = 1;
      } else {
        lineMain = needed;
        if (outerCross > lineCross) lineCross = outerCross;
        lineItems++;
      }
    }

    if (lineItems > 0) {
      if (lineMain > maxMain) maxMain = lineMain;
      totalCross += lineCross;
      lines++;
    }
    if (lines > 1) {
      totalCross += crossGap * (lines - 1);
    }

    return isRow ? { width: maxMain, height: totalCross } : { width: totalCross, height: maxMain };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

    const dir = this.flexDirection;
    const isRow = dir === 'row' || dir === 'row-reverse';
    const isReverse = dir === 'row-reverse' || dir === 'column-reverse';
    const innerMain = isRow ? innerW : innerH;
    const innerCross = isRow ? innerH : innerW;
    const mainGap = isRow ? this.columnGap || this.gap || 0 : this.rowGap || this.gap || 0;
    const crossGap = isRow ? this.rowGap || this.gap || 0 : this.columnGap || this.gap || 0;

    // 1. Collect visible items and stable-sort by `order`
    const items: FlexItem[] = [];
    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i]!;
      if (!(child instanceof View)) continue;
      if (isViewCollapsed(child)) {
        child._zeroSubtreeRects();
        continue;
      }

      const explicitW = resolveDimensionPx(child.width, innerW);
      const explicitH = resolveDimensionPx(child.height, innerH);
      const explicitBasis = resolveDimensionPx(child.flexBasis, innerMain);
      const explicitMain = explicitBasis ?? (isRow ? explicitW : explicitH);
      const explicitCross = isRow ? explicitH : explicitW;

      const measured = child._measure(
        isRow ? (explicitMain ?? Number.NaN) : (explicitCross ?? innerW),
        isRow ? (explicitCross ?? innerH) : (explicitMain ?? Number.NaN),
      );

      const baseMain = explicitMain !== null ? explicitMain : isRow ? measured.width : measured.height;
      const baseCross = explicitCross !== null ? explicitCross : isRow ? measured.height : measured.width;

      items.push({
        view: child,
        order: child.order,
        index: i,
        wrapBefore: FlexboxLayout.getFlexWrapBefore(child),
        baseMain,
        finalMain: baseMain,
        finalCross: baseCross,
        explicitCross,
        mMainStart: isRow ? child.marginLeft : child.marginTop,
        mMainEnd: isRow ? child.marginRight : child.marginBottom,
        mCrossStart: isRow ? child.marginTop : child.marginLeft,
        mCrossEnd: isRow ? child.marginBottom : child.marginRight,
        flexGrow: Math.max(0, child.flexGrow),
        flexShrink: Math.max(0, child.flexShrink),
        alignSelf: child.alignSelf,
      });
    }

    if (items.length === 0) {
      return;
    }

    items.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.index - b.index));

    // 2. Break items into flex lines
    const wrap = this.flexWrap;
    const lines: FlexItem[][] = [];
    if (wrap === 'nowrap') {
      lines.push(items);
    } else {
      let currentLine: FlexItem[] = [];
      let currentMain = 0;
      for (const item of items) {
        const itemOuter = item.baseMain + item.mMainStart + item.mMainEnd;
        const needed = currentLine.length > 0 ? currentMain + mainGap + itemOuter : itemOuter;
        if (currentLine.length > 0 && (item.wrapBefore || needed > innerMain)) {
          lines.push(currentLine);
          currentLine = [item];
          currentMain = itemOuter;
        } else {
          currentLine.push(item);
          currentMain = needed;
        }
      }
      if (currentLine.length > 0) {
        lines.push(currentLine);
      }
      if (wrap === 'wrap-reverse') {
        lines.reverse();
      }
    }

    // 3. Resolve flexGrow/flexShrink and cross sizes per line
    const lineCrossSizes: number[] = [];
    for (const line of lines) {
      const count = line.length;
      const totalGaps = count > 1 ? mainGap * (count - 1) : 0;
      let usedMain = totalGaps;
      let totalGrow = 0;
      let totalShrinkScaled = 0;

      for (const item of line) {
        usedMain += item.baseMain + item.mMainStart + item.mMainEnd;
        totalGrow += item.flexGrow;
        totalShrinkScaled += item.flexShrink * Math.max(item.baseMain, 0);
      }

      const freeSpace = innerMain - usedMain;
      if (freeSpace > 0 && totalGrow > 0) {
        for (const item of line) {
          if (item.flexGrow > 0) {
            const grown = item.baseMain + (freeSpace * item.flexGrow) / totalGrow;
            item.finalMain = isRow
              ? clampMinMax(grown, item.view.minWidth, item.view.maxWidth, innerW)
              : clampMinMax(grown, item.view.minHeight, item.view.maxHeight, innerH);
          }
        }
      } else if (freeSpace < 0 && totalShrinkScaled > 0) {
        const overflow = -freeSpace;
        for (const item of line) {
          if (item.flexShrink > 0 && item.baseMain > 0) {
            const share = (item.flexShrink * item.baseMain) / totalShrinkScaled;
            const shrunk = Math.max(0, item.baseMain - overflow * share);
            item.finalMain = isRow
              ? clampMinMax(shrunk, item.view.minWidth, item.view.maxWidth, innerW)
              : clampMinMax(shrunk, item.view.minHeight, item.view.maxHeight, innerH);
          }
        }
      }

      let lineCross = 0;
      for (const item of line) {
        const outerCross = item.finalCross + item.mCrossStart + item.mCrossEnd;
        if (outerCross > lineCross) lineCross = outerCross;
      }
      lineCrossSizes.push(lineCross);
    }

    // Single-line container gives the sole line the entire innerCross
    if (lines.length === 1) {
      lineCrossSizes[0] = innerCross;
    }

    // 4. Distribute lines along cross axis using `alignContent`
    const totalCrossGaps = lines.length > 1 ? crossGap * (lines.length - 1) : 0;
    const usedCross = lineCrossSizes.reduce((acc, v) => acc + v, 0) + totalCrossGaps;
    const remainingCross = Math.max(0, innerCross - usedCross);

    let crossCursor = isRow ? padT : padL;
    let extraCrossGap = 0;
    if (lines.length > 1) {
      switch (this.alignContent) {
        case 'flex-end':
          crossCursor += remainingCross;
          break;
        case 'center':
          crossCursor += remainingCross / 2;
          break;
        case 'space-between':
          extraCrossGap = remainingCross / (lines.length - 1);
          break;
        case 'space-around': {
          const space = remainingCross / lines.length;
          crossCursor += space / 2;
          extraCrossGap = space;
          break;
        }
        case 'stretch': {
          const bonus = remainingCross / lines.length;
          for (let i = 0; i < lineCrossSizes.length; i++) {
            lineCrossSizes[i] = lineCrossSizes[i]! + bonus;
          }
          break;
        }
        case 'flex-start':
        default:
          break;
      }
    }

    // 5. Arrange each line along main and cross axes
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx]!;
      const lineCross = lineCrossSizes[lineIdx]!;
      const count = line.length;
      const totalGaps = count > 1 ? mainGap * (count - 1) : 0;

      // Apply cross-axis stretch for items without explicit cross dimension
      for (const item of line) {
        const align = resolveEffectiveAlign(this.alignItems, item.alignSelf);
        if (align === 'stretch' && item.explicitCross === null) {
          const stretched = Math.max(0, lineCross - item.mCrossStart - item.mCrossEnd);
          item.finalCross = isRow
            ? clampMinMax(stretched, item.view.minHeight, item.view.maxHeight, innerH)
            : clampMinMax(stretched, item.view.minWidth, item.view.maxWidth, innerW);
        }
      }

      let finalUsedMain = totalGaps;
      for (const item of line) {
        finalUsedMain += item.finalMain + item.mMainStart + item.mMainEnd;
      }
      const remainingMain = Math.max(0, innerMain - finalUsedMain);

      let mainCursor = isRow ? padL : padT;
      let extraMainGap = 0;
      switch (this.justifyContent) {
        case 'flex-end':
          mainCursor += remainingMain;
          break;
        case 'center':
          mainCursor += remainingMain / 2;
          break;
        case 'space-between':
          if (count > 1) extraMainGap = remainingMain / (count - 1);
          break;
        case 'space-around':
          if (count > 0) {
            const space = remainingMain / count;
            mainCursor += space / 2;
            extraMainGap = space;
          }
          break;
        case 'space-evenly':
          if (count > 0) {
            const space = remainingMain / (count + 1);
            mainCursor += space;
            extraMainGap = space;
          }
          break;
        case 'flex-start':
        default:
          break;
      }

      const ordered = isReverse ? line.slice().reverse() : line;
      for (let i = 0; i < ordered.length; i++) {
        const item = ordered[i]!;
        const align = resolveEffectiveAlign(this.alignItems, item.alignSelf);
        const mainPos = mainCursor + item.mMainStart;

        let crossPos = crossCursor + item.mCrossStart;
        const freeCross = lineCross - (item.finalCross + item.mCrossStart + item.mCrossEnd);
        if (align === 'flex-end') {
          crossPos += freeCross;
        } else if (align === 'center') {
          crossPos += freeCross / 2;
        }

        const x = isRow ? mainPos : crossPos;
        const y = isRow ? crossPos : mainPos;
        const w = isRow ? item.finalMain : item.finalCross;
        const h = isRow ? item.finalCross : item.finalMain;
        item.view._arrange(x, y, w, h);

        mainCursor += item.mMainStart + item.finalMain + item.mMainEnd;
        if (i + 1 < ordered.length) {
          mainCursor += mainGap + extraMainGap;
        }
      }

      crossCursor += lineCross + crossGap + extraCrossGap;
    }
  }
}

// FlexboxLayout defaults `flexDirection` to `'row'` when unset, preserving CssProperty precedence
// even when CSS explicitly sets `'column'` (which matches `View`'s default value).
const viewFlexDirDesc = Object.getOwnPropertyDescriptor(View.prototype, 'flexDirection');
if (viewFlexDirDesc) {
  Object.defineProperty(FlexboxLayout.prototype, 'flexDirection', {
    configurable: true,
    enumerable: true,
    get(this: FlexboxLayout): FlexDirectionValue {
      if (
        !flexDirectionProperty.isSet(this) &&
        !flexDirectionProperty.isLocalValueSet(this) &&
        !flexDirectionProperty.isCssValueSet(this)
      ) {
        return 'row';
      }
      return viewFlexDirDesc.get!.call(this) as FlexDirectionValue;
    },
    set(this: FlexboxLayout, value: FlexDirectionValue | UnsetValue): void {
      viewFlexDirDesc.set!.call(this, value);
      if (
        !flexDirectionProperty.isSet(this) &&
        !flexDirectionProperty.isLocalValueSet(this) &&
        !flexDirectionProperty.isCssValueSet(this)
      ) {
        const native = this.nativeViewProtected as
          | { setFlexDirection?: (d: number) => void }
          | undefined;
        native?.setFlexDirection?.(0);
      }
    },
  });
}
