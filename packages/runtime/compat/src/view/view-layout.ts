/**
 * Measure, layout, headless-flush, kernel-rect sync, and geometry query implementations
 * backing `View`.
 */

import type { CompatRect } from '../kernel-host.js';
import { isInsidePropertyLayoutWrite } from '../properties.js';
import { isWindowsWinUIRuntime } from '../windows-winui.js';
import { ViewBase } from './view-base.js';
import { resolveDimensionPx, resolveEdgePx } from './view-parsers.js';
import {
  ANDROID_BATCH_REQUEST_LAYOUT,
  DEFAULT_HEADLESS_VIEWPORT_HEIGHT,
  DEFAULT_HEADLESS_VIEWPORT_WIDTH,
  MEASURED_HEIGHT_STATE_SHIFT,
  MEASURED_SIZE_MASK,
  MEASURED_STATE_MASK,
  MEASURED_STATE_TOO_SMALL,
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  getMeasureSpecMode,
  getMeasureSpecSize,
  isHostableNativeView,
  makeMeasureSpec,
  viewState,
} from './view-types.js';
import type { View } from './view.js';

export function isViewInstance(node: unknown): node is View {
  return (node as { _isView?: boolean } | null | undefined)?._isView === true;
}

export function getViewIsLayoutValid(this: View): boolean {
  if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null) {
    if (!this._sabHosted && this._nativeView === undefined) {
      const runtimeValid = this._sabSession.isLayoutValid(this._sabNodeId);
      if (runtimeValid !== null) {
        return runtimeValid;
      }
      return this._isLayoutValid;
    }
    this._sabSession.flushIfPending();
    const native = this._nativeView as
      | { isLayoutRequested?: () => boolean; isLaidOut?: () => boolean }
      | undefined;
    if (native && typeof native.isLayoutRequested === 'function') {
      const laidOut = typeof native.isLaidOut === 'function' ? Boolean(native.isLaidOut()) : true;
      return laidOut && !native.isLayoutRequested();
    }
    return this._isLayoutValid;
  }
  const native = this._nativeView as
    | { isLayoutRequested?: () => boolean; isLaidOut?: () => boolean }
    | undefined;
  if (
    this.kernelHost === null &&
    !isWindowsWinUIRuntime() &&
    native &&
    typeof native.isLayoutRequested === 'function'
  ) {
    const laidOut = typeof native.isLaidOut === 'function' ? Boolean(native.isLaidOut()) : true;
    return laidOut && !native.isLayoutRequested();
  }
  if (
    !this._isLayoutValid &&
    !this._isRaisingLayoutChanged &&
    this._isHeadlessTree() &&
    this.parent != null &&
    (this._isAddedToNativeVisualTree || this.isLoaded || this._getHeadlessRoot().isLoaded)
  ) {
    this._flushHeadlessLayoutRoot();
  }
  return this._isLayoutValid;
}

export function isViewHeadlessTree(this: View): boolean {
  if (this.kernelHost !== null || this._sabNodeId !== 0 || isHostableNativeView(this._nativeView)) {
    return false;
  }
  const root = this._getHeadlessRoot();
  return root._sabNodeId === 0 && !isHostableNativeView(root._nativeView);
}

export function getViewHeadlessRoot(this: View): View {
  let root: View = this;
  while (isViewInstance(root.parent)) {
    root = root.parent;
  }
  return root;
}

export function subtreeHasLayoutChangedListeners(root: ViewBase): boolean {
  if (root.hasListeners(ViewBase.layoutChangedEvent)) {
    return true;
  }
  let found = false;
  root.eachChild((child) => {
    if (subtreeHasLayoutChangedListeners(child)) {
      found = true;
      return false;
    }
    return true;
  });
  return found;
}

export function flushHeadlessLayoutRoot(this: View): void {
  const root = this._getHeadlessRoot();
  if (root._isFlushingHeadlessLayout) {
    return;
  }
  root._isFlushingHeadlessLayout = true;
  try {
    const vpW = DEFAULT_HEADLESS_VIEWPORT_WIDTH;
    const vpH = DEFAULT_HEADLESS_VIEWPORT_HEIGHT;
    const wSpec = makeMeasureSpec(vpW, MEASURE_EXACTLY);
    const hSpec = makeMeasureSpec(vpH, MEASURE_EXACTLY);
    root._updateEffectiveLayoutValues(vpW, MEASURE_EXACTLY, vpH, MEASURE_EXACTLY);
    root.measure(wSpec, hSpec);
    root.layout(0, 0, vpW, vpH);
  } finally {
    root._isFlushingHeadlessLayout = false;
  }
}

export function maybeFlushOnLayoutChangedListener(this: View, eventName: unknown): void {
  if (eventName === ViewBase.layoutChangedEvent) {
    viewState.everAddedLayoutChangedListener = true;
    if (
      this._isHeadlessTree() &&
      !this._isLayoutValid &&
      (this.isLoaded || this._getHeadlessRoot().isLoaded)
    ) {
      this._flushHeadlessLayoutRoot();
    }
  }
}

export function flushHeadlessIfListening(this: View): void {
  if (
    viewState.everAddedLayoutChangedListener &&
    !this._isLayoutValid &&
    this._suspendNativeUpdatesCount === 0 &&
    this._isHeadlessTree()
  ) {
    const root = this._getHeadlessRoot();
    if (
      root.isLoaded &&
      !root._isFlushingHeadlessLayout &&
      subtreeHasLayoutChangedListeners(root)
    ) {
      this._flushHeadlessLayoutRoot();
    }
  }
}

export function requestViewLayout(this: View): void {
  if (this._isLayoutValid) {
    this._isLayoutValid = false;
  }
  if (this._isMeasuredInCurrentPass) {
    this._isMeasuredInCurrentPass = false;
  }
  const isPureSab = this._sabNodeId !== 0 && !this._sabHosted;
  const isWinUI = isWindowsWinUIRuntime();
  let nativeLayoutRequested = false;
  if (this.kernelHost === null && !isWinUI) {
    if (isPureSab) {
      // Pure-SAB view: during `affectsLayout` property writes, setup, or child structural
      // add/remove mutations, the queued SAB commands (`LAYOUT_SET_*`, `APPEND_CHILD`,
      // `INSERT_BEFORE`, `REMOVE_CHILD`) already trigger native `requestLayout()` once per
      // coalesced batch. Only forward explicit standalone `view.requestLayout()` calls so
      // Android invalidates layout validity without per-mutation JNI/flush churn.
      if (
        !isInsidePropertyLayoutWrite() &&
        this._suspendNativeUpdatesCount === 0 &&
        viewState.activeSetupDepth === 0 &&
        viewState.activeStructuralMutationDepth === 0 &&
        this._sabSession !== null
      ) {
        if (!this._sabSession.requestNodeLayout(this._sabNodeId) && this._nativeView !== undefined) {
          const native = this._nativeView as { requestLayout?: () => void };
          if (typeof native.requestLayout === 'function') {
            native.requestLayout();
          }
        }
      }
      nativeLayoutRequested = true;
    } else if (this._sabNodeId !== 0) {
      if (this._suspendNativeUpdatesCount === 0 && viewState.activeSetupDepth === 0 && this._nativeView !== undefined) {
        const native = this._nativeView as { requestLayout?: () => void };
        if (typeof native.requestLayout === 'function') {
          native.requestLayout();
          nativeLayoutRequested = true;
        }
      }
    } else if (this._suspendNativeUpdatesCount > 0) {
      if (this._nativeView !== undefined) {
        this._androidBatchFlags |= ANDROID_BATCH_REQUEST_LAYOUT;
      }
    } else {
      const native = this._nativeView as { requestLayout?: () => void } | undefined;
      if (native !== undefined && typeof native.requestLayout === 'function') {
        native.requestLayout();
        nativeLayoutRequested = true;
      }
    }
  }
  const shouldBubbleNativeRequest =
    !isPureSab &&
    !isWinUI &&
    !nativeLayoutRequested &&
    this.kernelHost === null &&
    this._sabNodeId !== 0 &&
    this._suspendNativeUpdatesCount === 0 &&
    viewState.activeSetupDepth === 0;
  let cursor = this.parent;
  while (isViewInstance(cursor)) {
    const isProxy = cursor._sabNodeId === 0 && !cursor._hasNativeView;
    if (shouldBubbleNativeRequest && !nativeLayoutRequested && cursor._nativeView !== undefined) {
      const native = cursor._nativeView as { requestLayout?: () => void };
      if (typeof native.requestLayout === 'function') {
        native.requestLayout();
        nativeLayoutRequested = true;
      }
    }
    if (
      !isProxy &&
      (!shouldBubbleNativeRequest || nativeLayoutRequested) &&
      !cursor._isLayoutValid &&
      !cursor._isMeasuredInCurrentPass
    ) {
      break;
    }
    cursor._isLayoutValid = false;
    cursor._isMeasuredInCurrentPass = false;
    cursor = cursor.parent;
  }
  if (this.kernelHost !== null && this.nodeId !== 0) {
    this.kernelHost.markDirty(this.nodeId);
  }
}

export function syncViewRectFromKernel(this: View): CompatRect | null {
  const host = this.kernelHost;
  if (host === null || this.nodeId === 0 || !host.getBoundingClientRect) {
    return null;
  }
  // Read barrier: apply queued commands before reading, so a read never observes a frame
  // older than the caller's own writes. Matches legacy core, which returns the last layout
  // pass without forcing a new one. Costs one atomic load when the ring is empty.
  if (host.ring !== undefined && host.ring.available > 0) {
    host.flush?.();
  }
  const rect = host.getBoundingClientRect(this.nodeId);
  const boundsChanged =
    !this._hasBeenLaidOut ||
    this._layoutX !== rect.x ||
    this._layoutY !== rect.y ||
    this._measuredWidth !== rect.width ||
    this._measuredHeight !== rect.height;
  this._layoutX = rect.x;
  this._layoutY = rect.y;
  this._oldLeft = rect.x;
  this._oldTop = rect.y;
  this._oldRight = rect.x + rect.width;
  this._oldBottom = rect.y + rect.height;
  this._measuredWidth = rect.width;
  this._measuredHeight = rect.height;
  this._hasBeenLaidOut = true;
  if (boundsChanged) {
    this._isLayoutValid = false;
    this._isRaisingLayoutChanged = true;
    try {
      if (this.hasListeners(ViewBase.layoutChangedEvent)) {
        this.notify({
          eventName: ViewBase.layoutChangedEvent,
          object: this,
        });
      }
    } finally {
      this._isRaisingLayoutChanged = false;
    }
  }
  this._isLayoutValid = true;
  return rect;
}

export function syncSubtreeRectsFromKernel(this: View): void {
  this._syncRectFromKernel();
  for (const child of this._children) {
    if (isViewInstance(child)) {
      child._syncSubtreeRectsFromKernel();
    }
  }
}

export function resolveViewSizeAndState(
  size: number,
  specSize: number,
  specMode: number,
  childMeasuredState: number,
): number {
  let result = Math.ceil(size);
  switch (specMode) {
    case MEASURE_UNSPECIFIED:
      result = Math.ceil(size);
      break;
    case MEASURE_AT_MOST:
      if (specSize < size) {
        result = Math.ceil(specSize) | MEASURED_STATE_TOO_SMALL;
      }
      break;
    case MEASURE_EXACTLY:
      result = Math.ceil(specSize);
      break;
  }
  return result | (childMeasuredState & MEASURED_STATE_MASK);
}

export function combineViewMeasuredStates(curState: number, newState: number): number {
  return curState | newState;
}

export function getChildMeasureSpec(
  parentSpec: number,
  margins: number,
  childLength: number,
  stretched: boolean,
  maxLength: number = Number.POSITIVE_INFINITY,
): number {
  const parentLength = getMeasureSpecSize(parentSpec);
  const parentSpecMode = getMeasureSpecMode(parentSpec);

  let resultSize: number;
  let resultMode: number;

  if (childLength >= 0) {
    resultSize =
      parentSpecMode === MEASURE_UNSPECIFIED ? childLength : Math.min(parentLength, childLength);
    resultMode = MEASURE_EXACTLY;
  } else {
    switch (parentSpecMode) {
      case MEASURE_EXACTLY:
        resultSize = Math.max(0, parentLength - margins);
        resultMode = stretched ? MEASURE_EXACTLY : MEASURE_AT_MOST;
        break;
      case MEASURE_AT_MOST:
        resultSize = Math.max(0, parentLength - margins);
        resultMode = MEASURE_AT_MOST;
        break;
      case MEASURE_UNSPECIFIED:
      default:
        resultSize = 0;
        resultMode = MEASURE_UNSPECIFIED;
        break;
    }
  }

  if (Number.isFinite(maxLength) && maxLength >= 0) {
    if (resultMode === MEASURE_UNSPECIFIED) {
      resultSize = maxLength;
      resultMode = MEASURE_AT_MOST;
    } else if (resultSize > maxLength) {
      resultSize = maxLength;
      if (resultMode === MEASURE_EXACTLY && childLength < 0) {
        resultMode = MEASURE_AT_MOST;
      }
    }
  }

  return makeMeasureSpec(resultSize, resultMode);
}

export function measureChildView(
  parent: View | null | undefined,
  child: View | null | undefined,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
): { measuredWidth: number; measuredHeight: number } {
  let measureWidth = 0;
  let measureHeight = 0;

  if (child && !child.isCollapsed) {
    const widthSpec = parent ? parent._currentWidthMeasureSpec : widthMeasureSpec;
    const heightSpec = parent ? parent._currentHeightMeasureSpec : heightMeasureSpec;

    const width = getMeasureSpecSize(widthSpec);
    const widthMode = getMeasureSpecMode(widthSpec);
    const height = getMeasureSpecSize(heightSpec);
    const heightMode = getMeasureSpecMode(heightSpec);

    child._updateEffectiveLayoutValues(width, widthMode, height, heightMode);

    const horizontalMargins = child.effectiveMarginLeft + child.effectiveMarginRight;
    const verticalMargins = child.effectiveMarginTop + child.effectiveMarginBottom;

    const childWidthMeasureSpec = getChildMeasureSpec(
      widthMeasureSpec,
      horizontalMargins,
      child.effectiveWidth,
      child.horizontalAlignment === 'stretch',
      child.effectiveMaxWidth,
    );
    const childHeightMeasureSpec = getChildMeasureSpec(
      heightMeasureSpec,
      verticalMargins,
      child.effectiveHeight,
      child.verticalAlignment === 'stretch',
      child.effectiveMaxHeight,
    );

    child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
    measureWidth = Math.round(child.getMeasuredWidth() + horizontalMargins);
    measureHeight = Math.round(child.getMeasuredHeight() + verticalMargins);
  }

  return { measuredWidth: measureWidth, measuredHeight: measureHeight };
}

export function layoutChildView(
  _parent: View | null | undefined,
  child: View | null | undefined,
  left: number,
  top: number,
  right: number,
  bottom: number,
  setFrame = true,
): void {
  if (!child || child.isCollapsed) {
    if (child && child.isCollapsed) {
      child._zeroSubtreeRects();
    }
    return;
  }

  let childTop: number;
  let childLeft: number;

  let childWidth = child.getMeasuredWidth();
  let childHeight = child.getMeasuredHeight();

  const effectiveMarginTop = child.effectiveMarginTop;
  const effectiveMarginBottom = child.effectiveMarginBottom;

  let vAlignment = child.verticalAlignment;
  if (child.effectiveHeight >= 0 && vAlignment === 'stretch') {
    vAlignment = 'middle';
  }

  switch (vAlignment) {
    case 'top':
      childTop = top + effectiveMarginTop;
      break;
    case 'middle':
    case 'center':
      childTop =
        top + (bottom - top - childHeight + (effectiveMarginTop - effectiveMarginBottom)) / 2;
      break;
    case 'bottom':
      childTop = bottom - childHeight - effectiveMarginBottom;
      break;
    case 'stretch':
    default:
      childTop = top + effectiveMarginTop;
      childHeight = bottom - top - (effectiveMarginTop + effectiveMarginBottom);
      if (childHeight < 0) {
        childHeight = 0;
      }
      break;
  }

  const effectiveMarginLeft = child.effectiveMarginLeft;
  const effectiveMarginRight = child.effectiveMarginRight;

  let hAlignment = child.horizontalAlignment;
  if (child.effectiveWidth >= 0 && hAlignment === 'stretch') {
    hAlignment = 'center';
  }

  switch (hAlignment) {
    case 'left':
      childLeft = left + effectiveMarginLeft;
      break;
    case 'center':
      childLeft =
        left + (right - left - childWidth + (effectiveMarginLeft - effectiveMarginRight)) / 2;
      break;
    case 'right':
      childLeft = right - childWidth - effectiveMarginRight;
      break;
    case 'stretch':
    default:
      childLeft = left + effectiveMarginLeft;
      childWidth = right - left - (effectiveMarginLeft + effectiveMarginRight);
      if (childWidth < 0) {
        childWidth = 0;
      }
      break;
  }

  const childRight = Math.round(childLeft + childWidth);
  const childBottom = Math.round(childTop + childHeight);
  childLeft = Math.round(childLeft);
  childTop = Math.round(childTop);

  child.layout(childLeft, childTop, childRight, childBottom, setFrame);
}

export function updateEffectiveLayoutValues(this: View, 
  parentWidthMeasureSize: number,
  parentWidthMeasureMode: number,
  parentHeightMeasureSize: number,
  parentHeightMeasureMode: number,
): void {
  const availW = parentWidthMeasureMode === MEASURE_UNSPECIFIED ? -1 : parentWidthMeasureSize;
  const availH = parentHeightMeasureMode === MEASURE_UNSPECIFIED ? -1 : parentHeightMeasureSize;

  const wDim = resolveDimensionPx(this.width, availW >= 0 ? availW : Number.NaN);
  const hDim = resolveDimensionPx(this.height, availH >= 0 ? availH : Number.NaN);
  this.effectiveWidth = wDim !== null ? Math.round(wDim) : -2;
  this.effectiveHeight = hDim !== null ? Math.round(hDim) : -2;

  const minWDim = resolveDimensionPx(this.minWidth, availW >= 0 ? availW : Number.NaN);
  const minHDim = resolveDimensionPx(this.minHeight, availH >= 0 ? availH : Number.NaN);
  this.effectiveMinWidth = minWDim !== null ? Math.max(0, Math.round(minWDim)) : 0;
  this.effectiveMinHeight = minHDim !== null ? Math.max(0, Math.round(minHDim)) : 0;

  const maxWDim = resolveDimensionPx(this.maxWidth, availW >= 0 ? availW : Number.NaN);
  const maxHDim = resolveDimensionPx(this.maxHeight, availH >= 0 ? availH : Number.NaN);
  this.effectiveMaxWidth = maxWDim !== null ? Math.max(0, Math.round(maxWDim)) : Number.POSITIVE_INFINITY;
  this.effectiveMaxHeight = maxHDim !== null ? Math.max(0, Math.round(maxHDim)) : Number.POSITIVE_INFINITY;

  const mLeftRaw = this._style?._getPercentEdge('marginLeft') ?? this.marginLeft;
  const mRightRaw = this._style?._getPercentEdge('marginRight') ?? this.marginRight;
  const mTopRaw = this._style?._getPercentEdge('marginTop') ?? this.marginTop;
  const mBottomRaw = this._style?._getPercentEdge('marginBottom') ?? this.marginBottom;

  this.effectiveMarginLeft = resolveEdgePx(mLeftRaw, availW);
  this.effectiveMarginRight = resolveEdgePx(mRightRaw, availW);
  this.effectiveMarginTop = resolveEdgePx(mTopRaw, availH);
  this.effectiveMarginBottom = resolveEdgePx(mBottomRaw, availH);

  this.effectivePaddingLeft = resolveEdgePx(this.paddingLeft, availW);
  this.effectivePaddingRight = resolveEdgePx(this.paddingRight, availW);
  this.effectivePaddingTop = resolveEdgePx(this.paddingTop, availH);
  this.effectivePaddingBottom = resolveEdgePx(this.paddingBottom, availH);

  this.effectiveBorderLeftWidth = resolveEdgePx(this.borderLeftWidth, availW);
  this.effectiveBorderRightWidth = resolveEdgePx(this.borderRightWidth, availW);
  this.effectiveBorderTopWidth = resolveEdgePx(this.borderTopWidth, availH);
  this.effectiveBorderBottomWidth = resolveEdgePx(this.borderBottomWidth, availH);
}

export function setCurrentLayoutBounds(this: View, 
  left: number,
  top: number,
  right: number,
  bottom: number,
): { boundsChanged: boolean; sizeChanged: boolean } {
  const boundsChanged =
    this._oldLeft !== left ||
    this._oldTop !== top ||
    this._oldRight !== right ||
    this._oldBottom !== bottom;
  const sizeChanged =
    this._oldRight - this._oldLeft !== right - left ||
    this._oldBottom - this._oldTop !== bottom - top;
  this._oldLeft = left;
  this._oldTop = top;
  this._oldRight = right;
  this._oldBottom = bottom;
  this._layoutX = left;
  this._layoutY = top;
  return { boundsChanged, sizeChanged };
}

export function onMeasureView(this: View, widthMeasureSpec: number, heightMeasureSpec: number): void {
  const width = getMeasureSpecSize(widthMeasureSpec);
  const widthMode = getMeasureSpecMode(widthMeasureSpec);
  const height = getMeasureSpecSize(heightMeasureSpec);
  const heightMode = getMeasureSpecMode(heightMeasureSpec);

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

  let desiredW = 0;
  let desiredH = 0;

  if (this._intrinsicMeasure) {
    const innerAvailW =
      widthMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, width - padX);
    const innerAvailH =
      heightMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, height - padY);
    const res = this._intrinsicMeasure(innerAvailW, innerAvailH);
    desiredW = res.width + padX;
    desiredH = res.height + padY;
  } else {
    const childViews: View[] = [];
    this.eachChild((c) => {
      if (isViewInstance(c) && !c.isCollapsed) {
        childViews.push(c);
      }
      return true;
    });

    if (childViews.length > 0) {
      const innerWSpec = makeMeasureSpec(Math.max(0, width - padX), widthMode);
      const innerHSpec = makeMeasureSpec(Math.max(0, height - padY), heightMode);
      for (let i = 0; i < childViews.length; i++) {
        const child = childViews[i]!;
        const size = measureChildView(this, child, innerWSpec, innerHSpec);
        if (size.measuredWidth > desiredW) desiredW = size.measuredWidth;
        if (size.measuredHeight > desiredH) desiredH = size.measuredHeight;
      }
      desiredW += padX;
      desiredH += padY;
    } else if ((this._measureContent as { _isDefaultMeasureContent?: boolean })._isDefaultMeasureContent !== true) {
      const innerAvailW =
        widthMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, width - padX);
      const innerAvailH =
        heightMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, height - padY);
      const res = this._measureContent(innerAvailW, innerAvailH);
      desiredW = res.width + padX;
      desiredH = res.height + padY;
    } else if ('text' in this) {
      const textStr = typeof (this as unknown as { text?: unknown }).text === 'string'
        ? (this as unknown as { text: string }).text
        : '';
      const fs = Number.isFinite(this.fontSize) && this.fontSize > 0 ? this.fontSize : 14;
      const charW = Math.ceil(fs * 0.6);
      const lineH = Math.ceil(fs * 1.4);
      const lines = textStr.length > 0 ? textStr.split('\n') : [''];
      let maxChars = 1;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i]!.length > maxChars) maxChars = lines[i]!.length;
      }
      let textW = maxChars * charW;
      let textH = lines.length * lineH;
      const innerAvailW = Math.max(0, width - padX);
      if (
        (this as unknown as { textWrap?: boolean }).textWrap &&
        widthMode !== MEASURE_UNSPECIFIED &&
        innerAvailW > 0 &&
        textW > innerAvailW
      ) {
        const wrappedLines = Math.max(1, Math.ceil(textW / innerAvailW));
        textW = innerAvailW;
        textH = wrappedLines * lineH;
      }
      desiredW = textW + padX;
      desiredH = textH + padY;
    } else {
      desiredW = padX;
      desiredH = padY;
    }
  }

  let measureWidth = Math.max(desiredW, this.effectiveMinWidth);
  let measureHeight = Math.max(desiredH, this.effectiveMinHeight);
  measureWidth = Math.min(measureWidth, this.effectiveMaxWidth);
  measureHeight = Math.min(measureHeight, this.effectiveMaxHeight);

  const widthAndState = resolveViewSizeAndState(measureWidth, width, widthMode, 0);
  const heightAndState = resolveViewSizeAndState(measureHeight, height, heightMode, 0);
  this.setMeasuredDimension(widthAndState, heightAndState);
}

export function onLayoutView(this: View, left: number, top: number, right: number, bottom: number): void {
  const padL = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
  const padT = this.effectivePaddingTop + this.effectiveBorderTopWidth;
  const padR = this.effectivePaddingRight + this.effectiveBorderRightWidth;
  const padB = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;
  const childRight = Math.max(padL, right - left - padR);
  const childBottom = Math.max(padT, bottom - top - padB);
  this.eachChild((c) => {
    if (isViewInstance(c)) {
      layoutChildView(this, c, padL, padT, childRight, childBottom);
    }
    return true;
  });
}

export function measureViewBox(this: View, availW: number, availH: number): { width: number; height: number } {
  const wSpec = Number.isFinite(availW)
    ? makeMeasureSpec(availW, MEASURE_AT_MOST)
    : makeMeasureSpec(0, MEASURE_UNSPECIFIED);
  const hSpec = Number.isFinite(availH)
    ? makeMeasureSpec(availH, MEASURE_AT_MOST)
    : makeMeasureSpec(0, MEASURE_UNSPECIFIED);
  this._updateEffectiveLayoutValues(
    getMeasureSpecSize(wSpec),
    getMeasureSpecMode(wSpec),
    getMeasureSpecSize(hSpec),
    getMeasureSpecMode(hSpec),
  );
  this.measure(wSpec, hSpec);
  return {
    width: (this._measuredWidth & MEASURED_SIZE_MASK) || 0,
    height: (this._measuredHeight & MEASURED_SIZE_MASK) || 0,
  };
}

export function zeroSubtreeRects(this: View): void {
  this._layoutX = 0;
  this._layoutY = 0;
  this._oldLeft = 0;
  this._oldTop = 0;
  this._oldRight = 0;
  this._oldBottom = 0;
  this._measuredWidth = 0;
  this._measuredHeight = 0;
  this.eachChild((child) => {
    if (isViewInstance(child)) {
      child._zeroSubtreeRects();
    }
    return true;
  });
}

export function computeWindowOrigin(this: View): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let cur: ViewBase | null | undefined = this;
  while (isViewInstance(cur)) {
    x += cur._oldLeft;
    y += cur._oldTop;
    cur = cur.parent;
  }
  return { x, y };
}

export function layoutView(this: View, left: number, top: number, right: number, bottom: number, _setNative = true): void {
  const availW = Math.max(0, right - left);
  const availH = Math.max(0, bottom - top);

  if (this.kernelHost !== null && this.nodeId !== 0) {
    this._layoutX = left;
    this._layoutY = top;
    this._oldLeft = left;
    this._oldTop = top;
    this._oldRight = right;
    this._oldBottom = bottom;
    this._measuredWidth = availW;
    this._measuredHeight = availH;
    this.kernelHost.computeLayout(this.nodeId, availW, availH);
    this.kernelHost.flush?.();
    this._syncSubtreeRectsFromKernel();
    return;
  }

  if (this.isCollapsed) {
    const wasLaidOut = this._hasBeenLaidOut;
    const { boundsChanged } = this._setCurrentLayoutBounds(0, 0, 0, 0);
    this._zeroSubtreeRects();
    this._hasBeenLaidOut = true;
    this._isMeasuredInCurrentPass = false;
    if (!wasLaidOut || boundsChanged) {
      this._isLayoutValid = false;
      this._isRaisingLayoutChanged = true;
      try {
        if (this.hasListeners(ViewBase.layoutChangedEvent)) {
          this.notify({ eventName: ViewBase.layoutChangedEvent, object: this });
        }
      } finally {
        this._isRaisingLayoutChanged = false;
      }
    }
    this._isLayoutValid = true;
    return;
  }

  // If `layout()` was called directly without a preceding `measure()` (e.g. standalone unit tests),
  // run the measure pass first so `effective*` values and child measured dimensions are populated.
  if (!this._isMeasuredInCurrentPass) {
    const wSpec = makeMeasureSpec(availW, MEASURE_EXACTLY);
    const hSpec = makeMeasureSpec(availH, MEASURE_EXACTLY);
    this._updateEffectiveLayoutValues(availW, MEASURE_EXACTLY, availH, MEASURE_EXACTLY);
    this.measure(wSpec, hSpec);
  }

  const wasLaidOut = this._hasBeenLaidOut;
  const { boundsChanged } = this._setCurrentLayoutBounds(left, top, right, bottom);
  const winOrigin = this._computeWindowOrigin();
  const windowPosChanged =
    this._lastWindowX !== winOrigin.x || this._lastWindowY !== winOrigin.y;
  this._lastWindowX = winOrigin.x;
  this._lastWindowY = winOrigin.y;
  this._hasBeenLaidOut = true;
  this._isMeasuredInCurrentPass = false;

  this.onLayout(left, top, right, bottom);

  if (!wasLaidOut || boundsChanged || windowPosChanged) {
    this._isLayoutValid = false;
    this._isRaisingLayoutChanged = true;
    try {
      if (this.hasListeners(ViewBase.layoutChangedEvent)) {
        this.notify({
          eventName: ViewBase.layoutChangedEvent,
          object: this,
        });
      }
    } finally {
      this._isRaisingLayoutChanged = false;
    }
  }
  this._isLayoutValid = true;
}

export function getViewMeasuredWidth(this: View): number {
  this._syncRectFromKernel();
  if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null) {
    if (!this._sabHosted && this._nativeView === undefined) {
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect) {
        return Math.round(rect.width * this._getAndroidDensity());
      }
      return (this._measuredWidth & MEASURED_SIZE_MASK) || 0;
    }
    this._sabSession.flushIfPending();
    const native = this._nativeView as { getMeasuredWidth?: () => number } | undefined;
    if (native && typeof native.getMeasuredWidth === 'function') {
      return Number(native.getMeasuredWidth()) || 0;
    }
    const rect = this._sabSession.getRect(this._sabNodeId);
    if (rect) {
      return Math.round(rect.width * this._getAndroidDensity());
    }
    return (this._measuredWidth & MEASURED_SIZE_MASK) || 0;
  }
  const native = this._nativeView as { getMeasuredWidth?: () => number } | undefined;
  if (
    this.kernelHost === null &&
    !isWindowsWinUIRuntime() &&
    native &&
    typeof native.getMeasuredWidth === 'function'
  ) {
    return Number(native.getMeasuredWidth()) || 0;
  }
  return (this._measuredWidth & MEASURED_SIZE_MASK) || 0;
}

export function getViewMeasuredHeight(this: View): number {
  this._syncRectFromKernel();
  if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null) {
    if (!this._sabHosted && this._nativeView === undefined) {
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect) {
        return Math.round(rect.height * this._getAndroidDensity());
      }
      return (this._measuredHeight & MEASURED_SIZE_MASK) || 0;
    }
    this._sabSession.flushIfPending();
    const native = this._nativeView as { getMeasuredHeight?: () => number } | undefined;
    if (native && typeof native.getMeasuredHeight === 'function') {
      return Number(native.getMeasuredHeight()) || 0;
    }
    const rect = this._sabSession.getRect(this._sabNodeId);
    if (rect) {
      return Math.round(rect.height * this._getAndroidDensity());
    }
    return (this._measuredHeight & MEASURED_SIZE_MASK) || 0;
  }
  const native = this._nativeView as { getMeasuredHeight?: () => number } | undefined;
  if (
    this.kernelHost === null &&
    !isWindowsWinUIRuntime() &&
    native &&
    typeof native.getMeasuredHeight === 'function'
  ) {
    return Number(native.getMeasuredHeight()) || 0;
  }
  return (this._measuredHeight & MEASURED_SIZE_MASK) || 0;
}

export function getViewActualSize(this: View): { width: number; height: number } {
  if (this.kernelHost !== null && this.nodeId !== 0) {
    this._syncRectFromKernel();
    return { width: this._measuredWidth, height: this._measuredHeight };
  }
  if (this._sabNodeId !== 0 && this._sabSession !== null) {
    const rect = this._sabSession.getRect(this._sabNodeId);
    if (rect && (rect.width > 0 || rect.height > 0 || this._nativeView === undefined)) {
      return { width: rect.width, height: rect.height };
    }
  }
  const native = this._nativeView as
    | { getWidth?: () => number; getHeight?: () => number; ActualWidth?: number; ActualHeight?: number }
    | undefined;
  if (this.kernelHost === null && isWindowsWinUIRuntime() && native) {
    const aw = Number(native.ActualWidth);
    const ah = Number(native.ActualHeight);
    if (Number.isFinite(aw) && Number.isFinite(ah) && (aw > 0 || ah > 0)) {
      return { width: aw, height: ah };
    }
  } else if (this.kernelHost === null && native && typeof native.getWidth === 'function') {
    const density = this._getAndroidDensity() || 1;
    return {
      width: Number(native.getWidth()) / density,
      height: Number(native.getHeight?.() ?? 0) / density,
    };
  }
  return {
    width: Math.max(0, this._oldRight - this._oldLeft),
    height: Math.max(0, this._oldBottom - this._oldTop),
  };
}

export function getViewLocationInWindow(this: View): { x: number; y: number } | undefined {
  if (this.kernelHost !== null && this.nodeId !== 0) {
    this._syncRectFromKernel();
    return { x: this._layoutX, y: this._layoutY };
  }
  if (this._sabNodeId !== 0 && this._sabSession !== null) {
    const rect = this._sabSession.getRect(this._sabNodeId);
    if (rect) {
      return { x: rect.x, y: rect.y };
    }
  }
  if (!this._isAddedToNativeVisualTree && !this._hasBeenLaidOut) {
    return undefined;
  }
  return this._computeWindowOrigin();
}

export function getViewLocationOnScreen(this: View): { x: number; y: number } | undefined {
  if (!this._isAddedToNativeVisualTree && !this._hasBeenLaidOut) {
    return undefined;
  }
  if (this.kernelHost !== null && this.nodeId !== 0) {
    this._syncRectFromKernel();
    return { x: this._layoutX, y: this._layoutY };
  }
  if (this._sabNodeId !== 0 && this._sabSession !== null) {
    const rect = this._sabSession.getRect(this._sabNodeId);
    if (rect) {
      return { x: rect.x, y: rect.y };
    }
  }
  return this._computeWindowOrigin();
}

export function getViewLocationRelativeTo(this: View, otherView: View): { x: number; y: number } {
  const absPos = (v: View): { x: number; y: number } => {
    let x = 0;
    let y = 0;
    let cur: ViewBase | null | undefined = v;
    while (isViewInstance(cur)) {
      cur._syncRectFromKernel();
      x += cur._oldLeft;
      y += cur._oldTop;
      cur = cur.parent;
    }
    return { x, y };
  };
  const mine = absPos(this);
  const theirs = absPos(otherView);
  return { x: mine.x - theirs.x, y: mine.y - theirs.y };
}
