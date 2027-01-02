/**
 * `@nativescript/core`-compatible `FlexboxLayout`.
 * Backed by `org.nativescript.experiment.NsFlexboxLayout` on Android and pure-TS
 * MeasureSpec Flexbox solver headlessly. Zero MasonKit dependency.
 */

import { Property, booleanConverter, type UnsetValue } from '../properties.js';
import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  MEASURED_HEIGHT_STATE_SHIFT,
  MEASURED_STATE_TOO_SMALL,
  View,
  alignContentProperty,
  alignItemsProperty,
  alignSelfProperty,
  flexBasisProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  getMeasureSpecMode,
  getMeasureSpecSize,
  justifyContentProperty,
  makeMeasureSpec,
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
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  StandardSabOpcode,
  mapStandardSabAlignContent,
  mapStandardSabAlignItems,
  mapStandardSabAlignSelf,
  mapStandardSabFlexDirection,
  mapStandardSabFlexWrap,
  mapStandardSabJustifyContent,
  markSabBuiltin,
} from '../sab-android.js';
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

export const flexWrapBeforeProperty = new Property<View, boolean>({
  name: 'flexWrapBefore',
  defaultValue: false,
  affectsLayout: true,
  valueConverter: booleanConverter,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target, 'flexWrapBefore'),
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

const MATCH_PARENT = -1;
const WRAP_CONTENT = -2;

class FlexLine {
  _left = Number.MAX_VALUE;
  _top = Number.MAX_VALUE;
  _right = Number.MAX_VALUE;
  _bottom = Number.MAX_VALUE;

  _mainSize = 0;
  _gapLengthInMainSize = 0;
  _crossSize = 0;
  _itemCount = 0;
  _goneItemCount = 0;
  _totalFlexGrow = 0;
  _totalFlexShrink = 0;
  _maxBaseline = 0;

  _indicesAlignSelfStretch: number[] = [];

  get mainSize(): number {
    return this._mainSize;
  }

  get crossSize(): number {
    return this._crossSize;
  }

  get itemCount(): number {
    return this._itemCount;
  }

  get layoutVisibleItemCount(): number {
    return this._itemCount - this._goneItemCount;
  }
}

interface FlexOrderEntry {
  index: number;
  order: number;
}

export class FlexboxLayout extends LayoutBase {
  private _reorderedIndices: number[] = [];
  private _orderCache: number[] = [];
  private _flexLines: FlexLine[] = [];
  private _childrenFrozen: boolean[] = [];
  private _measureChildren: View[] = [];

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

  static getBaseline(_child: View): number {
    return 0;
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
    if (this.kernelHost !== null || (this._sabNodeId !== 0 && !this._sabHosted)) return;
    const native = this._nativeView as
      | {
          applyContainerProps?: (
            dir: number,
            wrap: number,
            justify: number,
            alignItems: number,
            alignContent: number,
          ) => void;
          setFlexDirection?: (d: number) => void;
          setFlexWrap?: (w: number) => void;
          setJustifyContent?: (j: number) => void;
          setAlignItems?: (a: number) => void;
          setAlignContent?: (a: number) => void;
        }
      | undefined;
    if (!native) return;
    const dir = mapAndroidFlexDirection(this.flexDirection);
    const wrap = mapAndroidFlexWrap(this.flexWrap);
    const justify = mapJustifyContent(this.justifyContent);
    const alignItems = mapAndroidAlignItems(this.alignItems);
    const alignContent = mapAndroidAlignContent(this.alignContent);
    if (typeof native.applyContainerProps === 'function') {
      native.applyContainerProps(dir, wrap, justify, alignItems, alignContent);
      return;
    }
    native.setFlexDirection?.(dir);
    native.setFlexWrap?.(wrap);
    native.setJustifyContent?.(justify);
    native.setAlignItems?.(alignItems);
    native.setAlignContent?.(alignContent);
  }

  private _syncChildAndroidFlex(
    child: ViewBase,
    onlyIfNonDefault = false,
    changedProp?: string,
  ): void {
    if (this.kernelHost !== null || !(child instanceof View)) return;
    if (child._sabNodeId !== 0 && child._sabSession !== null) {
      const session = child._sabSession;
      const cid = child._sabNodeId;
      if (changedProp !== undefined) {
        switch (changedProp) {
          case 'flexGrow':
            session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_GROW, child.flexGrow);
            return;
          case 'flexShrink':
            session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_SHRINK, child.flexShrink);
            return;
          case 'flexBasis':
            session.setLengthF32(cid, StandardLayoutF32Prop.FLEX_BASIS, child.flexBasis);
            return;
          case 'alignSelf':
            session.setLayoutI32(cid, StandardLayoutI32Prop.ALIGN_SELF, mapStandardSabAlignSelf(child.alignSelf));
            return;
          case 'order':
            session.setLayoutI32(cid, StandardLayoutI32Prop.FLEX_ORDER, child.order);
            return;
          case 'flexWrapBefore':
            session.setLayoutI32(
              cid,
              StandardLayoutI32Prop.FLEX_WRAP_BEFORE,
              FlexboxLayout.getFlexWrapBefore(child) ? 1 : 0,
            );
            return;
          default:
            break;
        }
      }
      if (!onlyIfNonDefault) {
        session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_GROW, child.flexGrow);
        session.setLayoutF32(cid, StandardLayoutF32Prop.FLEX_SHRINK, child.flexShrink);
        session.setLengthF32(cid, StandardLayoutF32Prop.FLEX_BASIS, child.flexBasis);
        session.setLayoutI32(cid, StandardLayoutI32Prop.ALIGN_SELF, mapStandardSabAlignSelf(child.alignSelf));
      }
      if (!onlyIfNonDefault || child.order !== 0) {
        session.setLayoutI32(cid, StandardLayoutI32Prop.FLEX_ORDER, child.order);
      }
      const wrapBefore = FlexboxLayout.getFlexWrapBefore(child);
      if (!onlyIfNonDefault || wrapBefore) {
        session.setLayoutI32(cid, StandardLayoutI32Prop.FLEX_WRAP_BEFORE, wrapBefore ? 1 : 0);
      }
      return;
    }
    const native = this._nativeView as
      | {
          applyChildFlexAll?: (
            c: unknown,
            grow: number,
            shrink: number,
            alignSelf: number,
            order: number,
            basisPx: number,
            basisPercent: number,
            wrapBefore: boolean,
          ) => void;
          setChildFlex?: (c: unknown, grow: number, shrink: number, alignSelf: number) => void;
          setChildOrder?: (c: unknown, order: number) => void;
          setChildFlexBasis?: (c: unknown, basisPx: number) => void;
        }
      | undefined;
    if (!native || child._nativeView === undefined) return;
    const basisDip = resolveDimensionPx(child.flexBasis, Number.NaN);
    const basisPx = basisDip !== null ? dipToAndroidPx(basisDip, this._context) : -1;
    if (typeof native.applyChildFlexAll === 'function') {
      let basisPercent = -1;
      const rawBasis = child.flexBasis;
      if (typeof rawBasis === 'string' && rawBasis.trim().endsWith('%')) {
        const pct = Number.parseFloat(rawBasis.trim().slice(0, -1));
        if (Number.isFinite(pct) && pct >= 0) {
          basisPercent = pct / 100;
        }
      }
      native.applyChildFlexAll(
        child._nativeView,
        child.flexGrow,
        child.flexShrink,
        mapAndroidAlignSelf(child.alignSelf),
        child.order,
        basisPercent >= 0 ? -1 : basisPx,
        basisPercent,
        FlexboxLayout.getFlexWrapBefore(child),
      );
      return;
    }
    native.setChildFlex?.(
      child._nativeView,
      child.flexGrow,
      child.flexShrink,
      mapAndroidAlignSelf(child.alignSelf),
    );
    native.setChildOrder?.(child._nativeView, child.order);
    native.setChildFlexBasis?.(child._nativeView, basisPx);
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    this._syncAndroidContainerProps();
  }

  [flexDirectionProperty.setNative](value: FlexDirectionValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[flexDirectionProperty.setNative](value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.FLEX_DIRECTION,
        mapStandardSabFlexDirection(value),
      );
      return;
    }
    const native = this._nativeView as { setFlexDirection?: (d: number) => void } | undefined;
    native?.setFlexDirection?.(mapAndroidFlexDirection(value));
  }

  [flexWrapProperty.setNative](value: FlexWrapValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[flexWrapProperty.setNative](value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.FLEX_WRAP,
        mapStandardSabFlexWrap(value),
      );
      return;
    }
    const native = this._nativeView as { setFlexWrap?: (w: number) => void } | undefined;
    native?.setFlexWrap?.(mapAndroidFlexWrap(value));
  }

  [justifyContentProperty.setNative](value: JustifyContentValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[justifyContentProperty.setNative](value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.JUSTIFY_CONTENT,
        mapStandardSabJustifyContent(value),
      );
      return;
    }
    const native = this._nativeView as { setJustifyContent?: (j: number) => void } | undefined;
    native?.setJustifyContent?.(mapJustifyContent(value));
  }

  [alignItemsProperty.setNative](value: AlignItemsValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      super[alignItemsProperty.setNative](value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.ALIGN_ITEMS,
        mapStandardSabAlignItems(value),
      );
      return;
    }
    const native = this._nativeView as { setAlignItems?: (a: number) => void } | undefined;
    native?.setAlignItems?.(mapAndroidAlignItems(value));
  }

  [alignContentProperty.setNative](value: AlignContentValue): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.ALIGN_CONTENT,
        mapStandardSabAlignContent(value),
      );
      return;
    }
    const native = this._nativeView as { setAlignContent?: (a: number) => void } | undefined;
    native?.setAlignContent?.(mapAndroidAlignContent(value));
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    super._syncChildNativeLayoutParams(child);
    this._syncChildAndroidFlex(child, true);
  }

  override _onChildLayoutPropChanged(child: ViewBase, propName?: string): void {
    this._syncChildAndroidFlex(child, false, propName);
    this.requestLayout();
  }

  private get _effectiveColumnGap(): number {
    return this.columnGap || this.gap || 0;
  }

  private get _effectiveRowGap(): number {
    return this.rowGap || this.gap || 0;
  }

  private _collectMeasureChildren(): void {
    this._measureChildren.length = 0;
    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i];
      if (child instanceof View) {
        this._measureChildren.push(child);
      }
    }
  }

  private _isOrderChangedFromLastMeasurement(): boolean {
    const childCount = this._measureChildren.length;
    if (this._orderCache.length !== childCount) {
      return true;
    }
    for (let i = 0; i < childCount; i++) {
      const view = this._measureChildren[i];
      if (!view) continue;
      if (FlexboxLayout.getOrder(view) !== this._orderCache[i]) {
        return true;
      }
    }
    return false;
  }

  private _createReorderedIndices(): number[] {
    const childCount = this._measureChildren.length;
    const orders: FlexOrderEntry[] = [];
    for (let i = 0; i < childCount; i++) {
      orders.push({ index: i, order: FlexboxLayout.getOrder(this._measureChildren[i]!) });
    }
    orders.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.index - b.index));

    this._orderCache.length = 0;
    const reordered: number[] = new Array(childCount);
    for (let i = 0; i < childCount; i++) {
      const entry = orders[i]!;
      reordered[i] = entry.index;
      this._orderCache[entry.index] = entry.order;
    }
    return reordered;
  }

  private _getReorderedChildAt(index: number): View | null {
    if (index < 0 || index >= this._reorderedIndices.length) {
      return null;
    }
    return this._measureChildren[this._reorderedIndices[index]!] ?? null;
  }

  override onMeasure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    this._collectMeasureChildren();

    if (this._isOrderChangedFromLastMeasurement() || this._reorderedIndices.length !== this._measureChildren.length) {
      this._reorderedIndices = this._createReorderedIndices();
    }
    this._childrenFrozen = new Array<boolean>(this._measureChildren.length).fill(false);

    switch (this.flexDirection) {
      case 'row':
      case 'row-reverse':
        this._measureHorizontal(widthMeasureSpec, heightMeasureSpec);
        break;
      case 'column':
      case 'column-reverse':
        this._measureVertical(widthMeasureSpec, heightMeasureSpec);
        break;
      default:
        throw new Error(`Invalid value for the flex direction is set: ${String(this.flexDirection)}`);
    }

    this._childrenFrozen.length = 0;
  }

  private _measureHorizontal(widthMeasureSpec: number, heightMeasureSpec: number): void {
    const widthSize = getMeasureSpecSize(widthMeasureSpec);
    const widthMode = getMeasureSpecMode(widthMeasureSpec);
    const heightSize = getMeasureSpecSize(heightMeasureSpec);
    const heightMode = getMeasureSpecMode(heightMeasureSpec);

    let childState = 0;
    this._flexLines.length = 0;

    const childCount = this._measureChildren.length;
    const paddingStart = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const paddingEnd = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const paddingTop = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const paddingBottom = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;
    const colGap = this._effectiveColumnGap;

    let largestHeightInRow = 0;
    let flexLine = new FlexLine();
    let indexInFlexLine = 0;
    flexLine._mainSize = paddingStart + paddingEnd;

    const innerMainForBasis =
      widthMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, widthSize - paddingStart - paddingEnd);

    for (let i = 0; i < childCount; i++) {
      const child = this._getReorderedChildAt(i);
      if (child === null) {
        this._addFlexLineIfLastFlexItem(i, childCount, flexLine);
        continue;
      }
      if (child.isCollapsed) {
        child._zeroSubtreeRects();
        flexLine._itemCount++;
        flexLine._goneItemCount++;
        this._addFlexLineIfLastFlexItem(i, childCount, flexLine);
        continue;
      }

      child._updateEffectiveLayoutValues(widthSize, widthMode, heightSize, heightMode);
      if (FlexboxLayout.getAlignSelf(child) === 'stretch') {
        flexLine._indicesAlignSelfStretch.push(i);
      }

      let childWidth = child.effectiveWidth;
      const basisPx = resolveDimensionPx(child.flexBasis, innerMainForBasis);
      if (basisPx !== null) {
        childWidth = Math.round(basisPx);
      }

      const childWidthMeasureSpec = FlexboxLayout._getFlexChildMeasureSpec(
        widthMeasureSpec,
        paddingStart + paddingEnd + child.effectiveMarginLeft + child.effectiveMarginRight,
        childWidth < 0 ? WRAP_CONTENT : childWidth,
      );
      const childHeightMeasureSpec = FlexboxLayout._getFlexChildMeasureSpec(
        heightMeasureSpec,
        paddingTop + paddingBottom + child.effectiveMarginTop + child.effectiveMarginBottom,
        child.effectiveHeight < 0 ? WRAP_CONTENT : child.effectiveHeight,
      );

      child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
      this._checkSizeConstraints(child);

      childState = View.combineMeasuredStates(childState, child.getMeasuredState());
      const childOuterH =
        child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
      largestHeightInRow = Math.max(largestHeightInRow, childOuterH);

      const childOuterW =
        child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      if (
        this._isWrapRequired(
          child,
          widthMode,
          widthSize,
          flexLine._mainSize,
          childOuterW,
          i,
          indexInFlexLine,
        )
      ) {
        if (flexLine.layoutVisibleItemCount > 0) {
          this._addFlexLine(flexLine);
        }
        flexLine = new FlexLine();
        flexLine._itemCount = 1;
        flexLine._mainSize = paddingStart + paddingEnd;
        largestHeightInRow = childOuterH;
        indexInFlexLine = 0;
        if (FlexboxLayout.getAlignSelf(child) === 'stretch') {
          flexLine._indicesAlignSelfStretch.push(i);
        }
      } else {
        flexLine._itemCount++;
        indexInFlexLine++;
      }

      flexLine._mainSize += childOuterW;
      flexLine._totalFlexGrow += FlexboxLayout.getFlexGrow(child);
      flexLine._totalFlexShrink += FlexboxLayout.getFlexShrink(child);
      flexLine._crossSize = Math.max(flexLine._crossSize, largestHeightInRow);

      if (colGap > 0 && this._hasPrecedingViews(i, indexInFlexLine)) {
        flexLine._mainSize += colGap;
        flexLine._gapLengthInMainSize += colGap;
      }

      if (this.flexWrap !== 'wrap-reverse') {
        flexLine._maxBaseline = Math.max(
          flexLine._maxBaseline,
          FlexboxLayout.getBaseline(child) + child.effectiveMarginTop,
        );
      } else {
        flexLine._maxBaseline = Math.max(
          flexLine._maxBaseline,
          child.getMeasuredHeight() - FlexboxLayout.getBaseline(child) + child.effectiveMarginBottom,
        );
      }
      this._addFlexLineIfLastFlexItem(i, childCount, flexLine);
    }

    this._determineMainSize(this.flexDirection, widthMeasureSpec, heightMeasureSpec);

    if (this.alignItems === 'baseline') {
      let viewIndex = 0;
      for (const fl of this._flexLines) {
        let largestHeightInLine = 0;
        for (let i = viewIndex; i < viewIndex + fl._itemCount; i++) {
          const child = this._getReorderedChildAt(i);
          if (!child || child.isCollapsed) continue;
          if (this.flexWrap !== 'wrap-reverse') {
            const marginTop = Math.max(
              fl._maxBaseline - FlexboxLayout.getBaseline(child),
              child.effectiveMarginTop,
            );
            largestHeightInLine = Math.max(
              largestHeightInLine,
              child.getMeasuredHeight() + marginTop + child.effectiveMarginBottom,
            );
          } else {
            const marginBottom = Math.max(
              fl._maxBaseline - child.getMeasuredHeight() + FlexboxLayout.getBaseline(child),
              child.effectiveMarginBottom,
            );
            largestHeightInLine = Math.max(
              largestHeightInLine,
              child.getMeasuredHeight() + child.effectiveMarginTop + marginBottom,
            );
          }
        }
        fl._crossSize = largestHeightInLine;
        viewIndex += fl.itemCount;
      }
    }

    this._determineCrossSize(
      this.flexDirection,
      widthMeasureSpec,
      heightMeasureSpec,
      paddingTop + paddingBottom,
    );
    this._stretchViews(this.flexDirection, this.alignItems);
    this._setMeasuredDimensionForFlex(
      this.flexDirection,
      widthMeasureSpec,
      heightMeasureSpec,
      childState,
    );
  }

  private _measureVertical(widthMeasureSpec: number, heightMeasureSpec: number): void {
    const widthSize = getMeasureSpecSize(widthMeasureSpec);
    const widthMode = getMeasureSpecMode(widthMeasureSpec);
    const heightSize = getMeasureSpecSize(heightMeasureSpec);
    const heightMode = getMeasureSpecMode(heightMeasureSpec);

    let childState = 0;
    this._flexLines.length = 0;

    const childCount = this._measureChildren.length;
    const paddingLeft = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const paddingRight = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const paddingTop = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const paddingBottom = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;
    const rowGap = this._effectiveRowGap;

    let largestWidthInColumn = 0;
    let flexLine = new FlexLine();
    flexLine._mainSize = paddingTop + paddingBottom;
    let indexInFlexLine = 0;

    const innerMainForBasis =
      heightMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, heightSize - paddingTop - paddingBottom);

    for (let i = 0; i < childCount; i++) {
      const child = this._getReorderedChildAt(i);
      if (child === null) {
        this._addFlexLineIfLastFlexItem(i, childCount, flexLine);
        continue;
      }
      if (child.isCollapsed) {
        child._zeroSubtreeRects();
        flexLine._itemCount++;
        flexLine._goneItemCount++;
        this._addFlexLineIfLastFlexItem(i, childCount, flexLine);
        continue;
      }

      child._updateEffectiveLayoutValues(widthSize, widthMode, heightSize, heightMode);
      if (FlexboxLayout.getAlignSelf(child) === 'stretch') {
        flexLine._indicesAlignSelfStretch.push(i);
      }

      let childHeight = child.effectiveHeight;
      const basisPx = resolveDimensionPx(child.flexBasis, innerMainForBasis);
      if (basisPx !== null) {
        childHeight = Math.round(basisPx);
      }

      const childWidthMeasureSpec = FlexboxLayout._getFlexChildMeasureSpec(
        widthMeasureSpec,
        paddingLeft + paddingRight + child.effectiveMarginLeft + child.effectiveMarginRight,
        child.effectiveWidth < 0 ? WRAP_CONTENT : child.effectiveWidth,
      );
      const childHeightMeasureSpec = FlexboxLayout._getFlexChildMeasureSpec(
        heightMeasureSpec,
        paddingTop + paddingBottom + child.effectiveMarginTop + child.effectiveMarginBottom,
        childHeight < 0 ? WRAP_CONTENT : childHeight,
      );

      child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
      this._checkSizeConstraints(child);

      childState = View.combineMeasuredStates(childState, child.getMeasuredState());
      const childOuterW =
        child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      largestWidthInColumn = Math.max(largestWidthInColumn, childOuterW);

      const childOuterH =
        child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
      if (
        this._isWrapRequired(
          child,
          heightMode,
          heightSize,
          flexLine._mainSize,
          childOuterH,
          i,
          indexInFlexLine,
        )
      ) {
        if (flexLine.layoutVisibleItemCount > 0) {
          this._addFlexLine(flexLine);
        }
        flexLine = new FlexLine();
        flexLine._itemCount = 1;
        flexLine._mainSize = paddingTop + paddingBottom;
        largestWidthInColumn = childOuterW;
        indexInFlexLine = 0;
        if (FlexboxLayout.getAlignSelf(child) === 'stretch') {
          flexLine._indicesAlignSelfStretch.push(i);
        }
      } else {
        flexLine._itemCount++;
        indexInFlexLine++;
      }

      flexLine._mainSize += childOuterH;
      flexLine._totalFlexGrow += FlexboxLayout.getFlexGrow(child);
      flexLine._totalFlexShrink += FlexboxLayout.getFlexShrink(child);
      flexLine._crossSize = Math.max(flexLine._crossSize, largestWidthInColumn);

      if (rowGap > 0 && this._hasPrecedingViews(i, indexInFlexLine)) {
        flexLine._mainSize += rowGap;
        flexLine._gapLengthInMainSize += rowGap;
      }

      this._addFlexLineIfLastFlexItem(i, childCount, flexLine);
    }

    this._determineMainSize(this.flexDirection, widthMeasureSpec, heightMeasureSpec);
    this._determineCrossSize(
      this.flexDirection,
      widthMeasureSpec,
      heightMeasureSpec,
      paddingLeft + paddingRight,
    );
    this._stretchViews(this.flexDirection, this.alignItems);
    this._setMeasuredDimensionForFlex(
      this.flexDirection,
      widthMeasureSpec,
      heightMeasureSpec,
      childState,
    );
  }

  private _checkSizeConstraints(view: View): void {
    let needsMeasure = false;
    let childWidth = view.getMeasuredWidth();
    let childHeight = view.getMeasuredHeight();

    const minWidth = view.effectiveMinWidth;
    view.effectiveMinWidth = 0;
    if (childWidth < minWidth) {
      needsMeasure = true;
      childWidth = minWidth;
    } else if (childWidth > view.effectiveMaxWidth) {
      needsMeasure = true;
      childWidth = view.effectiveMaxWidth;
    }

    const minHeight = view.effectiveMinHeight;
    view.effectiveMinHeight = 0;
    if (childHeight < minHeight) {
      needsMeasure = true;
      childHeight = minHeight;
    } else if (childHeight > view.effectiveMaxHeight) {
      needsMeasure = true;
      childHeight = view.effectiveMaxHeight;
    }

    if (needsMeasure) {
      view.measure(
        makeMeasureSpec(childWidth, MEASURE_EXACTLY),
        makeMeasureSpec(childHeight, MEASURE_EXACTLY),
      );
    }
    view.effectiveMinWidth = minWidth;
    view.effectiveMinHeight = minHeight;
  }

  private _addFlexLineIfLastFlexItem(
    childIndex: number,
    childCount: number,
    flexLine: FlexLine,
  ): void {
    if (childIndex === childCount - 1 && flexLine.layoutVisibleItemCount !== 0) {
      this._addFlexLine(flexLine);
    }
  }

  private _addFlexLine(flexLine: FlexLine): void {
    this._flexLines.push(flexLine);
  }

  private _determineMainSize(
    flexDirection: FlexDirectionValue,
    widthMeasureSpec: number,
    heightMeasureSpec: number,
  ): void {
    let mainSize: number;
    let paddingAlongMainAxis: number;

    switch (flexDirection) {
      case 'row':
      case 'row-reverse': {
        const widthMode = getMeasureSpecMode(widthMeasureSpec);
        const widthSize = getMeasureSpecSize(widthMeasureSpec);
        mainSize = widthMode === MEASURE_EXACTLY ? widthSize : this._getLargestMainSize();
        paddingAlongMainAxis =
          this.effectivePaddingLeft +
          this.effectivePaddingRight +
          this.effectiveBorderLeftWidth +
          this.effectiveBorderRightWidth;
        break;
      }
      case 'column':
      case 'column-reverse': {
        const heightMode = getMeasureSpecMode(heightMeasureSpec);
        const heightSize = getMeasureSpecSize(heightMeasureSpec);
        mainSize = heightMode === MEASURE_EXACTLY ? heightSize : this._getLargestMainSize();
        paddingAlongMainAxis =
          this.effectivePaddingTop +
          this.effectivePaddingBottom +
          this.effectiveBorderTopWidth +
          this.effectiveBorderBottomWidth;
        break;
      }
      default:
        throw new Error(`Invalid flex direction: ${String(flexDirection)}`);
    }

    let childIndex = 0;
    for (const flexLine of this._flexLines) {
      if (flexLine._mainSize < mainSize) {
        childIndex = this._expandFlexItems(
          flexLine,
          flexDirection,
          mainSize,
          paddingAlongMainAxis,
          childIndex,
        );
      } else {
        childIndex = this._shrinkFlexItems(
          flexLine,
          flexDirection,
          mainSize,
          paddingAlongMainAxis,
          childIndex,
        );
      }
    }
  }

  private _expandFlexItems(
    flexLine: FlexLine,
    flexDirection: FlexDirectionValue,
    maxMainSize: number,
    paddingAlongMainAxis: number,
    startIndex: number,
  ): number {
    let childIndex = startIndex;
    if (flexLine._totalFlexGrow <= 0 || maxMainSize < flexLine._mainSize) {
      return childIndex + flexLine._itemCount;
    }
    const sizeBeforeExpand = flexLine._mainSize;
    let needsReexpand = false;
    const pendingSpace = maxMainSize - flexLine._mainSize;
    const unitSpace = pendingSpace / flexLine._totalFlexGrow;
    flexLine._mainSize = paddingAlongMainAxis + flexLine._gapLengthInMainSize;
    let accumulatedRoundError = 0;

    for (let i = 0; i < flexLine._itemCount; i++) {
      const child = this._getReorderedChildAt(childIndex);
      if (child === null) {
        continue;
      }
      if (child.isCollapsed) {
        childIndex++;
        continue;
      }

      if (this._isMainAxisDirectionHorizontal(flexDirection)) {
        if (!this._childrenFrozen[childIndex]) {
          const flexGrow = FlexboxLayout.getFlexGrow(child);
          const rawCalculatedWidth =
            child.getMeasuredWidth() + unitSpace * flexGrow + accumulatedRoundError;
          let roundedCalculatedWidth = Math.round(rawCalculatedWidth);
          if (roundedCalculatedWidth > child.effectiveMaxWidth) {
            needsReexpand = true;
            roundedCalculatedWidth = child.effectiveMaxWidth;
            this._childrenFrozen[childIndex] = true;
            flexLine._totalFlexGrow -= flexGrow;
          } else {
            accumulatedRoundError = rawCalculatedWidth - roundedCalculatedWidth;
          }
          child.measure(
            makeMeasureSpec(roundedCalculatedWidth, MEASURE_EXACTLY),
            makeMeasureSpec(child.getMeasuredHeight(), MEASURE_EXACTLY),
          );
        }
        flexLine._mainSize +=
          child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      } else {
        if (!this._childrenFrozen[childIndex]) {
          const flexGrow = FlexboxLayout.getFlexGrow(child);
          const rawCalculatedHeight =
            child.getMeasuredHeight() + unitSpace * flexGrow + accumulatedRoundError;
          let roundedCalculatedHeight = Math.round(rawCalculatedHeight);
          if (roundedCalculatedHeight > child.effectiveMaxHeight) {
            needsReexpand = true;
            roundedCalculatedHeight = child.effectiveMaxHeight;
            this._childrenFrozen[childIndex] = true;
            flexLine._totalFlexGrow -= flexGrow;
          } else {
            accumulatedRoundError = rawCalculatedHeight - roundedCalculatedHeight;
          }
          child.measure(
            makeMeasureSpec(child.getMeasuredWidth(), MEASURE_EXACTLY),
            makeMeasureSpec(roundedCalculatedHeight, MEASURE_EXACTLY),
          );
        }
        flexLine._mainSize +=
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
      }
      childIndex++;
    }

    if (needsReexpand && sizeBeforeExpand !== flexLine._mainSize) {
      this._expandFlexItems(flexLine, flexDirection, maxMainSize, paddingAlongMainAxis, startIndex);
    }

    return childIndex;
  }

  private _shrinkFlexItems(
    flexLine: FlexLine,
    flexDirection: FlexDirectionValue,
    maxMainSize: number,
    paddingAlongMainAxis: number,
    startIndex: number,
  ): number {
    let childIndex = startIndex;
    const sizeBeforeShrink = flexLine._mainSize;
    if (flexLine._totalFlexShrink <= 0 || maxMainSize > flexLine._mainSize) {
      return childIndex + flexLine._itemCount;
    }
    let needsReshrink = false;
    const unitShrink = (flexLine._mainSize - maxMainSize) / flexLine._totalFlexShrink;
    let accumulatedRoundError = 0;
    flexLine._mainSize = paddingAlongMainAxis + flexLine._gapLengthInMainSize;

    for (let i = 0; i < flexLine._itemCount; i++) {
      const child = this._getReorderedChildAt(childIndex);
      if (child === null) {
        continue;
      }
      if (child.isCollapsed) {
        childIndex++;
        continue;
      }

      if (this._isMainAxisDirectionHorizontal(flexDirection)) {
        if (!this._childrenFrozen[childIndex]) {
          const flexShrink = FlexboxLayout.getFlexShrink(child);
          const rawCalculatedWidth =
            child.getMeasuredWidth() - unitShrink * flexShrink + accumulatedRoundError;
          let roundedCalculatedWidth = Math.round(rawCalculatedWidth);
          const minWidth = child.effectiveMinWidth;
          child.effectiveMinWidth = 0;
          if (roundedCalculatedWidth < minWidth) {
            needsReshrink = true;
            roundedCalculatedWidth = minWidth;
            this._childrenFrozen[childIndex] = true;
            flexLine._totalFlexShrink -= flexShrink;
          } else {
            accumulatedRoundError = rawCalculatedWidth - roundedCalculatedWidth;
          }

          const childWidthMeasureSpec = makeMeasureSpec(
            Math.max(0, roundedCalculatedWidth),
            MEASURE_EXACTLY,
          );
          const childHeightMeasureSpec = FlexboxLayout._getFlexChildMeasureSpec(
            this._currentHeightMeasureSpec,
            this.effectivePaddingTop +
              this.effectivePaddingBottom +
              this.effectiveBorderTopWidth +
              this.effectiveBorderBottomWidth +
              child.effectiveMarginTop +
              child.effectiveMarginBottom,
            child.effectiveHeight < 0 ? WRAP_CONTENT : child.effectiveHeight,
          );

          child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
          child.effectiveMinWidth = minWidth;
          flexLine._crossSize = Math.max(
            flexLine._crossSize,
            child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom,
          );
        }
        flexLine._mainSize +=
          child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      } else {
        if (!this._childrenFrozen[childIndex]) {
          const flexShrink = FlexboxLayout.getFlexShrink(child);
          const rawCalculatedHeight =
            child.getMeasuredHeight() - unitShrink * flexShrink + accumulatedRoundError;
          let roundedCalculatedHeight = Math.round(rawCalculatedHeight);
          const minHeight = child.effectiveMinHeight;
          child.effectiveMinHeight = 0;
          if (roundedCalculatedHeight < minHeight) {
            needsReshrink = true;
            roundedCalculatedHeight = minHeight;
            this._childrenFrozen[childIndex] = true;
            flexLine._totalFlexShrink -= flexShrink;
          } else {
            accumulatedRoundError = rawCalculatedHeight - roundedCalculatedHeight;
          }
          child.measure(
            makeMeasureSpec(child.getMeasuredWidth(), MEASURE_EXACTLY),
            makeMeasureSpec(Math.max(0, roundedCalculatedHeight), MEASURE_EXACTLY),
          );
          child.effectiveMinHeight = minHeight;
        }
        flexLine._mainSize +=
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
      }
      childIndex++;
    }

    if (needsReshrink && sizeBeforeShrink !== flexLine._mainSize) {
      this._shrinkFlexItems(flexLine, flexDirection, maxMainSize, paddingAlongMainAxis, startIndex);
    }

    return childIndex;
  }

  private _determineCrossSize(
    flexDirection: FlexDirectionValue,
    widthMeasureSpec: number,
    heightMeasureSpec: number,
    paddingAlongCrossAxis: number,
  ): void {
    let mode: number;
    let size: number;
    switch (flexDirection) {
      case 'row':
      case 'row-reverse':
        mode = getMeasureSpecMode(heightMeasureSpec);
        size = getMeasureSpecSize(heightMeasureSpec);
        break;
      case 'column':
      case 'column-reverse':
        mode = getMeasureSpecMode(widthMeasureSpec);
        size = getMeasureSpecSize(widthMeasureSpec);
        break;
      default:
        throw new Error(`Invalid flex direction: ${String(flexDirection)}`);
    }

    if (mode === MEASURE_EXACTLY) {
      const totalCrossSize = this._getSumOfCrossSize() + paddingAlongCrossAxis;
      if (this._flexLines.length === 1) {
        this._flexLines[0]!._crossSize = Math.max(0, size - paddingAlongCrossAxis);
      } else if (this._flexLines.length >= 2 && totalCrossSize < size) {
        switch (this.alignContent) {
          case 'stretch': {
            const freeSpaceUnit = (size - totalCrossSize) / this._flexLines.length;
            let accumulatedError = 0;
            for (let i = 0; i < this._flexLines.length; i++) {
              const flexLine = this._flexLines[i]!;
              let newCrossSizeAsFloat = flexLine._crossSize + freeSpaceUnit;
              if (i === this._flexLines.length - 1) {
                newCrossSizeAsFloat += accumulatedError;
                accumulatedError = 0;
              }
              let newCrossSize = Math.round(newCrossSizeAsFloat);
              accumulatedError += newCrossSizeAsFloat - newCrossSize;
              if (accumulatedError > 1) {
                newCrossSize += 1;
                accumulatedError -= 1;
              } else if (accumulatedError < -1) {
                newCrossSize -= 1;
                accumulatedError += 1;
              }
              flexLine._crossSize = newCrossSize;
            }
            break;
          }
          case 'space-around': {
            const spaceTopAndBottom = (size - totalCrossSize) / (this._flexLines.length * 2);
            const newFlexLines: FlexLine[] = [];
            const dummy = new FlexLine();
            dummy._crossSize = spaceTopAndBottom;
            for (const flexLine of this._flexLines) {
              newFlexLines.push(dummy);
              newFlexLines.push(flexLine);
              newFlexLines.push(dummy);
            }
            this._flexLines = newFlexLines;
            break;
          }
          case 'space-between': {
            const spaceBetween = (size - totalCrossSize) / (this._flexLines.length - 1);
            let accumulatedError = 0;
            const newFlexLines: FlexLine[] = [];
            for (let i = 0; i < this._flexLines.length; i++) {
              newFlexLines.push(this._flexLines[i]!);
              if (i !== this._flexLines.length - 1) {
                const dummy = new FlexLine();
                if (i === this._flexLines.length - 2) {
                  dummy._crossSize = Math.round(spaceBetween + accumulatedError);
                  accumulatedError = 0;
                } else {
                  dummy._crossSize = Math.round(spaceBetween);
                }
                accumulatedError += spaceBetween - dummy._crossSize;
                if (accumulatedError > 1) {
                  dummy._crossSize += 1;
                  accumulatedError -= 1;
                } else if (accumulatedError < -1) {
                  dummy._crossSize -= 1;
                  accumulatedError += 1;
                }
                newFlexLines.push(dummy);
              }
            }
            this._flexLines = newFlexLines;
            break;
          }
          case 'center': {
            const space = (size - totalCrossSize) / 2;
            const newFlexLines: FlexLine[] = [];
            const dummy = new FlexLine();
            dummy._crossSize = space;
            for (let i = 0; i < this._flexLines.length; i++) {
              if (i === 0) newFlexLines.push(dummy);
              newFlexLines.push(this._flexLines[i]!);
              if (i === this._flexLines.length - 1) newFlexLines.push(dummy);
            }
            this._flexLines = newFlexLines;
            break;
          }
          case 'flex-end': {
            const dummy = new FlexLine();
            dummy._crossSize = size - totalCrossSize;
            this._flexLines.unshift(dummy);
            break;
          }
          case 'flex-start':
          default:
            break;
        }
      }
    }
  }

  private _stretchViews(flexDirection: FlexDirectionValue, alignItems: AlignItemsValue): void {
    if (alignItems === 'stretch') {
      let viewIndex = 0;
      for (const flexLine of this._flexLines) {
        for (let i = 0; i < flexLine._itemCount; i++, viewIndex++) {
          const view = this._getReorderedChildAt(viewIndex);
          if (!view || view.isCollapsed) continue;
          const alignSelf = FlexboxLayout.getAlignSelf(view);
          if (alignSelf !== 'auto' && alignSelf !== 'stretch') {
            continue;
          }
          if (flexDirection === 'row' || flexDirection === 'row-reverse') {
            this._stretchViewVertically(view, flexLine._crossSize);
          } else {
            this._stretchViewHorizontally(view, flexLine._crossSize);
          }
        }
      }
    } else {
      for (const flexLine of this._flexLines) {
        for (const index of flexLine._indicesAlignSelfStretch) {
          const view = this._getReorderedChildAt(index);
          if (!view || view.isCollapsed) continue;
          if (flexDirection === 'row' || flexDirection === 'row-reverse') {
            this._stretchViewVertically(view, flexLine._crossSize);
          } else {
            this._stretchViewHorizontally(view, flexLine._crossSize);
          }
        }
      }
    }
  }

  private _stretchViewVertically(view: View, crossSize: number): void {
    const newHeight = Math.max(
      0,
      crossSize - view.effectiveMarginTop - view.effectiveMarginBottom,
    );
    const originalMeasuredWidth = view.getMeasuredWidth();
    let childWidthMeasureSpec = FlexboxLayout._getFlexChildMeasureSpec(
      this._currentWidthMeasureSpec,
      this.effectivePaddingLeft +
        this.effectivePaddingRight +
        this.effectiveBorderLeftWidth +
        this.effectiveBorderRightWidth +
        view.effectiveMarginLeft +
        view.effectiveMarginRight,
      view.effectiveWidth < 0 ? WRAP_CONTENT : Math.min(view.effectiveWidth, originalMeasuredWidth),
    );
    view.measure(childWidthMeasureSpec, makeMeasureSpec(newHeight, MEASURE_EXACTLY));

    if (originalMeasuredWidth !== view.getMeasuredWidth()) {
      childWidthMeasureSpec = makeMeasureSpec(originalMeasuredWidth, MEASURE_EXACTLY);
      view.measure(childWidthMeasureSpec, makeMeasureSpec(newHeight, MEASURE_EXACTLY));
    }
  }

  private _stretchViewHorizontally(view: View, crossSize: number): void {
    const newWidth = Math.max(
      0,
      crossSize - view.effectiveMarginLeft - view.effectiveMarginRight,
    );
    view.measure(
      makeMeasureSpec(newWidth, MEASURE_EXACTLY),
      makeMeasureSpec(view.getMeasuredHeight(), MEASURE_EXACTLY),
    );
  }

  private _setMeasuredDimensionForFlex(
    flexDirection: FlexDirectionValue,
    widthMeasureSpec: number,
    heightMeasureSpec: number,
    childState: number,
  ): void {
    const widthMode = getMeasureSpecMode(widthMeasureSpec);
    let widthSize = getMeasureSpecSize(widthMeasureSpec);
    const heightMode = getMeasureSpecMode(heightMeasureSpec);
    let heightSize = getMeasureSpecSize(heightMeasureSpec);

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

    let calculatedMaxHeight: number;
    let calculatedMaxWidth: number;
    if (flexDirection === 'row' || flexDirection === 'row-reverse') {
      calculatedMaxHeight = this._getSumOfCrossSize() + padY;
      calculatedMaxWidth = this._getLargestMainSize();
    } else {
      calculatedMaxHeight = this._getLargestMainSize();
      calculatedMaxWidth = this._getSumOfCrossSize() + padX;
    }

    let widthSizeAndState: number;
    switch (widthMode) {
      case MEASURE_EXACTLY:
        if (widthSize < calculatedMaxWidth) {
          childState = View.combineMeasuredStates(childState, MEASURED_STATE_TOO_SMALL);
        }
        widthSizeAndState = View.resolveSizeAndState(widthSize, widthSize, widthMode, childState);
        break;
      case MEASURE_AT_MOST:
        if (widthSize < calculatedMaxWidth) {
          childState = View.combineMeasuredStates(childState, MEASURED_STATE_TOO_SMALL);
        } else {
          widthSize = calculatedMaxWidth;
        }
        widthSizeAndState = View.resolveSizeAndState(widthSize, widthSize, widthMode, childState);
        break;
      case MEASURE_UNSPECIFIED:
      default:
        widthSizeAndState = View.resolveSizeAndState(
          calculatedMaxWidth,
          widthSize,
          widthMode,
          childState,
        );
        break;
    }

    let heightSizeAndState: number;
    switch (heightMode) {
      case MEASURE_EXACTLY:
        if (heightSize < calculatedMaxHeight) {
          childState = View.combineMeasuredStates(
            childState,
            MEASURED_STATE_TOO_SMALL >> MEASURED_HEIGHT_STATE_SHIFT,
          );
        }
        heightSizeAndState = View.resolveSizeAndState(heightSize, heightSize, heightMode, childState);
        break;
      case MEASURE_AT_MOST:
        if (heightSize < calculatedMaxHeight) {
          childState = View.combineMeasuredStates(
            childState,
            MEASURED_STATE_TOO_SMALL >> MEASURED_HEIGHT_STATE_SHIFT,
          );
        } else {
          heightSize = calculatedMaxHeight;
        }
        heightSizeAndState = View.resolveSizeAndState(heightSize, heightSize, heightMode, childState);
        break;
      case MEASURE_UNSPECIFIED:
      default:
        heightSizeAndState = View.resolveSizeAndState(
          calculatedMaxHeight,
          heightSize,
          heightMode,
          childState,
        );
        break;
    }

    this.setMeasuredDimension(widthSizeAndState, heightSizeAndState);
  }

  private _isWrapRequired(
    child: View,
    mode: number,
    maxSize: number,
    currentLength: number,
    childLength: number,
    childAbsoluteIndex: number,
    childRelativeIndexInFlexLine: number,
  ): boolean {
    if (this.flexWrap === 'nowrap') {
      return false;
    }
    if (FlexboxLayout.getFlexWrapBefore(child)) {
      return true;
    }
    if (mode === MEASURE_UNSPECIFIED) {
      return false;
    }

    if (this._isMainAxisDirectionHorizontal(this.flexDirection)) {
      const colGap = this._effectiveColumnGap;
      if (colGap > 0 && this._hasPrecedingViews(childAbsoluteIndex, childRelativeIndexInFlexLine)) {
        childLength += colGap;
      }
    } else {
      const rowGap = this._effectiveRowGap;
      if (rowGap > 0 && this._hasPrecedingViews(childAbsoluteIndex, childRelativeIndexInFlexLine)) {
        childLength += rowGap;
      }
    }

    return maxSize < currentLength + childLength;
  }

  private _getLargestMainSize(): number {
    let max = 0;
    for (let i = 0; i < this._flexLines.length; i++) {
      if (this._flexLines[i]!._mainSize > max) {
        max = this._flexLines[i]!._mainSize;
      }
    }
    return max;
  }

  private _getSumOfCrossSize(): number {
    const isHorizontalDirection = this._isMainAxisDirectionHorizontal(this.flexDirection);
    const gap = isHorizontalDirection ? this._effectiveRowGap : this._effectiveColumnGap;
    let sum = 0;
    for (let i = 0; i < this._flexLines.length; i++) {
      if (gap > 0 && this._hasPrecedingFlexLines(i)) {
        sum += gap;
      }
      sum += this._flexLines[i]!._crossSize;
    }
    return sum;
  }

  private _isMainAxisDirectionHorizontal(flexDirection: FlexDirectionValue): boolean {
    return flexDirection === 'row' || flexDirection === 'row-reverse';
  }

  override onLayout(left: number, top: number, right: number, bottom: number): void {
    const insets = this.getSafeAreaInsets();
    let isRtl = this.direction === 'rtl';

    switch (this.flexDirection) {
      case 'row':
        this._layoutHorizontal(isRtl, left, top, right, bottom, insets);
        break;
      case 'row-reverse':
        this._layoutHorizontal(!isRtl, left, top, right, bottom, insets);
        break;
      case 'column':
        if (this.flexWrap === 'wrap-reverse') {
          isRtl = !isRtl;
        }
        this._layoutVertical(isRtl, false, left, top, right, bottom, insets);
        break;
      case 'column-reverse':
        if (this.flexWrap === 'wrap-reverse') {
          isRtl = !isRtl;
        }
        this._layoutVertical(isRtl, true, left, top, right, bottom, insets);
        break;
      default:
        throw new Error(`Invalid flex direction is set: ${String(this.flexDirection)}`);
    }
  }

  private _layoutHorizontal(
    isRtl: boolean,
    left: number,
    top: number,
    right: number,
    bottom: number,
    insets: { left: number; top: number; right: number; bottom: number },
  ): void {
    const paddingLeft = this.effectivePaddingLeft + this.effectiveBorderLeftWidth + insets.left;
    const paddingTop = this.effectivePaddingTop + this.effectiveBorderTopWidth + insets.top;
    const paddingRight = this.effectivePaddingRight + this.effectiveBorderRightWidth + insets.right;
    const paddingBottom =
      this.effectivePaddingBottom + this.effectiveBorderBottomWidth + insets.bottom;
    const colGap = this._effectiveColumnGap;
    const rowGap = this._effectiveRowGap;

    let currentViewIndex = 0;
    const height = bottom - top;
    const width = right - left;

    let childBottom = height - paddingBottom;
    let childTop = paddingTop;

    for (let i = 0; i < this._flexLines.length; i++) {
      const flexLine = this._flexLines[i]!;

      if (rowGap > 0 && this._hasPrecedingFlexLines(i)) {
        childBottom -= rowGap;
        childTop += rowGap;
      }

      let childLeft: number;
      let childRight: number;
      let spaceBetweenItem = 0;

      switch (this.justifyContent) {
        case 'flex-start':
          childLeft = paddingLeft;
          childRight = width - paddingRight;
          break;
        case 'flex-end':
          childLeft = width - flexLine._mainSize + paddingRight;
          childRight = flexLine._mainSize - paddingLeft;
          break;
        case 'center':
          childLeft =
            paddingLeft + (width - insets.left - insets.right - flexLine._mainSize) / 2;
          childRight =
            width - paddingRight - (width - insets.left - insets.right - flexLine._mainSize) / 2;
          break;
        case 'space-around': {
          const visibleCount = flexLine.layoutVisibleItemCount;
          if (visibleCount !== 0) {
            spaceBetweenItem =
              (width - insets.left - insets.right - flexLine._mainSize) / visibleCount;
          }
          childLeft = paddingLeft + spaceBetweenItem / 2;
          childRight = width - paddingRight - spaceBetweenItem / 2;
          break;
        }
        case 'space-between': {
          const visibleCount = flexLine.layoutVisibleItemCount;
          const denominator = visibleCount !== 1 ? visibleCount - 1 : 1;
          childLeft = paddingLeft;
          spaceBetweenItem =
            (width - insets.left - insets.right - flexLine._mainSize) / denominator;
          childRight = width - paddingRight;
          break;
        }
        default:
          throw new Error(`Invalid justifyContent is set: ${String(this.justifyContent)}`);
      }
      spaceBetweenItem = Math.max(spaceBetweenItem, 0);

      for (let j = 0; j < flexLine._itemCount; j++) {
        const child = this._getReorderedChildAt(currentViewIndex);
        if (child === null) {
          continue;
        }
        if (child.isCollapsed) {
          currentViewIndex++;
          continue;
        }

        childLeft += child.effectiveMarginLeft;
        childRight -= child.effectiveMarginRight;

        if (colGap > 0 && this._hasPrecedingViews(currentViewIndex, j)) {
          childLeft += colGap;
          childRight -= colGap;
        }

        const cw = child.getMeasuredWidth();
        const ch = child.getMeasuredHeight();

        if (this.flexWrap === 'wrap-reverse') {
          if (isRtl) {
            this._layoutSingleChildHorizontal(
              child,
              flexLine,
              this.flexWrap,
              this.alignItems,
              Math.round(childRight) - cw,
              childBottom - ch,
              Math.round(childRight),
              childBottom,
            );
          } else {
            this._layoutSingleChildHorizontal(
              child,
              flexLine,
              this.flexWrap,
              this.alignItems,
              Math.round(childLeft),
              childBottom - ch,
              Math.round(childLeft) + cw,
              childBottom,
            );
          }
        } else {
          if (isRtl) {
            this._layoutSingleChildHorizontal(
              child,
              flexLine,
              this.flexWrap,
              this.alignItems,
              Math.round(childRight) - cw,
              childTop,
              Math.round(childRight),
              childTop + ch,
            );
          } else {
            this._layoutSingleChildHorizontal(
              child,
              flexLine,
              this.flexWrap,
              this.alignItems,
              Math.round(childLeft),
              childTop,
              Math.round(childLeft) + cw,
              childTop + ch,
            );
          }
        }

        childLeft += cw + spaceBetweenItem + child.effectiveMarginRight;
        childRight -= cw + spaceBetweenItem + child.effectiveMarginLeft;
        currentViewIndex++;

        const bounds = child._getCurrentLayoutBounds();
        flexLine._left = Math.min(flexLine._left, bounds.left - child.effectiveMarginLeft);
        flexLine._top = Math.min(flexLine._top, bounds.top - child.effectiveMarginTop);
        flexLine._right = Math.max(flexLine._right, bounds.right + child.effectiveMarginRight);
        flexLine._bottom = Math.max(flexLine._bottom, bounds.bottom + child.effectiveMarginBottom);
      }

      childTop += flexLine._crossSize;
      childBottom -= flexLine._crossSize;
    }
  }

  private _layoutSingleChildHorizontal(
    view: View,
    flexLine: FlexLine,
    flexWrap: FlexWrapValue,
    alignItems: AlignItemsValue,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const alignSelf = FlexboxLayout.getAlignSelf(view);
    if (alignSelf !== 'auto') {
      alignItems = alignSelf;
    }

    const crossSize = flexLine._crossSize;
    switch (alignItems) {
      case 'flex-start':
      case 'stretch':
        if (flexWrap !== 'wrap-reverse') {
          view.layout(
            left,
            top + view.effectiveMarginTop,
            right,
            bottom + view.effectiveMarginTop,
          );
        } else {
          view.layout(
            left,
            top - view.effectiveMarginBottom,
            right,
            bottom - view.effectiveMarginBottom,
          );
        }
        break;
      case 'baseline':
        if (flexWrap !== 'wrap-reverse') {
          const marginTop = Math.max(
            flexLine._maxBaseline - FlexboxLayout.getBaseline(view),
            view.effectiveMarginTop,
          );
          view.layout(left, top + marginTop, right, bottom + marginTop);
        } else {
          const marginBottom = Math.max(
            flexLine._maxBaseline - view.getMeasuredHeight() + FlexboxLayout.getBaseline(view),
            view.effectiveMarginBottom,
          );
          view.layout(left, top - marginBottom, right, bottom - marginBottom);
        }
        break;
      case 'flex-end':
        if (flexWrap !== 'wrap-reverse') {
          view.layout(
            left,
            top + crossSize - view.getMeasuredHeight() - view.effectiveMarginBottom,
            right,
            top + crossSize - view.effectiveMarginBottom,
          );
        } else {
          view.layout(
            left,
            top - crossSize + view.getMeasuredHeight() + view.effectiveMarginTop,
            right,
            bottom - crossSize + view.getMeasuredHeight() + view.effectiveMarginTop,
          );
        }
        break;
      case 'center': {
        const topFromCrossAxis = (crossSize - view.getMeasuredHeight()) / 2;
        if (flexWrap !== 'wrap-reverse') {
          view.layout(
            left,
            top + topFromCrossAxis + view.effectiveMarginTop - view.effectiveMarginBottom,
            right,
            top +
              topFromCrossAxis +
              view.getMeasuredHeight() +
              view.effectiveMarginTop -
              view.effectiveMarginBottom,
          );
        } else {
          view.layout(
            left,
            top - topFromCrossAxis + view.effectiveMarginTop - view.effectiveMarginBottom,
            right,
            top -
              topFromCrossAxis +
              view.getMeasuredHeight() +
              view.effectiveMarginTop -
              view.effectiveMarginBottom,
          );
        }
        break;
      }
    }
  }

  private _layoutVertical(
    isRtl: boolean,
    fromBottomToTop: boolean,
    left: number,
    top: number,
    right: number,
    bottom: number,
    insets: { left: number; top: number; right: number; bottom: number },
  ): void {
    const paddingLeft = this.effectivePaddingLeft + this.effectiveBorderLeftWidth + insets.left;
    const paddingTop = this.effectivePaddingTop + this.effectiveBorderTopWidth + insets.top;
    const paddingRight = this.effectivePaddingRight + this.effectiveBorderRightWidth + insets.right;
    const paddingBottom =
      this.effectivePaddingBottom + this.effectiveBorderBottomWidth + insets.bottom;
    const colGap = this._effectiveColumnGap;
    const rowGap = this._effectiveRowGap;

    let childLeft = paddingLeft;
    let currentViewIndex = 0;

    const width = right - left;
    const height = bottom - top;
    let childRight = width - paddingRight;

    for (let i = 0; i < this._flexLines.length; i++) {
      const flexLine = this._flexLines[i]!;

      if (colGap > 0 && this._hasPrecedingFlexLines(i)) {
        childLeft += colGap;
        childRight -= colGap;
      }

      let childTop: number;
      let childBottom: number;
      let spaceBetweenItem = 0;

      switch (this.justifyContent) {
        case 'flex-start':
          childTop = paddingTop;
          childBottom = height - paddingBottom;
          break;
        case 'flex-end':
          childTop = height - flexLine._mainSize + paddingBottom;
          childBottom = flexLine._mainSize - paddingTop;
          break;
        case 'center':
          childTop =
            paddingTop + (height - insets.top - insets.bottom - flexLine._mainSize) / 2;
          childBottom =
            height - paddingBottom - (height - insets.top - insets.bottom - flexLine._mainSize) / 2;
          break;
        case 'space-around': {
          const visibleCount = flexLine.layoutVisibleItemCount;
          if (visibleCount !== 0) {
            spaceBetweenItem =
              (height - insets.top - insets.bottom - flexLine._mainSize) / visibleCount;
          }
          childTop = paddingTop + spaceBetweenItem / 2;
          childBottom = height - paddingBottom - spaceBetweenItem / 2;
          break;
        }
        case 'space-between': {
          const visibleCount = flexLine.layoutVisibleItemCount;
          const denominator = visibleCount !== 1 ? visibleCount - 1 : 1;
          childTop = paddingTop;
          spaceBetweenItem =
            (height - insets.top - insets.bottom - flexLine._mainSize) / denominator;
          childBottom = height - paddingBottom;
          break;
        }
        default:
          throw new Error(`Invalid justifyContent is set: ${String(this.justifyContent)}`);
      }
      spaceBetweenItem = Math.max(spaceBetweenItem, 0);

      for (let j = 0; j < flexLine._itemCount; j++) {
        const child = this._getReorderedChildAt(currentViewIndex);
        if (child === null) {
          continue;
        }
        if (child.isCollapsed) {
          currentViewIndex++;
          continue;
        }

        childTop += child.effectiveMarginTop;
        childBottom -= child.effectiveMarginBottom;

        if (rowGap > 0 && this._hasPrecedingViews(currentViewIndex, j)) {
          childTop += rowGap;
          childBottom -= rowGap;
        }

        const cw = child.getMeasuredWidth();
        const ch = child.getMeasuredHeight();

        if (isRtl) {
          if (fromBottomToTop) {
            this._layoutSingleChildVertical(
              child,
              flexLine,
              true,
              this.alignItems,
              childRight - cw,
              Math.round(childBottom) - ch,
              childRight,
              Math.round(childBottom),
            );
          } else {
            this._layoutSingleChildVertical(
              child,
              flexLine,
              true,
              this.alignItems,
              childRight - cw,
              Math.round(childTop),
              childRight,
              Math.round(childTop) + ch,
            );
          }
        } else {
          if (fromBottomToTop) {
            this._layoutSingleChildVertical(
              child,
              flexLine,
              false,
              this.alignItems,
              childLeft,
              Math.round(childBottom) - ch,
              childLeft + cw,
              Math.round(childBottom),
            );
          } else {
            this._layoutSingleChildVertical(
              child,
              flexLine,
              false,
              this.alignItems,
              childLeft,
              Math.round(childTop),
              childLeft + cw,
              Math.round(childTop) + ch,
            );
          }
        }

        childTop += ch + spaceBetweenItem + child.effectiveMarginBottom;
        childBottom -= ch + spaceBetweenItem + child.effectiveMarginTop;
        currentViewIndex++;

        const bounds = child._getCurrentLayoutBounds();
        flexLine._left = Math.min(flexLine._left, bounds.left - child.effectiveMarginLeft);
        flexLine._top = Math.min(flexLine._top, bounds.top - child.effectiveMarginTop);
        flexLine._right = Math.max(flexLine._right, bounds.right + child.effectiveMarginRight);
        flexLine._bottom = Math.max(flexLine._bottom, bounds.bottom + child.effectiveMarginBottom);
      }

      childLeft += flexLine._crossSize;
      childRight -= flexLine._crossSize;
    }
  }

  private _layoutSingleChildVertical(
    view: View,
    flexLine: FlexLine,
    isRtl: boolean,
    alignItems: AlignItemsValue,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const alignSelf = FlexboxLayout.getAlignSelf(view);
    if (alignSelf !== 'auto') {
      alignItems = alignSelf;
    }
    const crossSize = flexLine._crossSize;

    switch (alignItems) {
      case 'flex-start':
      case 'stretch':
      case 'baseline':
        if (!isRtl) {
          view.layout(
            left + view.effectiveMarginLeft,
            top,
            right + view.effectiveMarginLeft,
            bottom,
          );
        } else {
          view.layout(
            left - view.effectiveMarginRight,
            top,
            right - view.effectiveMarginRight,
            bottom,
          );
        }
        break;
      case 'flex-end':
        if (!isRtl) {
          view.layout(
            left + crossSize - view.getMeasuredWidth() - view.effectiveMarginRight,
            top,
            right + crossSize - view.getMeasuredWidth() - view.effectiveMarginRight,
            bottom,
          );
        } else {
          view.layout(
            left - crossSize + view.getMeasuredWidth() + view.effectiveMarginLeft,
            top,
            right - crossSize + view.getMeasuredWidth() + view.effectiveMarginLeft,
            bottom,
          );
        }
        break;
      case 'center': {
        const leftFromCrossAxis = (crossSize - view.getMeasuredWidth()) / 2;
        if (!isRtl) {
          view.layout(
            left + leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
            top,
            right + leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
            bottom,
          );
        } else {
          view.layout(
            left - leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
            top,
            right - leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
            bottom,
          );
        }
        break;
      }
    }
  }

  private _hasPrecedingViews(
    childAbsoluteIndex: number,
    childRelativeIndexInFlexLine: number,
  ): boolean {
    for (let i = 1; i <= childRelativeIndexInFlexLine; i++) {
      const view = this._getReorderedChildAt(childAbsoluteIndex - i);
      if (view !== null && !view.isCollapsed) {
        return true;
      }
    }
    return false;
  }

  private _hasPrecedingFlexLines(flexLineIndex: number): boolean {
    if (flexLineIndex < 0 || flexLineIndex >= this._flexLines.length) {
      return false;
    }
    for (let i = 0; i < flexLineIndex; i++) {
      if (this._flexLines[i]!.layoutVisibleItemCount > 0) {
        return true;
      }
    }
    return false;
  }

  private static _getFlexChildMeasureSpec(
    spec: number,
    padding: number,
    childDimension: number,
  ): number {
    const specMode = getMeasureSpecMode(spec);
    const specSize = getMeasureSpecSize(spec);
    const size = Math.max(0, specSize - padding);

    let resultSize = 0;
    let resultMode = 0;

    switch (specMode) {
      case MEASURE_EXACTLY:
        if (childDimension >= 0) {
          resultSize = childDimension;
          resultMode = MEASURE_EXACTLY;
        } else if (childDimension === MATCH_PARENT) {
          resultSize = size;
          resultMode = MEASURE_EXACTLY;
        } else if (childDimension === WRAP_CONTENT) {
          resultSize = size;
          resultMode = MEASURE_AT_MOST;
        }
        break;
      case MEASURE_AT_MOST:
        if (childDimension >= 0) {
          resultSize = childDimension;
          resultMode = MEASURE_EXACTLY;
        } else if (childDimension === MATCH_PARENT) {
          resultSize = size;
          resultMode = MEASURE_AT_MOST;
        } else if (childDimension === WRAP_CONTENT) {
          resultSize = size;
          resultMode = MEASURE_AT_MOST;
        }
        break;
      case MEASURE_UNSPECIFIED:
      default:
        if (childDimension >= 0) {
          resultSize = childDimension;
          resultMode = MEASURE_EXACTLY;
        } else {
          resultSize = 0;
          resultMode = MEASURE_UNSPECIFIED;
        }
        break;
    }

    return makeMeasureSpec(resultSize, resultMode);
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
        if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
          this._sabSession.setLayoutI32(this._sabNodeId, StandardLayoutI32Prop.FLEX_DIRECTION, 0);
          return;
        }
        const native = this._nativeView as
          | { setFlexDirection?: (d: number) => void }
          | undefined;
        native?.setFlexDirection?.(0);
      }
    },
  });
}

(FlexboxLayout.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.FLEXBOX_LAYOUT;
markSabBuiltin(FlexboxLayout.prototype.createNativeView);
markSabBuiltin(FlexboxLayout.prototype.initNativeView);
