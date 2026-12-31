/**
 * Cross-platform CSS declaration block serializer and microtask-coalesced sync queue for
 * headless Rust Mason v2 (`BACKEND_MASON = 2`, `OP_APPLY_CSS_BLOCK = 0x25`, Windows WinUI 3,
 * Linux GTK4, Desktop Node-API SAB, and Headless).
 *
 * Kept decoupled from `View` / `LayoutBase` / `mason-v2.ts` classes so `view-base-lifecycle.ts`
 * and `proxy-view-container.ts` can invoke it with zero circular module imports.
 */

import { TransformProp } from './animation.js';
import { _evaluateCssExpressions, getMasonRawCssMathMap } from './css/css-tree.js';
import { parseCssColorValue, type CssColorLike } from './css/style.js';
import { unsetValue } from './properties.js';
import { BACKEND_MASON, MasonSabOpcode, MasonTextProp } from './sab-android.js';
import {
  backgroundColorProperty,
  backgroundImageProperty,
  backgroundPositionProperty,
  backgroundProperty,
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
} from './view/view-box-properties.js';
import {
  alignContentProperty,
  alignItemsProperty,
  alignSelfProperty,
  animationProperty,
  aspectRatioProperty,
  backdropFilterProperty,
  borderBottomStyleProperty,
  borderLeftStyleProperty,
  borderRightStyleProperty,
  borderTopStyleProperty,
  bottomProperty,
  boxShadowProperty,
  boxSizingProperty,
  clipPathProperty,
  colorProperty,
  columnGapProperty,
  cursorProperty,
  directionProperty,
  displayProperty,
  filterProperty,
  flexBasisProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  fontFamilyProperty,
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
  outlineOffsetProperty,
  outlineProperty,
  overflowProperty,
  overflowWrapProperty,
  overflowXProperty,
  overflowYProperty,
  pointerEventsProperty,
  positionProperty,
  rightProperty,
  rotateProperty,
  rowGapProperty,
  scaleXProperty,
  scaleYProperty,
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
  visibilityProperty,
  whiteSpaceProperty,
  wordBreakProperty,
  zIndexProperty,
} from './view/view-style-properties.js';
import type { View } from './view/view.js';
import type { ViewBase } from './view/view-base.js';

export type MasonCssSyncMode =
  | 'view'
  | 'text'
  | 'image'
  | 'scroll'
  | 'input'
  | 'textarea'
  | 'button'
  | 'foreign-layout';

/** Non-SAB host sink registered by `mason-v2.ts` for WinUI 3, Linux GTK4, and Desktop KernelHost. */
export interface MasonV2CssSyncSink {
  canSync(view: View): boolean;
  applyCssBlock(view: View, cssBlock: string): void;
  setOpacity(view: View, opacity: number): void;
  setClip(view: View, clip: boolean): void;
  setTransform(
    view: View,
    translateX: number,
    translateY: number,
    scaleX: number,
    scaleY: number,
    rotateDeg: number,
  ): void;
  setFontFamily(view: View, fontFamily: string): void;
  /** Returns true when `applyCssBlock` already handles `overflow` clip & `font-family` natively (WinUI / GTK4). */
  handlesInlineClipAndFont?(view: View): boolean;
  syncEvents?(view: View): void;
  /** Flush any queued JS-side `MASON_BATCH_PROTOCOL v1` commands immediately after CSS syncs. */
  flushBatches?(): void;
}

let externalCssSyncSink: MasonV2CssSyncSink | null = null;

/** @internal Register the cross-platform Mason v2 host adapter sink for CSS sync dispatch. */
export function registerMasonV2CssSyncSink(sink: MasonV2CssSyncSink | null): void {
  externalCssSyncSink = sink;
}

function formatMasonLength(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return `${raw}px`;
  }
  if (typeof raw === 'object' && 'unit' in raw && 'value' in raw) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) return null;
    if (u.unit === '%') return `${+(u.value * 100).toFixed(4)}%`;
    return `${u.value}px`;
  }
  const s = String(raw).trim();
  if (s === '') return null;
  if (/^(?:calc|min|max|clamp)\s*\(/i.test(s)) {
    return s;
  }
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(s)) {
    return `${s}px`;
  }
  if (s.endsWith('dip')) {
    return `${s.slice(0, -3)}px`;
  }
  if (s.endsWith('dp')) {
    return `${s.slice(0, -2)}px`;
  }
  return s;
}

const CSS_COLOR_4_FN_RE = /^(?:color-mix|oklab|oklch|lab|lch|hwb)\(/i;
const CSS_VAR_FN_RE = /\bvar\s*\(/i;

function formatMasonColor(raw: unknown, view?: View, cssProp?: string): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s.length === 0) return null;
    if (CSS_VAR_FN_RE.test(s)) {
      if (!view) return null;
      const styleAny = (view as unknown as { style?: { _trackExternalCssVar?: (p: string) => void } }).style;
      if (cssProp && typeof styleAny?._trackExternalCssVar === 'function') {
        styleAny._trackExternalCssVar(cssProp);
      }
      const evaluated = _evaluateCssExpressions(view, cssProp ?? 'color', s);
      if (
        evaluated === unsetValue ||
        typeof evaluated !== 'string' ||
        evaluated.trim() === '' ||
        CSS_VAR_FN_RE.test(evaluated)
      ) {
        return null;
      }
      return formatMasonColor(evaluated);
    }
    if (CSS_COLOR_4_FN_RE.test(s)) {
      try {
        const parsed = parseCssColorValue(s);
        if (parsed) return formatMasonColor(parsed);
      } catch {
        // Fall back to raw string
      }
    }
    return s;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const argb = raw >>> 0;
    const a = (argb >>> 24) & 0xff;
    const r = (argb >>> 16) & 0xff;
    const g = (argb >>> 8) & 0xff;
    const b = argb & 0xff;
    if (a === 255) {
      return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
    }
    return `rgba(${r},${g},${b},${+(a / 255).toFixed(4)})`;
  }
  if (typeof raw === 'object') {
    const c = raw as CssColorLike & {
      r?: number;
      g?: number;
      b?: number;
      a?: number;
      argb?: number;
      hex?: string;
    };
    if (
      typeof c.a === 'number' &&
      typeof c.r === 'number' &&
      typeof c.g === 'number' &&
      typeof c.b === 'number'
    ) {
      if (c.a === 255) {
        return `#${((c.r << 16) | (c.g << 8) | c.b).toString(16).padStart(6, '0')}`;
      }
      return `rgba(${c.r},${c.g},${c.b},${+(c.a / 255).toFixed(4)})`;
    }
    if (typeof c.argb === 'number') {
      return formatMasonColor(c.argb);
    }
    if (typeof c.hex === 'string' && c.hex.length > 0) {
      return c.hex;
    }
  }
  return null;
}

function formatBorderEdgeWidth(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  if (typeof raw === 'string') {
    const n = Number.parseFloat(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  if (raw && typeof raw === 'object' && 'value' in (raw as object)) {
    const n = Number((raw as { value: number }).value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

/**
 * Serialize a `View`'s active CSS layout, visual, and typography properties into a single W3C
 * CSS declaration block for headless Rust `ns-mason-core` (`OP_APPLY_CSS_BLOCK = 0x25` /
 * WinUI 3 / GTK4 / Desktop / Headless).
 */
export function buildMasonCssBlock(view: View, mode: MasonCssSyncMode = 'view'): string {
  const parts: string[] = [];
  const isForeign = mode === 'foreign-layout';
  const v = view as unknown as Record<string, unknown>;
  const rawMath = getMasonRawCssMathMap(view);
  const emittedRawMath = new Set<string>();
  const styleBag = (view as unknown as { _style?: Record<string, unknown> })._style;

  const readExtraStyleString = (camel: string, kebab: string): string | null => {
    const raw =
      v[camel] ??
      (kebab !== camel ? v[kebab] : undefined) ??
      styleBag?.[camel] ??
      (kebab !== camel ? styleBag?.[kebab] : undefined);
    if (raw === undefined || raw === null) return null;
    const s = String(raw).trim();
    return s.length > 0 ? s : null;
  };

  const pushLengthProp = (cssName: string, isSet: boolean, rawVal: unknown): void => {
    const mathExpr = rawMath?.get(cssName);
    if (mathExpr !== undefined) {
      emittedRawMath.add(cssName);
      parts.push(`${cssName}:${mathExpr}`);
      return;
    }
    if (isSet) {
      const formatted = formatMasonLength(rawVal);
      if (formatted) parts.push(`${cssName}:${formatted}`);
    }
  };

  // ---- Display & Visibility ----
  const vis = visibilityProperty.isSet(view) ? String(view.visibility).toLowerCase() : 'visible';
  const isCollapsed = vis === 'collapse' || vis === 'collapsed';
  const rawDisplay = displayProperty.isSet(view) ? String(v['display'] ?? '').trim().toLowerCase() : '';

  if (isCollapsed) {
    parts.push('display:none', 'visibility:hidden');
  } else {
    if (vis === 'hidden') {
      parts.push('visibility:hidden');
    } else if (visibilityProperty.isSet(view)) {
      parts.push('visibility:visible');
    }

    if (rawDisplay) {
      parts.push(`display:${rawDisplay}`);
      if (rawDisplay === 'flex' || rawDisplay === 'inline-flex') {
        // Rust `applyDefaultNodeStyle` defaults `OP_WIDGET_VIEW` to `column` and
        // `display: flex` does not reset `flex_direction`, so emit W3C default `row`
        // unless `flex-direction` was explicitly set.
        const fd = flexDirectionProperty.isSet(view) ? view.flexDirection : 'row';
        parts.push(`flex-direction:${fd}`);
      }
    } else if (mode === 'view' || mode === 'button') {
      const hasFlexContainerProp =
        flexDirectionProperty.isSet(view) ||
        justifyContentProperty.isSet(view) ||
        alignItemsProperty.isSet(view) ||
        flexWrapProperty.isSet(view) ||
        gapProperty.isSet(view) ||
        rowGapProperty.isSet(view) ||
        columnGapProperty.isSet(view);
      if (hasFlexContainerProp) {
        const fd = flexDirectionProperty.isSet(view) ? view.flexDirection : 'row';
        parts.push('display:flex', `flex-direction:${fd}`);
      } else {
        parts.push('display:block');
      }
    } else if (mode === 'scroll') {
      const fd = flexDirectionProperty.isSet(view) ? view.flexDirection : 'column';
      parts.push('display:flex', `flex-direction:${fd}`);
    }
  }

  // ---- Flex & Grid ----
  if (!isForeign) {
    if (flexWrapProperty.isSet(view)) parts.push(`flex-wrap:${view.flexWrap}`);
    if (justifyContentProperty.isSet(view)) parts.push(`justify-content:${view.justifyContent}`);
    if (justifyItemsProperty.isSet(view) && v['justifyItems']) {
      parts.push(`justify-items:${String(v['justifyItems'])}`);
    }
    if (alignItemsProperty.isSet(view)) parts.push(`align-items:${view.alignItems}`);
    if (alignContentProperty.isSet(view)) parts.push(`align-content:${view.alignContent}`);
    pushLengthProp('gap', gapProperty.isSet(view), view.gap);
    pushLengthProp('row-gap', rowGapProperty.isSet(view), view.rowGap);
    pushLengthProp('column-gap', columnGapProperty.isSet(view), view.columnGap);
    if (gridTemplateColumnsProperty.isSet(view) && v['gridTemplateColumns']) {
      parts.push(`grid-template-columns:${String(v['gridTemplateColumns'])}`);
    }
    if (gridTemplateRowsProperty.isSet(view) && v['gridTemplateRows']) {
      parts.push(`grid-template-rows:${String(v['gridTemplateRows'])}`);
    }
    if (gridTemplateAreasProperty.isSet(view) && v['gridTemplateAreas']) {
      parts.push(`grid-template-areas:${String(v['gridTemplateAreas'])}`);
    }
    if (gridAutoFlowProperty.isSet(view) && v['gridAutoFlow']) {
      parts.push(`grid-auto-flow:${String(v['gridAutoFlow'])}`);
    }
    if (gridAutoRowsProperty.isSet(view) && v['gridAutoRows']) {
      parts.push(`grid-auto-rows:${String(v['gridAutoRows'])}`);
    }
    if (gridAutoColumnsProperty.isSet(view) && v['gridAutoColumns']) {
      parts.push(`grid-auto-columns:${String(v['gridAutoColumns'])}`);
    }
  }

  if (flexGrowProperty.isSet(view)) parts.push(`flex-grow:${view.flexGrow}`);
  if (flexShrinkProperty.isSet(view)) parts.push(`flex-shrink:${view.flexShrink}`);
  pushLengthProp('flex-basis', flexBasisProperty.isSet(view), view.flexBasis);
  if (alignSelfProperty.isSet(view)) parts.push(`align-self:${view.alignSelf}`);
  if (justifySelfProperty.isSet(view) && v['justifySelf']) {
    parts.push(`justify-self:${String(v['justifySelf'])}`);
  }
  if (orderProperty.isSet(view)) parts.push(`order:${view.order}`);
  if (gridColumnProperty.isSet(view) && v['gridColumn']) {
    parts.push(`grid-column:${String(v['gridColumn'])}`);
  }
  if (gridRowProperty.isSet(view) && v['gridRow']) {
    parts.push(`grid-row:${String(v['gridRow'])}`);
  }
  if (gridAreaProperty.isSet(view) && v['gridArea']) {
    parts.push(`grid-area:${String(v['gridArea'])}`);
  }

  // ---- Position, Insets & Z-Index ----
  if (positionProperty.isSet(view) && v['position']) {
    parts.push(`position:${String(v['position'])}`);
  }
  pushLengthProp('top', topProperty.isSet(view), view.top);
  pushLengthProp('right', rightProperty.isSet(view), v['right']);
  pushLengthProp('bottom', bottomProperty.isSet(view), v['bottom']);
  pushLengthProp('left', leftProperty.isSet(view), view.left);
  if (zIndexProperty.isSet(view)) {
    parts.push(`z-index:${Math.trunc(Number(view.zIndex) || 0)}`);
  }

  // ---- Sizing ----
  pushLengthProp('width', widthProperty.isSet(view), view.width);
  pushLengthProp('height', heightProperty.isSet(view), view.height);
  pushLengthProp('min-width', minWidthProperty.isSet(view), view.minWidth);
  pushLengthProp('min-height', minHeightProperty.isSet(view), view.minHeight);
  pushLengthProp('max-width', maxWidthProperty.isSet(view), view.maxWidth);
  pushLengthProp('max-height', maxHeightProperty.isSet(view), view.maxHeight);
  if (aspectRatioProperty.isSet(view) && v['aspectRatio'] !== undefined) {
    parts.push(`aspect-ratio:${String(v['aspectRatio'])}`);
  }
  if (boxSizingProperty.isSet(view) && v['boxSizing']) {
    parts.push(`box-sizing:${String(v['boxSizing'])}`);
  } else {
    const bs = readExtraStyleString('boxSizing', 'box-sizing');
    if (bs) parts.push(`box-sizing:${bs}`);
  }
  const containerType = readExtraStyleString('containerType', 'container-type');
  if (containerType) {
    parts.push(`container-type:${containerType}`);
  }
  const containerName = readExtraStyleString('containerName', 'container-name');
  if (containerName) {
    parts.push(`container-name:${containerName}`);
  }

  // ---- Margins ----
  pushLengthProp('margin-top', marginTopProperty.isSet(view), view.marginTop);
  pushLengthProp('margin-right', marginRightProperty.isSet(view), view.marginRight);
  pushLengthProp('margin-bottom', marginBottomProperty.isSet(view), view.marginBottom);
  pushLengthProp('margin-left', marginLeftProperty.isSet(view), view.marginLeft);

  // ---- Opacity, Pointer-Events, Cursor, User-Select & Transform ----
  if (opacityProperty.isSet(view)) {
    parts.push(`opacity:${view.opacity}`);
  }
  if (pointerEventsProperty.isSet(view) && v['pointerEvents']) {
    parts.push(`pointer-events:${String(v['pointerEvents'])}`);
  }
  if (cursorProperty.isSet(view) && v['cursor']) {
    parts.push(`cursor:${String(v['cursor'])}`);
  }
  if (userSelectProperty.isSet(view) && v['userSelect']) {
    parts.push(`user-select:${String(v['userSelect'])}`);
  } else {
    const us = readExtraStyleString('userSelect', 'user-select');
    if (us) parts.push(`user-select:${us}`);
  }
  const hasTransform =
    translateXProperty.isSet(view) ||
    translateYProperty.isSet(view) ||
    scaleXProperty.isSet(view) ||
    scaleYProperty.isSet(view) ||
    rotateProperty.isSet(view);
  if (hasTransform) {
    const tParts: string[] = [];
    const tx = view.translateX || 0;
    const ty = view.translateY || 0;
    if (tx !== 0 || ty !== 0) tParts.push(`translate(${tx}px, ${ty}px)`);
    const sx = scaleXProperty.isSet(view) ? view.scaleX : 1;
    const sy = scaleYProperty.isSet(view) ? view.scaleY : 1;
    if (sx !== 1 || sy !== 1) tParts.push(`scale(${sx}, ${sy})`);
    const rot = view.rotate || 0;
    if (rot !== 0) tParts.push(`rotate(${rot}deg)`);
    parts.push(`transform:${tParts.length > 0 ? tParts.join(' ') : 'none'}`);
  }
  if (transformOriginProperty.isSet(view) && v['transformOrigin']) {
    parts.push(`transform-origin:${String(v['transformOrigin'])}`);
  }

  if (isForeign) {
    return parts.join(';');
  }

  // ---- Padding ----
  pushLengthProp('padding-top', paddingTopProperty.isSet(view), view.paddingTop);
  pushLengthProp('padding-right', paddingRightProperty.isSet(view), view.paddingRight);
  pushLengthProp('padding-bottom', paddingBottomProperty.isSet(view), view.paddingBottom);
  pushLengthProp('padding-left', paddingLeftProperty.isSet(view), view.paddingLeft);

  // ---- Overflow ----
  if (overflowProperty.isSet(view) && v['overflow']) {
    parts.push(`overflow:${String(v['overflow'])}`);
  }
  if (overflowXProperty.isSet(view) && v['overflowX']) {
    parts.push(`overflow-x:${String(v['overflowX'])}`);
  }
  if (overflowYProperty.isSet(view) && v['overflowY']) {
    parts.push(`overflow-y:${String(v['overflowY'])}`);
  } else if (mode === 'scroll' && !overflowProperty.isSet(view) && !overflowYProperty.isSet(view)) {
    const orient = String(v['orientation'] ?? 'vertical').toLowerCase();
    if (orient === 'horizontal') {
      parts.push('overflow-x:scroll', 'overflow-y:hidden');
    } else if (orient === 'both') {
      parts.push('overflow-x:scroll', 'overflow-y:scroll');
    } else {
      parts.push('overflow-x:hidden', 'overflow-y:scroll');
    }
  }

  // ---- Background, Borders, Radii, Shadows, Filters, Blend, Clip ----
  if (backgroundColorProperty.isSet(view)) {
    const bg = formatMasonColor(view.backgroundColor, view, 'background-color');
    parts.push(`background-color:${bg ?? 'transparent'}`);
  }
  if (backgroundImageProperty.isSet(view) && typeof view.backgroundImage === 'string' && view.backgroundImage.trim()) {
    parts.push(`background-image:${view.backgroundImage.trim()}`);
  } else if (
    backgroundProperty.isSet(view) &&
    typeof view.background === 'string' &&
    view.background.includes('gradient(')
  ) {
    parts.push(`background:${view.background.trim()}`);
  }
  if (backgroundSizeProperty.isSet(view) && typeof view.backgroundSize === 'string' && view.backgroundSize.trim()) {
    parts.push(`background-size:${view.backgroundSize.trim()}`);
  }
  if (
    backgroundPositionProperty.isSet(view) &&
    typeof view.backgroundPosition === 'string' &&
    view.backgroundPosition.trim()
  ) {
    parts.push(`background-position:${view.backgroundPosition.trim()}`);
  }
  if (
    backgroundRepeatProperty.isSet(view) &&
    typeof view.backgroundRepeat === 'string' &&
    view.backgroundRepeat.trim()
  ) {
    parts.push(`background-repeat:${view.backgroundRepeat.trim()}`);
  }

  const btW = borderTopWidthProperty.isSet(view) ? formatBorderEdgeWidth(view.borderTopWidth) : 0;
  const brW = borderRightWidthProperty.isSet(view) ? formatBorderEdgeWidth(view.borderRightWidth) : 0;
  const bbW = borderBottomWidthProperty.isSet(view) ? formatBorderEdgeWidth(view.borderBottomWidth) : 0;
  const blW = borderLeftWidthProperty.isSet(view) ? formatBorderEdgeWidth(view.borderLeftWidth) : 0;
  const btStyle = borderTopStyleProperty.isSet(view) ? String(v['borderTopStyle'] ?? '') : '';
  const brStyle = borderRightStyleProperty.isSet(view) ? String(v['borderRightStyle'] ?? '') : '';
  const bbStyle = borderBottomStyleProperty.isSet(view) ? String(v['borderBottomStyle'] ?? '') : '';
  const blStyle = borderLeftStyleProperty.isSet(view) ? String(v['borderLeftStyle'] ?? '') : '';

  if (
    btW > 0 ||
    brW > 0 ||
    bbW > 0 ||
    blW > 0 ||
    borderTopWidthProperty.isSet(view) ||
    borderRightWidthProperty.isSet(view) ||
    borderBottomWidthProperty.isSet(view) ||
    borderLeftWidthProperty.isSet(view)
  ) {
    if (btW > 0) {
      parts.push(`border-top-width:${btW}px`, `border-top-style:${btStyle || 'solid'}`);
      const c = borderTopColorProperty.isSet(view)
        ? formatMasonColor(view.borderTopColor, view, 'border-top-color')
        : null;
      if (c) parts.push(`border-top-color:${c}`);
    } else if (borderTopWidthProperty.isSet(view)) {
      parts.push('border-top-width:0px', `border-top-style:${btStyle || 'none'}`);
    }
    if (brW > 0) {
      parts.push(`border-right-width:${brW}px`, `border-right-style:${brStyle || 'solid'}`);
      const c = borderRightColorProperty.isSet(view)
        ? formatMasonColor(view.borderRightColor, view, 'border-right-color')
        : null;
      if (c) parts.push(`border-right-color:${c}`);
    } else if (borderRightWidthProperty.isSet(view)) {
      parts.push('border-right-width:0px', `border-right-style:${brStyle || 'none'}`);
    }
    if (bbW > 0) {
      parts.push(`border-bottom-width:${bbW}px`, `border-bottom-style:${bbStyle || 'solid'}`);
      const c = borderBottomColorProperty.isSet(view)
        ? formatMasonColor(view.borderBottomColor, view, 'border-bottom-color')
        : null;
      if (c) parts.push(`border-bottom-color:${c}`);
    } else if (borderBottomWidthProperty.isSet(view)) {
      parts.push('border-bottom-width:0px', `border-bottom-style:${bbStyle || 'none'}`);
    }
    if (blW > 0) {
      parts.push(`border-left-width:${blW}px`, `border-left-style:${blStyle || 'solid'}`);
      const c = borderLeftColorProperty.isSet(view)
        ? formatMasonColor(view.borderLeftColor, view, 'border-left-color')
        : null;
      if (c) parts.push(`border-left-color:${c}`);
    } else if (borderLeftWidthProperty.isSet(view)) {
      parts.push('border-left-width:0px', `border-left-style:${blStyle || 'none'}`);
    }
  }

  const rTL = borderTopLeftRadiusProperty.isSet(view) ? formatMasonLength(view.borderTopLeftRadius) : null;
  const rTR = borderTopRightRadiusProperty.isSet(view) ? formatMasonLength(view.borderTopRightRadius) : null;
  const rBR = borderBottomRightRadiusProperty.isSet(view) ? formatMasonLength(view.borderBottomRightRadius) : null;
  const rBL = borderBottomLeftRadiusProperty.isSet(view) ? formatMasonLength(view.borderBottomLeftRadius) : null;
  if (rTL || rTR || rBR || rBL) {
    if (rTL === rTR && rTL === rBR && rTL === rBL && rTL) {
      parts.push(`border-radius:${rTL}`);
    } else {
      parts.push(`border-radius:${rTL ?? '0px'} ${rTR ?? '0px'} ${rBR ?? '0px'} ${rBL ?? '0px'}`);
    }
  }

  if (boxShadowProperty.isSet(view) && typeof view.boxShadow === 'string' && view.boxShadow.trim()) {
    parts.push(`box-shadow:${view.boxShadow.trim()}`);
  }
  if (filterProperty.isSet(view) && typeof v['filter'] === 'string' && v['filter'].trim()) {
    parts.push(`filter:${v['filter'].trim()}`);
  }
  if (backdropFilterProperty.isSet(view) && typeof v['backdropFilter'] === 'string' && v['backdropFilter'].trim()) {
    parts.push(`backdrop-filter:${v['backdropFilter'].trim()}`);
  }
  if (mixBlendModeProperty.isSet(view) && typeof v['mixBlendMode'] === 'string' && v['mixBlendMode'].trim()) {
    parts.push(`mix-blend-mode:${v['mixBlendMode'].trim()}`);
  }
  if (clipPathProperty.isSet(view) && typeof view.clipPath === 'string' && view.clipPath.trim()) {
    parts.push(`clip-path:${view.clipPath.trim()}`);
  }
  if (outlineProperty.isSet(view) && typeof v['outline'] === 'string' && v['outline'].trim()) {
    parts.push(`outline:${v['outline'].trim()}`);
  } else {
    const out = readExtraStyleString('outline', 'outline');
    if (out) parts.push(`outline:${out}`);
  }
  if (outlineOffsetProperty.isSet(view)) {
    const oo = formatMasonLength(v['outlineOffset']);
    if (oo) parts.push(`outline-offset:${oo}`);
  } else {
    const ooRaw = readExtraStyleString('outlineOffset', 'outline-offset');
    if (ooRaw) {
      const oo = formatMasonLength(ooRaw);
      if (oo) parts.push(`outline-offset:${oo}`);
    }
  }
  if (directionProperty.isSet(view) && typeof view.direction === 'string' && view.direction.trim()) {
    parts.push(`direction:${view.direction.trim()}`);
  }
  if (listStyleTypeProperty.isSet(view) && typeof v['listStyleType'] === 'string' && v['listStyleType'].trim()) {
    parts.push(`list-style-type:${v['listStyleType'].trim()}`);
  }

  // ---- Transitions & Animations ----
  if (transitionProperty.isSet(view) && typeof v['transition'] === 'string' && v['transition'].trim()) {
    parts.push(`transition:${v['transition'].trim()}`);
  } else {
    if (transitionPropertyProperty.isSet(view) && typeof v['transitionProperty'] === 'string') {
      parts.push(`transition-property:${v['transitionProperty'].trim()}`);
    }
    if (transitionDurationProperty.isSet(view) && typeof v['transitionDuration'] === 'string') {
      parts.push(`transition-duration:${v['transitionDuration'].trim()}`);
    }
    if (transitionTimingFunctionProperty.isSet(view) && typeof v['transitionTimingFunction'] === 'string') {
      parts.push(`transition-timing-function:${v['transitionTimingFunction'].trim()}`);
    }
    if (transitionDelayProperty.isSet(view) && typeof v['transitionDelay'] === 'string') {
      parts.push(`transition-delay:${v['transitionDelay'].trim()}`);
    }
  }
  const animShorthand =
    animationProperty.isSet(view) && typeof v['animation'] === 'string' && v['animation'].trim()
      ? v['animation'].trim()
      : readExtraStyleString('animation', 'animation');
  if (animShorthand) {
    parts.push(`animation:${animShorthand}`);
  }
  const animLonghands: ReadonlyArray<readonly [string, string]> = [
    ['animationName', 'animation-name'],
    ['animationDuration', 'animation-duration'],
    ['animationTimingFunction', 'animation-timing-function'],
    ['animationDelay', 'animation-delay'],
    ['animationIterationCount', 'animation-iteration-count'],
    ['animationDirection', 'animation-direction'],
    ['animationFillMode', 'animation-fill-mode'],
    ['animationPlayState', 'animation-play-state'],
  ];
  for (let i = 0; i < animLonghands.length; i++) {
    const [camel, kebab] = animLonghands[i]!;
    const val = readExtraStyleString(camel, kebab);
    if (val) {
      parts.push(`${kebab}:${val}`);
    }
  }

  // ---- Typography (Text / Input / TextArea / Button nodes, plus explicit white-space/word-break/overflow-wrap) ----
  const isTextMode =
    mode === 'text' || mode === 'input' || mode === 'textarea' || mode === 'button';
  if (isTextMode) {
    if (colorProperty.isSet(view)) {
      const col = formatMasonColor(view.color, view, 'color');
      if (col) parts.push(`color:${col}`);
    }
    pushLengthProp('font-size', fontSizeProperty.isSet(view), view.fontSize);
    if (fontWeightProperty.isSet(view) && view.fontWeight !== undefined) {
      parts.push(`font-weight:${String(view.fontWeight)}`);
    }
    if (fontStyleProperty.isSet(view) && view.fontStyle) {
      parts.push(`font-style:${String(view.fontStyle)}`);
    }
    if (fontFamilyProperty.isSet(view) && typeof view.fontFamily === 'string' && view.fontFamily.trim()) {
      parts.push(`font-family:${view.fontFamily.trim()}`);
    }
    pushLengthProp('letter-spacing', letterSpacingProperty.isSet(view), view.letterSpacing);
    if (lineHeightProperty.isSet(view) && Number.isFinite(view.lineHeight) && view.lineHeight > 0) {
      parts.push(`line-height:${view.lineHeight}px`);
    }
    if (textAlignmentProperty.isSet(view) && view.textAlignment && view.textAlignment !== 'initial') {
      parts.push(`text-align:${String(view.textAlignment)}`);
    }
    if (textDecorationProperty.isSet(view) && view.textDecoration) {
      parts.push(`text-decoration:${String(view.textDecoration)}`);
    }
    if (textTransformProperty.isSet(view) && view.textTransform) {
      parts.push(`text-transform:${String(view.textTransform)}`);
    }
    if (lineClampProperty.isSet(view) && typeof v['lineClamp'] === 'number' && v['lineClamp'] > 0) {
      parts.push(`line-clamp:${Math.trunc(v['lineClamp'] as number)}`);
    } else if (typeof v['maxLines'] === 'number' && v['maxLines'] > 0) {
      parts.push(`line-clamp:${Math.trunc(v['maxLines'] as number)}`);
    }
    if (textShadowProperty.isSet(view) && typeof view.textShadow === 'string' && view.textShadow.trim()) {
      parts.push(`text-shadow:${view.textShadow.trim()}`);
    }
  }
  if (whiteSpaceProperty.isSet(view) && view.whiteSpace) {
    parts.push(`white-space:${String(view.whiteSpace)}`);
  }
  if (wordBreakProperty.isSet(view) && typeof v['wordBreak'] === 'string' && v['wordBreak']) {
    parts.push(`word-break:${v['wordBreak']}`);
  }
  if (overflowWrapProperty.isSet(view) && typeof v['overflowWrap'] === 'string' && v['overflowWrap']) {
    parts.push(`overflow-wrap:${v['overflowWrap']}`);
  }
  if (textOverflowProperty.isSet(view) && view.textOverflow) {
    parts.push(`text-overflow:${String(view.textOverflow)}`);
  }

  // ---- Image (`object-fit` / `stretch`) ----
  if (mode === 'image') {
    let fit = objectFitProperty.isSet(view) ? String(v['objectFit'] ?? '').trim().toLowerCase() : '';
    if (!fit && typeof v['stretch'] === 'string') {
      switch (v['stretch'].toLowerCase()) {
        case 'aspectfill':
          fit = 'cover';
          break;
        case 'aspectfit':
          fit = 'contain';
          break;
        case 'fill':
          fit = 'fill';
          break;
        case 'none':
          fit = 'none';
          break;
      }
    }
    if (fit) {
      parts.push(`object-fit:${fit}`);
    }
  }

  // Emit any remaining raw CSS math expressions (`min()`, `max()`, `clamp()`, `calc()`)
  if (rawMath) {
    for (const [cssProp, expr] of rawMath) {
      if (!emittedRawMath.has(cssProp)) {
        parts.push(`${cssProp}:${expr}`);
      }
    }
  }

  return parts.join(';');
}

/* ============================================================================
 * Microtask-Coalesced Mason CSS Block Sync (Android SAB + Cross-Platform Sink)
 * ============================================================================ */

const pendingMasonCssViews = new Set<View>();
let masonCssFlushQueued = false;
const lastEmittedMasonCss = new WeakMap<View, string>();
const lastEmittedMasonFont = new WeakMap<View, string>();
const lastEmittedMasonClip = new WeakMap<View, boolean>();

function getMasonModeForView(view: View): MasonCssSyncMode {
  if (view._sabHosted) return 'foreign-layout';
  const op = view._standardSabOpcode;
  if (op === MasonSabOpcode.TEXT) return 'text';
  if (op === MasonSabOpcode.BUTTON) return 'button';
  if (op === MasonSabOpcode.IMAGE) return 'image';
  if (op === MasonSabOpcode.SCROLL) return 'scroll';
  if (op === MasonSabOpcode.INPUT) return 'input';
  if (op === 0xa5 /* TEXTAREA */) return 'textarea';
  return 'view';
}

function canSyncView(view: View): boolean {
  if (view._sabSession !== null && view._sabNodeId !== 0 && view._sabBackendId === BACKEND_MASON) {
    return true;
  }
  return externalCssSyncSink !== null && externalCssSyncSink.canSync(view);
}

export function syncMasonViewCssNow(view: View): void {
  const session = view._sabSession;
  const nodeId = view._sabNodeId;
  const isSab = session !== null && nodeId !== 0 && view._sabBackendId === BACKEND_MASON;
  const useSink = !isSab && externalCssSyncSink !== null && externalCssSyncSink.canSync(view);
  if (!isSab && !useSink) {
    return;
  }

  const mode = getMasonModeForView(view);
  const css = buildMasonCssBlock(view, mode);
  const inlineClipAndFont = useSink && externalCssSyncSink!.handlesInlineClipAndFont?.(view) === true;
  if (css.length > 0 && lastEmittedMasonCss.get(view) !== css) {
    lastEmittedMasonCss.set(view, css);
    if (isSab) {
      session.applyCssBlock(nodeId, css);
    } else {
      externalCssSyncSink!.applyCssBlock(view, css);
    }
  }
  if (mode !== 'foreign-layout') {
    const vRec = view as unknown as Record<string, unknown>;
    const ov = overflowProperty.isSet(view) ? String(vRec['overflow'] ?? '').trim().toLowerCase() : '';
    const ovX = overflowXProperty.isSet(view) ? String(vRec['overflowX'] ?? '').trim().toLowerCase() : '';
    const ovY = overflowYProperty.isSet(view) ? String(vRec['overflowY'] ?? '').trim().toLowerCase() : '';
    const wantsClip =
      ov === 'hidden' ||
      ov === 'clip' ||
      ((ovX === 'hidden' || ovX === 'clip') && (ovY === 'hidden' || ovY === 'clip'));
    const prevClip = lastEmittedMasonClip.get(view) ?? false;
    if (wantsClip !== prevClip) {
      lastEmittedMasonClip.set(view, wantsClip);
      if (isSab) {
        session.setClip(nodeId, wantsClip);
      } else {
        const overflowInCss = ov.length > 0 || ovX.length > 0 || ovY.length > 0;
        if (!inlineClipAndFont || !overflowInCss) {
          externalCssSyncSink!.setClip(view, wantsClip);
        }
      }
    }
  }
  if ((mode === 'text' || mode === 'button' || mode === 'input' || mode === 'textarea') && fontFamilyProperty.isSet(view)) {
    const rawFamily = typeof view.fontFamily === 'string' ? view.fontFamily.trim() : '';
    const family = rawFamily.replace(/^['"]|['"]$/g, '').trim();
    if (lastEmittedMasonFont.get(view) !== family) {
      lastEmittedMasonFont.set(view, family);
      if (isSab) {
        session.setWidgetStr(nodeId, view._standardSabOpcode, MasonTextProp.FONT_FAMILY, family);
      } else if (!inlineClipAndFont || rawFamily.length === 0) {
        externalCssSyncSink!.setFontFamily(view, family);
      }
    }
  }
  if (useSink) {
    externalCssSyncSink!.syncEvents?.(view);
  }
}

export function flushPendingMasonCssSyncs(): void {
  masonCssFlushQueued = false;
  if (pendingMasonCssViews.size > 0) {
    const batch = Array.from(pendingMasonCssViews);
    pendingMasonCssViews.clear();
    for (let i = 0; i < batch.length; i++) {
      const view = batch[i]!;
      if (canSyncView(view)) {
        syncMasonViewCssNow(view);
      }
    }
  }
  externalCssSyncSink?.flushBatches?.();
}

export function queueMasonCssSync(view: View, propName?: string): void {
  const session = view._sabSession;
  const nodeId = view._sabNodeId;
  const isSab = session !== null && nodeId !== 0 && view._sabBackendId === BACKEND_MASON;
  const useSink = !isSab && externalCssSyncSink !== null && externalCssSyncSink.canSync(view);
  if (!isSab && !useSink) {
    return;
  }

  if (propName === 'opacity') {
    if (isSab) session.setOpacity(nodeId, view.opacity);
    else externalCssSyncSink!.setOpacity(view, view.opacity);
    return;
  }
  if (
    propName === 'translateX' ||
    propName === 'translateY' ||
    propName === 'scaleX' ||
    propName === 'scaleY' ||
    propName === 'rotate'
  ) {
    if (isSab) {
      if (propName === 'translateX') {
        session.setHostTransform(nodeId, TransformProp.TRANSLATE_X, view.translateX || 0);
      } else if (propName === 'translateY') {
        session.setHostTransform(nodeId, TransformProp.TRANSLATE_Y, view.translateY || 0);
      } else if (propName === 'scaleX') {
        session.setHostTransform(nodeId, TransformProp.SCALE_X, scaleXProperty.isSet(view) ? view.scaleX : 1);
      } else if (propName === 'scaleY') {
        session.setHostTransform(nodeId, TransformProp.SCALE_Y, scaleYProperty.isSet(view) ? view.scaleY : 1);
      } else if (propName === 'rotate') {
        session.setHostTransform(nodeId, TransformProp.ROTATE, view.rotate || 0);
      }
    } else {
      externalCssSyncSink!.setTransform(
        view,
        view.translateX || 0,
        view.translateY || 0,
        scaleXProperty.isSet(view) ? view.scaleX : 1,
        scaleYProperty.isSet(view) ? view.scaleY : 1,
        view.rotate || 0,
      );
    }
    return;
  }

  pendingMasonCssViews.add(view);
  if (!masonCssFlushQueued) {
    masonCssFlushQueued = true;
    queueMicrotask(flushPendingMasonCssSyncs);
  }
}

export function clearMasonCssCache(view: ViewBase): void {
  lastEmittedMasonCss.delete(view as View);
  lastEmittedMasonFont.delete(view as View);
  lastEmittedMasonClip.delete(view as View);
  pendingMasonCssViews.delete(view as View);
}
