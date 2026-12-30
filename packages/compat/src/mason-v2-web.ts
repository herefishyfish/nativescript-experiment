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

scroll, Scroll {
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  overflow-y: auto;
  min-height: 0;
  min-width: 0;
  -webkit-overflow-scrolling: touch;
}

scroll[orientation="horizontal"], Scroll[orientation="horizontal"] {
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

function transformDeclarationList(body: string): string {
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
    const normalized = normalizeMasonCssValue(d.prop, d.value);
    const impSuffix = d.important ? ' !important' : '';
    out.push(`${d.prop}: ${normalized}${impSuffix}`);

    const implicitStyleProp = MASON_WEB_BORDER_WIDTH_SIDE[lowerProp];
    if (
      implicitStyleProp &&
      !presentProps.has(implicitStyleProp) &&
      !presentProps.has('border-style') &&
      (Number.parseFloat(normalized) > 0 || normalized.includes('var('))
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
export function transformMasonInlineStyleForWeb(styleText: string): string {
  if (!styleText || typeof styleText !== 'string') return styleText;
  return transformDeclarationList(styleText);
}

/**
 * Transform a full NativeScript/Mason stylesheet (including nested `@media` / `@supports` /
 * `@layer` / `@keyframes`) into browser-valid CSS:
 * - Converts unitless DIPs -> `px` on length properties and `border` shorthands
 * - Normalizes `--fontsize` DIP values
 * - Adds implicit `border-*-style: solid` when `border-*-width` is positive
 * - Preserves unitless properties (`line-height`, `opacity`, `flex-grow`, `z-index`, etc.)
 */
export function transformMasonCssForWeb(cssText: string): string {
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
      out += `${prelude}{${transformMasonCssForWeb(body)}}`;
    } else {
      const transformedBody = transformDeclarationList(body);
      out += `${prelude}{ ${transformedBody} }`;
    }

    i = closeIdx + 1;
  }

  return out;
}

export interface MasonWebStyleElementLike {
  id: string;
  textContent: string | null;
  remove?: () => void;
}

export interface MasonWebDocumentLike {
  getElementById(id: string): MasonWebStyleElementLike | null;
  createElement(tag: string): MasonWebStyleElementLike;
  head?: { appendChild(node: MasonWebStyleElementLike): unknown } | null;
  documentElement?: { appendChild(node: MasonWebStyleElementLike): unknown } | null;
  addEventListener?: (type: string, listener: (ev: any) => void, capture?: boolean) => void;
  removeEventListener?: (type: string, listener: (ev: any) => void, capture?: boolean) => void;
}

export interface InstallMasonV2WebOptions {
  /** Inject a delegated browser `click` -> `tap` CustomEvent bridge (default: `true`). */
  normalizeTapEvents?: boolean;
  /** Extra CSS appended after `MASON_V2_WEB_BASE_CSS` (normalized via `transformMasonCssForWeb`). */
  extraCss?: string;
}

const installedTapDocs = new WeakSet<object>();

/**
 * Install Mason v2 Web Compat into a browser `Document`:
 * - Injects `MASON_V2_WEB_BASE_CSS` as `<style id="ns-mason-v2-web-base">` once (idempotent)
 * - Optionally bridges browser `click` events to bubbling `tap` CustomEvents for shared templates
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
    mountParent?.appendChild(styleEl);
  } else if (options.extraCss && styleEl.textContent !== fullCss) {
    styleEl.textContent = fullCss;
  }

  const shouldBridgeTap = options.normalizeTapEvents ?? true;
  if (
    shouldBridgeTap &&
    typeof targetDoc.addEventListener === 'function' &&
    !installedTapDocs.has(targetDoc)
  ) {
    installedTapDocs.add(targetDoc);
    targetDoc.addEventListener('click', (ev: any) => {
      const target = ev?.target;
      if (!target || typeof target.dispatchEvent !== 'function') return;
      const CustomEvCtor = (globalThis as unknown as { CustomEvent?: new (type: string, init?: any) => unknown })
        .CustomEvent;
      if (typeof CustomEvCtor === 'function') {
        target.dispatchEvent(
          new CustomEvCtor('tap', {
            bubbles: true,
            cancelable: true,
            detail: { originalEvent: ev, clientX: ev.clientX ?? 0, clientY: ev.clientY ?? 0 },
          }),
        );
      }
    });
  }

  return styleEl;
}
