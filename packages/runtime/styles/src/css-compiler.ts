import {
  parseAngleDegrees,
  parseCssColorToRgba,
  parseDimension,
} from './parsers.js';
import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  PositionType,
  SlabBuilder,
  StyleProp,
  StyleUnit,
  TransformProp,
  type StyleSlab,
} from './slab.js';

function emitEdgeShorthand(
  builder: SlabBuilder,
  propId: number,
  rawValue: string,
): void {
  const parts = rawValue
    .trim()
    .split(/\s+/)
    .map((p) => parseDimension(p))
    .filter((d): d is { value: number; unit: number } => d !== null);

  if (parts.length === 1) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.ALL);
  } else if (parts.length === 2) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.VERTICAL);
    builder.pushEdgesF32(propId, parts[1]!.value, EdgeMask.HORIZONTAL);
  } else if (parts.length === 3) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.TOP);
    builder.pushEdgesF32(propId, parts[1]!.value, EdgeMask.HORIZONTAL);
    builder.pushEdgesF32(propId, parts[2]!.value, EdgeMask.BOTTOM);
  } else if (parts.length >= 4) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.TOP);
    builder.pushEdgesF32(propId, parts[1]!.value, EdgeMask.RIGHT);
    builder.pushEdgesF32(propId, parts[2]!.value, EdgeMask.BOTTOM);
    builder.pushEdgesF32(propId, parts[3]!.value, EdgeMask.LEFT);
  }
}

function compileCssTransform(builder: SlabBuilder, raw: string): void {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none') {
    builder.pushHostTransform(TransformProp.RESET, 0, 0);
    return;
  }

  const fnRe = /([a-z0-9]+)\(([^()]*)\)/g;
  for (const match of s.matchAll(fnRe)) {
    const name = match[1];
    const argsRaw = match[2] ?? '';
    const args = argsRaw
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    switch (name) {
      case 'translatex': {
        const d = args[0] ? parseDimension(args[0]) : null;
        if (d) builder.pushHostTransform(TransformProp.TRANSLATE_X, d.value, d.unit);
        break;
      }
      case 'translatey': {
        const d = args[0] ? parseDimension(args[0]) : null;
        if (d) builder.pushHostTransform(TransformProp.TRANSLATE_Y, d.value, d.unit);
        break;
      }
      case 'translate': {
        const dx = args[0] ? parseDimension(args[0]) : null;
        if (dx) builder.pushHostTransform(TransformProp.TRANSLATE_X, dx.value, dx.unit);
        if (args[1]) {
          const dy = parseDimension(args[1]);
          if (dy) builder.pushHostTransform(TransformProp.TRANSLATE_Y, dy.value, dy.unit);
        }
        break;
      }
      case 'scale': {
        const sx = args[0] !== undefined ? Number(args[0]) : Number.NaN;
        if (Number.isFinite(sx)) {
          const sy = args[1] !== undefined ? Number(args[1]) : sx;
          builder.pushHostTransform(TransformProp.SCALE_X, sx, 0);
          if (Number.isFinite(sy)) {
            builder.pushHostTransform(TransformProp.SCALE_Y, sy, 0);
          }
        }
        break;
      }
      case 'scalex': {
        const sx = args[0] !== undefined ? Number(args[0]) : Number.NaN;
        if (Number.isFinite(sx)) {
          builder.pushHostTransform(TransformProp.SCALE_X, sx, 0);
        }
        break;
      }
      case 'scaley': {
        const sy = args[0] !== undefined ? Number(args[0]) : Number.NaN;
        if (Number.isFinite(sy)) {
          builder.pushHostTransform(TransformProp.SCALE_Y, sy, 0);
        }
        break;
      }
      case 'rotate':
      case 'rotatez': {
        const deg = args[0] ? parseAngleDegrees(args[0]) : null;
        if (deg !== null) {
          builder.pushHostTransform(TransformProp.ROTATE, deg, 0);
        }
        break;
      }
      case 'rotatex': {
        const deg = args[0] ? parseAngleDegrees(args[0]) : null;
        if (deg !== null) {
          builder.pushHostTransform(TransformProp.ROTATE_X, deg, 0);
        }
        break;
      }
      case 'rotatey': {
        const deg = args[0] ? parseAngleDegrees(args[0]) : null;
        if (deg !== null) {
          builder.pushHostTransform(TransformProp.ROTATE_Y, deg, 0);
        }
        break;
      }
    }
  }
}

const DIMENSION_PROP_MAP: Readonly<Record<string, number>> = {
  width: StyleProp.WIDTH,
  height: StyleProp.HEIGHT,
  'min-width': StyleProp.MIN_WIDTH,
  'min-height': StyleProp.MIN_HEIGHT,
  'max-width': StyleProp.MAX_WIDTH,
  'max-height': StyleProp.MAX_HEIGHT,
  'flex-basis': StyleProp.FLEX_BASIS,
  gap: StyleProp.GAP,
  'row-gap': StyleProp.ROW_GAP,
  'column-gap': StyleProp.COLUMN_GAP,
};

function compileDeclaration(
  builder: SlabBuilder,
  propName: string,
  rawVal: string,
): void {
  const prop = propName.trim().toLowerCase();
  const val = rawVal.trim().toLowerCase();

  switch (prop) {
    case 'display':
      if (val === 'flex') builder.pushI32(StyleProp.DISPLAY, DisplayMode.FLEX);
      else if (val === 'block') builder.pushI32(StyleProp.DISPLAY, DisplayMode.BLOCK);
      else if (val === 'none') builder.pushI32(StyleProp.DISPLAY, DisplayMode.NONE);
      return;
    case 'flex-direction':
      if (val === 'row') builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      else if (val === 'column') builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      else if (val === 'row-reverse')
        builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW_REVERSE);
      else if (val === 'column-reverse')
        builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN_REVERSE);
      return;
    case 'flex-wrap':
      if (val === 'nowrap') builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.NO_WRAP);
      else if (val === 'wrap') builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.WRAP);
      else if (val === 'wrap-reverse')
        builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.WRAP_REVERSE);
      return;
    case 'justify-content':
      if (val === 'flex-start' || val === 'start')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_START);
      else if (val === 'flex-end' || val === 'end')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_END);
      else if (val === 'center')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.CENTER);
      else if (val === 'space-between')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_BETWEEN);
      else if (val === 'space-around')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_AROUND);
      else if (val === 'space-evenly')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_EVENLY);
      return;
    case 'align-items':
      if (val === 'stretch') builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.STRETCH);
      else if (val === 'flex-start' || val === 'start')
        builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_START);
      else if (val === 'flex-end' || val === 'end')
        builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_END);
      else if (val === 'center') builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
      else if (val === 'baseline')
        builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.BASELINE);
      return;
    case 'align-self':
      if (val === 'auto') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.AUTO);
      else if (val === 'stretch') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.STRETCH);
      else if (val === 'flex-start' || val === 'start')
        builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
      else if (val === 'flex-end' || val === 'end')
        builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
      else if (val === 'center') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.CENTER);
      else if (val === 'baseline') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.BASELINE);
      return;
    case 'position':
      if (val === 'relative') builder.pushI32(StyleProp.POSITION_TYPE, PositionType.RELATIVE);
      else if (val === 'absolute')
        builder.pushI32(StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      return;
    case 'width':
    case 'height':
    case 'min-width':
    case 'min-height':
    case 'max-width':
    case 'max-height':
    case 'flex-basis':
    case 'gap':
    case 'row-gap':
    case 'column-gap': {
      const dim = parseDimension(val);
      const propId = DIMENSION_PROP_MAP[prop];
      if (!dim || propId === undefined) return;
      builder.pushF32(propId, dim.value, dim.unit);
      return;
    }
    case 'flex-grow':
    case 'flex-shrink':
    case 'aspect-ratio': {
      const num = Number(val);
      if (!Number.isFinite(num)) return;
      const id =
        prop === 'flex-grow'
          ? StyleProp.FLEX_GROW
          : prop === 'flex-shrink'
            ? StyleProp.FLEX_SHRINK
            : StyleProp.ASPECT_RATIO;
      builder.pushF32(id, num, StyleUnit.POINTS);
      return;
    }
    case 'margin':
      emitEdgeShorthand(builder, StyleProp.MARGIN, val);
      return;
    case 'padding':
      emitEdgeShorthand(builder, StyleProp.PADDING, val);
      return;
    case 'margin-top':
    case 'margin-right':
    case 'margin-bottom':
    case 'margin-left':
    case 'padding-top':
    case 'padding-right':
    case 'padding-bottom':
    case 'padding-left': {
      const dim = parseDimension(val);
      if (!dim) return;
      const isMargin = prop.startsWith('margin');
      const edge = prop.endsWith('top')
        ? EdgeMask.TOP
        : prop.endsWith('right')
          ? EdgeMask.RIGHT
          : prop.endsWith('bottom')
            ? EdgeMask.BOTTOM
            : EdgeMask.LEFT;
      builder.pushEdgesF32(
        isMargin ? StyleProp.MARGIN : StyleProp.PADDING,
        dim.value,
        edge,
      );
      return;
    }
    case 'background-color': {
      const rgba = parseCssColorToRgba(val);
      if (rgba !== null) builder.pushHostBgColor(rgba);
      return;
    }
    case 'opacity': {
      const num = Number(val);
      if (Number.isFinite(num)) builder.pushHostOpacity(num);
      return;
    }
    case 'visibility':
      if (val === 'visible') builder.pushHostVisibility(HostVisibility.VISIBLE);
      else if (val === 'hidden') builder.pushHostVisibility(HostVisibility.HIDDEN);
      else if (val === 'collapse' || val === 'collapsed')
        builder.pushHostVisibility(HostVisibility.COLLAPSED);
      return;
    case 'overflow':
      if (val === 'hidden' || val === 'clip') builder.pushHostClip(true);
      else if (val === 'visible') builder.pushHostClip(false);
      return;
    case 'transform':
      compileCssTransform(builder, val);
      return;
    default:
      return;
  }
}

/** Compiles a semicolon-delimited CSS declaration block into a binary `StyleSlab`. */
export function compileCssDeclarationsToSlab(declarations: string): StyleSlab {
  const builder = new SlabBuilder();
  const clean = declarations.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const decl of clean.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    compileDeclaration(builder, decl.slice(0, colon), decl.slice(colon + 1));
  }
  return builder.build();
}

/**
 * Build-time CSS stylesheet compiler: lowers CSS rules (`selector { ... }`)
 * into a selector-keyed map of packed numeric `StyleSlab`s.
 */
export function compileCssToStyleSlab(css: string): Record<string, StyleSlab> {
  const result: Record<string, StyleSlab> = {};
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of clean.matchAll(ruleRe)) {
    const selectorList = match[1]?.trim();
    const body = match[2] ?? '';
    if (!selectorList) continue;
    const slab = compileCssDeclarationsToSlab(body);
    for (const sel of selectorList.split(',')) {
      const trimmed = sel.trim();
      if (trimmed) {
        result[trimmed] = slab;
      }
    }
  }
  return result;
}
