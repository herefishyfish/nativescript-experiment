/**
 * Pure browser & build-time Mason v2 Web Compat module.
 *
 * Zero Node-only imports (`fs`, `path`, `postcss`, etc.) — safe to bundle directly in
 * Angular/Vite/Webpack browser builds OR invoke in Node build plugins/loaders.
 */

export const MASON_V2_WEB_STYLE_ID = 'ns-mason-v2-web-base' as const;

/**
 * Browser UA stylesheet making NativeScript / Mason v2 custom element tags (`<scroll>`,
 * `<View>`, `<Text>`, `<Img>`, `<Input>`, `<TextArea>`, `<Button>`, `<GridLayout>`,
 * `<StackLayout>`, `<FlexboxLayout>`, `<DockLayout>`, `<AbsoluteLayout>`, `<ContentView>`)
 * behave like real CSS flex/block/scroll containers in web browsers.
 */
export const MASON_V2_WEB_BASE_CSS = `
scroll, Scroll,
view, View,
text, Text,
img, Img,
input, Input,
textarea, TextArea,
button, Button,
details, summary,
table, thead, tbody, tfoot, tr, th, td,
select, option,
list, List,
listview, ListView,
collectionview, CollectionView,
nscollectionview, NsCollectionView,
gridlayout, GridLayout,
stacklayout, StackLayout,
flexboxlayout, FlexboxLayout,
docklayout, DockLayout,
absolutelayout, AbsoluteLayout,
contentview, ContentView,
page, Page,
frame, Frame {
  box-sizing: border-box;
}

view, View,
contentview, ContentView,
page, Page,
frame, Frame {
  display: block;
}

text, Text {
  display: inline;
}

img, Img {
  display: inline-block;
  object-fit: contain;
}

details {
  display: block;
}

summary {
  display: list-item;
  cursor: pointer;
}

table {
  display: table;
  border-collapse: collapse;
}

thead {
  display: table-header-group;
}

tbody {
  display: table-row-group;
}

tfoot {
  display: table-footer-group;
}

tr {
  display: table-row;
}

th, td {
  display: table-cell;
  vertical-align: inherit;
}

th {
  font-weight: bold;
  text-align: start;
}

select {
  display: inline-block;
}

option {
  display: block;
}

scroll, Scroll,
list, List,
listview, ListView,
collectionview, CollectionView,
nscollectionview, NsCollectionView {
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  overflow-y: auto;
  min-height: 0;
  min-width: 0;
  -webkit-overflow-scrolling: touch;
}

scroll[orientation="horizontal"], Scroll[orientation="horizontal"],
list[orientation="horizontal"], List[orientation="horizontal"],
listview[orientation="horizontal"], ListView[orientation="horizontal"],
collectionview[orientation="horizontal"], CollectionView[orientation="horizontal"],
nscollectionview[orientation="horizontal"], NsCollectionView[orientation="horizontal"] {
  flex-direction: row;
  overflow-x: auto;
  overflow-y: hidden;
}

scroll[orientation="both"], Scroll[orientation="both"] {
  overflow: auto;
}

gridlayout, GridLayout {
  display: grid;
}

stacklayout, StackLayout {
  display: flex;
  flex-direction: column;
}

stacklayout[orientation="horizontal"], StackLayout[orientation="horizontal"] {
  flex-direction: row;
}

flexboxlayout, FlexboxLayout {
  display: flex;
  flex-direction: row;
}

absolutelayout, AbsoluteLayout {
  display: block;
  position: relative;
}

docklayout, DockLayout {
  display: flex;
}

[hidden] {
  display: none !important;
}
`.trim();

/** CSS properties whose unitless numbers represent DIPs (`px`) in NativeScript/Mason. */
export const MASON_WEB_LENGTH_PROPERTIES: ReadonlySet<string> = new Set([
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'padding-inline',
  'padding-inline-start',
  'padding-inline-end',
  'padding-block',
  'padding-block-start',
  'padding-block-end',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'margin-inline',
  'margin-inline-start',
  'margin-inline-end',
  'margin-block',
  'margin-block-start',
  'margin-block-end',
  'gap',
  'row-gap',
  'column-gap',
  'font-size',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'inset-inline',
  'inset-inline-start',
  'inset-inline-end',
  'inset-block',
  'inset-block-start',
  'inset-block-end',
  'letter-spacing',
  'flex-basis',
  'outline-offset',
  'outline-width',
]);

/** CSS properties whose unitless numeric values MUST remain unitless in browsers. */
export const MASON_WEB_UNITLESS_PROPERTIES: ReadonlySet<string> = new Set([
  'line-height',
  'opacity',
  'z-index',
  'flex-grow',
  'flex-shrink',
  'font-weight',
  'order',
  'aspect-ratio',
  'grid-column',
  'grid-row',
  'line-clamp',
  '-webkit-line-clamp',
  'zoom',
]);

export const MASON_WEB_BORDER_WIDTH_SIDE: Readonly<Record<string, string>> = Object.freeze({
  'border-width': 'border-style',
  'border-top-width': 'border-top-style',
  'border-right-width': 'border-right-style',
  'border-bottom-width': 'border-bottom-style',
  'border-left-width': 'border-left-style',
});

const BORDER_SHORTHAND_PROPS = new Set([
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'outline',
]);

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

interface ParsedDeclSegment {
  raw: string;
  prop: string;
  value: string;
  important: boolean;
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

export interface MasonWebCssTransformOptions {
  /** Convert `visibility: collapse` -> `display: none` (default: `true`). */
  normalizeCollapse?: boolean | undefined;
  /** Convert NativeScript `horizontal-align` / `vertical-align` shims (default: `true`). */
  normalizeAlignment?: boolean | undefined;
  /** Insert implicit `border-*-style: solid` when `border-*-width > 0` (default: `true`). */
  implicitBorderStyle?: boolean | undefined;
}

const HORIZONTAL_ALIGN_MAP: Readonly<Record<string, string>> = Object.freeze({
  left: 'start',
  start: 'start',
  center: 'center',
  right: 'end',
  end: 'end',
  stretch: 'stretch',
});

const VERTICAL_ALIGN_TO_ALIGN_SELF: Readonly<Record<string, string>> = Object.freeze({
  top: 'flex-start',
  middle: 'center',
  center: 'center',
  bottom: 'flex-end',
  stretch: 'stretch',
});

function hasPositiveBorderWidthValue(val: string): boolean {
  if (val.includes('var(')) return true;
  const nums = val.match(/-?(?:\d+\.?\d*|\.\d+)/g);
  if (!nums) return false;
  for (let i = 0; i < nums.length; i++) {
    if (Number.parseFloat(nums[i]!) > 0) return true;
  }
  return false;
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

/* ============================================================================
 * Zero-Dependency PostCSS 8 Plugin (`createMasonWebPostcssPlugin`)
 * ============================================================================ */

export interface MasonWebPostcssNodeLike {
  type?: string | undefined;
  prop?: string | undefined;
  value?: string | undefined;
  important?: boolean | undefined;
}

export interface MasonWebPostcssParentLike {
  some?: ((cb: (node: MasonWebPostcssNodeLike) => boolean) => boolean) | undefined;
  nodes?: readonly MasonWebPostcssNodeLike[] | undefined;
}

export interface MasonWebPostcssDeclLike {
  type?: string | undefined;
  prop: string;
  value: string;
  important?: boolean | undefined;
  parent?: MasonWebPostcssParentLike | null | undefined;
  cloneAfter?: (overrides: { prop: string; value: string; important?: boolean }) => unknown;
  remove?: () => unknown;
}

export type MasonWebPostcssPluginOptions = MasonWebCssTransformOptions;

export interface MasonWebPostcssPlugin {
  postcssPlugin: 'ns-mason-v2-web';
  Declaration(decl: MasonWebPostcssDeclLike): void;
}

function postcssParentHasDecl(
  parent: MasonWebPostcssParentLike | null | undefined,
  propNames: readonly string[],
): boolean {
  if (!parent) return false;
  const targets = new Set(propNames.map((p) => p.toLowerCase()));
  const matches = (node: MasonWebPostcssNodeLike): boolean =>
    (node.type === undefined || node.type === 'decl') &&
    typeof node.prop === 'string' &&
    targets.has(node.prop.toLowerCase());

  if (typeof parent.some === 'function') {
    return parent.some(matches);
  }
  if (Array.isArray(parent.nodes)) {
    return parent.nodes.some(matches);
  }
  return false;
}

/**
 * Create a zero-dependency PostCSS 8 plugin object compatible with Vite (`css.postcss.plugins`),
 * Webpack (`postcss-loader`), Next.js, and Angular CSS pipelines:
 * - Converts unitless DIP numbers -> `px` on all `MASON_WEB_LENGTH_PROPERTIES` & border shorthands
 *   (preserving `MASON_WEB_UNITLESS_PROPERTIES`, `var()`, `calc()`, `min()`, `max()`, `clamp()`, `0`)
 * - Normalizes `--fontsize` DIP values
 * - Inserts implicit `border-*-style: solid` when `border-*-width > 0`
 * - Normalizes NativeScript `horizontal-align` / `vertical-align` shims
 * - Converts `visibility: collapse` -> `display: none` when `normalizeCollapse` is true (default)
 */
export function createMasonWebPostcssPlugin(
  options: MasonWebPostcssPluginOptions = {},
): MasonWebPostcssPlugin {
  const normalizeCollapse = options.normalizeCollapse ?? true;
  const normalizeAlignment = options.normalizeAlignment ?? true;
  const implicitBorderStyle = options.implicitBorderStyle ?? true;

  return {
    postcssPlugin: 'ns-mason-v2-web',
    Declaration(decl: MasonWebPostcssDeclLike): void {
      if (!decl || typeof decl.prop !== 'string' || typeof decl.value !== 'string') {
        return;
      }
      const prop = decl.prop.trim().toLowerCase();
      const trimmedVal = decl.value.trim();
      const lowerVal = trimmedVal.toLowerCase();

      if (normalizeCollapse && prop === 'visibility' && lowerVal === 'collapse') {
        decl.prop = 'display';
        decl.value = 'none';
        return;
      }

      if (normalizeAlignment && prop === 'horizontal-align') {
        const mapped = HORIZONTAL_ALIGN_MAP[lowerVal];
        if (mapped) {
          decl.prop = 'justify-self';
          decl.value = mapped;
        }
        return;
      }

      if (normalizeAlignment && prop === 'vertical-align') {
        const alignSelf = VERTICAL_ALIGN_TO_ALIGN_SELF[lowerVal];
        if (alignSelf) {
          if (lowerVal === 'stretch') {
            decl.prop = 'align-self';
            decl.value = 'stretch';
            return;
          }
          if (lowerVal === 'center') {
            decl.value = 'middle';
          }
          if (
            typeof decl.cloneAfter === 'function' &&
            !postcssParentHasDecl(decl.parent, ['align-self'])
          ) {
            decl.cloneAfter({
              prop: 'align-self',
              value: alignSelf,
              ...(decl.important ? { important: true } : {}),
            });
          }
          return;
        }
      }

      const nextValue = normalizeMasonCssValue(prop, decl.value);
      if (nextValue !== decl.value) {
        decl.value = nextValue;
      }

      const styleProp = MASON_WEB_BORDER_WIDTH_SIDE[prop];
      if (
        implicitBorderStyle &&
        styleProp &&
        typeof decl.cloneAfter === 'function' &&
        hasPositiveBorderWidthValue(decl.value) &&
        !postcssParentHasDecl(decl.parent, [styleProp, 'border-style'])
      ) {
        decl.cloneAfter({ prop: styleProp, value: 'solid' });
      }
    },
  };
}

(createMasonWebPostcssPlugin as { postcss?: boolean }).postcss = true;

/* ============================================================================
 * Zero-Dependency Vite Plugin (`masonWebVitePlugin`)
 * ============================================================================ */

const DEFAULT_VITE_TEMPLATE_EXTENSIONS: readonly string[] = Object.freeze([
  '.tsx',
  '.jsx',
  '.vue',
  '.html',
]);

const DEFAULT_VITE_EXCLUDE = /[/\\]node_modules[/\\]/;

export interface MasonWebVitePluginOptions extends MasonWebCssTransformOptions {
  /** Transform `.css` files and `<style>` blocks in `.vue`/`.html` templates (default: `true`). */
  transformCss?: boolean | undefined;
  /** Transform inline `style="..."` / `style='...'` attributes in template files (default: `true`). */
  transformInlineStyles?: boolean | undefined;
  /** File extensions scanned for inline `style="..."` templates (default: `['.tsx', '.jsx', '.vue', '.html']`). */
  templateExtensions?: readonly string[] | undefined;
  /** Optional exclude matcher (defaults to skipping `node_modules`). */
  exclude?: RegExp | ((id: string) => boolean) | undefined;
  /** Vite plugin enforce phase (default: `'pre'`). */
  enforce?: 'pre' | 'post' | undefined;
}

export interface MasonWebViteTransformResult {
  code: string;
  map: null;
}

export interface MasonWebVitePlugin {
  name: 'ns-mason-v2-web';
  enforce?: 'pre' | 'post' | undefined;
  transform(code: string, id: string): MasonWebViteTransformResult | null;
}

const INLINE_STYLE_ATTR_RE = /(^|[\s<])(style\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;
const HTML_STYLE_BLOCK_RE = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi;

function isViteIdExcluded(
  id: string,
  exclude: RegExp | ((id: string) => boolean) | undefined,
): boolean {
  const rule = exclude ?? DEFAULT_VITE_EXCLUDE;
  if (typeof rule === 'function') {
    return rule(id);
  }
  return rule.test(id);
}

/**
 * Zero-dependency Vite plugin that transforms `.css` files AND inline `style="..."` templates
 * in `.tsx` / `.jsx` / `.vue` / `.html` files so Solid/React/Vue/Angular NativeScript apps
 * can target standard web browsers with one line in `vite.config.ts`.
 */
export function masonWebVitePlugin(
  options: MasonWebVitePluginOptions = {},
): MasonWebVitePlugin {
  const transformCss = options.transformCss ?? true;
  const transformInlineStyles = options.transformInlineStyles ?? true;
  const templateExtensions = (options.templateExtensions ?? DEFAULT_VITE_TEMPLATE_EXTENSIONS).map(
    (ext) => (ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`),
  );
  const cssOptions: MasonWebCssTransformOptions = {
    normalizeCollapse: options.normalizeCollapse,
    normalizeAlignment: options.normalizeAlignment,
    implicitBorderStyle: options.implicitBorderStyle,
  };

  return {
    name: 'ns-mason-v2-web',
    enforce: options.enforce ?? 'pre',
    transform(code: string, id: string): MasonWebViteTransformResult | null {
      if (!code || typeof code !== 'string' || !id || typeof id !== 'string') {
        return null;
      }
      if (isViteIdExcluded(id, options.exclude)) {
        return null;
      }

      const queryIdx = id.indexOf('?');
      const cleanId = (queryIdx === -1 ? id : id.slice(0, queryIdx)).toLowerCase();
      const query = queryIdx === -1 ? '' : id.slice(queryIdx + 1).toLowerCase();

      const isCssFile =
        cleanId.endsWith('.css') ||
        (/(?:^|&)type=style(?:&|$)/.test(query) && /(?:^|[&.])css(?:&|$)/.test(query));

      if (isCssFile) {
        if (!transformCss) return null;
        const transformed = transformMasonCssForWeb(code, cssOptions);
        return transformed !== code ? { code: transformed, map: null } : null;
      }

      const isTemplateFile = templateExtensions.some((ext) => cleanId.endsWith(ext));
      if (!isTemplateFile) {
        return null;
      }

      let next = code;

      if (transformCss && (cleanId.endsWith('.vue') || cleanId.endsWith('.html'))) {
        next = next.replace(
          HTML_STYLE_BLOCK_RE,
          (_full, openTag: string, cssBody: string, closeTag: string) =>
            `${openTag}${transformMasonCssForWeb(cssBody, cssOptions)}${closeTag}`,
        );
      }

      if (transformInlineStyles) {
        next = next.replace(
          INLINE_STYLE_ATTR_RE,
          (
            full: string,
            prefix: string,
            attrEq: string,
            doubleQuoted: string | undefined,
            singleQuoted: string | undefined,
          ) => {
            const isDouble = doubleQuoted !== undefined;
            const rawStyle = isDouble ? doubleQuoted : (singleQuoted ?? '');
            if (!rawStyle.trim()) return full;
            const transformed = transformMasonInlineStyleForWeb(rawStyle, cssOptions);
            if (transformed === rawStyle) return full;
            const quote = isDouble ? '"' : "'";
            return `${prefix}${attrEq}${quote}${transformed}${quote}`;
          },
        );
      }

      return next !== code ? { code: next, map: null } : null;
    },
  };
}

/* ============================================================================
 * Browser Runtime Install & Safe DOM Passthrough Helpers
 * ============================================================================ */

export type WebSystemAppearance = 'light' | 'dark';

export interface MasonWebMediaQueryListLike {
  readonly matches: boolean;
  addEventListener?: ((type: string, listener: (ev: { matches: boolean }) => void) => void) | undefined;
  removeEventListener?: ((type: string, listener: (ev: { matches: boolean }) => void) => void) | undefined;
  addListener?: ((listener: (ev: { matches: boolean }) => void) => void) | undefined;
  removeListener?: ((listener: (ev: { matches: boolean }) => void) => void) | undefined;
}

export interface MasonWebComputedStyleLike {
  getPropertyValue(property: string): string;
  readonly [key: string]: unknown;
}

export interface MasonWebResizeObserverEntryLike {
  readonly target: unknown;
  readonly contentRect?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  } | undefined;
}

export interface MasonWebResizeObserverLike {
  observe(target: unknown, options?: unknown): void;
  unobserve(target: unknown): void;
  disconnect(): void;
}

export interface MasonWebWindowLike {
  matchMedia?: ((query: string) => MasonWebMediaQueryListLike) | undefined;
  getComputedStyle?: ((element: unknown, pseudoElt?: string | null) => MasonWebComputedStyleLike) | undefined;
  ResizeObserver?: (new (
    callback: (entries: readonly MasonWebResizeObserverEntryLike[], observer: MasonWebResizeObserverLike) => void,
  ) => MasonWebResizeObserverLike) | undefined;
}

/**
 * Detect the browser's active system color scheme via `matchMedia('(prefers-color-scheme: dark)')`.
 * Safe in SSR / headless environments (defaults to `'light'`).
 */
export function getWebSystemAppearance(
  win?: MasonWebWindowLike | null,
): WebSystemAppearance {
  const targetWin = win ?? (globalThis as unknown as MasonWebWindowLike);
  if (typeof targetWin?.matchMedia !== 'function') {
    return 'light';
  }
  try {
    return targetWin.matchMedia('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/**
 * Subscribe to browser `prefers-color-scheme: dark` changes.
 * Returns a safe unsubscribe callback (no-op in SSR/headless environments).
 */
export function onWebSystemAppearanceChange(
  listener: (appearance: WebSystemAppearance) => void,
  win?: MasonWebWindowLike | null,
): () => void {
  const targetWin = win ?? (globalThis as unknown as MasonWebWindowLike);
  if (typeof targetWin?.matchMedia !== 'function') {
    return () => {};
  }
  const mql = targetWin.matchMedia('(prefers-color-scheme: dark)');
  if (!mql) {
    return () => {};
  }
  const handler = (ev: { matches: boolean }): void => {
    listener(ev.matches ? 'dark' : 'light');
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', handler);
    return () => {
      mql.removeEventListener?.('change', handler);
    };
  }
  if (typeof mql.addListener === 'function') {
    mql.addListener(handler);
    return () => {
      mql.removeListener?.(handler);
    };
  }
  return () => {};
}

/**
 * Safe passthrough for `window.getComputedStyle(element, pseudoElt)`.
 * Returns `null` when running outside a browser or when `element` is nullish.
 */
export function getWebComputedStyle(
  element: unknown,
  pseudoElt?: string | null,
  win?: MasonWebWindowLike | null,
): MasonWebComputedStyleLike | null {
  if (!element) return null;
  const targetWin = win ?? (globalThis as unknown as MasonWebWindowLike);
  if (typeof targetWin?.getComputedStyle !== 'function') {
    return null;
  }
  try {
    return targetWin.getComputedStyle(element, pseudoElt ?? null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Safe passthrough for `new ResizeObserver(callback)`.
 * Returns a no-op observer when `ResizeObserver` is unavailable (e.g. SSR/Node).
 */
export function createWebResizeObserver(
  callback: (entries: readonly MasonWebResizeObserverEntryLike[], observer: MasonWebResizeObserverLike) => void,
  win?: MasonWebWindowLike | null,
): MasonWebResizeObserverLike {
  const targetWin = win ?? (globalThis as unknown as MasonWebWindowLike);
  const Ctor = targetWin?.ResizeObserver;
  if (typeof Ctor === 'function') {
    return new Ctor(callback);
  }
  return {
    observe() {},
    unobserve() {},
    disconnect() {},
  };
}

export interface MasonWebStyleElementLike {
  id: string;
  textContent: string | null;
  remove?: () => void;
}

export interface MasonWebDocumentLike {
  getElementById(id: string): MasonWebStyleElementLike | null;
  createElement(tag: string): MasonWebStyleElementLike;
  head?: {
    firstChild?: unknown;
    insertBefore?(node: any, ref: any): unknown;
    appendChild(node: any): unknown;
  } | null;
  documentElement?: {
    firstChild?: unknown;
    insertBefore?(node: any, ref: any): unknown;
    appendChild(node: any): unknown;
  } | null;
  addEventListener?: (type: string, listener: (ev: any) => void, capture?: boolean) => void;
  removeEventListener?: (type: string, listener: (ev: any) => void, capture?: boolean) => void;
}

export interface InstallMasonV2WebOptions {
  /** Inject a delegated browser `click` -> `tap` CustomEvent bridge (default: `true`). */
  normalizeTapEvents?: boolean | undefined;
  /** Also bridge keyboard `Enter`/`Space` activations on non-native interactive elements to `tap` (default: same as `normalizeTapEvents`, `true`). */
  normalizeKeyboardTap?: boolean | undefined;
  /** Extra CSS appended after `MASON_V2_WEB_BASE_CSS` (normalized via `transformMasonCssForWeb`). */
  extraCss?: string | undefined;
}

const installedTapDocs = new WeakSet<object>();
const NATIVE_KEY_ACTIVATION_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'BUTTON',
  'A',
  'SUMMARY',
]);

function dispatchWebTapCustomEvent(target: any, detail: Record<string, unknown>): void {
  if (!target || typeof target.dispatchEvent !== 'function') return;
  const CustomEvCtor = (
    globalThis as unknown as { CustomEvent?: new (type: string, init?: any) => unknown }
  ).CustomEvent;
  if (typeof CustomEvCtor === 'function') {
    target.dispatchEvent(
      new CustomEvCtor('tap', {
        bubbles: true,
        cancelable: true,
        detail,
      }),
    );
  }
}

/**
 * Install Mason v2 Web Compat into a browser `Document`:
 * - Injects `MASON_V2_WEB_BASE_CSS` as `<style id="ns-mason-v2-web-base">` once (idempotent)
 * - Optionally bridges browser `click` events AND keyboard `Enter`/`Space` accessibility
 *   activations to bubbling `tap` CustomEvents for shared templates
 */
export function installMasonV2Web(
  doc?: MasonWebDocumentLike | null,
  options: InstallMasonV2WebOptions = {},
): MasonWebStyleElementLike | null {
  const targetDoc =
    doc ??
    ((globalThis as unknown as { document?: MasonWebDocumentLike }).document ?? null);
  if (!targetDoc) {
    return null;
  }

  let styleEl = targetDoc.getElementById(MASON_V2_WEB_STYLE_ID);
  const fullCss = options.extraCss
    ? `${MASON_V2_WEB_BASE_CSS}\n${transformMasonCssForWeb(options.extraCss)}`
    : MASON_V2_WEB_BASE_CSS;

  if (!styleEl) {
    styleEl = targetDoc.createElement('style');
    styleEl.id = MASON_V2_WEB_STYLE_ID;
    styleEl.textContent = fullCss;
    const mountParent = targetDoc.head ?? targetDoc.documentElement;
    if (mountParent) {
      if (typeof mountParent.insertBefore === 'function') {
        mountParent.insertBefore(styleEl, mountParent.firstChild ?? null);
      } else {
        mountParent.appendChild(styleEl);
      }
    }
  } else if (options.extraCss && styleEl.textContent !== fullCss) {
    styleEl.textContent = fullCss;
  }

  const shouldBridgeTap = options.normalizeTapEvents ?? true;
  const shouldBridgeKeyboard = options.normalizeKeyboardTap ?? shouldBridgeTap;
  if (
    (shouldBridgeTap || shouldBridgeKeyboard) &&
    typeof targetDoc.addEventListener === 'function' &&
    !installedTapDocs.has(targetDoc)
  ) {
    installedTapDocs.add(targetDoc);
    if (shouldBridgeTap) {
      targetDoc.addEventListener('click', (ev: any) => {
        dispatchWebTapCustomEvent(ev?.target, {
          originalEvent: ev,
          clientX: ev?.clientX ?? 0,
          clientY: ev?.clientY ?? 0,
        });
      });
    }
    if (shouldBridgeKeyboard) {
      targetDoc.addEventListener('keydown', (ev: any) => {
        if (!ev || ev.defaultPrevented || ev.repeat) return;
        const key = ev.key;
        if (key !== 'Enter' && key !== ' ' && key !== 'Spacebar') return;
        const target = ev.target;
        if (!target || typeof target.dispatchEvent !== 'function') return;
        const tagName = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
        if (NATIVE_KEY_ACTIVATION_TAGS.has(tagName) || target.isContentEditable) return;
        if ((key === ' ' || key === 'Spacebar') && typeof ev.preventDefault === 'function') {
          ev.preventDefault();
        }
        dispatchWebTapCustomEvent(target, {
          originalEvent: ev,
          keyboard: true,
          key,
          clientX: 0,
          clientY: 0,
        });
      });
    }
  }

  return styleEl;
}
