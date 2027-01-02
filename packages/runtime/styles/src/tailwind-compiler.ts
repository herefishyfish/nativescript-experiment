import {
  parseAngleDegrees,
  parseCssColorToRgba,
  parseDimension,
} from './parsers.js';
import {
  AlignItems,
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

function parseTailwindScale(token: string): { value: number; unit: number } | null {
  if (token === 'auto') return { value: 0, unit: StyleUnit.AUTO };
  if (token === 'full') return { value: 100, unit: StyleUnit.PERCENT };
  if (token === '1/2') return { value: 50, unit: StyleUnit.PERCENT };
  if (token === '1/3') return { value: 33.3333, unit: StyleUnit.PERCENT };
  if (token === '2/3') return { value: 66.6667, unit: StyleUnit.PERCENT };
  if (token === '1/4') return { value: 25, unit: StyleUnit.PERCENT };
  if (token === '3/4') return { value: 75, unit: StyleUnit.PERCENT };
  if (token.startsWith('[') && token.endsWith(']')) {
    return parseDimension(token.slice(1, -1));
  }
  const n = Number(token);
  if (Number.isFinite(n)) {
    // Standard Tailwind 4px spacing scale (1 = 4dp)
    return { value: n * 4, unit: StyleUnit.POINTS };
  }
  return null;
}

function parseTailwindTransformOffset(
  token: string,
): { value: number; unit: number } | null {
  if (token === 'px') return { value: 1, unit: StyleUnit.POINTS };
  return parseTailwindScale(token);
}

function parseTailwindScaleFactor(token: string): number | null {
  if (token.startsWith('[') && token.endsWith(']')) {
    const n = Number(token.slice(1, -1));
    return Number.isFinite(n) ? n : null;
  }
  const pct = Number(token);
  return Number.isFinite(pct) ? pct / 100 : null;
}

const DIM_PREFIXES: ReadonlyArray<readonly [string, number]> = [
  ['min-w-', StyleProp.MIN_WIDTH],
  ['min-h-', StyleProp.MIN_HEIGHT],
  ['max-w-', StyleProp.MAX_WIDTH],
  ['max-h-', StyleProp.MAX_HEIGHT],
  ['w-', StyleProp.WIDTH],
  ['h-', StyleProp.HEIGHT],
  ['gap-x-', StyleProp.COLUMN_GAP],
  ['gap-y-', StyleProp.ROW_GAP],
  ['gap-', StyleProp.GAP],
];

const EDGE_PREFIXES: ReadonlyArray<readonly [string, number, number]> = [
  ['px-', StyleProp.PADDING, EdgeMask.HORIZONTAL],
  ['py-', StyleProp.PADDING, EdgeMask.VERTICAL],
  ['pt-', StyleProp.PADDING, EdgeMask.TOP],
  ['pr-', StyleProp.PADDING, EdgeMask.RIGHT],
  ['pb-', StyleProp.PADDING, EdgeMask.BOTTOM],
  ['pl-', StyleProp.PADDING, EdgeMask.LEFT],
  ['p-', StyleProp.PADDING, EdgeMask.ALL],
  ['mx-', StyleProp.MARGIN, EdgeMask.HORIZONTAL],
  ['my-', StyleProp.MARGIN, EdgeMask.VERTICAL],
  ['mt-', StyleProp.MARGIN, EdgeMask.TOP],
  ['mr-', StyleProp.MARGIN, EdgeMask.RIGHT],
  ['mb-', StyleProp.MARGIN, EdgeMask.BOTTOM],
  ['ml-', StyleProp.MARGIN, EdgeMask.LEFT],
  ['m-', StyleProp.MARGIN, EdgeMask.ALL],
];

/**
 * Build-time Tailwind utility compiler: lowers a space-separated list of
 * Tailwind classes into a single packed numeric `StyleSlab`.
 */
export function compileTailwindClasses(classNames: string): StyleSlab {
  const builder = new SlabBuilder();
  const tokens = classNames.trim().split(/\s+/).filter(Boolean);

  for (const token of tokens) {
    // Display
    if (token === 'flex') {
      builder.pushI32(StyleProp.DISPLAY, DisplayMode.FLEX);
      continue;
    }
    if (token === 'block') {
      builder.pushI32(StyleProp.DISPLAY, DisplayMode.BLOCK);
      continue;
    }
    if (token === 'hidden') {
      builder.pushI32(StyleProp.DISPLAY, DisplayMode.NONE);
      continue;
    }

    // Flex direction & wrap
    if (token === 'flex-row') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      continue;
    }
    if (token === 'flex-col') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      continue;
    }
    if (token === 'flex-row-reverse') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW_REVERSE);
      continue;
    }
    if (token === 'flex-col-reverse') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN_REVERSE);
      continue;
    }
    if (token === 'flex-wrap') {
      builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.WRAP);
      continue;
    }
    if (token === 'flex-nowrap') {
      builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.NO_WRAP);
      continue;
    }
    if (token === 'flex-1') {
      builder.pushF32(StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
      builder.pushF32(StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
      builder.pushF32(StyleProp.FLEX_BASIS, 0, StyleUnit.PERCENT);
      continue;
    }
    if (token === 'grow') {
      builder.pushF32(StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
      continue;
    }
    if (token === 'grow-0') {
      builder.pushF32(StyleProp.FLEX_GROW, 0, StyleUnit.POINTS);
      continue;
    }
    if (token === 'shrink') {
      builder.pushF32(StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
      continue;
    }
    if (token === 'shrink-0') {
      builder.pushF32(StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
      continue;
    }

    // Alignment
    if (token === 'justify-start') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_START);
      continue;
    }
    if (token === 'justify-end') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_END);
      continue;
    }
    if (token === 'justify-center') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.CENTER);
      continue;
    }
    if (token === 'justify-between') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_BETWEEN);
      continue;
    }
    if (token === 'justify-around') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_AROUND);
      continue;
    }
    if (token === 'justify-evenly') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_EVENLY);
      continue;
    }
    if (token === 'items-stretch') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.STRETCH);
      continue;
    }
    if (token === 'items-start') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_START);
      continue;
    }
    if (token === 'items-end') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_END);
      continue;
    }
    if (token === 'items-center') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
      continue;
    }
    if (token === 'items-baseline') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.BASELINE);
      continue;
    }

    // Position
    if (token === 'relative') {
      builder.pushI32(StyleProp.POSITION_TYPE, PositionType.RELATIVE);
      continue;
    }
    if (token === 'absolute') {
      builder.pushI32(StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      continue;
    }

    // Visibility & overflow
    if (token === 'visible') {
      builder.pushHostVisibility(HostVisibility.VISIBLE);
      continue;
    }
    if (token === 'invisible') {
      builder.pushHostVisibility(HostVisibility.HIDDEN);
      continue;
    }
    if (token === 'overflow-hidden' || token === 'overflow-clip') {
      builder.pushHostClip(true);
      continue;
    }
    if (token === 'overflow-visible') {
      builder.pushHostClip(false);
      continue;
    }

    // Width / Height / Min / Max / Gap
    let matchedDim = false;
    for (const [prefix, propId] of DIM_PREFIXES) {
      if (token.startsWith(prefix)) {
        const parsed = parseTailwindScale(token.slice(prefix.length));
        if (parsed) {
          builder.pushF32(propId, parsed.value, parsed.unit);
        }
        matchedDim = true;
        break;
      }
    }
    if (matchedDim) continue;

    // Padding & Margin edges
    let matchedEdge = false;
    for (const [prefix, propId, edgeMask] of EDGE_PREFIXES) {
      if (token.startsWith(prefix)) {
        const parsed = parseTailwindScale(token.slice(prefix.length));
        if (parsed) {
          builder.pushEdgesF32(propId, parsed.value, edgeMask);
        }
        matchedEdge = true;
        break;
      }
    }
    if (matchedEdge) continue;

    // Background color: bg-[#1e293b] or bg-slate-900
    if (token.startsWith('bg-')) {
      const rawColor = token.slice(3);
      const unwrapped =
        rawColor.startsWith('[') && rawColor.endsWith(']')
          ? rawColor.slice(1, -1)
          : rawColor;
      const rgba = parseCssColorToRgba(unwrapped);
      if (rgba !== null) {
        builder.pushHostBgColor(rgba);
      }
      continue;
    }

    // Opacity: opacity-50 -> 0.5
    if (token.startsWith('opacity-')) {
      const pct = Number(token.slice(8));
      if (Number.isFinite(pct)) {
        builder.pushHostOpacity(Math.min(1, Math.max(0, pct / 100)));
      }
      continue;
    }

    // Transform utilities: translate-x-*, translate-y-*, scale-*, rotate-* (and negated forms)
    const isNegative = token.startsWith('-');
    const bare = isNegative ? token.slice(1) : token;
    const sign = isNegative ? -1 : 1;

    if (bare.startsWith('translate-x-')) {
      const parsed = parseTailwindTransformOffset(bare.slice('translate-x-'.length));
      if (parsed) {
        builder.pushHostTransform(TransformProp.TRANSLATE_X, parsed.value * sign, parsed.unit);
      }
      continue;
    }
    if (bare.startsWith('translate-y-')) {
      const parsed = parseTailwindTransformOffset(bare.slice('translate-y-'.length));
      if (parsed) {
        builder.pushHostTransform(TransformProp.TRANSLATE_Y, parsed.value * sign, parsed.unit);
      }
      continue;
    }
    if (bare.startsWith('scale-x-')) {
      const val = parseTailwindScaleFactor(bare.slice('scale-x-'.length));
      if (val !== null) {
        builder.pushHostTransform(TransformProp.SCALE_X, val * sign, 0);
      }
      continue;
    }
    if (bare.startsWith('scale-y-')) {
      const val = parseTailwindScaleFactor(bare.slice('scale-y-'.length));
      if (val !== null) {
        builder.pushHostTransform(TransformProp.SCALE_Y, val * sign, 0);
      }
      continue;
    }
    if (bare.startsWith('scale-')) {
      const val = parseTailwindScaleFactor(bare.slice('scale-'.length));
      if (val !== null) {
        const s = val * sign;
        builder.pushHostTransform(TransformProp.SCALE_X, s, 0);
        builder.pushHostTransform(TransformProp.SCALE_Y, s, 0);
      }
      continue;
    }
    if (bare.startsWith('rotate-')) {
      const rawDeg = bare.slice('rotate-'.length);
      const unwrapped =
        rawDeg.startsWith('[') && rawDeg.endsWith(']')
          ? rawDeg.slice(1, -1)
          : rawDeg;
      const deg = parseAngleDegrees(unwrapped);
      if (deg !== null) {
        builder.pushHostTransform(TransformProp.ROTATE, deg * sign, 0);
      }
      continue;
    }
  }

  return builder.build();
}
