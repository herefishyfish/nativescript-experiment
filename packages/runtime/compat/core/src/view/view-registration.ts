/**
 * `View` prototype defaults, `[prop.setNative]` installation, property registration,
 * lazy `backgroundInternal` / `fontInternal` getters, and CSS-wide keyword interception.
 */

import { applyCssPropertyValue } from '../css/css-tree.js';
import { Style } from '../css/style.js';
import {
  CssProperty,
  InheritedCssProperty,
  ShorthandProperty,
  _getStyleProperties,
} from '../properties.js';
import { StandardSabOpcode, markSabBuiltin } from '../sab-android.js';
import {
  backgroundColorProperty,
  backgroundImageProperty,
  backgroundInternalProperty,
  backgroundPositionProperty,
  backgroundProperty,
  backgroundRepeatProperty,
  backgroundSizeProperty,
  borderBottomColorProperty,
  borderBottomLeftRadiusProperty,
  borderBottomRightRadiusProperty,
  borderBottomWidthProperty,
  borderColorProperty,
  borderLeftColorProperty,
  borderLeftWidthProperty,
  borderRadiusProperty,
  borderRightColorProperty,
  borderRightWidthProperty,
  borderTopColorProperty,
  borderTopLeftRadiusProperty,
  borderTopRightRadiusProperty,
  borderTopWidthProperty,
  borderWidthProperty,
  fontInternalProperty,
  heightProperty,
  marginBottomProperty,
  marginLeftProperty,
  marginProperty,
  marginRightProperty,
  marginTopProperty,
  maxHeightProperty,
  maxWidthProperty,
  minHeightProperty,
  minWidthProperty,
  paddingBottomProperty,
  paddingLeftProperty,
  paddingProperty,
  paddingRightProperty,
  paddingTopProperty,
  widthProperty,
} from './view-box-properties.js';
import { installViewSetNativeHandlers } from './view-set-native.js';
import {
  accessibilityLabelProperty,
  accessibilityRoleProperty,
  alignContentProperty,
  alignItemsProperty,
  alignSelfProperty,
  androidElevationProperty,
  animationProperty,
  aspectRatioProperty,
  automationTextProperty,
  backdropFilterProperty,
  borderBottomStyleProperty,
  borderLeftStyleProperty,
  borderRightStyleProperty,
  borderTopStyleProperty,
  bottomProperty,
  boxShadowProperty,
  boxSizingProperty,
  clipPathProperty,
  clipToOutlineProperty,
  colorProperty,
  columnGapProperty,
  columnProperty,
  columnSpanProperty,
  cornerShapeProperty,
  cursorProperty,
  directionProperty,
  displayProperty,
  dockProperty,
  filterProperty,
  flexBasisProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  fontFamilyProperty,
  fontProperty,
  fontScaleInternalProperty,
  fontSizeProperty,
  fontStyleProperty,
  fontWeightProperty,
  gapProperty,
  gridAreaProperty,
  gridAutoColumnsProperty,
  gridAutoFlowProperty,
  gridAutoRowsProperty,
  gridColumnProperty,
  gridRowProperty,
  gridTemplateAreasProperty,
  gridTemplateColumnsProperty,
  gridTemplateRowsProperty,
  horizontalAlignmentProperty,
  iosAccessibilityAdjustsFontSizeProperty,
  iosAccessibilityMaxFontScaleProperty,
  iosAccessibilityMinFontScaleProperty,
  iosCornerShapeProperty,
  isEnabledProperty,
  isUserInteractionEnabledProperty,
  justifyContentProperty,
  justifyItemsProperty,
  justifySelfProperty,
  leftProperty,
  letterSpacingProperty,
  lineClampProperty,
  lineHeightProperty,
  listStyleTypeProperty,
  mixBlendModeProperty,
  objectFitProperty,
  opacityProperty,
  orderProperty,
  originXProperty,
  originYProperty,
  outlineOffsetProperty,
  outlineProperty,
  overflowProperty,
  overflowWrapProperty,
  overflowXProperty,
  overflowYProperty,
  perspectiveProperty,
  pointerEventsProperty,
  positionProperty,
  rightProperty,
  rotateProperty,
  rotateXProperty,
  rotateYProperty,
  rowGapProperty,
  rowProperty,
  rowSpanProperty,
  scaleXProperty,
  scaleYProperty,
  testIDProperty,
  textAlignmentProperty,
  textDecorationProperty,
  textOverflowProperty,
  textShadowProperty,
  textTransformProperty,
  topProperty,
  transformOriginProperty,
  transitionDelayProperty,
  transitionDurationProperty,
  transitionProperty,
  transitionPropertyProperty,
  transitionTimingFunctionProperty,
  translateXProperty,
  translateYProperty,
  userSelectProperty,
  verticalAlignmentProperty,
  visibilityProperty,
  whiteSpaceProperty,
  wordBreakProperty,
  zIndexProperty,
} from './view-style-properties.js';
import { INTERNAL_BG_SET, INTERNAL_FONT_SET } from './view-types.js';
import type { View } from './view.js';

// Intercept CSS-wide keywords (`initial`, `unset`, `revert`, `inherit`) on direct `View` CSS property writes
function matchCssWideKeyword(value: string): string | null {
  if (value.length < 5) {
    return null;
  }
  const c0 = value.charCodeAt(0);
  // Fast reject '#', digits, and ASCII letters other than i/I, u/U, r/R, or leading whitespace
  if (
    c0 === 35 /* '#' */ ||
    (c0 >= 48 && c0 <= 57) /* '0'-'9' */ ||
    (c0 > 32 && c0 !== 105 && c0 !== 73 && c0 !== 117 && c0 !== 85 && c0 !== 114 && c0 !== 82)
  ) {
    return null;
  }
  const lowered = value.trim().toLowerCase();
  if (
    lowered === 'initial' ||
    lowered === 'unset' ||
    lowered === 'revert' ||
    lowered === 'inherit'
  ) {
    return lowered;
  }
  return null;
}

function installCssKeywordInterception(
  ViewClass: typeof View,
  prop: CssProperty<View, any> | ShorthandProperty<View, any>,
): void {
  const desc = Object.getOwnPropertyDescriptor(ViewClass.prototype, prop.name);
  if (!desc || !desc.set) {
    return;
  }
  const origSet = desc.set;
  const cssName = prop.cssName;
  const isInherited = prop instanceof InheritedCssProperty;
  const wrappedSet = function (this: View, value: unknown): void {
    if (typeof value === 'string') {
      const lowered = matchCssWideKeyword(value);
      if (lowered !== null) {
        // Match `@nativescript/core` css-keywords-tests: `inherit` on non-inherited properties resets to default
        const effectiveKeyword = !isInherited && lowered === 'inherit' ? 'unset' : lowered;
        applyCssPropertyValue(this, cssName, effectiveKeyword, 'local');
        return;
      }
    }
    origSet.call(this, value);
  };
  const nextDesc: PropertyDescriptor = {
    configurable: true,
    enumerable: true,
    set: wrappedSet,
  };
  if (desc.get) {
    nextDesc.get = desc.get;
  }
  Object.defineProperty(ViewClass.prototype, prop.name, nextDesc);
  if (cssName && cssName !== prop.name) {
    Object.defineProperty(ViewClass.prototype, cssName, nextDesc);
  }
}

export function registerViewClass(ViewClass: typeof View): void {
  (ViewClass.prototype as unknown as Record<string, unknown>)['_isView'] = true;
  (
    ViewClass.prototype._redrawNativeBackground as { _isDefaultRedrawNativeBackground?: boolean }
  )._isDefaultRedrawNativeBackground = true;
  (
    (ViewClass.prototype as unknown as { _measureContent: { _isDefaultMeasureContent?: boolean } })
      ._measureContent
  )._isDefaultMeasureContent = true;

  installViewSetNativeHandlers(ViewClass);

  (ViewClass.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
    StandardSabOpcode.CONTENT_VIEW;
  markSabBuiltin(ViewClass.prototype.createNativeView);

  // Default prototype values for headless/optional `View` fields (keeps Android view instances compact)
  ViewClass.prototype.effectiveMinWidth = 0;
  ViewClass.prototype.effectiveMinHeight = 0;
  ViewClass.prototype.effectiveMaxWidth = Number.POSITIVE_INFINITY;
  ViewClass.prototype.effectiveMaxHeight = Number.POSITIVE_INFINITY;
  ViewClass.prototype.effectiveWidth = -2;
  ViewClass.prototype.effectiveHeight = -2;
  ViewClass.prototype.effectivePaddingTop = 0;
  ViewClass.prototype.effectivePaddingRight = 0;
  ViewClass.prototype.effectivePaddingBottom = 0;
  ViewClass.prototype.effectivePaddingLeft = 0;
  ViewClass.prototype.effectiveMarginTop = 0;
  ViewClass.prototype.effectiveMarginRight = 0;
  ViewClass.prototype.effectiveMarginBottom = 0;
  ViewClass.prototype.effectiveMarginLeft = 0;
  ViewClass.prototype.effectiveBorderTopWidth = 0;
  ViewClass.prototype.effectiveBorderRightWidth = 0;
  ViewClass.prototype.effectiveBorderBottomWidth = 0;
  ViewClass.prototype.effectiveBorderLeftWidth = 0;
  ViewClass.prototype._currentWidthMeasureSpec = 0;
  ViewClass.prototype._currentHeightMeasureSpec = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_isLayoutValid'] = false;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_isRaisingLayoutChanged'] = false;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_isFlushingHeadlessLayout'] = false;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_isMeasuredInCurrentPass'] = false;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_measuredWidth'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_measuredHeight'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_layoutX'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_layoutY'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_oldLeft'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_oldTop'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_oldRight'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_oldBottom'] = 0;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_lastWindowX'] = Number.NaN;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_lastWindowY'] = Number.NaN;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_hasBeenLaidOut'] = false;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_intrinsicMeasure'] = undefined;
  (ViewClass.prototype as unknown as Record<string, unknown>)['_androidA11yDelegate'] = undefined;

  widthProperty.register(ViewClass);
  heightProperty.register(ViewClass);
  minWidthProperty.register(ViewClass);
  minHeightProperty.register(ViewClass);
  maxWidthProperty.register(ViewClass);
  maxHeightProperty.register(ViewClass);
  marginTopProperty.register(ViewClass);
  marginRightProperty.register(ViewClass);
  marginBottomProperty.register(ViewClass);
  marginLeftProperty.register(ViewClass);
  marginProperty.register(ViewClass);
  paddingTopProperty.register(ViewClass);
  paddingRightProperty.register(ViewClass);
  paddingBottomProperty.register(ViewClass);
  paddingLeftProperty.register(ViewClass);
  paddingProperty.register(ViewClass);
  backgroundInternalProperty.register(ViewClass);
  fontInternalProperty.register(ViewClass);
  backgroundColorProperty.register(ViewClass);
  backgroundImageProperty.register(ViewClass);
  backgroundRepeatProperty.register(ViewClass);
  backgroundSizeProperty.register(ViewClass);
  backgroundPositionProperty.register(ViewClass);
  backgroundProperty.register(ViewClass);
  borderTopWidthProperty.register(ViewClass);
  borderRightWidthProperty.register(ViewClass);
  borderBottomWidthProperty.register(ViewClass);
  borderLeftWidthProperty.register(ViewClass);
  borderWidthProperty.register(ViewClass);
  borderTopColorProperty.register(ViewClass);
  borderRightColorProperty.register(ViewClass);
  borderBottomColorProperty.register(ViewClass);
  borderLeftColorProperty.register(ViewClass);
  borderColorProperty.register(ViewClass);
  borderTopLeftRadiusProperty.register(ViewClass);
  borderTopRightRadiusProperty.register(ViewClass);
  borderBottomRightRadiusProperty.register(ViewClass);
  borderBottomLeftRadiusProperty.register(ViewClass);
  borderRadiusProperty.register(ViewClass);
  opacityProperty.register(ViewClass);
  visibilityProperty.register(ViewClass);
  flexDirectionProperty.register(ViewClass);
  flexWrapProperty.register(ViewClass);
  flexGrowProperty.register(ViewClass);
  flexShrinkProperty.register(ViewClass);
  flexBasisProperty.register(ViewClass);
  gapProperty.register(ViewClass);
  rowGapProperty.register(ViewClass);
  columnGapProperty.register(ViewClass);
  justifyContentProperty.register(ViewClass);
  alignItemsProperty.register(ViewClass);
  alignSelfProperty.register(ViewClass);
  alignContentProperty.register(ViewClass);
  orderProperty.register(ViewClass);
  horizontalAlignmentProperty.register(ViewClass);
  verticalAlignmentProperty.register(ViewClass);
  colorProperty.register(ViewClass);
  fontSizeProperty.register(ViewClass);
  fontFamilyProperty.register(ViewClass);
  fontWeightProperty.register(ViewClass);
  fontStyleProperty.register(ViewClass);
  fontProperty.register(ViewClass);
  textAlignmentProperty.register(ViewClass);
  textDecorationProperty.register(ViewClass);
  textTransformProperty.register(ViewClass);
  whiteSpaceProperty.register(ViewClass);
  textOverflowProperty.register(ViewClass);
  letterSpacingProperty.register(ViewClass);
  lineHeightProperty.register(ViewClass);
  clipPathProperty.register(ViewClass);
  zIndexProperty.register(ViewClass);
  boxShadowProperty.register(ViewClass);
  textShadowProperty.register(ViewClass);
  perspectiveProperty.register(ViewClass);
  fontScaleInternalProperty.register(ViewClass);
  iosAccessibilityAdjustsFontSizeProperty.register(ViewClass);
  iosAccessibilityMinFontScaleProperty.register(ViewClass);
  iosAccessibilityMaxFontScaleProperty.register(ViewClass);
  directionProperty.register(ViewClass);
  cornerShapeProperty.register(ViewClass);
  iosCornerShapeProperty.register(ViewClass);
  translateXProperty.register(ViewClass);
  translateYProperty.register(ViewClass);
  scaleXProperty.register(ViewClass);
  scaleYProperty.register(ViewClass);
  rotateProperty.register(ViewClass);
  rotateXProperty.register(ViewClass);
  rotateYProperty.register(ViewClass);
  originXProperty.register(ViewClass);
  originYProperty.register(ViewClass);
  androidElevationProperty.register(ViewClass);
  clipToOutlineProperty.register(ViewClass);
  isEnabledProperty.register(ViewClass);
  accessibilityLabelProperty.register(ViewClass);
  accessibilityRoleProperty.register(ViewClass);
  testIDProperty.register(ViewClass);
  isUserInteractionEnabledProperty.register(ViewClass);
  automationTextProperty.register(ViewClass);
  rowProperty.register(ViewClass);
  columnProperty.register(ViewClass);
  rowSpanProperty.register(ViewClass);
  columnSpanProperty.register(ViewClass);
  dockProperty.register(ViewClass);
  leftProperty.register(ViewClass);
  topProperty.register(ViewClass);
  rightProperty.register(ViewClass);
  bottomProperty.register(ViewClass);
  displayProperty.register(ViewClass);
  positionProperty.register(ViewClass);
  overflowProperty.register(ViewClass);
  overflowXProperty.register(ViewClass);
  overflowYProperty.register(ViewClass);
  objectFitProperty.register(ViewClass);
  pointerEventsProperty.register(ViewClass);
  aspectRatioProperty.register(ViewClass);
  gridTemplateColumnsProperty.register(ViewClass);
  gridTemplateRowsProperty.register(ViewClass);
  gridColumnProperty.register(ViewClass);
  gridRowProperty.register(ViewClass);
  gridAreaProperty.register(ViewClass);
  lineClampProperty.register(ViewClass);
  cursorProperty.register(ViewClass);
  userSelectProperty.register(ViewClass);
  wordBreakProperty.register(ViewClass);
  overflowWrapProperty.register(ViewClass);
  filterProperty.register(ViewClass);
  backdropFilterProperty.register(ViewClass);
  mixBlendModeProperty.register(ViewClass);
  transformOriginProperty.register(ViewClass);
  gridAutoFlowProperty.register(ViewClass);
  gridAutoRowsProperty.register(ViewClass);
  gridAutoColumnsProperty.register(ViewClass);
  gridTemplateAreasProperty.register(ViewClass);
  justifyItemsProperty.register(ViewClass);
  justifySelfProperty.register(ViewClass);
  borderTopStyleProperty.register(ViewClass);
  borderRightStyleProperty.register(ViewClass);
  borderBottomStyleProperty.register(ViewClass);
  borderLeftStyleProperty.register(ViewClass);
  transitionProperty.register(ViewClass);
  transitionPropertyProperty.register(ViewClass);
  transitionDurationProperty.register(ViewClass);
  transitionTimingFunctionProperty.register(ViewClass);
  transitionDelayProperty.register(ViewClass);
  animationProperty.register(ViewClass);
  listStyleTypeProperty.register(ViewClass);
  boxSizingProperty.register(ViewClass);
  outlineProperty.register(ViewClass);
  outlineOffsetProperty.register(ViewClass);

  // Lazy fallback getters for `backgroundInternal` / `fontInternal` when sub-properties were written
  // via the zero-allocation dirty-flag fast path (explicit assignments still take precedence).
  {
    const bgDesc = Object.getOwnPropertyDescriptor(ViewClass.prototype, 'backgroundInternal');
    if (bgDesc && bgDesc.get) {
      const origBgGet = bgDesc.get;
      const lazyBgDesc: PropertyDescriptor = {
        configurable: true,
        enumerable: true,
        get(this: View): unknown {
          if (backgroundInternalProperty.key in this) {
            return origBgGet.call(this);
          }
          return ((this as unknown as { _internalSyncFlags: number })._internalSyncFlags &
            INTERNAL_BG_SET) !==
            0
            ? this._buildBackgroundInternalSnapshot()
            : undefined;
        },
      };
      if (bgDesc.set) {
        lazyBgDesc.set = bgDesc.set;
      }
      Object.defineProperty(ViewClass.prototype, 'backgroundInternal', lazyBgDesc);
      Object.defineProperty(ViewClass.prototype, 'background-internal', lazyBgDesc);
    }

    const fontDesc = Object.getOwnPropertyDescriptor(ViewClass.prototype, 'fontInternal');
    if (fontDesc && fontDesc.get) {
      const origFontGet = fontDesc.get;
      const lazyFontDesc: PropertyDescriptor = {
        configurable: true,
        enumerable: true,
        get(this: View): unknown {
          if (fontInternalProperty.key in this) {
            return origFontGet.call(this);
          }
          return ((this as unknown as { _internalSyncFlags: number })._internalSyncFlags &
            INTERNAL_FONT_SET) !==
            0
            ? this._buildFontInternalSnapshot()
            : undefined;
        },
      };
      if (fontDesc.set) {
        lazyFontDesc.set = fontDesc.set;
      }
      Object.defineProperty(ViewClass.prototype, 'fontInternal', lazyFontDesc);
      Object.defineProperty(ViewClass.prototype, 'font-internal', lazyFontDesc);
    }
  }

  for (const cssProp of [
    colorProperty,
    backgroundColorProperty,
    borderColorProperty,
    borderTopColorProperty,
    borderRightColorProperty,
    borderBottomColorProperty,
    borderLeftColorProperty,
    fontSizeProperty,
    fontFamilyProperty,
    fontWeightProperty,
    fontStyleProperty,
    fontProperty,
    textAlignmentProperty,
    textDecorationProperty,
    textTransformProperty,
    whiteSpaceProperty,
    visibilityProperty,
    widthProperty,
    heightProperty,
    minWidthProperty,
    minHeightProperty,
    maxWidthProperty,
    maxHeightProperty,
  ]) {
    installCssKeywordInterception(ViewClass, cssProp);
  }

  // Mirror any `CssProperty` registered on `View` that is not yet defined on `Style.prototype`
  // (e.g. W3C `display`, `position`, `right`, `bottom`, `overflow*`, `objectFit`, `pointerEvents`,
  // `aspectRatio`, `grid*`, `lineClamp`), along with `cssName`, `keyframe:<name>`, and `cssLocalName`,
  // so Angular's `renderer.setStyle(el, name, val)` (`el.style[name] = val`) and CSS engines work seamlessly.
  const styleProto = Style.prototype as unknown as Record<string, unknown>;
  for (const prop of _getStyleProperties()) {
    const p = prop as unknown as {
      name: string;
      cssName?: string;
      cssLocalName?: string;
      keyframe?: string;
    };
    if (p.name && !Object.getOwnPropertyDescriptor(styleProto, p.name)) {
      const propName = p.name;
      Object.defineProperty(styleProto, propName, {
        configurable: true,
        enumerable: true,
        get(this: Style) {
          const owner = this.view as unknown as Record<string, unknown> | undefined;
          return owner ? owner[propName] : undefined;
        },
        set(this: Style, value: unknown) {
          const owner = this.view as unknown as Record<string, unknown> | undefined;
          if (owner) {
            owner[propName] = value;
          }
        },
      });
    }
    if (p.cssName && p.cssName !== p.name && !Object.getOwnPropertyDescriptor(styleProto, p.cssName)) {
      const nameDesc = Object.getOwnPropertyDescriptor(styleProto, p.name);
      if (nameDesc) {
        Object.defineProperty(styleProto, p.cssName, nameDesc);
      }
    }
    const keyframeKey = p.keyframe;
    if (keyframeKey && !Object.getOwnPropertyDescriptor(styleProto, keyframeKey)) {
      Object.defineProperty(styleProto, keyframeKey, {
        configurable: true,
        enumerable: false,
        get(this: Style) {
          const owner = this.view as unknown as Record<string, unknown> | undefined;
          return owner ? owner[keyframeKey] : undefined;
        },
        set(this: Style, value: unknown) {
          const owner = this.view as unknown as Record<string, unknown> | undefined;
          if (owner) {
            owner[keyframeKey] = value;
          }
        },
      });
    }
    const localName = p.cssLocalName;
    if (
      localName &&
      localName !== p.name &&
      !Object.getOwnPropertyDescriptor(styleProto, localName)
    ) {
      const nameDesc = Object.getOwnPropertyDescriptor(styleProto, p.name);
      if (nameDesc) {
        Object.defineProperty(styleProto, localName, nameDesc);
      }
    }
  }
}
