/**
 * Cross-platform CSS declaration block serializer and microtask-coalesced sync queue for
 * headless Rust Mason (`BACKEND_MASON = 2`, `OP_APPLY_CSS_BLOCK = 0x25`, Windows WinUI 3,
 * Linux GTK4, Desktop Node-API SAB, and Headless).
 *
 * Kept decoupled from `View` / `LayoutBase` / `mason.ts` classes so `view-base-lifecycle.ts`
 * and `proxy-view-container.ts` can invoke it with zero circular module imports.
 */

import { TransformProp } from './animation.js';
import { registerViewMasonCssHooks } from './view/platform-registry.js';
import { getMasonRawCssMathMap } from './css/css-tree.js';
import {
  formatBorderEdgeWidth,
  formatMasonColor,
  formatMasonLength,
  readObjProp,
  sanitizeCssDeclValue,
  sanitizeCssPropName,
} from './mason/css-format.js';
import { BACKEND_MASON, MasonSabOpcode, MasonTextProp } from './sab-android.js';
import {
  backgroundColorProperty, backgroundImageProperty, backgroundPositionProperty, backgroundProperty,
  backgroundRepeatProperty, backgroundSizeProperty, borderBottomColorProperty, borderBottomLeftRadiusProperty,
  borderBottomRightRadiusProperty, borderBottomWidthProperty, borderLeftColorProperty, borderLeftWidthProperty,
  borderRightColorProperty, borderRightWidthProperty, borderTopColorProperty, borderTopLeftRadiusProperty,
  borderTopRightRadiusProperty, borderTopWidthProperty, heightProperty, marginBottomProperty,
  marginLeftProperty, marginRightProperty, marginTopProperty, maxHeightProperty, maxWidthProperty,
  minHeightProperty, minWidthProperty, paddingBottomProperty, paddingLeftProperty, paddingRightProperty,
  paddingTopProperty, widthProperty,
} from './view/view-box-properties.js';
import {
  alignContentProperty, alignItemsProperty, alignSelfProperty, animationProperty, aspectRatioProperty,
  backdropFilterProperty, borderBottomStyleProperty, borderLeftStyleProperty, borderRightStyleProperty,
  borderTopStyleProperty, bottomProperty, boxShadowProperty, boxSizingProperty, clipPathProperty,
  colorProperty, columnGapProperty, cursorProperty, directionProperty, displayProperty, filterProperty,
  flexBasisProperty, flexDirectionProperty, flexGrowProperty, flexShrinkProperty, flexWrapProperty,
  fontFamilyProperty, fontSizeProperty, fontStyleProperty, fontWeightProperty, gapProperty,
  gridAreaProperty, gridAutoColumnsProperty, gridAutoFlowProperty, gridAutoRowsProperty,
  gridColumnProperty, gridRowProperty, gridTemplateAreasProperty, gridTemplateColumnsProperty,
  gridTemplateRowsProperty, justifyContentProperty, justifyItemsProperty, justifySelfProperty,
  leftProperty, letterSpacingProperty, lineClampProperty, lineHeightProperty, listStyleTypeProperty,
  mixBlendModeProperty, objectFitProperty, opacityProperty, orderProperty, outlineOffsetProperty,
  outlineProperty, overflowProperty, overflowWrapProperty, overflowXProperty, overflowYProperty,
  pointerEventsProperty, positionProperty, rightProperty, rotateProperty, rowGapProperty,
  scaleXProperty, scaleYProperty, textAlignmentProperty, textDecorationProperty, textOverflowProperty,
  textShadowProperty, textTransformProperty, topProperty, transformOriginProperty,
  transitionDelayProperty, transitionDurationProperty, transitionProperty, transitionPropertyProperty,
  transitionTimingFunctionProperty, translateXProperty, translateYProperty, userSelectProperty,
  visibilityProperty, whiteSpaceProperty, wordBreakProperty, zIndexProperty,
} from './view/view-style-properties.js';
import type { View } from './view/view.js';
import type { ViewBase } from './view/view-base.js';

export { sanitizeCssDeclValue };

export type MasonCssSyncMode =
  | 'view'
  | 'text'
  | 'image'
  | 'scroll'
  | 'input'
  | 'textarea'
  | 'button'
  | 'foreign-layout';

/** Non-SAB host sink registered by `mason/lifecycle.ts` for WinUI 3, Linux GTK4, Android/iOS Batch, and Desktop KernelHost. */
export interface MasonCssSyncSink {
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
  handlesInlineClipAndFont?(view: View): boolean;
  syncEvents?(view: View): void;
  flushBatches?(): void;
}

let externalCssSyncSink: MasonCssSyncSink | null = null;

/** @internal Register the cross-platform Mason host adapter sink for CSS sync dispatch. */
export function registerMasonCssSyncSink(sink: MasonCssSyncSink | null): void {
  externalCssSyncSink = sink;
}

interface PropChecker {
  isSet(view: View): boolean;
}

const BORDER_EDGES: ReadonlyArray<{
  edge: 'top' | 'right' | 'bottom' | 'left';
  widthProp: PropChecker;
  styleProp: PropChecker;
  colorProp: PropChecker;
  widthKey: string;
  styleKey: string;
  colorKey: string;
}> = [
  { edge: 'top', widthProp: borderTopWidthProperty, styleProp: borderTopStyleProperty, colorProp: borderTopColorProperty, widthKey: 'borderTopWidth', styleKey: 'borderTopStyle', colorKey: 'borderTopColor' },
  { edge: 'right', widthProp: borderRightWidthProperty, styleProp: borderRightStyleProperty, colorProp: borderRightColorProperty, widthKey: 'borderRightWidth', styleKey: 'borderRightStyle', colorKey: 'borderRightColor' },
  { edge: 'bottom', widthProp: borderBottomWidthProperty, styleProp: borderBottomStyleProperty, colorProp: borderBottomColorProperty, widthKey: 'borderBottomWidth', styleKey: 'borderBottomStyle', colorKey: 'borderBottomColor' },
  { edge: 'left', widthProp: borderLeftWidthProperty, styleProp: borderLeftStyleProperty, colorProp: borderLeftColorProperty, widthKey: 'borderLeftWidth', styleKey: 'borderLeftStyle', colorKey: 'borderLeftColor' },
];

const ANIM_LONGHANDS: ReadonlyArray<readonly [string, string]> = [
  ['animationName', 'animation-name'],
  ['animationDuration', 'animation-duration'],
  ['animationTimingFunction', 'animation-timing-function'],
  ['animationDelay', 'animation-delay'],
  ['animationIterationCount', 'animation-iteration-count'],
  ['animationDirection', 'animation-direction'],
  ['animationFillMode', 'animation-fill-mode'],
  ['animationPlayState', 'animation-play-state'],
];

/**
 * Serialize a `View`'s active CSS layout, visual, and typography properties into a single W3C
 * CSS declaration block for headless Rust `ns-mason-core` (`OP_APPLY_CSS_BLOCK = 0x25` /
 * WinUI 3 / GTK4 / Desktop / Headless).
 */
export function buildMasonCssBlock(view: View, mode: MasonCssSyncMode = 'view'): string {
  const parts: string[] = [];
  const isForeign = mode === 'foreign-layout';
  const rawMath = getMasonRawCssMathMap(view);
  const emittedRawMath = new Set<string>();
  const styleBagRaw = readObjProp(view, '_style');
  const styleBag = styleBagRaw && typeof styleBagRaw === 'object' ? styleBagRaw : undefined;

  const pushDecl = (cssName: string, rawVal: unknown): void => {
    if (rawVal === undefined || rawVal === null) return;
    const safe = sanitizeCssDeclValue(String(rawVal));
    if (safe.length > 0) parts.push(`${cssName}:${safe}`);
  };

  const pushIfSet = (cssName: string, prop: PropChecker, key: string): void => {
    if (prop.isSet(view)) {
      const val = readObjProp(view, key);
      if (val !== undefined && val !== null && val !== '') pushDecl(cssName, val);
    }
  };

  const readExtraStyleString = (camel: string, kebab: string): string | null => {
    const raw =
      readObjProp(view, camel) ??
      (kebab !== camel ? readObjProp(view, kebab) : undefined) ??
      (styleBag ? readObjProp(styleBag, camel) : undefined) ??
      (styleBag && kebab !== camel ? readObjProp(styleBag, kebab) : undefined);
    if (raw === undefined || raw === null) return null;
    const safe = sanitizeCssDeclValue(String(raw));
    return safe.length > 0 ? safe : null;
  };

  const pushLengthProp = (cssName: string, isSet: boolean, rawVal: unknown): void => {
    const mathExpr = rawMath?.get(cssName);
    if (mathExpr !== undefined) {
      emittedRawMath.add(cssName);
      const safe = sanitizeCssDeclValue(mathExpr);
      if (safe) parts.push(`${cssName}:${safe}`);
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
  const rawDisplay = displayProperty.isSet(view)
    ? sanitizeCssDeclValue(String(readObjProp(view, 'display') ?? '')).toLowerCase()
    : '';

  if (isCollapsed) {
    parts.push('display:none', 'visibility:hidden');
  } else {
    if (vis === 'hidden') parts.push('visibility:hidden');
    else if (visibilityProperty.isSet(view)) parts.push('visibility:visible');

    if (rawDisplay) {
      parts.push(`display:${rawDisplay}`);
      if (rawDisplay === 'flex' || rawDisplay === 'inline-flex') {
        pushDecl('flex-direction', flexDirectionProperty.isSet(view) ? view.flexDirection : 'row');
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
        parts.push('display:flex');
        pushDecl('flex-direction', flexDirectionProperty.isSet(view) ? view.flexDirection : 'row');
      } else {
        parts.push('display:block');
      }
    } else if (mode === 'scroll') {
      parts.push('display:flex');
      pushDecl('flex-direction', flexDirectionProperty.isSet(view) ? view.flexDirection : 'column');
    }
  }

  // ---- Flex & Grid ----
  if (!isForeign) {
    if (flexWrapProperty.isSet(view)) pushDecl('flex-wrap', view.flexWrap);
    if (justifyContentProperty.isSet(view)) pushDecl('justify-content', view.justifyContent);
    pushIfSet('justify-items', justifyItemsProperty, 'justifyItems');
    if (alignItemsProperty.isSet(view)) pushDecl('align-items', view.alignItems);
    if (alignContentProperty.isSet(view)) pushDecl('align-content', view.alignContent);
    pushLengthProp('gap', gapProperty.isSet(view), view.gap);
    pushLengthProp('row-gap', rowGapProperty.isSet(view), view.rowGap);
    pushLengthProp('column-gap', columnGapProperty.isSet(view), view.columnGap);
    pushIfSet('grid-template-columns', gridTemplateColumnsProperty, 'gridTemplateColumns');
    pushIfSet('grid-template-rows', gridTemplateRowsProperty, 'gridTemplateRows');
    pushIfSet('grid-template-areas', gridTemplateAreasProperty, 'gridTemplateAreas');
    pushIfSet('grid-auto-flow', gridAutoFlowProperty, 'gridAutoFlow');
    pushIfSet('grid-auto-rows', gridAutoRowsProperty, 'gridAutoRows');
    pushIfSet('grid-auto-columns', gridAutoColumnsProperty, 'gridAutoColumns');
  }

  if (flexGrowProperty.isSet(view)) pushDecl('flex-grow', view.flexGrow);
  if (flexShrinkProperty.isSet(view)) pushDecl('flex-shrink', view.flexShrink);
  pushLengthProp('flex-basis', flexBasisProperty.isSet(view), view.flexBasis);
  if (alignSelfProperty.isSet(view)) pushDecl('align-self', view.alignSelf);
  pushIfSet('justify-self', justifySelfProperty, 'justifySelf');
  if (orderProperty.isSet(view)) pushDecl('order', view.order);
  pushIfSet('grid-column', gridColumnProperty, 'gridColumn');
  pushIfSet('grid-row', gridRowProperty, 'gridRow');
  pushIfSet('grid-area', gridAreaProperty, 'gridArea');

  // ---- Position, Insets & Z-Index ----
  pushIfSet('position', positionProperty, 'position');
  pushLengthProp('top', topProperty.isSet(view), view.top);
  pushLengthProp('right', rightProperty.isSet(view), readObjProp(view, 'right'));
  pushLengthProp('bottom', bottomProperty.isSet(view), readObjProp(view, 'bottom'));
  pushLengthProp('left', leftProperty.isSet(view), view.left);
  if (zIndexProperty.isSet(view)) parts.push(`z-index:${Math.trunc(Number(view.zIndex) || 0)}`);

  // ---- Sizing ----
  pushLengthProp('width', widthProperty.isSet(view), view.width);
  pushLengthProp('height', heightProperty.isSet(view), view.height);
  pushLengthProp('min-width', minWidthProperty.isSet(view), view.minWidth);
  pushLengthProp('min-height', minHeightProperty.isSet(view), view.minHeight);
  pushLengthProp('max-width', maxWidthProperty.isSet(view), view.maxWidth);
  pushLengthProp('max-height', maxHeightProperty.isSet(view), view.maxHeight);
  pushIfSet('aspect-ratio', aspectRatioProperty, 'aspectRatio');
  if (boxSizingProperty.isSet(view) && readObjProp(view, 'boxSizing')) {
    pushDecl('box-sizing', readObjProp(view, 'boxSizing'));
  } else {
    const bs = readExtraStyleString('boxSizing', 'box-sizing');
    if (bs) parts.push(`box-sizing:${bs}`);
  }
  const containerType = readExtraStyleString('containerType', 'container-type');
  if (containerType) parts.push(`container-type:${containerType}`);
  const containerName = readExtraStyleString('containerName', 'container-name');
  if (containerName) parts.push(`container-name:${containerName}`);

  // ---- Margins ----
  pushLengthProp('margin-top', marginTopProperty.isSet(view), view.marginTop);
  pushLengthProp('margin-right', marginRightProperty.isSet(view), view.marginRight);
  pushLengthProp('margin-bottom', marginBottomProperty.isSet(view), view.marginBottom);
  pushLengthProp('margin-left', marginLeftProperty.isSet(view), view.marginLeft);

  // ---- Opacity, Pointer-Events, Cursor, User-Select & Transform ----
  if (opacityProperty.isSet(view) && Number.isFinite(view.opacity)) parts.push(`opacity:${view.opacity}`);
  pushIfSet('pointer-events', pointerEventsProperty, 'pointerEvents');
  pushIfSet('cursor', cursorProperty, 'cursor');
  if (userSelectProperty.isSet(view) && readObjProp(view, 'userSelect')) {
    pushDecl('user-select', readObjProp(view, 'userSelect'));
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
    const tx = Number.isFinite(view.translateX) ? view.translateX : 0;
    const ty = Number.isFinite(view.translateY) ? view.translateY : 0;
    if (tx !== 0 || ty !== 0) tParts.push(`translate(${tx}px, ${ty}px)`);
    const sx = scaleXProperty.isSet(view) && Number.isFinite(view.scaleX) ? view.scaleX : 1;
    const sy = scaleYProperty.isSet(view) && Number.isFinite(view.scaleY) ? view.scaleY : 1;
    if (sx !== 1 || sy !== 1) tParts.push(`scale(${sx}, ${sy})`);
    const rot = Number.isFinite(view.rotate) ? view.rotate : 0;
    if (rot !== 0) tParts.push(`rotate(${rot}deg)`);
    parts.push(`transform:${tParts.length > 0 ? tParts.join(' ') : 'none'}`);
  }
  pushIfSet('transform-origin', transformOriginProperty, 'transformOrigin');

  if (isForeign) return parts.join(';');

  // ---- Padding ----
  pushLengthProp('padding-top', paddingTopProperty.isSet(view), view.paddingTop);
  pushLengthProp('padding-right', paddingRightProperty.isSet(view), view.paddingRight);
  pushLengthProp('padding-bottom', paddingBottomProperty.isSet(view), view.paddingBottom);
  pushLengthProp('padding-left', paddingLeftProperty.isSet(view), view.paddingLeft);

  // ---- Overflow ----
  pushIfSet('overflow', overflowProperty, 'overflow');
  pushIfSet('overflow-x', overflowXProperty, 'overflowX');
  if (overflowYProperty.isSet(view) && readObjProp(view, 'overflowY')) {
    pushDecl('overflow-y', readObjProp(view, 'overflowY'));
  } else if (mode === 'scroll' && !overflowProperty.isSet(view) && !overflowYProperty.isSet(view)) {
    const orient = String(readObjProp(view, 'orientation') ?? 'vertical').toLowerCase();
    if (orient === 'horizontal') parts.push('overflow-x:scroll', 'overflow-y:hidden');
    else if (orient === 'both') parts.push('overflow-x:scroll', 'overflow-y:scroll');
    else parts.push('overflow-x:hidden', 'overflow-y:scroll');
  }

  // ---- Background, Borders, Radii, Shadows, Filters, Blend, Clip ----
  if (backgroundColorProperty.isSet(view)) {
    const bg = formatMasonColor(view.backgroundColor, view, 'background-color');
    parts.push(`background-color:${bg ?? 'transparent'}`);
  }
  if (backgroundImageProperty.isSet(view) && typeof view.backgroundImage === 'string') {
    pushDecl('background-image', view.backgroundImage);
  } else if (
    backgroundProperty.isSet(view) &&
    typeof view.background === 'string' &&
    view.background.includes('gradient(')
  ) {
    pushDecl('background', view.background);
  }
  if (backgroundSizeProperty.isSet(view) && typeof view.backgroundSize === 'string') {
    pushDecl('background-size', view.backgroundSize);
  }
  if (backgroundPositionProperty.isSet(view) && typeof view.backgroundPosition === 'string') {
    pushDecl('background-position', view.backgroundPosition);
  }
  if (backgroundRepeatProperty.isSet(view) && typeof view.backgroundRepeat === 'string') {
    pushDecl('background-repeat', view.backgroundRepeat);
  }

  for (let i = 0; i < BORDER_EDGES.length; i++) {
    const b = BORDER_EDGES[i]!;
    if (!b.widthProp.isSet(view)) continue;
    const w = formatBorderEdgeWidth(readObjProp(view, b.widthKey));
    const st = b.styleProp.isSet(view) ? sanitizeCssDeclValue(String(readObjProp(view, b.styleKey) ?? '')) : '';
    if (w > 0) {
      parts.push(`border-${b.edge}-width:${w}px`, `border-${b.edge}-style:${st || 'solid'}`);
      if (b.colorProp.isSet(view)) {
        const c = formatMasonColor(readObjProp(view, b.colorKey), view, `border-${b.edge}-color`);
        if (c) parts.push(`border-${b.edge}-color:${c}`);
      }
    } else {
      parts.push(`border-${b.edge}-width:0px`, `border-${b.edge}-style:${st || 'none'}`);
    }
  }

  const rTL = borderTopLeftRadiusProperty.isSet(view) ? formatMasonLength(view.borderTopLeftRadius) : null;
  const rTR = borderTopRightRadiusProperty.isSet(view) ? formatMasonLength(view.borderTopRightRadius) : null;
  const rBR = borderBottomRightRadiusProperty.isSet(view) ? formatMasonLength(view.borderBottomRightRadius) : null;
  const rBL = borderBottomLeftRadiusProperty.isSet(view) ? formatMasonLength(view.borderBottomLeftRadius) : null;
  if (rTL || rTR || rBR || rBL) {
    if (rTL === rTR && rTL === rBR && rTL === rBL && rTL) parts.push(`border-radius:${rTL}`);
    else parts.push(`border-radius:${rTL ?? '0px'} ${rTR ?? '0px'} ${rBR ?? '0px'} ${rBL ?? '0px'}`);
  }

  if (boxShadowProperty.isSet(view) && typeof view.boxShadow === 'string') pushDecl('box-shadow', view.boxShadow);
  pushIfSet('filter', filterProperty, 'filter');
  pushIfSet('backdrop-filter', backdropFilterProperty, 'backdropFilter');
  pushIfSet('mix-blend-mode', mixBlendModeProperty, 'mixBlendMode');
  if (clipPathProperty.isSet(view) && typeof view.clipPath === 'string') pushDecl('clip-path', view.clipPath);
  if (outlineProperty.isSet(view) && typeof readObjProp(view, 'outline') === 'string') {
    pushDecl('outline', readObjProp(view, 'outline'));
  } else {
    const out = readExtraStyleString('outline', 'outline');
    if (out) parts.push(`outline:${out}`);
  }
  if (outlineOffsetProperty.isSet(view)) {
    const oo = formatMasonLength(readObjProp(view, 'outlineOffset'));
    if (oo) parts.push(`outline-offset:${oo}`);
  } else {
    const ooRaw = readExtraStyleString('outlineOffset', 'outline-offset');
    if (ooRaw) {
      const oo = formatMasonLength(ooRaw);
      if (oo) parts.push(`outline-offset:${oo}`);
    }
  }
  if (directionProperty.isSet(view) && typeof view.direction === 'string') pushDecl('direction', view.direction);
  pushIfSet('list-style-type', listStyleTypeProperty, 'listStyleType');

  // ---- Transitions & Animations ----
  if (transitionProperty.isSet(view) && typeof readObjProp(view, 'transition') === 'string') {
    pushDecl('transition', readObjProp(view, 'transition'));
  } else {
    pushIfSet('transition-property', transitionPropertyProperty, 'transitionProperty');
    pushIfSet('transition-duration', transitionDurationProperty, 'transitionDuration');
    pushIfSet('transition-timing-function', transitionTimingFunctionProperty, 'transitionTimingFunction');
    pushIfSet('transition-delay', transitionDelayProperty, 'transitionDelay');
  }
  const rawAnim =
    animationProperty.isSet(view) && typeof readObjProp(view, 'animation') === 'string'
      ? sanitizeCssDeclValue(String(readObjProp(view, 'animation')))
      : readExtraStyleString('animation', 'animation');
  if (rawAnim) parts.push(`animation:${rawAnim}`);
  for (let i = 0; i < ANIM_LONGHANDS.length; i++) {
    const [camel, kebab] = ANIM_LONGHANDS[i]!;
    const val = readExtraStyleString(camel, kebab);
    if (val) parts.push(`${kebab}:${val}`);
  }

  // ---- Typography ----
  const isTextMode = mode === 'text' || mode === 'input' || mode === 'textarea' || mode === 'button';
  if (isTextMode) {
    if (colorProperty.isSet(view)) {
      const col = formatMasonColor(view.color, view, 'color');
      if (col) parts.push(`color:${col}`);
    }
    pushLengthProp('font-size', fontSizeProperty.isSet(view), view.fontSize);
    if (fontWeightProperty.isSet(view) && view.fontWeight !== undefined) pushDecl('font-weight', view.fontWeight);
    if (fontStyleProperty.isSet(view) && view.fontStyle) pushDecl('font-style', view.fontStyle);
    if (fontFamilyProperty.isSet(view) && typeof view.fontFamily === 'string') pushDecl('font-family', view.fontFamily);
    pushLengthProp('letter-spacing', letterSpacingProperty.isSet(view), view.letterSpacing);
    if (lineHeightProperty.isSet(view) && Number.isFinite(view.lineHeight) && view.lineHeight > 0) {
      parts.push(`line-height:${view.lineHeight}px`);
    }
    if (textAlignmentProperty.isSet(view) && view.textAlignment && view.textAlignment !== 'initial') {
      pushDecl('text-align', view.textAlignment);
    }
    if (textDecorationProperty.isSet(view) && view.textDecoration) pushDecl('text-decoration', view.textDecoration);
    if (textTransformProperty.isSet(view) && view.textTransform) pushDecl('text-transform', view.textTransform);
    const lc = readObjProp(view, 'lineClamp');
    const ml = readObjProp(view, 'maxLines');
    if (lineClampProperty.isSet(view) && typeof lc === 'number' && lc > 0) parts.push(`line-clamp:${Math.trunc(lc)}`);
    else if (typeof ml === 'number' && ml > 0) parts.push(`line-clamp:${Math.trunc(ml)}`);
    if (textShadowProperty.isSet(view) && typeof view.textShadow === 'string') pushDecl('text-shadow', view.textShadow);
  }
  if (whiteSpaceProperty.isSet(view) && view.whiteSpace) pushDecl('white-space', view.whiteSpace);
  pushIfSet('word-break', wordBreakProperty, 'wordBreak');
  pushIfSet('overflow-wrap', overflowWrapProperty, 'overflowWrap');
  if (textOverflowProperty.isSet(view) && view.textOverflow) pushDecl('text-overflow', view.textOverflow);

  // ---- Image (`object-fit` / `stretch`) ----
  if (mode === 'image') {
    let fit = objectFitProperty.isSet(view)
      ? sanitizeCssDeclValue(String(readObjProp(view, 'objectFit') ?? '')).toLowerCase()
      : '';
    const stretchVal = readObjProp(view, 'stretch');
    if (!fit && typeof stretchVal === 'string') {
      switch (stretchVal.toLowerCase()) {
        case 'aspectfill': fit = 'cover'; break;
        case 'aspectfit': fit = 'contain'; break;
        case 'fill': fit = 'fill'; break;
        case 'none': fit = 'none'; break;
      }
    }
    if (fit) parts.push(`object-fit:${fit}`);
  }

  // Emit remaining raw CSS math expressions (`min()`, `max()`, `clamp()`, `calc()`)
  if (rawMath) {
    for (const [cssProp, expr] of rawMath) {
      if (!emittedRawMath.has(cssProp)) {
        const safeProp = sanitizeCssPropName(cssProp);
        const safeExpr = sanitizeCssDeclValue(expr);
        if (safeProp && safeExpr) parts.push(`${safeProp}:${safeExpr}`);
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
  if (!isSab && !useSink) return;

  const mode = getMasonModeForView(view);
  const css = buildMasonCssBlock(view, mode);
  const inlineClipAndFont = useSink && externalCssSyncSink!.handlesInlineClipAndFont?.(view) === true;
  if (css.length > 0 && lastEmittedMasonCss.get(view) !== css) {
    lastEmittedMasonCss.set(view, css);
    if (isSab) session.applyCssBlock(nodeId, css);
    else externalCssSyncSink!.applyCssBlock(view, css);
  }
  if (mode !== 'foreign-layout') {
    const ov = overflowProperty.isSet(view) ? String(readObjProp(view, 'overflow') ?? '').trim().toLowerCase() : '';
    const ovX = overflowXProperty.isSet(view) ? String(readObjProp(view, 'overflowX') ?? '').trim().toLowerCase() : '';
    const ovY = overflowYProperty.isSet(view) ? String(readObjProp(view, 'overflowY') ?? '').trim().toLowerCase() : '';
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
        if (!inlineClipAndFont || !overflowInCss) externalCssSyncSink!.setClip(view, wantsClip);
      }
    }
  }
  if ((mode === 'text' || mode === 'button' || mode === 'input' || mode === 'textarea') && fontFamilyProperty.isSet(view)) {
    const rawFamily = typeof view.fontFamily === 'string' ? sanitizeCssDeclValue(view.fontFamily) : '';
    const trimmedFamily = rawFamily.trim();
    const quotedMatch = /^(['"])([^'"]*)\1$/.exec(trimmedFamily);
    const family = quotedMatch ? quotedMatch[2]!.trim() : trimmedFamily;
    if (lastEmittedMasonFont.get(view) !== family) {
      lastEmittedMasonFont.set(view, family);
      if (isSab) session.setWidgetStr(nodeId, view._standardSabOpcode, MasonTextProp.FONT_FAMILY, family);
      else if (!inlineClipAndFont || rawFamily.length === 0) externalCssSyncSink!.setFontFamily(view, family);
    }
  }
  if (useSink) externalCssSyncSink!.syncEvents?.(view);
}

export function flushPendingMasonCssSyncs(): void {
  masonCssFlushQueued = false;
  if (pendingMasonCssViews.size > 0) {
    const batch = Array.from(pendingMasonCssViews);
    pendingMasonCssViews.clear();
    for (let i = 0; i < batch.length; i++) {
      const view = batch[i]!;
      if (canSyncView(view)) syncMasonViewCssNow(view);
    }
  }
  externalCssSyncSink?.flushBatches?.();
}

export function queueMasonCssSync(view: View, propName?: string): void {
  const session = view._sabSession;
  const nodeId = view._sabNodeId;
  const isSab = session !== null && nodeId !== 0 && view._sabBackendId === BACKEND_MASON;
  const useSink = !isSab && externalCssSyncSink !== null && externalCssSyncSink.canSync(view);
  if (!isSab && !useSink) return;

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
      if (propName === 'translateX') session.setHostTransform(nodeId, TransformProp.TRANSLATE_X, view.translateX || 0);
      else if (propName === 'translateY') session.setHostTransform(nodeId, TransformProp.TRANSLATE_Y, view.translateY || 0);
      else if (propName === 'scaleX') session.setHostTransform(nodeId, TransformProp.SCALE_X, scaleXProperty.isSet(view) ? view.scaleX : 1);
      else if (propName === 'scaleY') session.setHostTransform(nodeId, TransformProp.SCALE_Y, scaleYProperty.isSet(view) ? view.scaleY : 1);
      else if (propName === 'rotate') session.setHostTransform(nodeId, TransformProp.ROTATE, view.rotate || 0);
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
  const v = view as View;
  lastEmittedMasonCss.delete(v);
  lastEmittedMasonFont.delete(v);
  lastEmittedMasonClip.delete(v);
  pendingMasonCssViews.delete(v);
}

registerViewMasonCssHooks({
  clearMasonCssCache,
  queueMasonCssSync: (view, propName) => queueMasonCssSync(view as View, propName),
  syncMasonViewCssNow: (view) => syncMasonViewCssNow(view as View),
});
