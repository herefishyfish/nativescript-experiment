/**
 * `[prop.setNative]` prototype handlers installed onto `View.prototype` prior to
 * property registration.
 */

import { TransformProp } from '../animation.js';
import type { CssColorLike } from '../css/style.js';
import {
  CompatDisplayMode,
  CompatEdgeMask,
  CompatHostVisibility,
  CompatStyleProp,
  CompatStyleUnit,
  parseColorToRgba,
} from '../kernel-host.js';
import { applyAndroidFontWeight } from '../layouts/android-legacy.js';
import {
  applyWinUIViewBackground,
  applyWinUIViewOpacity,
  applyWinUIViewVisibility,
  isWindowsWinUIRuntime,
} from '../windows-winui.js';
import {
  BACKEND_MASON,
  StandardA11yProp,
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  mapStandardSabA11yRole,
  mapStandardSabAlignSelf,
} from '../sab-android.js';
import {
  backgroundColorProperty,
  backgroundInternalProperty,
  fontInternalProperty,
  heightProperty,
  marginBottomProperty,
  marginLeftProperty,
  marginRightProperty,
  marginTopProperty,
  maxHeightProperty,
  maxWidthProperty,
  minHeightProperty,
  minWidthProperty,
  paddingBottomProperty,
  paddingLeftProperty,
  paddingRightProperty,
  paddingTopProperty,
  widthProperty,
} from './view-box-properties.js';
import {
  colorToPrimitive,
  mapAlignItems,
  mapAlignSelf,
  mapFlexDirection,
  mapFlexWrap,
  mapJustifyContent,
  mapVisibility,
  parseDimension,
} from './view-parsers.js';
import {
  accessibilityLabelProperty,
  accessibilityRoleProperty,
  alignItemsProperty,
  alignSelfProperty,
  androidElevationProperty,
  clipToOutlineProperty,
  columnGapProperty,
  flexBasisProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  fontWeightProperty,
  gapProperty,
  horizontalAlignmentProperty,
  isEnabledProperty,
  justifyContentProperty,
  opacityProperty,
  originXProperty,
  originYProperty,
  rotateProperty,
  rowGapProperty,
  scaleXProperty,
  scaleYProperty,
  testIDProperty,
  translateXProperty,
  translateYProperty,
  verticalAlignmentProperty,
  visibilityProperty,
} from './view-style-properties.js';
import {
  ANDROID_BATCH_MARGIN_DIRTY,
  ANDROID_BATCH_PADDING_DIRTY,
  type AlignItemsValue,
  type AlignSelfValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type HorizontalAlignmentValue,
  type JustifyContentValue,
  type LengthValue,
  type VerticalAlignmentValue,
  type VisibilityValue,
} from './view-types.js';
import type { View } from './view.js';

export function defaultBackgroundInternalSetNative(this: View, value: unknown): void {
  this._redrawNativeBackground(value);
}

export function defaultFontInternalSetNative(this: View, _value: unknown): void {
  // Composite font hook for plugins/subclasses; `TextBase` applies concrete font styles.
}

export function installViewSetNativeHandlers(ViewClass: typeof View): void {
  const proto = ViewClass.prototype as unknown as Record<symbol, unknown>;

  proto[backgroundInternalProperty.setNative] = defaultBackgroundInternalSetNative;
  proto[fontInternalProperty.setNative] = defaultFontInternalSetNative;

  proto[widthProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.WIDTH, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.WIDTH, value);
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[heightProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.HEIGHT, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.HEIGHT, value);
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[minWidthProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_WIDTH, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MIN_WIDTH, value);
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[minHeightProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_HEIGHT, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MIN_HEIGHT, value);
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[maxWidthProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MAX_WIDTH, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MAX_WIDTH, value);
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[maxHeightProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MAX_HEIGHT, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MAX_HEIGHT, value);
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[marginTopProperty.setNative] = function (this: View, value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.TOP);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_TOP,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[marginRightProperty.setNative] = function (this: View, value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.RIGHT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_RIGHT,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[marginBottomProperty.setNative] = function (this: View, value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.BOTTOM);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_BOTTOM,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[marginLeftProperty.setNative] = function (this: View, value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.LEFT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_LEFT,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[paddingTopProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.TOP);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_TOP, value);
      }
      return;
    }
    this._syncAndroidPadding();
  };

  proto[paddingRightProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.RIGHT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_RIGHT, value);
      }
      return;
    }
    this._syncAndroidPadding();
  };

  proto[paddingBottomProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.BOTTOM);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_BOTTOM, value);
      }
      return;
    }
    this._syncAndroidPadding();
  };

  proto[paddingLeftProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.LEFT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_LEFT, value);
      }
      return;
    }
    this._syncAndroidPadding();
  };

  proto[horizontalAlignmentProperty.setNative] = function (this: View, value: HorizontalAlignmentValue): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      const mapped =
        value === 'left' ? 1 : value === 'center' ? 2 : value === 'right' ? 3 : 0;
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.HORIZONTAL_ALIGNMENT,
        mapped,
      );
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[verticalAlignmentProperty.setNative] = function (this: View, value: VerticalAlignmentValue): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && this._sabBackendId !== BACKEND_MASON) {
      const mapped =
        value === 'top'
          ? 1
          : value === 'middle' || value === 'center'
            ? 2
            : value === 'bottom'
              ? 3
              : 0;
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.VERTICAL_ALIGNMENT,
        mapped,
      );
      return;
    }
    if (this._sabBackendId === BACKEND_MASON) return;
    this._syncSelfToAndroidParent();
  };

  proto[backgroundColorProperty.setNative] = function (this: View, value: string | number | CssColorLike | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostBgColor(this.nodeId, parseColorToRgba(colorToPrimitive(value)));
      return;
    }
    if (
      this.kernelHost === null &&
      this._sabBackendId !== BACKEND_MASON &&
      isWindowsWinUIRuntime() &&
      this._nativeView !== undefined
    ) {
      const argb =
        value === undefined
          ? null
          : typeof value === 'object' && value !== null && 'argb' in value
            ? (value as CssColorLike).argb
            : (() => {
                const rgba = parseColorToRgba(colorToPrimitive(value));
                return ((((rgba & 0xff) << 24) | (rgba >>> 8)) >>> 0);
              })();
      applyWinUIViewBackground(this._nativeView, argb);
    }
  };

  proto[isEnabledProperty.setNative] = function (this: View, value: boolean): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.IS_ENABLED,
        value ? 1 : 0,
      );
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setEnabled?: (v: boolean) => void } | undefined;
    if (this.kernelHost === null && native && typeof native.setEnabled === 'function') {
      native.setEnabled(Boolean(value));
    }
  };

  proto[accessibilityLabelProperty.setNative] = function (this: View, value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setA11yStr(
        this._sabNodeId,
        StandardA11yProp.LABEL,
        value && value.length > 0 ? String(value) : '',
      );
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as
      | { setContentDescription?: (v: string | null) => void }
      | undefined;
    if (this.kernelHost === null && native && typeof native.setContentDescription === 'function') {
      native.setContentDescription(value && value.length > 0 ? String(value) : null);
    }
  };

  proto[accessibilityRoleProperty.setNative] = function (this: View, value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setA11yI32(
        this._sabNodeId,
        StandardA11yProp.ROLE,
        mapStandardSabA11yRole(value),
      );
      if (this._nativeView === undefined) {
        return;
      }
    }
    this._syncAndroidAccessibilityDelegate();
  };

  proto[testIDProperty.setNative] = function (this: View, value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setA11yStr(
        this._sabNodeId,
        StandardA11yProp.IDENTIFIER,
        value && value.length > 0 ? String(value) : '',
      );
      if (this._nativeView === undefined) {
        return;
      }
    }
    this._syncAndroidAccessibilityDelegate();
  };

  proto[fontWeightProperty.setNative] = function (this: View, value: string | number): void {
    if (this.kernelHost !== null || (this._sabNodeId !== 0 && !this._sabHosted) || isWindowsWinUIRuntime()) return;
    applyAndroidFontWeight(this._nativeView, value);
  };

  proto[opacityProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostOpacity(this.nodeId, value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setOpacity(this._sabNodeId, value);
      return;
    }
    const native = this._nativeView as { setAlpha?: (a: number) => void } | undefined;
    if (this.kernelHost === null && isWindowsWinUIRuntime()) {
      if (native && this._sabBackendId !== BACKEND_MASON) {
        applyWinUIViewOpacity(native, value);
      }
      return;
    }
    if (native && typeof native.setAlpha === 'function') {
      native.setAlpha(value);
    }
  };

  proto[visibilityProperty.setNative] = function (this: View, value: VisibilityValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const mapped = mapVisibility(value);
      this.kernelHost.setHostVisibility(this.nodeId, mapped);
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.DISPLAY,
        mapped === CompatHostVisibility.COLLAPSED ? CompatDisplayMode.NONE : CompatDisplayMode.FLEX,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setVisibility(this._sabNodeId, mapVisibility(value));
      if (!this._sabHosted) {
        return;
      }
    }
    const native = this._nativeView as { setVisibility?: (v: number) => void } | undefined;
    if (this.kernelHost === null && isWindowsWinUIRuntime()) {
      if (native && this._sabBackendId !== BACKEND_MASON) {
        applyWinUIViewVisibility(native, value);
      }
      return;
    }
    if (native && typeof native.setVisibility === 'function') {
      const normalized = (value ?? 'visible').trim().toLowerCase();
      const androidVis =
        normalized === 'hidden' ? 4 : normalized === 'collapse' || normalized === 'collapsed' ? 8 : 0;
      native.setVisibility(androidVis);
    }
  };

  proto[rotateProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.ROTATE, value);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setRotation?: (r: number) => void } | undefined;
    native?.setRotation?.(value);
  };

  proto[scaleXProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.SCALE_X, value);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setScaleX?: (s: number) => void } | undefined;
    native?.setScaleX?.(value);
  };

  proto[scaleYProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.SCALE_Y, value);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setScaleY?: (s: number) => void } | undefined;
    native?.setScaleY?.(value);
  };

  proto[translateXProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.TRANSLATE_X, value);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setTranslationX?: (x: number) => void } | undefined;
    if (native && typeof native.setTranslationX === 'function') {
      native.setTranslationX(value * this._getAndroidDensity());
    }
  };

  proto[translateYProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.TRANSLATE_Y, value);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setTranslationY?: (y: number) => void } | undefined;
    if (native && typeof native.setTranslationY === 'function') {
      native.setTranslationY(value * this._getAndroidDensity());
    }
  };

  proto[originXProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setHostTransform(this._sabNodeId, TransformProp.ORIGIN_X, value, 0);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as
      | { setPivotX?: (x: number) => void; getWidth?: () => number }
      | undefined;
    if (native && typeof native.setPivotX === 'function') {
      const w =
        typeof native.getWidth === 'function' ? Number(native.getWidth()) || 0 : this.getActualSize().width;
      native.setPivotX(value * w);
    }
  };

  proto[originYProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setHostTransform(this._sabNodeId, TransformProp.ORIGIN_Y, value, 0);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as
      | { setPivotY?: (y: number) => void; getHeight?: () => number }
      | undefined;
    if (native && typeof native.setPivotY === 'function') {
      const h =
        typeof native.getHeight === 'function' ? Number(native.getHeight()) || 0 : this.getActualSize().height;
      native.setPivotY(value * h);
    }
  };

  proto[androidElevationProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.ELEVATION, value);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setElevation?: (e: number) => void } | undefined;
    if (native && typeof native.setElevation === 'function') {
      native.setElevation(value > 0 ? value * this._getAndroidDensity() : 0);
    }
  };

  proto[clipToOutlineProperty.setNative] = function (this: View, value: boolean): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(this._sabNodeId, StandardLayoutI32Prop.CLIP_TO_OUTLINE, value ? 1 : 0);
      return;
    }
    if (isWindowsWinUIRuntime()) return;
    const native = this._nativeView as { setClipToOutline?: (c: boolean) => void } | undefined;
    native?.setClipToOutline?.(Boolean(value));
  };

  proto[flexDirectionProperty.setNative] = function (this: View, value: FlexDirectionValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.FLEX_DIRECTION,
        mapFlexDirection(value),
      );
    }
  };

  proto[flexWrapProperty.setNative] = function (this: View, value: FlexWrapValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(this.nodeId, CompatStyleProp.FLEX_WRAP, mapFlexWrap(value));
    }
  };

  proto[flexGrowProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.FLEX_GROW, value, CompatStyleUnit.POINTS);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.FLEX_GROW, value);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'flexGrow');
  };

  proto[flexShrinkProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(
        this.nodeId,
        CompatStyleProp.FLEX_SHRINK,
        value,
        CompatStyleUnit.POINTS,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.FLEX_SHRINK, value);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'flexShrink');
  };

  proto[flexBasisProperty.setNative] = function (this: View, value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.FLEX_BASIS, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.FLEX_BASIS, value);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'flexBasis');
  };

  proto[gapProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.GAP, value, CompatStyleUnit.POINTS);
    }
  };

  proto[rowGapProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.ROW_GAP, value, CompatStyleUnit.POINTS);
    }
  };

  proto[columnGapProperty.setNative] = function (this: View, value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(
        this.nodeId,
        CompatStyleProp.COLUMN_GAP,
        value,
        CompatStyleUnit.POINTS,
      );
    }
  };

  proto[justifyContentProperty.setNative] = function (this: View, value: JustifyContentValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.JUSTIFY_CONTENT,
        mapJustifyContent(value),
      );
    }
  };

  proto[alignItemsProperty.setNative] = function (this: View, value: AlignItemsValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(this.nodeId, CompatStyleProp.ALIGN_ITEMS, mapAlignItems(value));
    }
  };

  proto[alignSelfProperty.setNative] = function (this: View, value: AlignSelfValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(this.nodeId, CompatStyleProp.ALIGN_SELF, mapAlignSelf(value));
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.ALIGN_SELF,
        mapStandardSabAlignSelf(value),
      );
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'alignSelf');
  };
}
