/**
 * NativeScript/Mason CSS value, inline style, and stylesheet normalizers for web browsers.
 */

import {
  BORDER_SHORTHAND_PROPS,
  HORIZONTAL_ALIGN_MAP,
  MASON_WEB_BORDER_WIDTH_SIDE,
  MASON_WEB_LENGTH_PROPERTIES,
  MASON_WEB_UNITLESS_PROPERTIES,
  VERTICAL_ALIGN_TO_ALIGN_SELF,
} from './constants.js';

export interface MasonWebCssTransformOptions {
  /** Convert `visibility: collapse` -> `display: none` (default: `true`). */
  normalizeCollapse?: boolean | undefined;
  /** Convert NativeScript `horizontal-align` / `vertical-align` shims (default: `true`). */
  normalizeAlignment?: boolean | undefined;
  /** Insert implicit `border-*-style: solid` when `border-*-width > 0` (default: `true`). */
  implicitBorderStyle?: boolean | undefined;
}

interface ParsedDeclSegment {
  raw: string;
  prop: string;
  value: string;
  important: boolean;
}

function replaceUnitlessDipTokens(value: string): string {
  // Replace `dip` / `dp` units first, then standalone non-zero unitless numbers outside parens.
  const dipReplaced = value.replace(/(-?(?:\d+\.?\d*|\.\d+))(?:dip|dp)\b/gi, '$1px');
  let out = '';
  let depth = 0;
  let i = 0;
  const len = dipReplaced.length;
  while (i < len) {
    const ch = dipReplaced[i]!;
    if (ch === '(') {
      depth++;
      out += ch;
      i++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      out += ch;
      i++;
      continue;
    }
    if (depth === 0 && (i === 0 || /[\s,]/.test(dipReplaced[i - 1]!))) {
      const m = /^(-?(?:\d+\.?\d*|\.\d+))(?=$|[\s,;!])/.exec(dipReplaced.slice(i));
      if (m) {
        const numText = m[1]!;
        const numVal = Number(numText);
        out += numVal === 0 ? numText : `${numText}px`;
        i += numText.length;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Normalize a single NativeScript/Mason CSS property value for standard browsers:
 * - Converts unitless DIP numbers -> `px` on length properties and `border` shorthands
 * - Normalizes `--fontsize: 14` -> `14px`
 * - Converts `dip`/`dp` suffixes -> `px`
 * - Preserves unitless props (`line-height`, `opacity`, `flex-grow`, `z-index`, etc.)
 * - Preserves `var(...)` / `calc(...)` / `min(...)` / `max(...)` / `clamp(...)`
 */
export function normalizeMasonCssValue(propName: string, rawValue: string): string {
  const prop = String(propName ?? '').trim().toLowerCase();
  const val = String(rawValue ?? '');
  if (!prop || !val) return val;

  if (prop === '--fontsize') {
    const trimmed = val.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return `${trimmed}px`;
    }
    if (/^\d+(?:\.\d+)?(?:dip|dp)$/i.test(trimmed)) {
      return `${trimmed.replace(/(?:dip|dp)$/i, '')}px`;
    }
    return val;
  }

  if (MASON_WEB_UNITLESS_PROPERTIES.has(prop)) {
    return val;
  }

  if (BORDER_SHORTHAND_PROPS.has(prop)) {
    return replaceUnitlessDipTokens(val);
  }

  if (!MASON_WEB_LENGTH_PROPERTIES.has(prop)) {
    return val;
  }

  if (/\b(?:var|calc|min|max|clamp)\s*\(/i.test(val)) {
    return val.replace(/(-?(?:\d+\.?\d*|\.\d+))(?:dip|dp)\b/gi, '$1px');
  }

  return replaceUnitlessDipTokens(val);
}

/** @internal */
export function hasPositiveBorderWidthValue(val: string): boolean {
  if (val.includes('var(')) return true;
  const nums = val.match(/-?(?:\d+\.?\d*|\.\d+)/g);
  if (!nums) return false;
  for (let i = 0; i < nums.length; i++) {
    if (Number.parseFloat(nums[i]!) > 0) return true;
  }
  return false;
}

function splitDeclarationsPreservingComments(blockBody: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  let depth = 0;
  let inComment = false;
  for (let i = 0; i < blockBody.length; i++) {
    const ch = blockBody[i]!;
    const next = blockBody[i + 1];
    if (inComment) {
      cur += ch;
      if (ch === '*' && next === '/') {
        cur += '/';
        i++;
        inComment = false;
      }
      continue;
    }
    if (quote !== null) {
      cur += ch;
      if (ch === '\\' && i + 1 < blockBody.length) {
        cur += blockBody[++i]!;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '*') {
      cur += '/*';
      i++;
      inComment = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ';' && depth === 0) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) {
    out.push(cur);
  }
  return out;
}

function transformDeclarationList(
  body: string,
  options: MasonWebCssTransformOptions = {},
): string {
  const normalizeCollapse = options.normalizeCollapse ?? true;
  const normalizeAlignment = options.normalizeAlignment ?? true;
  const implicitBorderStyle = options.implicitBorderStyle ?? true;

  const segments = splitDeclarationsPreservingComments(body);
  const parsed: ParsedDeclSegment[] = [];
  const presentProps = new Set<string>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    const withoutComments = seg.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const colonIdx = withoutComments.indexOf(':');
    if (colonIdx <= 0) {
      if (seg.trim()) {
        parsed.push({ raw: seg.trim(), prop: '', value: '', important: false });
      }
      continue;
    }
    const prop = withoutComments.slice(0, colonIdx).trim();
    let val = withoutComments.slice(colonIdx + 1).trim();
    const important = /\s*!important\s*$/i.test(val);
    if (important) {
      val = val.replace(/\s*!important\s*$/i, '').trim();
    }
    const lowerProp = prop.toLowerCase();
    presentProps.add(lowerProp);
    parsed.push({ raw: seg, prop, value: val, important });
  }

  const out: string[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const d = parsed[i]!;
    if (!d.prop) {
      out.push(d.raw);
      continue;
    }
    const lowerProp = d.prop.toLowerCase();
    const lowerVal = d.value.trim().toLowerCase();
    const impSuffix = d.important ? ' !important' : '';

    if (normalizeCollapse && lowerProp === 'visibility' && lowerVal === 'collapse') {
      out.push(`display: none${impSuffix}`);
      presentProps.add('display');
      continue;
    }

    if (normalizeAlignment && lowerProp === 'horizontal-align') {
      const mapped = HORIZONTAL_ALIGN_MAP[lowerVal];
      if (mapped) {
        out.push(`justify-self: ${mapped}${impSuffix}`);
        presentProps.add('justify-self');
        continue;
      }
    }

    if (normalizeAlignment && lowerProp === 'vertical-align') {
      const alignSelf = VERTICAL_ALIGN_TO_ALIGN_SELF[lowerVal];
      if (alignSelf) {
        if (lowerVal === 'stretch') {
          out.push(`align-self: stretch${impSuffix}`);
          presentProps.add('align-self');
          continue;
        }
        const cssVerticalAlign = lowerVal === 'center' ? 'middle' : d.value;
        out.push(`${d.prop}: ${cssVerticalAlign}${impSuffix}`);
        if (!presentProps.has('align-self')) {
          out.push(`align-self: ${alignSelf}${impSuffix}`);
          presentProps.add('align-self');
        }
        continue;
      }
    }

    const normalized = normalizeMasonCssValue(d.prop, d.value);
    out.push(`${d.prop}: ${normalized}${impSuffix}`);

    const implicitStyleProp = MASON_WEB_BORDER_WIDTH_SIDE[lowerProp];
    if (
      implicitBorderStyle &&
      implicitStyleProp &&
      !presentProps.has(implicitStyleProp) &&
      !presentProps.has('border-style') &&
      hasPositiveBorderWidthValue(normalized)
    ) {
      out.push(`${implicitStyleProp}: solid`);
      presentProps.add(implicitStyleProp);
    }
  }

  return out.length > 0 ? `${out.join('; ')};` : '';
}

/**
 * Transform an inline `style="..."` declaration string from NativeScript/Mason CSS into
 * browser-valid CSS.
 */
export function transformMasonInlineStyleForWeb(
  styleText: string,
  options?: MasonWebCssTransformOptions,
): string {
  if (!styleText || typeof styleText !== 'string') return styleText;
  return transformDeclarationList(styleText, options);
}

/**
 * Transform a full NativeScript/Mason stylesheet (including nested `@media` / `@supports` /
 * `@layer` / `@keyframes`) into browser-valid CSS:
 * - Converts unitless DIPs -> `px` on length properties and `border` shorthands
 * - Normalizes `--fontsize` DIP values
 * - Adds implicit `border-*-style: solid` when `border-*-width` is positive
 * - Normalizes `visibility: collapse` -> `display: none` and `horizontal-align`/`vertical-align` shims
 * - Preserves unitless properties (`line-height`, `opacity`, `flex-grow`, `z-index`, etc.)
 */
export function transformMasonCssForWeb(
  cssText: string,
  options?: MasonWebCssTransformOptions,
): string {
  if (!cssText || typeof cssText !== 'string') return cssText;

  let out = '';
  let i = 0;
  const len = cssText.length;

  const findMatchingBrace = (startBrace: number): number => {
    let depth = 0;
    let quote: string | null = null;
    for (let j = startBrace; j < len; j++) {
      const ch = cssText[j]!;
      const next = cssText[j + 1];
      if (quote !== null) {
        if (ch === '\\') {
          j++;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '/' && next === '*') {
        const endC = cssText.indexOf('*/', j + 2);
        if (endC === -1) return -1;
        j = endC + 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return j;
      }
    }
    return -1;
  };

  while (i < len) {
    // Preserve comments verbatim
    if (cssText[i] === '/' && cssText[i + 1] === '*') {
      const endC = cssText.indexOf('*/', i + 2);
      if (endC === -1) {
        out += cssText.slice(i);
        break;
      }
      out += cssText.slice(i, endC + 2);
      i = endC + 2;
      continue;
    }

    // Find next `{` or top-level `;` (e.g. `@import ...;`)
    let braceIdx = -1;
    let semiIdx = -1;
    let quote: string | null = null;
    for (let j = i; j < len; j++) {
      const ch = cssText[j]!;
      if (quote !== null) {
        if (ch === '\\') {
          j++;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '/' && cssText[j + 1] === '*') {
        const endC = cssText.indexOf('*/', j + 2);
        if (endC === -1) break;
        j = endC + 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '{') {
        braceIdx = j;
        break;
      }
      if (ch === ';') {
        semiIdx = j;
        break;
      }
    }

    if (semiIdx !== -1 && (braceIdx === -1 || semiIdx < braceIdx)) {
      out += cssText.slice(i, semiIdx + 1);
      i = semiIdx + 1;
      continue;
    }

    if (braceIdx === -1) {
      out += cssText.slice(i);
      break;
    }

    const closeIdx = findMatchingBrace(braceIdx);
    if (closeIdx === -1) {
      out += cssText.slice(i);
      break;
    }

    const prelude = cssText.slice(i, braceIdx);
    const body = cssText.slice(braceIdx + 1, closeIdx);
    const trimmedPrelude = prelude.trim();

    if (/^@(?:media|supports|layer|container|keyframes|-webkit-keyframes|scope)\b/i.test(trimmedPrelude)) {
      out += `${prelude}{${transformMasonCssForWeb(body, options)}}`;
    } else {
      const transformedBody = transformDeclarationList(body, options);
      out += `${prelude}{ ${transformedBody} }`;
    }

    i = closeIdx + 1;
  }

  return out;
}
