/**
 * `View` class combining layout, native/SAB syncing, styling, and animation hooks.
 */

import {
  Animation,
  registerViewAnimation,
  stopViewAnimations,
  unregisterViewAnimation,
  type AnimationDefinition,
  type AnimationPromise,
} from '../animation.js';
import type { CoreTypes } from '../core-types.js';
import type { CssColorLike } from '../css/style.js';
import type { CompatRect } from '../kernel-host.js';
import type { EventData } from '../observable.js';
import { ViewBase } from './view-base.js';
import { backgroundInternalProperty, fontInternalProperty } from './view-box-properties.js';
import {
  combineViewMeasuredStates,
  computeWindowOrigin,
  flushHeadlessIfListening,
  flushHeadlessLayoutRoot,
  getViewActualSize,
  getViewHeadlessRoot,
  getViewIsLayoutValid,
  getViewLocationInWindow,
  getViewLocationOnScreen,
  getViewLocationRelativeTo,
  getViewMeasuredHeight,
  getViewMeasuredWidth,
  isViewHeadlessTree,
  layoutChildView,
  layoutView,
  maybeFlushOnLayoutChangedListener,
  measureChildView,
  measureViewBox,
  onLayoutView,
  onMeasureView,
  requestViewLayout,
  resolveViewSizeAndState,
  setCurrentLayoutBounds,
  subtreeHasLayoutChangedListeners,
  syncSubtreeRectsFromKernel,
  syncViewRectFromKernel,
  updateEffectiveLayoutValues,
  zeroSubtreeRects,
} from './view-layout.js';
import {
  beginAndroidMountBatch,
  beginAndroidResumeBatch,
  buildBackgroundInternalSnapshot,
  buildFontInternalSnapshot,
  endAndroidMountBatch,
  endAndroidResumeBatch,
  flushBackgroundInternal,
  flushDeferredInternals,
  flushFontInternal,
  getAndroidDensity,
  recomputeSabBgPartsForMount,
  syncAndroidAccessibilityDelegate,
  syncAndroidBackground,
  syncAndroidPadding,
  syncSabBackground,
  syncSabMargins,
  syncSelfToAndroidParent,
} from './view-native-sync.js';
import { colorToPrimitive, resolveDimensionPx } from './view-parsers.js';
import { registerViewClass } from './view-registration.js';
import {
  INTERNAL_BG_DIRTY,
  INTERNAL_BG_SET,
  INTERNAL_FONT_DIRTY,
  INTERNAL_FONT_SET,
  MEASURED_HEIGHT_STATE_SHIFT,
  MEASURED_SIZE_MASK,
  MEASURED_STATE_MASK,
  SAB_BG_PART_ALL,
  viewState,
  type AlignContentValue,
  type AlignItemsValue,
  type AlignSelfValue,
  type BackgroundInternalSnapshot,
  type DockValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type FontInternalSnapshot,
  type HorizontalAlignmentValue,
  type JustifyContentValue,
  type LayoutBounds,
  type LengthValue,
  type TextAlignmentValue,
  type VerticalAlignmentValue,
  type VisibilityValue,
} from './view-types.js';

export class View extends ViewBase {
  [key: symbol]: any;
  declare width: LengthValue;
  declare height: LengthValue;
  declare minWidth: LengthValue;
  declare minHeight: LengthValue;
  declare maxWidth: LengthValue;
  declare maxHeight: LengthValue;
  declare margin: any;
  declare marginTop: any;
  declare marginRight: any;
  declare marginBottom: any;
  declare marginLeft: any;
  declare padding: string | number;
  declare paddingTop: number;
  declare paddingRight: number;
  declare paddingBottom: number;
  declare paddingLeft: number;
  declare backgroundColor: string | number | CssColorLike | undefined;
  declare backgroundImage: any;
  declare backgroundRepeat: string;
  declare backgroundSize: string;
  declare backgroundPosition: string;
  declare background: string;
  declare borderTopWidth: number;
  declare borderRightWidth: number;
  declare borderBottomWidth: number;
  declare borderLeftWidth: number;
  declare borderWidth: string | number;
  declare borderTopColor: string | number | CssColorLike | undefined;
  declare borderRightColor: string | number | CssColorLike | undefined;
  declare borderBottomColor: string | number | CssColorLike | undefined;
  declare borderLeftColor: string | number | CssColorLike | undefined;
  declare borderColor: string | number | CssColorLike | undefined;
  declare borderTopLeftRadius: number;
  declare borderTopRightRadius: number;
  declare borderBottomRightRadius: number;
  declare borderBottomLeftRadius: number;
  declare borderRadius: string | number;
  declare opacity: number;
  declare visibility: VisibilityValue;
  declare flexDirection: FlexDirectionValue;
  declare flexWrap: FlexWrapValue;
  declare flexGrow: number;
  declare flexShrink: number;
  declare flexBasis: LengthValue;
  declare gap: number;
  declare rowGap: number;
  declare columnGap: number;
  declare justifyContent: JustifyContentValue;
  declare alignItems: AlignItemsValue;
  declare alignSelf: AlignSelfValue;
  declare alignContent: AlignContentValue;
  declare order: number;
  declare horizontalAlignment: HorizontalAlignmentValue;
  declare verticalAlignment: VerticalAlignmentValue;
  declare color: string | number | CssColorLike | undefined;
  declare fontSize: number;
  declare fontFamily: string | undefined;
  declare fontWeight: string | number;
  declare fontStyle: string;
  declare font: string;
  declare textAlignment: TextAlignmentValue;
  declare textDecoration: string;
  declare textTransform: string;
  declare whiteSpace: string;
  declare textOverflow: string;
  declare letterSpacing: number;
  declare lineHeight: number;
  declare clipPath: string | undefined;
  declare zIndex: number;
  declare boxShadow: string | undefined;
  declare textShadow: any;
  declare perspective: number;
  declare fontScaleInternal: number;
  declare iosAccessibilityAdjustsFontSize: boolean;
  declare iosAccessibilityMinFontScale: number;
  declare iosAccessibilityMaxFontScale: number;
  declare direction: string | undefined;
  declare cornerShape: CoreTypes.CornerShapeType | undefined;
  declare iosCornerShape: CoreTypes.IosCornerShapeType | undefined;
  declare translateX: number;
  declare translateY: number;
  declare scaleX: number;
  declare scaleY: number;
  declare rotate: number;
  declare rotateX: number;
  declare rotateY: number;
  declare androidElevation: number;
  declare clipToOutline: boolean;
  declare isEnabled: boolean;
  declare isUserInteractionEnabled: boolean;
  declare automationText: string | undefined;
  declare row: number;
  declare col: number;
  declare rowSpan: number;
  declare colSpan: number;
  declare dock: DockValue;
  declare left: number;
  declare top: number;

  get isCollapsed(): boolean {
    const vis = (this.visibility ?? 'visible').trim().toLowerCase();
    return vis === 'collapse' || vis === 'collapsed';
  }

  get column(): number {
    return this.col;
  }

  set column(value: number) {
    this.col = value;
  }

  get columnSpan(): number {
    return this.colSpan;
  }

  set columnSpan(value: number) {
    this.colSpan = value;
  }

  // Lean own fields for active Android mount/style state; headless-only fields default on `View.prototype`.
  /** @internal */ _internalSyncFlags = 0;
  /** @internal */ _isBatchSyncingAndroidMount = false;
  /** @internal */ _androidBatchFlags = 0;
  /** @internal */ _androidBgDrawable: unknown = undefined;
  /** @internal */ _sabBgDirtyParts = 0;

  declare effectiveMinWidth: number;
  declare effectiveMinHeight: number;
  declare effectiveMaxWidth: number;
  declare effectiveMaxHeight: number;
  declare effectiveWidth: number;
  declare effectiveHeight: number;
  declare effectivePaddingTop: number;
  declare effectivePaddingRight: number;
  declare effectivePaddingBottom: number;
  declare effectivePaddingLeft: number;
  declare effectiveMarginTop: number;
  declare effectiveMarginRight: number;
  declare effectiveMarginBottom: number;
  declare effectiveMarginLeft: number;
  declare effectiveBorderTopWidth: number;
  declare effectiveBorderRightWidth: number;
  declare effectiveBorderBottomWidth: number;
  declare effectiveBorderLeftWidth: number;

  declare _currentWidthMeasureSpec: number;
  declare _currentHeightMeasureSpec: number;

  /** @internal */ declare _isLayoutValid: boolean;
  /** @internal */ declare _isRaisingLayoutChanged: boolean;
  /** @internal */ declare _isFlushingHeadlessLayout: boolean;
  /** @internal */ declare _isMeasuredInCurrentPass: boolean;

  /** @internal */ declare _measuredWidth: number;
  /** @internal */ declare _measuredHeight: number;
  /** @internal */ declare _layoutX: number;
  /** @internal */ declare _layoutY: number;
  /** @internal */ declare _oldLeft: number;
  /** @internal */ declare _oldTop: number;
  /** @internal */ declare _oldRight: number;
  /** @internal */ declare _oldBottom: number;
  /** @internal */ declare _lastWindowX: number;
  /** @internal */ declare _lastWindowY: number;
  /** @internal */ declare _hasBeenLaidOut: boolean;
  /** @internal */ declare _intrinsicMeasure:
    | ((availW: number, availH: number) => { width: number; height: number })
    | undefined;

  /** @internal */ declare _androidA11yDelegate: unknown;
  /** @internal */ declare _isView: boolean;

  declare originX: number;
  declare originY: number;

  get isLayoutValid(): boolean {
    return getViewIsLayoutValid.call(this);
  }

  set isLayoutValid(value: boolean) {
    this._isLayoutValid = value;
  }

  /** @internal */
  _isHeadlessTree(): boolean {
    return isViewHeadlessTree.call(this);
  }

  /** @internal */
  _getHeadlessRoot(): View {
    return getViewHeadlessRoot.call(this);
  }

  /** @internal */
  _flushHeadlessLayoutRoot(): void {
    flushHeadlessLayoutRoot.call(this);
  }

  /** @internal */
  _maybeFlushOnLayoutChangedListener(eventName: unknown): void {
    maybeFlushOnLayoutChangedListener.call(this, eventName);
  }

  override on<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
  ): void {
    super.on(eventName, callback, thisArg);
    this._maybeFlushOnLayoutChangedListener(eventName);
  }

  override once<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
  ): void {
    super.once(eventName, callback, thisArg);
    this._maybeFlushOnLayoutChangedListener(eventName);
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);
    this._maybeFlushOnLayoutChangedListener(eventName);
  }

  override onLoaded(): void {
    super.onLoaded();
    if (
      viewState.everAddedLayoutChangedListener &&
      this._isHeadlessTree() &&
      !this._isLayoutValid &&
      subtreeHasLayoutChangedListeners(this._getHeadlessRoot())
    ) {
      this._flushHeadlessLayoutRoot();
    }
  }

  _flushHeadlessIfListening(): void {
    flushHeadlessIfListening.call(this);
  }

  override requestLayout(): void {
    requestViewLayout.call(this);
  }

  override disposeNativeView(): void {
    this._isBatchSyncingAndroidMount = false;
    this._androidBatchFlags = 0;
    this._androidBgDrawable = undefined;
    this._sabBgDirtyParts = 0;
    super.disposeNativeView();
  }

  protected override _beginAndroidMountBatch(): void {
    beginAndroidMountBatch.call(this);
  }

  protected override _endAndroidMountBatch(): void {
    endAndroidMountBatch.call(this);
  }

  protected override _beginAndroidResumeBatch(): boolean {
    return beginAndroidResumeBatch.call(this);
  }

  protected override _endAndroidResumeBatch(): void {
    endAndroidResumeBatch.call(this);
  }

  _redrawNativeBackground(value?: unknown): void {
    if (value && typeof value === 'object' && 'color' in value) {
      const snap = value as BackgroundInternalSnapshot;
      this._syncAndroidBackground(colorToPrimitive(snap.color));
      return;
    }
    this._syncAndroidBackground();
  }

  _buildBackgroundInternalSnapshot(): BackgroundInternalSnapshot {
    return buildBackgroundInternalSnapshot.call(this);
  }

  _buildFontInternalSnapshot(): FontInternalSnapshot {
    return buildFontInternalSnapshot.call(this);
  }

  protected _flushBackgroundInternal(): void {
    flushBackgroundInternal.call(this);
  }

  protected _flushFontInternal(): void {
    flushFontInternal.call(this);
  }

  protected override _flushDeferredInternals(syncAll: boolean): void {
    flushDeferredInternals.call(this, syncAll);
  }

  /** @internal */
  _recomputeSabBgPartsForMount(): void {
    recomputeSabBgPartsForMount.call(this);
  }

  /** @internal Mark composite `backgroundInternalProperty` dirty (zero-allocation fast path). */
  _syncBackgroundInternal(part: number = SAB_BG_PART_ALL): void {
    if (backgroundInternalProperty.key in this) {
      delete this[backgroundInternalProperty.key];
    }
    this._sabBgDirtyParts |= part;
    this._internalSyncFlags |= INTERNAL_BG_SET | INTERNAL_BG_DIRTY;
    if (this._suspendNativeUpdatesCount > 0 || !this._hasNativeView) {
      return;
    }
    this._flushBackgroundInternal();
  }

  /** @internal Mark composite `fontInternalProperty` dirty (zero-allocation fast path). */
  _syncFontInternal(): void {
    if (fontInternalProperty.key in this) {
      delete this[fontInternalProperty.key];
    }
    this._internalSyncFlags |= INTERNAL_FONT_SET | INTERNAL_FONT_DIRTY;
    if (this._suspendNativeUpdatesCount > 0 || !this._hasNativeView) {
      return;
    }
    this._flushFontInternal();
  }

  /**
   * Optional intrinsic measurement callback for headless pure-TS layout (e.g. mocking
   * text/image measurement in Node/Vitest without MasonKit).
   */
  setIntrinsicMeasure(
    measure: ((availW: number, availH: number) => { width: number; height: number }) | undefined,
  ): void {
    this._intrinsicMeasure = measure;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context !== undefined && this._context !== null) {
      const androidViewCtor = (globalThis as { android?: { view?: { View?: new (c: unknown) => unknown } } })
        .android?.view?.View;
      if (typeof androidViewCtor === 'function') {
        return new androidViewCtor(this._context);
      }
    }
    return super.createNativeView();
  }

  /** @internal */
  _syncRectFromKernel(): CompatRect | null {
    return syncViewRectFromKernel.call(this);
  }

  /** @internal */
  _syncSubtreeRectsFromKernel(): void {
    syncSubtreeRectsFromKernel.call(this);
  }

  protected _clampWidth(value: number, basis: number): number {
    let result = value;
    const maxW = resolveDimensionPx(this.maxWidth, basis);
    if (maxW !== null && result > maxW) result = maxW;
    const minW = resolveDimensionPx(this.minWidth, basis);
    if (minW !== null && result < minW) result = minW;
    return result < 0 ? 0 : result;
  }

  protected _clampHeight(value: number, basis: number): number {
    let result = value;
    const maxH = resolveDimensionPx(this.maxHeight, basis);
    if (maxH !== null && result > maxH) result = maxH;
    const minH = resolveDimensionPx(this.minHeight, basis);
    if (minH !== null && result < minH) result = minH;
    return result < 0 ? 0 : result;
  }

  static resolveSizeAndState(
    size: number,
    specSize: number,
    specMode: number,
    childMeasuredState: number,
  ): number {
    return resolveViewSizeAndState(size, specSize, specMode, childMeasuredState);
  }

  static combineMeasuredStates(curState: number, newState: number): number {
    return combineViewMeasuredStates(curState, newState);
  }

  static measureChild(
    parent: View,
    child: View,
    widthMeasureSpec: number,
    heightMeasureSpec: number,
  ): { measuredWidth: number; measuredHeight: number } {
    return measureChildView(parent, child, widthMeasureSpec, heightMeasureSpec);
  }

  static layoutChild(
    parent: View,
    child: View,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    layoutChildView(parent, child, left, top, right, bottom);
  }

  _updateEffectiveLayoutValues(
    parentWidthMeasureSize: number,
    parentWidthMeasureMode: number,
    parentHeightMeasureSize: number,
    parentHeightMeasureMode: number,
  ): void {
    updateEffectiveLayoutValues.call(
      this,
      parentWidthMeasureSize,
      parentWidthMeasureMode,
      parentHeightMeasureSize,
      parentHeightMeasureMode,
    );
  }

  _setCurrentMeasureSpecs(widthMeasureSpec: number, heightMeasureSpec: number): boolean {
    const changed =
      this._currentWidthMeasureSpec !== widthMeasureSpec ||
      this._currentHeightMeasureSpec !== heightMeasureSpec;
    this._currentWidthMeasureSpec = widthMeasureSpec;
    this._currentHeightMeasureSpec = heightMeasureSpec;
    return changed;
  }

  _getCurrentLayoutBounds(): LayoutBounds {
    return {
      left: this._oldLeft,
      top: this._oldTop,
      right: this._oldRight,
      bottom: this._oldBottom,
    };
  }

  _setDefaultPaddings(_insets?: unknown): void {
    // Subclasses (e.g. MasonKit) may override to apply default safe-area insets.
  }

  _setCurrentLayoutBounds(
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): { boundsChanged: boolean; sizeChanged: boolean } {
    return setCurrentLayoutBounds.call(this, left, top, right, bottom);
  }

  getSafeAreaInsets(): LayoutBounds {
    return { left: 0, top: 0, right: 0, bottom: 0 };
  }

  setMeasuredDimension(measuredWidth: number, measuredHeight: number): void {
    this._measuredWidth = measuredWidth;
    this._measuredHeight = measuredHeight;
  }

  getMeasuredState(): number {
    return (
      (this._measuredWidth & MEASURED_STATE_MASK) |
      ((this._measuredHeight >> MEASURED_HEIGHT_STATE_SHIFT) &
        (MEASURED_STATE_MASK >> MEASURED_HEIGHT_STATE_SHIFT))
    );
  }

  measure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    this._setCurrentMeasureSpecs(widthMeasureSpec, heightMeasureSpec);
    this._isMeasuredInCurrentPass = true;
    if (this.isCollapsed) {
      this.setMeasuredDimension(0, 0);
      return;
    }
    this.onMeasure(widthMeasureSpec, heightMeasureSpec);
  }

  onMeasure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    onMeasureView.call(this, widthMeasureSpec, heightMeasureSpec);
  }

  onLayout(left: number, top: number, right: number, bottom: number): void {
    onLayoutView.call(this, left, top, right, bottom);
  }

  _measure(availW: number, availH: number): { width: number; height: number } {
    return measureViewBox.call(this, availW, availH);
  }

  protected _measureContent(availW: number, availH: number): { width: number; height: number } {
    if (this._intrinsicMeasure) {
      return this._intrinsicMeasure(availW, availH);
    }
    return { width: 0, height: 0 };
  }

  _zeroSubtreeRects(): void {
    zeroSubtreeRects.call(this);
  }

  _arrange(x: number, y: number, width: number, height: number): void {
    this.layout(x, y, x + Math.max(0, width), y + Math.max(0, height));
  }

  /** Lay out child views inside `(width, height)` in pure-TS headless mode. */
  protected _layoutChildren(width: number, height: number): void {
    this.onLayout(0, 0, width, height);
  }

  /** @internal */
  _computeWindowOrigin(): { x: number; y: number } {
    return computeWindowOrigin.call(this);
  }

  layout(left: number, top: number, right: number, bottom: number, setNative = true): void {
    layoutView.call(this, left, top, right, bottom, setNative);
  }

  protected _syncSelfToAndroidParent(): void {
    syncSelfToAndroidParent.call(this);
  }

  protected _getAndroidDensity(): number {
    return getAndroidDensity.call(this);
  }

  protected _syncSabMargins(): void {
    syncSabMargins.call(this);
  }

  protected _syncAndroidPadding(): void {
    syncAndroidPadding.call(this);
  }

  protected _syncSabBackground(): void {
    syncSabBackground.call(this);
  }

  protected _syncAndroidBackground(overrideBgColor?: string | number | undefined): void {
    syncAndroidBackground.call(this, arguments.length > 0, overrideBgColor);
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    if (child instanceof View) {
      child._syncSelfToAndroidParent();
    }
  }

  getMeasuredWidth(): number {
    return getViewMeasuredWidth.call(this);
  }

  getMeasuredHeight(): number {
    return getViewMeasuredHeight.call(this);
  }

  getActualSize(): { width: number; height: number } {
    return getViewActualSize.call(this);
  }

  getLocationInWindow(): { x: number; y: number } | undefined {
    return getViewLocationInWindow.call(this);
  }

  getLocationOnScreen(): { x: number; y: number } | undefined {
    return getViewLocationOnScreen.call(this);
  }

  getLocationRelativeTo(otherView: View): { x: number; y: number } {
    return getViewLocationRelativeTo.call(this, otherView);
  }

  /** @internal */
  _syncAndroidAccessibilityDelegate(): void {
    syncAndroidAccessibilityDelegate.call(this);
  }

  createAnimation(animationDefinition: AnimationDefinition): Animation {
    return new Animation([{ ...animationDefinition, target: this }]);
  }

  animate(animationDefinition: AnimationDefinition): AnimationPromise {
    return this.createAnimation(animationDefinition).play();
  }

  _addAnimation(animation: Animation): void {
    registerViewAnimation(this, animation);
  }

  _removeAnimation(animation: Animation): boolean {
    const removed = unregisterViewAnimation(this, animation);
    if (removed && animation.isPlaying) {
      animation.cancel();
    }
    return removed;
  }

  override _stopAnimationsForTearDown(): void {
    stopViewAnimations(this);
  }
}

registerViewClass(View);
