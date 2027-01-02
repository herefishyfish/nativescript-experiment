import { isCssExprValue, readOwnOrStyleProp, readWebProp } from './prop-mappers.js';
import type { CompatViewNode } from './types.js';

const WEB_CSS_PROP_MAP: ReadonlyArray<readonly [string, string, boolean?]> = [
  // Logical & flow props
  ['marginInline', 'margin-inline', true],
  ['marginInlineStart', 'margin-inline-start', true],
  ['marginInlineEnd', 'margin-inline-end', true],
  ['marginBlock', 'margin-block', true],
  ['marginBlockStart', 'margin-block-start', true],
  ['marginBlockEnd', 'margin-block-end', true],
  ['paddingInline', 'padding-inline', true],
  ['paddingInlineStart', 'padding-inline-start', true],
  ['paddingInlineEnd', 'padding-inline-end', true],
  ['paddingBlock', 'padding-block', true],
  ['paddingBlockStart', 'padding-block-start', true],
  ['paddingBlockEnd', 'padding-block-end', true],
  ['inlineSize', 'inline-size', true],
  ['blockSize', 'block-size', true],
  ['minInlineSize', 'min-inline-size', true],
  ['maxInlineSize', 'max-inline-size', true],
  ['minBlockSize', 'min-block-size', true],
  ['maxBlockSize', 'max-block-size', true],
  ['inset', 'inset', true],
  ['insetInline', 'inset-inline', true],
  ['insetInlineStart', 'inset-inline-start', true],
  ['insetInlineEnd', 'inset-inline-end', true],
  ['insetBlock', 'inset-block', true],
  ['insetBlockStart', 'inset-block-start', true],
  ['insetBlockEnd', 'inset-block-end', true],
  ['borderInline', 'border-inline'],
  ['borderInlineStart', 'border-inline-start'],
  ['borderInlineEnd', 'border-inline-end'],
  ['borderBlock', 'border-block'],
  ['borderBlockStart', 'border-block-start'],
  ['borderBlockEnd', 'border-block-end'],
  ['placeItems', 'place-items'],
  ['placeSelf', 'place-self'],
  ['placeContent', 'place-content'],
  ['boxSizing', 'box-sizing'],
  ['overflow', 'overflow'],
  ['overflowX', 'overflow-x'],
  ['overflowY', 'overflow-y'],
  // Visual props
  ['background', 'background'],
  ['backgroundImage', 'background-image'],
  ['backgroundClip', 'background-clip'],
  ['backgroundSize', 'background-size'],
  ['boxShadow', 'box-shadow'],
  ['textShadow', 'text-shadow'],
  ['filter', 'filter'],
  ['backdropFilter', 'backdrop-filter'],
  ['clipPath', 'clip-path'],
  ['transform', 'transform'],
  ['transformOrigin', 'transform-origin'],
  ['border', 'border'],
  ['borderTop', 'border-top'],
  ['borderRight', 'border-right'],
  ['borderBottom', 'border-bottom'],
  ['borderLeft', 'border-left'],
  ['borderStyle', 'border-style'],
  ['borderTopStyle', 'border-top-style'],
  ['borderRightStyle', 'border-right-style'],
  ['borderBottomStyle', 'border-bottom-style'],
  ['borderLeftStyle', 'border-left-style'],
  ['zIndex', 'z-index'],
  // Web typography
  ['lineHeight', 'line-height'],
  ['letterSpacing', 'letter-spacing', true],
  ['wordSpacing', 'word-spacing', true],
  ['textDecoration', 'text-decoration'],
  ['textDecorationLine', 'text-decoration-line'],
  ['textDecorationStyle', 'text-decoration-style'],
  ['textDecorationColor', 'text-decoration-color'],
  ['textDecorationThickness', 'text-decoration-thickness', true],
  ['textTransform', 'text-transform'],
  ['textOverflow', 'text-overflow'],
  ['whiteSpace', 'white-space'],
  ['lineClamp', '-webkit-line-clamp'],
  ['textIndent', 'text-indent', true],
  ['caretColor', 'caret-color'],
  ['fontVariantNumeric', 'font-variant-numeric'],
  // Replaced / interaction / blending
  ['objectFit', 'object-fit'],
  ['objectPosition', 'object-position'],
  ['pointerEvents', 'pointer-events'],
  ['cursor', 'cursor'],
  ['mixBlendMode', 'mix-blend-mode'],
];

const EXPR_DIMS: ReadonlyArray<readonly [keyof CompatViewNode, string]> = [
  ['width', 'width'],
  ['height', 'height'],
  ['minWidth', 'min-width'],
  ['minHeight', 'min-height'],
  ['maxWidth', 'max-width'],
  ['maxHeight', 'max-height'],
];

export function collectWebCssBlock(
  view: CompatViewNode,
  hadCssBlock: boolean,
  symProps?: Map<string, unknown> | null,
): string {
  const parts: string[] = [];

  const dir = readOwnOrStyleProp(view, 'direction', symProps);
  if (typeof dir === 'string' && dir.trim() && (hadCssBlock || dir.trim().toLowerCase() !== 'ltr')) {
    parts.push(`direction: ${dir.trim()}`);
  }
  const wm = readOwnOrStyleProp(view, 'writingMode', symProps);
  if (
    typeof wm === 'string' &&
    wm.trim() &&
    (hadCssBlock || wm.trim().toLowerCase() !== 'horizontal-tb')
  ) {
    parts.push(`writing-mode: ${wm.trim()}`);
  }

  // Forward CSS calc()/clamp()/vw/rem dimension strings into Rust CSS evaluator
  for (const [key, cssName] of EXPR_DIMS) {
    const val = view[key];
    if (isCssExprValue(val)) {
      parts.push(`${cssName}: ${val.trim()}`);
    }
  }

  // Forward CSS multi-corner / elliptical / percent border-radius strings
  const rawBorderRadius = readOwnOrStyleProp(view, 'borderRadius', symProps);
  if (
    typeof rawBorderRadius === 'string' &&
    (/[%/\s]/.test(rawBorderRadius.trim()) || isCssExprValue(rawBorderRadius))
  ) {
    parts.push(`border-radius: ${rawBorderRadius.trim()}`);
  }

  for (const [jsKey, cssName, appendPxIfNumber] of WEB_CSS_PROP_MAP) {
    const val = readOwnOrStyleProp(view, jsKey, symProps);
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) continue;
      if (appendPxIfNumber) {
        parts.push(`${cssName}: ${val}px`);
      } else {
        parts.push(`${cssName}: ${val}`);
      }
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) continue;
      parts.push(`${cssName}: ${trimmed}`);
    }
  }

  // Append explicit cssText LAST so inline CSS declarations always take precedence
  const rawCssText = readWebProp<string>(view, 'cssText');
  if (typeof rawCssText === 'string' && rawCssText.trim()) {
    parts.push(rawCssText.trim().replace(/;+$/, ''));
  }

  return parts.join('; ');
}
