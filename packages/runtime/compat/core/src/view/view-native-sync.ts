/**
 * Android native batching, background/font composite snapshots, Android layout params,
 * SAB property synchronization, and Android accessibility delegate syncing for `View`.
 */

import { Font, FontStyle, FontWeight } from '../css/font.js';
import { hasExternalColorConstructor, parseCssColorValue, type CssColorLike } from '../css/style.js';
import {
  applyAndroidBackgroundAndBorder,
  colorToAndroidArgb,
  getAndroidCompatHelpers,
  getAndroidExperimentNamespace,
} from '../layouts/android-legacy.js';
import type { PropertyChangeData } from '../observable.js';
import {
  BACKEND_MASON,
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  mapStandardSabAlignSelf,
} from '../sab-android.js';
import { isWindowsWinUIRuntime } from '../windows-winui.js';
import {
  backgroundColorProperty,
  backgroundImageProperty,
  backgroundInternalProperty,
  backgroundPositionProperty,
  backgroundRepeatProperty,
  backgroundSizeProperty,
  borderBottomColorProperty,
  borderBottomLeftRadiusProperty,
  borderBottomRightRadiusProperty,
  borderBottomWidthProperty,
  borderLeftColorProperty,
  borderLeftWidthProperty,
  borderRightColorProperty,
  borderRightWidthProperty,
  borderTopColorProperty,
  borderTopLeftRadiusProperty,
  borderTopRightRadiusProperty,
  borderTopWidthProperty,
  fontInternalProperty,
} from './view-box-properties.js';
import {
  colorToPrimitive,
  mapAlignSelf,
  parseDimension,
  parseMarginEdgeValue,
  resolveDimensionPx,
} from './view-parsers.js';
import {
  defaultBackgroundInternalSetNative,
  defaultFontInternalSetNative,
} from './view-set-native.js';
import {
  fontFamilyProperty,
  fontSizeProperty,
  fontStyleProperty,
  fontWeightProperty,
} from './view-style-properties.js';
import {
  ANDROID_BATCH_BG_DIRTY,
  ANDROID_BATCH_DEFER_LP,
  ANDROID_BATCH_LP_DIRTY,
  ANDROID_BATCH_MARGIN_DIRTY,
  ANDROID_BATCH_PADDING_DIRTY,
  ANDROID_BATCH_REQUEST_LAYOUT,
  ANDROID_SYNCED_NON_DEFAULT_LP,
  INTERNAL_BG_DIRTY,
  INTERNAL_BG_SET,
  INTERNAL_FONT_DIRTY,
  INTERNAL_FONT_SET,
  SAB_BG_PART_BORDER_COLOR,
  SAB_BG_PART_BORDER_RADIUS,
  SAB_BG_PART_BORDER_WIDTH,
  SAB_BG_PART_COLOR,
  viewState,
  type BackgroundInternalSnapshot,
  type FontInternalSnapshot,
  type LengthValue,
} from './view-types.js';
import type { View } from './view.js';

export function beginAndroidMountBatch(this: View): void {
  if (isWindowsWinUIRuntime()) {
    return;
  }
  this._isBatchSyncingAndroidMount = true;
  this._androidBatchFlags &= ~(
    ANDROID_BATCH_PADDING_DIRTY |
    ANDROID_BATCH_BG_DIRTY |
    ANDROID_BATCH_LP_DIRTY |
    ANDROID_BATCH_DEFER_LP |
    ANDROID_BATCH_MARGIN_DIRTY
  );
}

export function endAndroidMountBatch(this: View): void {
  if (isWindowsWinUIRuntime()) {
    this._isBatchSyncingAndroidMount = false;
    return;
  }
  this._isBatchSyncingAndroidMount = false;
  const flags = this._androidBatchFlags;
  if (
    (flags &
      (ANDROID_BATCH_PADDING_DIRTY | ANDROID_BATCH_BG_DIRTY | ANDROID_BATCH_MARGIN_DIRTY)) ===
    0
  ) {
    return;
  }
  if ((flags & ANDROID_BATCH_MARGIN_DIRTY) !== 0) {
    this._androidBatchFlags &= ~ANDROID_BATCH_MARGIN_DIRTY;
    this._syncSabMargins();
  }
  if ((flags & ANDROID_BATCH_PADDING_DIRTY) !== 0) {
    this._androidBatchFlags &= ~ANDROID_BATCH_PADDING_DIRTY;
    this._syncAndroidPadding();
  }
  if ((flags & ANDROID_BATCH_BG_DIRTY) !== 0) {
    this._androidBatchFlags &= ~ANDROID_BATCH_BG_DIRTY;
    this._syncAndroidBackground();
  }
}

export function beginAndroidResumeBatch(this: View): boolean {
  if (this.kernelHost !== null || this._isBatchSyncingAndroidMount || isWindowsWinUIRuntime()) {
    return false;
  }
  this._isBatchSyncingAndroidMount = true;
  this._androidBatchFlags =
    (this._androidBatchFlags &
      ~(
        ANDROID_BATCH_PADDING_DIRTY |
        ANDROID_BATCH_BG_DIRTY |
        ANDROID_BATCH_LP_DIRTY |
        ANDROID_BATCH_MARGIN_DIRTY
      )) |
    ANDROID_BATCH_DEFER_LP;
  return true;
}

export function endAndroidResumeBatch(this: View): void {
  this._isBatchSyncingAndroidMount = false;
  if (isWindowsWinUIRuntime()) {
    this._androidBatchFlags = 0;
    return;
  }
  const flags = this._androidBatchFlags;
  this._androidBatchFlags =
    flags &
    ~(
      ANDROID_BATCH_PADDING_DIRTY |
      ANDROID_BATCH_BG_DIRTY |
      ANDROID_BATCH_LP_DIRTY |
      ANDROID_BATCH_DEFER_LP |
      ANDROID_BATCH_REQUEST_LAYOUT |
      ANDROID_BATCH_MARGIN_DIRTY
    );
  let triggeredNativeLayout = false;
  if ((flags & ANDROID_BATCH_MARGIN_DIRTY) !== 0) {
    this._syncSabMargins();
    triggeredNativeLayout = true;
  }
  if ((flags & ANDROID_BATCH_PADDING_DIRTY) !== 0) {
    this._syncAndroidPadding();
    triggeredNativeLayout = true;
  }
  if ((flags & ANDROID_BATCH_BG_DIRTY) !== 0) {
    this._syncAndroidBackground();
  }
  if ((flags & ANDROID_BATCH_LP_DIRTY) !== 0) {
    this._syncSelfToAndroidParent();
    triggeredNativeLayout = true;
  }
  if ((flags & ANDROID_BATCH_REQUEST_LAYOUT) !== 0 && !triggeredNativeLayout) {
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (viewState.activeSetupDepth === 0) {
        this._sabSession.markDirty(this._sabNodeId);
      }
    } else {
      const native = this._nativeView as { requestLayout?: () => void } | null | undefined;
      if (native != null && typeof native.requestLayout === 'function') {
        native.requestLayout();
      }
    }
  }
}

export function buildBackgroundInternalSnapshot(this: View): BackgroundInternalSnapshot {
  const useColorObj = hasExternalColorConstructor();
  const toSnapColor = (
    raw: string | number | CssColorLike | undefined,
  ): string | number | CssColorLike | undefined => {
    if (raw === undefined || raw === null || raw === '') return undefined;
    if (!useColorObj) return colorToPrimitive(raw);
    try {
      return parseCssColorValue(raw);
    } catch {
      return colorToPrimitive(raw);
    }
  };
  const withColor = function (
    this: BackgroundInternalSnapshot,
    nextColor: unknown,
  ): BackgroundInternalSnapshot {
    const clone: BackgroundInternalSnapshot = {
      ...this,
      color: nextColor as string | number | CssColorLike | undefined,
    };
    Object.defineProperty(clone, 'withColor', {
      value: withColor,
      enumerable: false,
      configurable: true,
    });
    return clone;
  };
  const density = useColorObj ? this._getAndroidDensity() : 1;
  const snap: BackgroundInternalSnapshot = {
    color: toSnapColor(this.backgroundColor),
    image: this.backgroundImage,
    repeat: this.backgroundRepeat,
    position: this.backgroundPosition,
    size: this.backgroundSize,
    borderTopWidth: this.borderTopWidth * density,
    borderRightWidth: this.borderRightWidth * density,
    borderBottomWidth: this.borderBottomWidth * density,
    borderLeftWidth: this.borderLeftWidth * density,
    borderTopColor: toSnapColor(this.borderTopColor),
    borderRightColor: toSnapColor(this.borderRightColor),
    borderBottomColor: toSnapColor(this.borderBottomColor),
    borderLeftColor: toSnapColor(this.borderLeftColor),
    borderTopLeftRadius: this.borderTopLeftRadius * density,
    borderTopRightRadius: this.borderTopRightRadius * density,
    borderBottomRightRadius: this.borderBottomRightRadius * density,
    borderBottomLeftRadius: this.borderBottomLeftRadius * density,
  };
  Object.defineProperty(snap, 'withColor', {
    value: withColor,
    enumerable: false,
    configurable: true,
  });
  return snap;
}

export function buildFontInternalSnapshot(this: View): FontInternalSnapshot {
  if (hasExternalColorConstructor()) {
    return new Font(
      this.fontFamily as string,
      this.fontSize as number,
      this.fontStyle as any,
      this.fontWeight as any,
    );
  }
  return {
    fontFamily: this.fontFamily,
    fontSize: this.fontSize,
    fontStyle: this.fontStyle,
    fontWeight: this.fontWeight,
  };
}

export function flushBackgroundInternal(this: View): void {
  this._internalSyncFlags &= ~INTERNAL_BG_DIRTY;
  if (!this._hasNativeView) {
    return;
  }
  const setNative = this[backgroundInternalProperty.setNative];
  const isDefaultHandler =
    setNative === defaultBackgroundInternalSetNative &&
    (this._redrawNativeBackground as { _isDefaultRedrawNativeBackground?: boolean })._isDefaultRedrawNativeBackground === true;
  let snap: BackgroundInternalSnapshot | undefined;
  if (isDefaultHandler) {
    if (this.kernelHost === null) {
      this._syncAndroidBackground();
    }
  } else if (typeof setNative === 'function') {
    const getDefaultFn = this[backgroundInternalProperty.getDefault] as
      | (() => unknown)
      | undefined;
    if (
      typeof getDefaultFn === 'function' &&
      !(backgroundInternalProperty.defaultValueKey in this)
    ) {
      this[backgroundInternalProperty.defaultValueKey] = getDefaultFn.call(this);
    }
    snap = this._buildBackgroundInternalSnapshot();
    setNative.call(this, snap);
  }
  const notifySelf = this.hasListeners('backgroundInternalChange');
  const styleObj = this._style;
  const notifyStyle =
    styleObj !== undefined &&
    !styleObj._isForwardingFromStyle &&
    styleObj.hasListeners('backgroundInternalChange');
  if (notifySelf || notifyStyle) {
    if (snap === undefined) {
      snap = this._buildBackgroundInternalSnapshot();
    }
    if (notifySelf) {
      this.notify<PropertyChangeData>({
        object: this,
        eventName: 'backgroundInternalChange',
        propertyName: 'backgroundInternal',
        value: snap,
        oldValue: undefined,
        origin: 'script',
      });
    }
    if (notifyStyle && styleObj !== undefined) {
      styleObj.notify<PropertyChangeData>({
        object: styleObj,
        eventName: 'backgroundInternalChange',
        propertyName: 'backgroundInternal',
        value: snap,
        oldValue: undefined,
        origin: 'script',
      });
    }
  }
}

export function flushFontInternal(this: View): void {
  this._internalSyncFlags &= ~INTERNAL_FONT_DIRTY;
  if (!this._hasNativeView) {
    return;
  }
  const setNative = this[fontInternalProperty.setNative];
  const hasOverride =
    typeof setNative === 'function' &&
    setNative !== defaultFontInternalSetNative;
  let snap: FontInternalSnapshot | undefined;
  if (hasOverride) {
    const getDefaultFn = this[fontInternalProperty.getDefault] as (() => unknown) | undefined;
    if (typeof getDefaultFn === 'function' && !(fontInternalProperty.defaultValueKey in this)) {
      this[fontInternalProperty.defaultValueKey] = getDefaultFn.call(this);
    }
    snap = this._buildFontInternalSnapshot();
    setNative.call(this, snap);
  }
  const notifySelf = this.hasListeners('fontInternalChange');
  const styleObj = this._style;
  const notifyStyle =
    styleObj !== undefined &&
    !styleObj._isForwardingFromStyle &&
    styleObj.hasListeners('fontInternalChange');
  if (notifySelf || notifyStyle) {
    if (snap === undefined) {
      snap = this._buildFontInternalSnapshot();
    }
    if (notifySelf) {
      this.notify<PropertyChangeData>({
        object: this,
        eventName: 'fontInternalChange',
        propertyName: 'fontInternal',
        value: snap,
        oldValue: undefined,
        origin: 'script',
      });
    }
    if (notifyStyle && styleObj !== undefined) {
      styleObj.notify<PropertyChangeData>({
        object: styleObj,
        eventName: 'fontInternalChange',
        propertyName: 'fontInternal',
        value: snap,
        oldValue: undefined,
        origin: 'script',
      });
    }
  }
}

export function flushDeferredInternals(this: View, syncAll: boolean): void {
  if ((this._androidBatchFlags & ANDROID_BATCH_REQUEST_LAYOUT) !== 0) {
    this._androidBatchFlags &= ~ANDROID_BATCH_REQUEST_LAYOUT;
    if (!syncAll && this.kernelHost === null && this._sabNodeId === 0 && !isWindowsWinUIRuntime()) {
      const native = this._nativeView as { requestLayout?: () => void } | null | undefined;
      if (native != null && typeof native.requestLayout === 'function') {
        native.requestLayout();
      }
    }
  }
  const flags = this._internalSyncFlags;
  if (flags === 0) {
    return;
  }
  if (syncAll) {
    if (
      (flags & (INTERNAL_BG_SET | INTERNAL_BG_DIRTY)) !== 0 &&
      !(backgroundInternalProperty.key in this)
    ) {
      if (this._sabNodeId !== 0 && this._sabBgDirtyParts === 0) {
        this._recomputeSabBgPartsForMount();
      }
      this._flushBackgroundInternal();
    }
    if (
      (flags & (INTERNAL_FONT_SET | INTERNAL_FONT_DIRTY)) !== 0 &&
      !(fontInternalProperty.key in this)
    ) {
      this._flushFontInternal();
    }
  } else {
    if ((flags & INTERNAL_BG_DIRTY) !== 0 && !(backgroundInternalProperty.key in this)) {
      this._flushBackgroundInternal();
    }
    if ((flags & INTERNAL_FONT_DIRTY) !== 0 && !(fontInternalProperty.key in this)) {
      this._flushFontInternal();
    }
  }
}

export function recomputeSabBgPartsForMount(this: View): void {
  let parts = 0;
  if (this.backgroundColor !== undefined) parts |= SAB_BG_PART_COLOR;
  if (
    this.borderLeftWidth > 0 ||
    this.borderTopWidth > 0 ||
    this.borderRightWidth > 0 ||
    this.borderBottomWidth > 0
  ) {
    parts |= SAB_BG_PART_BORDER_WIDTH;
  }
  if (
    this.borderLeftColor !== undefined ||
    this.borderTopColor !== undefined ||
    this.borderRightColor !== undefined ||
    this.borderBottomColor !== undefined
  ) {
    parts |= SAB_BG_PART_BORDER_COLOR;
  }
  if (
    this.borderTopLeftRadius > 0 ||
    this.borderTopRightRadius > 0 ||
    this.borderBottomRightRadius > 0 ||
    this.borderBottomLeftRadius > 0
  ) {
    parts |= SAB_BG_PART_BORDER_RADIUS;
  }
  this._sabBgDirtyParts |= parts;
}

export function syncSelfToAndroidParent(this: View): void {
  if (this.kernelHost !== null || this._sabNodeId !== 0 || isWindowsWinUIRuntime()) return;
  if (this._isBatchSyncingAndroidMount) {
    if ((this._androidBatchFlags & ANDROID_BATCH_DEFER_LP) !== 0) {
      this._androidBatchFlags |= ANDROID_BATCH_LP_DIRTY;
    }
    return;
  }
  const parentNative = this.parent?._nativeView as
    | {
        applyChildLayoutParams?: (
          c: unknown,
          wPx: number,
          hPx: number,
          wPct: number,
          hPct: number,
          mL: number,
          mT: number,
          mR: number,
          mB: number,
          hAlign: number,
          vAlign: number,
          minW: number,
          minH: number,
        ) => void;
        setChildSize?: (c: unknown, w: number, h: number) => void;
        setChildSizePercent?: (c: unknown, wPct: number, hPct: number) => void;
        setChildMargins?: (c: unknown, l: number, t: number, r: number, b: number) => void;
        setChildAlignment?: (c: unknown, h: number, v: number) => void;
        setChildMinSize?: (c: unknown, mw: number, mh: number) => void;
      }
    | undefined;
  const childNative = this.nativeViewProtected;
  if (!parentNative || childNative === undefined) {
    this._flushHeadlessIfListening();
    return;
  }

  const hasBatched = typeof parentNative.applyChildLayoutParams === 'function';
  const hasLegacySetters = hasBatched || typeof parentNative.setChildSize === 'function';
  const childView = childNative as {
    getLayoutParams?: () => any;
    setLayoutParams?: (lp: any) => void;
    setMinimumWidth?: (w: number) => void;
    setMinimumHeight?: (h: number) => void;
    requestLayout?: () => void;
  };
  if (!hasLegacySetters && typeof childView.setLayoutParams !== 'function') {
    return;
  }

  const density = this._getAndroidDensity();
  const rawW = this.width;
  const rawH = this.height;
  let wPx = -2;
  let wPct = -1;
  if (typeof rawW === 'number') {
    if (Number.isFinite(rawW)) wPx = Math.max(0, Math.round(rawW * density));
  } else if (typeof rawW === 'object' && rawW !== null && 'unit' in rawW) {
    const u = rawW as { unit: string; value: number };
    if (u.unit === '%') {
      if (u.value === 1) wPx = -1;
      else if (u.value >= 0) wPct = u.value;
    } else if (u.unit === 'px') {
      wPx = Math.max(0, Math.round(u.value));
    } else if (Number.isFinite(u.value)) {
      wPx = Math.max(0, Math.round(u.value * density));
    }
  } else if (typeof rawW === 'string' && rawW !== 'auto' && rawW !== '') {
    const t = rawW.trim().toLowerCase();
    if (t === '100%') {
      wPx = -1;
    } else if (t.endsWith('%')) {
      const pct = Number.parseFloat(t.slice(0, -1));
      if (Number.isFinite(pct) && pct >= 0) wPct = pct / 100;
    } else if (t.endsWith('px')) {
      const px = Number.parseFloat(t.slice(0, -2));
      if (Number.isFinite(px)) wPx = Math.max(0, Math.round(px));
    } else if (t !== '' && t !== 'auto') {
      const dip = resolveDimensionPx(t, Number.NaN);
      if (dip !== null) wPx = Math.max(0, Math.round(dip * density));
    }
  }

  let hPx = -2;
  let hPct = -1;
  if (typeof rawH === 'number') {
    if (Number.isFinite(rawH)) hPx = Math.max(0, Math.round(rawH * density));
  } else if (typeof rawH === 'object' && rawH !== null && 'unit' in rawH) {
    const u = rawH as { unit: string; value: number };
    if (u.unit === '%') {
      if (u.value === 1) hPx = -1;
      else if (u.value >= 0) hPct = u.value;
    } else if (u.unit === 'px') {
      hPx = Math.max(0, Math.round(u.value));
    } else if (Number.isFinite(u.value)) {
      hPx = Math.max(0, Math.round(u.value * density));
    }
  } else if (typeof rawH === 'string' && rawH !== 'auto' && rawH !== '') {
    const t = rawH.trim().toLowerCase();
    if (t === '100%') {
      hPx = -1;
    } else if (t.endsWith('%')) {
      const pct = Number.parseFloat(t.slice(0, -1));
      if (Number.isFinite(pct) && pct >= 0) hPct = pct / 100;
    } else if (t.endsWith('px')) {
      const px = Number.parseFloat(t.slice(0, -2));
      if (Number.isFinite(px)) hPx = Math.max(0, Math.round(px));
    } else if (t !== '' && t !== 'auto') {
      const dip = resolveDimensionPx(t, Number.NaN);
      if (dip !== null) hPx = Math.max(0, Math.round(dip * density));
    }
  }

  const mL =
    typeof this.marginLeft === 'number' && this.marginLeft !== 0
      ? Math.round(this.marginLeft * density)
      : 0;
  const mT =
    typeof this.marginTop === 'number' && this.marginTop !== 0
      ? Math.round(this.marginTop * density)
      : 0;
  const mR =
    typeof this.marginRight === 'number' && this.marginRight !== 0
      ? Math.round(this.marginRight * density)
      : 0;
  const mB =
    typeof this.marginBottom === 'number' && this.marginBottom !== 0
      ? Math.round(this.marginBottom * density)
      : 0;

  const hAlign =
    this.horizontalAlignment === 'left'
      ? 1
      : this.horizontalAlignment === 'center'
        ? 2
        : this.horizontalAlignment === 'right'
          ? 3
          : 0;
  const vAlign =
    this.verticalAlignment === 'top'
      ? 1
      : this.verticalAlignment === 'middle' || this.verticalAlignment === 'center'
        ? 2
        : this.verticalAlignment === 'bottom'
          ? 3
          : 0;

  const minWRaw = this.minWidth;
  const minHRaw = this.minHeight;
  const minWDip = minWRaw !== 'auto' ? resolveDimensionPx(minWRaw, Number.NaN) : null;
  const minHDip = minHRaw !== 'auto' ? resolveDimensionPx(minHRaw, Number.NaN) : null;
  const minW = minWDip !== null ? Math.max(0, Math.round(minWDip * density)) : 0;
  const minH = minHDip !== null ? Math.max(0, Math.round(minHDip * density)) : 0;

  const maxWRaw = this.maxWidth;
  const maxHRaw = this.maxHeight;
  const hasMaxSize =
    (maxWRaw !== undefined && maxWRaw !== 'auto' && maxWRaw !== 'none' && maxWRaw !== '') ||
    (maxHRaw !== undefined && maxHRaw !== 'auto' && maxHRaw !== 'none' && maxHRaw !== '');

  const syncMaxSizeIfNeeded = (): void => {
    if (!hasMaxSize && (this._androidBatchFlags & ANDROID_SYNCED_NON_DEFAULT_LP) === 0) {
      return;
    }
    const parentMax = parentNative as {
      setChildMaxSize?: (
        c: unknown,
        maxW: number,
        maxH: number,
        maxWPct: number,
        maxHPct: number,
      ) => void;
    };
    if (typeof parentMax.setChildMaxSize !== 'function') {
      return;
    }
    const parseMax = (raw: LengthValue | { value?: number; unit?: string } | undefined): { px: number; pct: number } => {
      if (raw === undefined || raw === 'auto' || raw === 'none' || raw === '') {
        return { px: -1, pct: -1 };
      }
      if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
        const v = Number(raw.value);
        if (!Number.isFinite(v) || v < 0) return { px: -1, pct: -1 };
        if (raw.unit === '%') return { px: -1, pct: v };
        if (raw.unit === 'px') return { px: Math.round(v), pct: -1 };
        return { px: Math.round(v * density), pct: -1 };
      }
      if (typeof raw === 'number') {
        return Number.isFinite(raw)
          ? { px: Math.max(0, Math.round(raw * density)), pct: -1 }
          : { px: -1, pct: -1 };
      }
      const s = String(raw).trim().toLowerCase();
      if (s === '' || s === 'auto' || s === 'none') {
        return { px: -1, pct: -1 };
      }
      if (s.endsWith('%')) {
        const pct = Number.parseFloat(s.slice(0, -1));
        return Number.isFinite(pct) && pct >= 0 ? { px: -1, pct: pct / 100 } : { px: -1, pct: -1 };
      }
      if (s.endsWith('px')) {
        const px = Number.parseFloat(s.slice(0, -2));
        return Number.isFinite(px) && px >= 0 ? { px: Math.round(px), pct: -1 } : { px: -1, pct: -1 };
      }
      const dip = resolveDimensionPx(s, Number.NaN);
      return dip !== null && dip >= 0
        ? { px: Math.round(dip * density), pct: -1 }
        : { px: -1, pct: -1 };
    };
    const mxW = parseMax(maxWRaw);
    const mxH = parseMax(maxHRaw);
    parentMax.setChildMaxSize(childNative, mxW.px, mxH.px, mxW.pct, mxH.pct);
  };

  if (hasBatched) {
    const isAllDefaults =
      wPx === -2 &&
      hPx === -2 &&
      wPct < 0 &&
      hPct < 0 &&
      mL === 0 &&
      mT === 0 &&
      mR === 0 &&
      mB === 0 &&
      hAlign === 0 &&
      vAlign === 0 &&
      minW === 0 &&
      minH === 0 &&
      !hasMaxSize;
    if (isAllDefaults && (this._androidBatchFlags & ANDROID_SYNCED_NON_DEFAULT_LP) === 0) {
      return;
    }
    parentNative.applyChildLayoutParams!(
      childNative,
      wPx,
      hPx,
      wPct,
      hPct,
      mL,
      mT,
      mR,
      mB,
      hAlign,
      vAlign,
      minW,
      minH,
    );
    syncMaxSizeIfNeeded();
    if (isAllDefaults) {
      this._androidBatchFlags &= ~ANDROID_SYNCED_NON_DEFAULT_LP;
    } else {
      this._androidBatchFlags |= ANDROID_SYNCED_NON_DEFAULT_LP;
    }
    return;
  }

  if (!hasLegacySetters) {
    // Standard Android ViewGroup parent (e.g. ScrollView, HorizontalScrollView, FrameLayout)
    const g = globalThis as Record<string, any>;
    const isHorizScroll =
      typeof g.android?.widget?.HorizontalScrollView === 'function' &&
      parentNative instanceof g.android.widget.HorizontalScrollView;
    const isVertScroll =
      typeof g.android?.widget?.ScrollView === 'function' &&
      parentNative instanceof g.android.widget.ScrollView;
    // Preserve cross-axis MATCH_PARENT stretch on standard Android parents (e.g. vertical
    // ScrollView defaults to MATCH_PARENT width x WRAP_CONTENT height; HorizontalScrollView
    // defaults to WRAP_CONTENT width x MATCH_PARENT height) so auto-sized stretched children
    // fill their viewport and percentage descendants resolve against an EXACTLY MeasureSpec.
    const effectiveW = wPx === -2 && wPct < 0 && !isHorizScroll && hAlign === 0 ? -1 : wPx;
    const effectiveH = hPx === -2 && hPct < 0 && !isVertScroll && vAlign === 0 ? -1 : hPx;
    const helpers = getAndroidCompatHelpers();
    if (helpers && typeof helpers.applyStandardLayoutParams === 'function') {
      helpers.applyStandardLayoutParams(
        parentNative,
        childNative,
        effectiveW,
        effectiveH,
        mL,
        mT,
        mR,
        mB,
        minW,
        minH,
        0,
      );
      return;
    }
    let lp = childView.getLayoutParams?.();
    if (!lp && g.android?.widget?.FrameLayout?.LayoutParams) {
      lp = new g.android.widget.FrameLayout.LayoutParams(effectiveW, effectiveH);
    }
    if (lp) {
      lp.width = effectiveW;
      lp.height = effectiveH;
      if (typeof lp.setMargins === 'function') {
        lp.setMargins(mL, mT, mR, mB);
      }
      childView.setLayoutParams?.(lp);
    }
    if (minW > 0) {
      childView.setMinimumWidth?.(minW);
    }
    if (minH > 0) {
      childView.setMinimumHeight?.(minH);
    }
    childView.requestLayout?.();
    return;
  }

  parentNative.setChildSize?.(childNative, wPx, hPx);
  if (wPct >= 0 || hPct >= 0) {
    parentNative.setChildSizePercent?.(childNative, wPct, hPct);
  }
  parentNative.setChildMargins?.(childNative, mL, mT, mR, mB);
  parentNative.setChildAlignment?.(childNative, hAlign, vAlign);
  if (minWDip !== null || minHDip !== null) {
    parentNative.setChildMinSize?.(childNative, minW, minH);
  }
  syncMaxSizeIfNeeded();
}

export function getAndroidDensity(this: View): number {
  if (viewState.cachedAndroidDensity !== null) {
    return viewState.cachedAndroidDensity;
  }
  try {
    const d = (this._context as { getResources?: () => { getDisplayMetrics?: () => { density?: number } } })
      ?.getResources?.()
      ?.getDisplayMetrics?.()?.density;
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
      viewState.cachedAndroidDensity = d;
      return d;
    }
    return 1;
  } catch {
    return 1;
  }
}

export function syncSabMargins(this: View): void {
  if (this._sabNodeId === 0 || this._sabSession === null || this._sabBackendId === BACKEND_MASON) return;
  const mL = typeof this.marginLeft === 'number' && Number.isFinite(this.marginLeft) ? this.marginLeft : 0;
  const mT = typeof this.marginTop === 'number' && Number.isFinite(this.marginTop) ? this.marginTop : 0;
  const mR = typeof this.marginRight === 'number' && Number.isFinite(this.marginRight) ? this.marginRight : 0;
  const mB = typeof this.marginBottom === 'number' && Number.isFinite(this.marginBottom) ? this.marginBottom : 0;
  this._sabSession.setFourEdgesF32(this._sabNodeId, StandardLayoutF32Prop.MARGIN_LEFT, mL, mT, mR, mB);
}

export function syncAndroidPadding(this: View): void {
  if (this.kernelHost !== null || isWindowsWinUIRuntime()) return;
  if (this._sabBackendId === BACKEND_MASON && !this._sabHosted) return;
  if (this._isBatchSyncingAndroidMount) {
    this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
    return;
  }
  if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
    this._sabSession.setFourEdgesF32(
      this._sabNodeId,
      StandardLayoutF32Prop.PADDING_LEFT,
      this.paddingLeft,
      this.paddingTop,
      this.paddingRight,
      this.paddingBottom,
    );
    return;
  }
  const native = this._nativeView as
    | { setPadding?: (l: number, t: number, r: number, b: number) => void }
    | undefined;
  if (native && typeof native.setPadding === 'function') {
    const d = this._getAndroidDensity();
    native.setPadding(
      Math.round(this.paddingLeft * d),
      Math.round(this.paddingTop * d),
      Math.round(this.paddingRight * d),
      Math.round(this.paddingBottom * d),
    );
  } else {
    this._flushHeadlessIfListening();
  }
}

export function syncSabBackground(this: View): void {
  const session = this._sabSession;
  const nodeId = this._sabNodeId;
  if (session === null || nodeId === 0) return;
  if (this._sabBackendId === BACKEND_MASON && !this._sabHosted) {
    this._sabBgDirtyParts = 0;
    return;
  }
  const parts = this._sabBgDirtyParts;
  this._sabBgDirtyParts = 0;
  if ((parts & SAB_BG_PART_COLOR) !== 0) {
    const bg = colorToPrimitive(this.backgroundColor);
    session.setBgColor(nodeId, bg !== undefined ? colorToAndroidArgb(bg) : 0);
  }
  if ((parts & SAB_BG_PART_BORDER_WIDTH) !== 0) {
    session.setFourEdgesF32(
      nodeId,
      StandardLayoutF32Prop.BORDER_WIDTH,
      this.borderLeftWidth,
      this.borderTopWidth,
      this.borderRightWidth,
      this.borderBottomWidth,
    );
  }
  if ((parts & SAB_BG_PART_BORDER_COLOR) !== 0) {
    const cL = colorToPrimitive(this.borderLeftColor);
    const cT = colorToPrimitive(this.borderTopColor);
    const cR = colorToPrimitive(this.borderRightColor);
    const cB = colorToPrimitive(this.borderBottomColor);
    const defaultColor = 0xff000000 | 0;
    session.setFourBorderColors(
      nodeId,
      cL !== undefined ? colorToAndroidArgb(cL) : defaultColor,
      cT !== undefined ? colorToAndroidArgb(cT) : defaultColor,
      cR !== undefined ? colorToAndroidArgb(cR) : defaultColor,
      cB !== undefined ? colorToAndroidArgb(cB) : defaultColor,
    );
  }
  if ((parts & SAB_BG_PART_BORDER_RADIUS) !== 0) {
    session.setFourCornerRadiiF32(
      nodeId,
      this.borderTopLeftRadius,
      this.borderTopRightRadius,
      this.borderBottomRightRadius,
      this.borderBottomLeftRadius,
    );
  }
}

export function syncAndroidBackground(
  this: View,
  hasOverride: boolean,
  overrideBgColor?: string | number | undefined,
): void {
  if (this.kernelHost !== null || isWindowsWinUIRuntime()) return;
  if (this._sabBackendId === BACKEND_MASON && !this._sabHosted) {
    this._sabBgDirtyParts = 0;
    return;
  }
  if (this._isBatchSyncingAndroidMount) {
    this._androidBatchFlags |= ANDROID_BATCH_BG_DIRTY;
    return;
  }
  if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted && !hasOverride) {
    this._syncSabBackground();
    return;
  }
  const bgColor =
    hasOverride ? overrideBgColor : colorToPrimitive(this.backgroundColor);
  this._androidBgDrawable = applyAndroidBackgroundAndBorder(
    this.nativeViewProtected,
    this._androidBgDrawable,
    bgColor,
    this.borderTopWidth,
    colorToPrimitive(this.borderTopColor),
    this.borderTopLeftRadius,
    this._getAndroidDensity(),
  );
}

export function syncAndroidAccessibilityDelegate(this: View): void {
  if (isWindowsWinUIRuntime()) {
    return;
  }
  const native = this.nativeViewProtected as
    | { setAccessibilityDelegate?: (d: unknown) => void; getContext?: () => any }
    | undefined;
  if (this.kernelHost !== null || !native) {
    return;
  }
  const nsRuntime = getAndroidExperimentNamespace()?.NsAndroidRuntime;
  if (nsRuntime && typeof nsRuntime.applyAccessibilityRole === 'function') {
    const role = (this as any).accessibilityRole;
    const tid = (this as any).testID;
    nsRuntime.applyAccessibilityRole(
      native,
      role ? String(role) : null,
      tid ? String(tid) : null,
    );
    return;
  }
  if (typeof native.setAccessibilityDelegate !== 'function') {
    return;
  }
  const g = globalThis as Record<string, any>;
  if (!g.android?.view?.View?.AccessibilityDelegate) {
    return;
  }
  try {
    const ctx = native.getContext?.() ?? this._context;
    const mgr = ctx?.getSystemService?.(g.android.content.Context.ACCESSIBILITY_SERVICE);
    const enabled = Boolean(mgr?.isEnabled?.());
    const touchExploration = enabled && Boolean(mgr?.isTouchExplorationEnabled?.());
    const hasExplicitA11y = Boolean(
      (this as any).accessibilityRole || (this as any).testID,
    );
    if (!enabled || (!touchExploration && !hasExplicitA11y)) {
      return;
    }
    const roleClassMap: Record<string, string> = {
      button: 'android.widget.Button',
      link: 'android.widget.Button',
      image: 'android.widget.ImageView',
      imagebutton: 'android.widget.ImageButton',
      checkbox: 'android.widget.CheckBox',
      switch: 'android.widget.Switch',
      radiobutton: 'android.widget.RadioButton',
      progressbar: 'android.widget.ProgressBar',
      search: 'android.widget.EditText',
      text: 'android.widget.TextView',
    };
    const owner = this;
    const Delegate = g.android.view.View.AccessibilityDelegate.extend({
      onInitializeAccessibilityNodeInfo(host: any, info: any) {
        this.super.onInitializeAccessibilityNodeInfo(host, info);
        const tid = (owner as any).testID;
        if (tid && typeof info.setViewIdResourceName === 'function') {
          info.setViewIdResourceName(String(tid));
        }
        const role = (owner as any).accessibilityRole;
        if (role && roleClassMap[String(role).toLowerCase()]) {
          info.setClassName(roleClassMap[String(role).toLowerCase()]);
        }
      },
    });
    this._androidA11yDelegate = new Delegate();
    native.setAccessibilityDelegate(this._androidA11yDelegate);
  } catch {
    // ignore if accessibility delegate cannot be created
  }
}
