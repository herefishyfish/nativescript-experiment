/**
 * W3C CSSOM `getComputedStyle(view, pseudoElt?)` for Mason v2 and NativeScript `View`s.
 *
 * Returns a live read-only `MasonComputedStyle` supporting:
 * - `getPropertyValue(prop)` for kebab-case, camelCase, and CSS custom properties (`--*`)
 * - camelCase property accessors (`display`, `position`, `width`, `height`, `color`,
 *   `backgroundColor`, `fontSize`, `fontWeight`, `opacity`, `visibility`, `margin*`,
 *   `padding*`, `borderRadius`, `flexDirection`, `gap`, `zIndex`, etc.)
 * - Inherited property cascade across `view.parent`
 * - `::before` / `::after` pseudo-element lookup (integrates with `generated-content.ts`
 *   when present or via style/slot fallback)
 */

import { getCssVariable } from '../css/css-tree.js';
import { getGeneratedContent } from '../css/generated-content.js';
import { parseCssColorValue, type CssColorLike } from '../css/style.js';
import { flushPendingMasonCssSyncs } from '../mason-v2-css.js';
import type { ViewBase } from '../view/view-base.js';
import type { View } from '../view/view.js';
import {
  backgroundColorProperty,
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
} from '../view/view-box-properties.js';
import {
  alignContentProperty,
  alignItemsProperty,
  alignSelfProperty,
  colorProperty,
  columnGapProperty,
  directionProperty,
  displayProperty,
  flexDirectionProperty,
  flexGrowProperty,
  flexShrinkProperty,
  flexWrapProperty,
  fontFamilyProperty,
  fontSizeProperty,
  fontStyleProperty,
  fontWeightProperty,
  gapProperty,
  justifyContentProperty,
  letterSpacingProperty,
  lineHeightProperty,
  opacityProperty,
  orderProperty,
  overflowProperty,
  overflowXProperty,
  overflowYProperty,
  positionProperty,
  rowGapProperty,
  textAlignmentProperty,
  visibilityProperty,
  whiteSpaceProperty,
  zIndexProperty,
} from '../view/view-style-properties.js';

export interface MasonComputedStyle {
  getPropertyValue(property: string): string;
  readonly display: string;
  readonly position: string;
  readonly width: string;
  readonly height: string;
  readonly color: string;
  readonly backgroundColor: string;
  readonly fontSize: string;
  readonly fontWeight: string;
  readonly fontStyle: string;
  readonly fontFamily: string;
  readonly opacity: string;
  readonly visibility: string;
  readonly margin: string;
  readonly marginTop: string;
  readonly marginRight: string;
  readonly marginBottom: string;
  readonly marginLeft: string;
  readonly padding: string;
  readonly paddingTop: string;
  readonly paddingRight: string;
  readonly paddingBottom: string;
  readonly paddingLeft: string;
  readonly borderRadius: string;
  readonly borderWidth: string;
  readonly flexDirection: string;
  readonly flexWrap: string;
  readonly justifyContent: string;
  readonly alignItems: string;
  readonly alignSelf: string;
  readonly alignContent: string;
  readonly flexGrow: string;
  readonly flexShrink: string;
  readonly flexBasis: string;
  readonly gap: string;
  readonly rowGap: string;
  readonly columnGap: string;
  readonly zIndex: string;
  readonly overflow: string;
  readonly overflowX: string;
  readonly overflowY: string;
  readonly boxSizing: string;
  readonly content: string;
  readonly [property: string]: any;
}

export type PseudoElementSlot = 'before' | 'after';

export interface PseudoElementStyleData {
  content?: string | null | undefined;
  styles?: Record<string, string | number | undefined> | undefined;
}

export type PseudoElementResolver = (
  view: ViewBase,
  slot: PseudoElementSlot,
) => PseudoElementStyleData | null | undefined;

let externalPseudoResolver: PseudoElementResolver | null = null;

/**
 * Register a resolver for `::before` / `::after` pseudo-element styles
 * (e.g. from `css/generated-content.ts`).
 */
export function registerComputedStylePseudoResolver(resolver: PseudoElementResolver | null): void {
  externalPseudoResolver = resolver;
}

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const;
const CORNERS = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'] as const;

const UNITLESS_PROPS = new Set([
  'opacity',
  'zIndex',
  'order',
  'flexGrow',
  'flexShrink',
  'fontWeight',
  'lineClamp',
  'aspectRatio',
]);

const FONT_WEIGHT_MAP: Readonly<Record<string, string>> = {
  thin: '100',
  extralight: '200',
  light: '300',
  normal: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
  black: '900',
};

const INHERITED_PROPS = new Set([
  'color',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontFamily',
  'textAlign',
  'direction',
  'visibility',
  'whiteSpace',
  'lineHeight',
  'letterSpacing',
  'cursor',
  'userSelect',
  'listStyleType',
  'pointerEvents',
]);

const INLINE_TAGS = new Set([
  'span',
  'a',
  'b',
  'strong',
  'em',
  'i',
  'code',
  'small',
  'mark',
  'u',
  's',
  'del',
  'ins',
  'kbd',
  'samp',
  'cite',
  'label',
  'abbr',
  'dfn',
  'q',
  'sub',
  'sup',
  'var',
  'time',
]);

const INITIAL_VALUES: Readonly<Record<string, string>> = {
  display: 'block',
  position: 'static',
  opacity: '1',
  visibility: 'visible',
  zIndex: 'auto',
  fontSize: '14px',
  fontWeight: '400',
  fontStyle: 'normal',
  fontFamily: 'sans-serif',
  lineHeight: 'normal',
  letterSpacing: 'normal',
  direction: 'ltr',
  textAlign: 'start',
  textTransform: 'none',
  textDecoration: 'none',
  whiteSpace: 'normal',
  textOverflow: 'clip',
  flexDirection: 'row',
  flexWrap: 'nowrap',
  flexGrow: '0',
  flexShrink: '1',
  flexBasis: 'auto',
  justifyContent: 'flex-start',
  alignItems: 'stretch',
  alignSelf: 'auto',
  alignContent: 'stretch',
  order: '0',
  gap: '0px',
  rowGap: '0px',
  columnGap: '0px',
  overflow: 'visible',
  overflowX: 'visible',
  overflowY: 'visible',
  boxSizing: 'border-box',
  transform: 'none',
  transformOrigin: '50% 50%',
  filter: 'none',
  backdropFilter: 'none',
  mixBlendMode: 'normal',
  boxShadow: 'none',
  textShadow: 'none',
  clipPath: 'none',
  backgroundImage: 'none',
  backgroundColor: 'rgba(0, 0, 0, 0)',
  color: 'rgb(0, 0, 0)',
  outline: 'none',
  outlineOffset: '0px',
  pointerEvents: 'auto',
  cursor: 'auto',
  userSelect: 'auto',
  containerType: 'normal',
  containerName: 'none',
  transitionProperty: 'all',
  transitionDuration: '0s',
  transitionDelay: '0s',
  transitionTimingFunction: 'ease',
  animation: 'none',
  animationName: 'none',
  animationDuration: '0s',
  animationDelay: '0s',
  animationTimingFunction: 'ease',
  animationIterationCount: '1',
  animationDirection: 'normal',
  animationFillMode: 'none',
  animationPlayState: 'running',
  content: 'none',
  top: 'auto',
  right: 'auto',
  bottom: 'auto',
  left: 'auto',
  minWidth: '0px',
  minHeight: '0px',
  maxWidth: 'none',
  maxHeight: 'none',
};

function toCamelCase(prop: string): string {
  const trimmed = prop.trim();
  if (trimmed.startsWith('--')) return trimmed;
  return trimmed.replace(/-+([a-zA-Z])/g, (_, ch: string) => ch.toUpperCase());
}

function toKebabCase(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function formatPx(n: number): string {
  return `${+n.toFixed(3)}px`;
}

function formatColorCss(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  let parsed: CssColorLike | undefined;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const argb = raw >>> 0;
    const a = (argb >>> 24) & 0xff;
    const r = (argb >>> 16) & 0xff;
    const g = (argb >>> 8) & 0xff;
    const b = argb & 0xff;
    if (a === 255) return `rgb(${r}, ${g}, ${b})`;
    return `rgba(${r}, ${g}, ${b}, ${+(a / 255).toFixed(3)})`;
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return undefined;
    if (s.toLowerCase() === 'transparent') return 'rgba(0, 0, 0, 0)';
    try {
      parsed = parseCssColorValue(s);
    } catch {
      return s;
    }
  } else if (typeof raw === 'object') {
    parsed = raw as CssColorLike;
  }
  if (
    parsed &&
    typeof parsed.r === 'number' &&
    typeof parsed.g === 'number' &&
    typeof parsed.b === 'number' &&
    typeof parsed.a === 'number'
  ) {
    if (parsed.a === 255) return `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})`;
    return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${+(parsed.a / 255).toFixed(3)})`;
  }
  return undefined;
}

function formatLengthCss(raw: unknown, allowAuto = false): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return undefined;
    return formatPx(raw);
  }
  if (typeof raw === 'object' && 'unit' in (raw as object) && 'value' in (raw as object)) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) return undefined;
    if (u.unit === '%') return `${+(u.value * 100).toFixed(3)}%`;
    return formatPx(u.value);
  }
  const s = String(raw).trim();
  if (!s) return undefined;
  if (s === 'auto') return allowAuto ? 'auto' : undefined;
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(s)) {
    return formatPx(Number.parseFloat(s));
  }
  if (s.endsWith('dip')) return `${s.slice(0, -3)}px`;
  if (s.endsWith('dp')) return `${s.slice(0, -2)}px`;
  return s;
}

function formatSides(values: string[]): string {
  const top = values[0] ?? '0px';
  const right = values[1] ?? top;
  const bottom = values[2] ?? top;
  const left = values[3] ?? right;
  if (right !== left) return `${top} ${right} ${bottom} ${left}`;
  if (top !== bottom) return `${top} ${right} ${bottom}`;
  if (top !== right) return `${top} ${right}`;
  return top;
}

function readRawStyleProp(view: ViewBase, camel: string): unknown {
  const v = view as unknown as Record<string, unknown>;
  const kebab = toKebabCase(camel);
  if (v[camel] !== undefined) return v[camel];
  if (kebab !== camel && v[kebab] !== undefined) return v[kebab];
  const styleObj = (view as unknown as { _style?: Record<string, unknown> })._style;
  if (styleObj) {
    if (styleObj[camel] !== undefined) return styleObj[camel];
    if (kebab !== camel && styleObj[kebab] !== undefined) return styleObj[kebab];
  }
  return undefined;
}

function computeDisplay(view: ViewBase): string {
  const v = view as unknown as View & Record<string, unknown>;
  if (displayProperty.isSet(v) && v['display']) {
    return String(v['display']).trim().toLowerCase();
  }
  const hasFlexProp =
    flexDirectionProperty.isSet(v) ||
    justifyContentProperty.isSet(v) ||
    alignItemsProperty.isSet(v) ||
    flexWrapProperty.isSet(v) ||
    gapProperty.isSet(v) ||
    rowGapProperty.isSet(v) ||
    columnGapProperty.isSet(v);
  if (hasFlexProp) return 'flex';
  const cssType = String(view.cssType ?? '').toLowerCase();
  if (INLINE_TAGS.has(cssType)) return 'inline';
  return 'block';
}

function computeColorProp(view: ViewBase, camel: string): string {
  const v = view as unknown as View;
  if (camel === 'color') {
    for (let cur: ViewBase | null = view; cur; cur = cur.parent) {
      const cv = cur as unknown as View;
      if (colorProperty.isSet(cv) && cv.color !== undefined) {
        const formatted = formatColorCss(cv.color);
        if (formatted) return formatted;
      }
    }
    return INITIAL_VALUES['color']!;
  }
  if (camel === 'backgroundColor') {
    if (backgroundColorProperty.isSet(v) && v.backgroundColor !== undefined) {
      return formatColorCss(v.backgroundColor) ?? INITIAL_VALUES['backgroundColor']!;
    }
    return INITIAL_VALUES['backgroundColor']!;
  }
  const borderColorProps: Record<string, typeof borderTopColorProperty> = {
    borderTopColor: borderTopColorProperty,
    borderRightColor: borderRightColorProperty,
    borderBottomColor: borderBottomColorProperty,
    borderLeftColor: borderLeftColorProperty,
  };
  const bProp = borderColorProps[camel];
  if (bProp) {
    if (bProp.isSet(v)) {
      const raw = (v as unknown as Record<string, unknown>)[camel];
      const formatted = formatColorCss(raw);
      if (formatted) return formatted;
    }
    return computeColorProp(view, 'color');
  }
  const raw = readRawStyleProp(view, camel);
  return formatColorCss(raw) ?? computeColorProp(view, 'color');
}

function computeBoxSide(view: ViewBase, camel: string): string | undefined {
  const v = view as unknown as View & Record<string, unknown>;
  const map: Record<string, { prop: { isSet(t: View): boolean }; field: string }> = {
    marginTop: { prop: marginTopProperty, field: 'marginTop' },
    marginRight: { prop: marginRightProperty, field: 'marginRight' },
    marginBottom: { prop: marginBottomProperty, field: 'marginBottom' },
    marginLeft: { prop: marginLeftProperty, field: 'marginLeft' },
    paddingTop: { prop: paddingTopProperty, field: 'paddingTop' },
    paddingRight: { prop: paddingRightProperty, field: 'paddingRight' },
    paddingBottom: { prop: paddingBottomProperty, field: 'paddingBottom' },
    paddingLeft: { prop: paddingLeftProperty, field: 'paddingLeft' },
    borderTopWidth: { prop: borderTopWidthProperty, field: 'borderTopWidth' },
    borderRightWidth: { prop: borderRightWidthProperty, field: 'borderRightWidth' },
    borderBottomWidth: { prop: borderBottomWidthProperty, field: 'borderBottomWidth' },
    borderLeftWidth: { prop: borderLeftWidthProperty, field: 'borderLeftWidth' },
    borderTopLeftRadius: { prop: borderTopLeftRadiusProperty, field: 'borderTopLeftRadius' },
    borderTopRightRadius: { prop: borderTopRightRadiusProperty, field: 'borderTopRightRadius' },
    borderBottomRightRadius: { prop: borderBottomRightRadiusProperty, field: 'borderBottomRightRadius' },
    borderBottomLeftRadius: { prop: borderBottomLeftRadiusProperty, field: 'borderBottomLeftRadius' },
  };
  const entry = map[camel];
  if (!entry) return undefined;
  if (entry.prop.isSet(v)) {
    return formatLengthCss(v[entry.field], camel.startsWith('margin')) ?? '0px';
  }
  return '0px';
}

function computeWidthOrHeight(view: ViewBase, dim: 'width' | 'height'): string {
  const v = view as unknown as View & { getBoundingClientRect?: () => { width: number; height: number } };
  if (typeof v.getBoundingClientRect === 'function') {
    const rect = v.getBoundingClientRect();
    const val = dim === 'width' ? rect.width : rect.height;
    if (Number.isFinite(val) && val > 0) {
      return formatPx(val);
    }
  }
  const actual = typeof v.getActualSize === 'function' ? v.getActualSize() : undefined;
  if (actual) {
    const val = dim === 'width' ? actual.width : actual.height;
    if (Number.isFinite(val) && val > 0) {
      return formatPx(val);
    }
  }
  const prop = dim === 'width' ? widthProperty : heightProperty;
  if (prop.isSet(v)) {
    const formatted = formatLengthCss(v[dim], true);
    if (formatted) return formatted;
  }
  return 'auto';
}

function computeSingleProperty(view: ViewBase, rawName: string): string {
  if (rawName.startsWith('--')) {
    const val = getCssVariable(view, rawName);
    return val !== undefined && val !== null ? String(val) : '';
  }

  const camel = toCamelCase(rawName);
  const v = view as unknown as View & Record<string, unknown>;

  // Shorthands
  if (camel === 'margin') {
    return formatSides(SIDES.map((s) => computeSingleProperty(view, `margin${s}`)));
  }
  if (camel === 'padding') {
    return formatSides(SIDES.map((s) => computeSingleProperty(view, `padding${s}`)));
  }
  if (camel === 'borderWidth') {
    return formatSides(SIDES.map((s) => computeSingleProperty(view, `border${s}Width`)));
  }
  if (camel === 'borderRadius') {
    return formatSides(CORNERS.map((c) => computeSingleProperty(view, `border${c}Radius`)));
  }
  if (camel === 'overflow') {
    const ox = computeSingleProperty(view, 'overflowX');
    const oy = computeSingleProperty(view, 'overflowY');
    return ox === oy ? ox : `${ox} ${oy}`;
  }
  if (camel === 'borderColor') {
    return formatSides(SIDES.map((s) => computeSingleProperty(view, `border${s}Color`)));
  }

  if (camel === 'display') return computeDisplay(view);
  if (camel === 'width' || camel === 'height') return computeWidthOrHeight(view, camel);
  if (camel === 'color' || camel.endsWith('Color')) return computeColorProp(view, camel);

  const boxSide = computeBoxSide(view, camel);
  if (boxSide !== undefined) return boxSide;

  if (camel === 'overflowX' || camel === 'overflowY') {
    const prop = camel === 'overflowX' ? overflowXProperty : overflowYProperty;
    if (prop.isSet(v) && v[camel]) return String(v[camel]);
    if (overflowProperty.isSet(v) && v['overflow']) return String(v['overflow']);
    return 'visible';
  }

  if (camel === 'position') {
    return positionProperty.isSet(v) && v['position'] ? String(v['position']) : 'static';
  }
  if (camel === 'opacity') {
    return opacityProperty.isSet(v) ? String(v.opacity) : '1';
  }
  if (camel === 'zIndex') {
    return zIndexProperty.isSet(v) ? String(Math.trunc(Number(v.zIndex) || 0)) : 'auto';
  }
  if (camel === 'flexDirection') {
    return flexDirectionProperty.isSet(v) ? String(v.flexDirection) : 'row';
  }
  if (camel === 'flexWrap') {
    return flexWrapProperty.isSet(v) ? String(v.flexWrap) : 'nowrap';
  }
  if (camel === 'justifyContent') {
    return justifyContentProperty.isSet(v) ? String(v.justifyContent) : 'flex-start';
  }
  if (camel === 'alignItems') {
    return alignItemsProperty.isSet(v) ? String(v.alignItems) : 'stretch';
  }
  if (camel === 'alignSelf') {
    return alignSelfProperty.isSet(v) ? String(v.alignSelf) : 'auto';
  }
  if (camel === 'alignContent') {
    return alignContentProperty.isSet(v) ? String(v.alignContent) : 'stretch';
  }
  if (camel === 'flexGrow') {
    return flexGrowProperty.isSet(v) ? String(v.flexGrow) : '0';
  }
  if (camel === 'flexShrink') {
    return flexShrinkProperty.isSet(v) ? String(v.flexShrink) : '1';
  }
  if (camel === 'order') {
    return orderProperty.isSet(v) ? String(v.order) : '0';
  }
  if (camel === 'gap') {
    return gapProperty.isSet(v) ? formatLengthCss(v.gap) ?? '0px' : '0px';
  }
  if (camel === 'rowGap') {
    if (rowGapProperty.isSet(v)) return formatLengthCss(v.rowGap) ?? '0px';
    if (gapProperty.isSet(v)) return formatLengthCss(v.gap) ?? '0px';
    return '0px';
  }
  if (camel === 'columnGap') {
    if (columnGapProperty.isSet(v)) return formatLengthCss(v.columnGap) ?? '0px';
    if (gapProperty.isSet(v)) return formatLengthCss(v.gap) ?? '0px';
    return '0px';
  }
  if (camel === 'minWidth' && minWidthProperty.isSet(v)) {
    return formatLengthCss(v.minWidth) ?? '0px';
  }
  if (camel === 'minHeight' && minHeightProperty.isSet(v)) {
    return formatLengthCss(v.minHeight) ?? '0px';
  }
  if (camel === 'maxWidth' && maxWidthProperty.isSet(v)) {
    return formatLengthCss(v.maxWidth) ?? 'none';
  }
  if (camel === 'maxHeight' && maxHeightProperty.isSet(v)) {
    return formatLengthCss(v.maxHeight) ?? 'none';
  }

  // Inherited typography & visibility properties walk parent chain when unset
  if (INHERITED_PROPS.has(camel)) {
    for (let cur: ViewBase | null = view; cur; cur = cur.parent) {
      const cv = cur as unknown as View & Record<string, unknown>;
      if (camel === 'fontSize' && fontSizeProperty.isSet(cv)) {
        return formatLengthCss(cv.fontSize) ?? INITIAL_VALUES['fontSize']!;
      }
      if (camel === 'fontWeight' && fontWeightProperty.isSet(cv)) {
        const w = String(cv.fontWeight).trim().toLowerCase();
        return FONT_WEIGHT_MAP[w] ?? w;
      }
      if (camel === 'fontStyle' && fontStyleProperty.isSet(cv)) {
        return String(cv.fontStyle);
      }
      if (camel === 'fontFamily' && fontFamilyProperty.isSet(cv) && cv.fontFamily) {
        return String(cv.fontFamily);
      }
      if (camel === 'textAlign' && textAlignmentProperty.isSet(cv) && cv.textAlignment !== 'initial') {
        return String(cv.textAlignment);
      }
      if (camel === 'visibility' && visibilityProperty.isSet(cv)) {
        return String(cv.visibility);
      }
      if (camel === 'direction' && directionProperty.isSet(cv) && cv.direction) {
        return String(cv.direction);
      }
      if (camel === 'whiteSpace' && whiteSpaceProperty.isSet(cv)) {
        return String(cv.whiteSpace);
      }
      if (camel === 'lineHeight' && lineHeightProperty.isSet(cv) && cv.lineHeight > 0) {
        return formatPx(cv.lineHeight);
      }
      if (camel === 'letterSpacing' && letterSpacingProperty.isSet(cv)) {
        return formatPx(cv.letterSpacing);
      }
      if (
        camel !== 'fontSize' &&
        camel !== 'fontWeight' &&
        camel !== 'fontStyle' &&
        camel !== 'fontFamily' &&
        camel !== 'textAlign' &&
        camel !== 'visibility' &&
        camel !== 'direction' &&
        camel !== 'whiteSpace' &&
        camel !== 'lineHeight' &&
        camel !== 'letterSpacing'
      ) {
        const raw = readRawStyleProp(cur, camel);
        if (raw !== undefined && raw !== null && raw !== '') {
          return String(raw);
        }
      }
    }
    return INITIAL_VALUES[camel] ?? '';
  }

  // Direct style lookup for remaining properties (`boxSizing`, `outline`, `containerType`, etc.)
  const raw = readRawStyleProp(view, camel);
  if (raw !== undefined && raw !== null && raw !== '') {
    if (typeof raw === 'number') {
      return UNITLESS_PROPS.has(camel) ? String(raw) : formatPx(raw);
    }
    if (typeof raw === 'string') {
      if (camel === 'fontWeight') {
        const w = raw.trim().toLowerCase();
        return FONT_WEIGHT_MAP[w] ?? w;
      }
      return raw;
    }
    const len = formatLengthCss(raw);
    if (len) return len;
  }

  return INITIAL_VALUES[camel] ?? '';
}

function resolvePseudoElementData(
  view: ViewBase,
  slot: PseudoElementSlot,
): PseudoElementStyleData | null {
  if (externalPseudoResolver) {
    const resolved = externalPseudoResolver(view, slot);
    if (resolved) return resolved;
  }

  // Primary integration with `css/generated-content.ts` (`::before` / `::after`)
  const generated = getGeneratedContent(view, slot);
  if (generated) {
    return {
      content: generated.text !== null ? generated.text : generated.rawContent,
      styles: generated.style,
    };
  }

  const v = view as unknown as Record<string, any>;
  // Fallback conventions: `view._generatedContent?.before`, `view.__pseudoStyles?.before`, or `view._before`
  const gen = v['_generatedContent']?.[slot] ?? v['__pseudoStyles']?.[slot];
  if (gen && typeof gen === 'object') {
    if ('styles' in gen || 'content' in gen) {
      return gen as PseudoElementStyleData;
    }
    return { content: gen.content, styles: gen };
  }

  const slotView = v[`_${slot}`];
  if (slotView && typeof slotView === 'object') {
    const styles: Record<string, string | number | undefined> = {};
    if (slotView.style && typeof slotView.style === 'object') {
      Object.assign(styles, slotView.style);
    }
    const content =
      slotView.content ?? slotView.text ?? slotView.textContent ?? styles['content'] ?? undefined;
    return { content: content !== undefined ? String(content) : undefined, styles };
  }

  return null;
}

function computePseudoProperty(
  view: ViewBase,
  slot: PseudoElementSlot,
  rawName: string,
): string {
  if (rawName.startsWith('--')) {
    const val = getCssVariable(view, rawName);
    return val !== undefined && val !== null ? String(val) : '';
  }

  const camel = toCamelCase(rawName);
  const kebab = toKebabCase(camel);
  const data = resolvePseudoElementData(view, slot);

  if (camel === 'content') {
    if (!data || data.content === undefined || data.content === null || data.content === 'none') {
      return 'none';
    }
    const c = String(data.content);
    if (
      (c.startsWith('"') && c.endsWith('"')) ||
      (c.startsWith("'") && c.endsWith("'")) ||
      c === 'none' ||
      c === 'normal'
    ) {
      return c;
    }
    return `"${c}"`;
  }

  if (data?.styles) {
    const raw = data.styles[camel] ?? data.styles[kebab];
    if (raw !== undefined && raw !== null && raw !== '') {
      if (camel === 'color' || camel.endsWith('Color')) {
        return formatColorCss(raw) ?? String(raw);
      }
      if (typeof raw === 'number') {
        return UNITLESS_PROPS.has(camel) ? String(raw) : formatPx(raw);
      }
      if (camel === 'fontWeight') {
        const w = String(raw).trim().toLowerCase();
        return FONT_WEIGHT_MAP[w] ?? w;
      }
      return String(raw);
    }
  }

  // Inherited properties fall back to the host element
  if (INHERITED_PROPS.has(camel)) {
    return computeSingleProperty(view, camel);
  }

  return INITIAL_VALUES[camel] ?? '';
}

/**
 * Compute live resolved CSS styles for `view` (or its `::before` / `::after` pseudo-element).
 * Matches browser CSSOM `window.getComputedStyle(el, pseudoElt)` semantics.
 */
export function getComputedStyle(
  view: ViewBase | View,
  pseudoElt?: string | null,
): MasonComputedStyle {
  if (!view || typeof view !== 'object') {
    throw new TypeError('getComputedStyle requires a View element');
  }

  const pseudoMatch = pseudoElt ? /^::?(before|after)$/i.exec(pseudoElt.trim()) : null;
  const slot = pseudoMatch ? (pseudoMatch[1]!.toLowerCase() as PseudoElementSlot) : null;

  const getPropertyValue = (property: string): string => {
    flushPendingMasonCssSyncs();
    if (!property || typeof property !== 'string') return '';
    return slot
      ? computePseudoProperty(view, slot, property)
      : computeSingleProperty(view, property);
  };

  const base = { getPropertyValue } as unknown as MasonComputedStyle;

  return new Proxy(base, {
    get(target, prop) {
      if (typeof prop === 'symbol') return (target as any)[prop];
      if (prop === 'getPropertyValue' || prop === 'then' || prop === 'toJSON') {
        return (target as any)[prop];
      }
      return getPropertyValue(prop);
    },
    set() {
      throw new TypeError('MasonComputedStyle is read-only');
    },
  });
}
