/**
 * Browser User-Agent (UA) default styles for Mason v2 semantic HTML elements,
 * ported from `@triniwiz/nativescript-masonkit/ua-styles.ts`.
 *
 * Honors `preflight` (Tailwind-style reset) so apps can opt into zeroed browser
 * default margins/paddings via `MasonView.preflight = true` / `setMasonPreflight(true)`.
 */

import type { ViewBase } from '../view/view-base.js';
import { applyCssPropertyValue } from './css-tree.js';

export type UaStyleDeclarations = Readonly<Record<string, string | number>>;

/** Browser spacing properties that preflight resets to zero. */
const PREFLIGHT_RESET_RE = /^(margin|padding)(-|$)/;

let masonPreflightEnabled = false;

export function getMasonPreflight(): boolean {
  return masonPreflightEnabled;
}

export function setMasonPreflight(enabled: boolean): void {
  masonPreflightEnabled = Boolean(enabled);
}

export function isPreflightReset(property: string): boolean {
  return masonPreflightEnabled && PREFLIGHT_RESET_RE.test(property);
}

/** Browser form-control style helper matching MasonKit's `controlStyle`. */
export function controlStyle(
  block: number,
  inline: number,
  border: string,
  radius: number,
  background: string,
  align?: string,
): Record<string, string | number> {
  const style: Record<string, string | number> = {
    'padding-top': block,
    'padding-right': inline,
    'padding-bottom': block,
    'padding-left': inline,
    border,
    'border-top-left-radius': radius,
    'border-top-right-radius': radius,
    'border-bottom-right-radius': radius,
    'border-bottom-left-radius': radius,
    'background-color': background,
    'font-size': 16,
    'font-weight': 'normal',
    'font-style': 'normal',
  };
  if (align) {
    style['text-align'] = align;
  }
  return style;
}

export const CONTROL_BORDER = '1 solid #767676';
export const BUTTON_STYLE: UaStyleDeclarations = Object.freeze(
  controlStyle(1, 6, CONTROL_BORDER, 4, '#efefef', 'center'),
);

/** Default browser User-Agent styles per HTML tag (in DIPs assuming 16px root). */
export const MASON_UA_TAG_STYLES: Readonly<Record<string, UaStyleDeclarations>> = Object.freeze({
  h1: { 'font-size': 32, 'font-weight': 'bold', 'margin-top': 21, 'margin-bottom': 21 },
  h2: { 'font-size': 24, 'font-weight': 'bold', 'margin-top': 19, 'margin-bottom': 19 },
  h3: { 'font-size': 18.72, 'font-weight': 'bold', 'margin-top': 18, 'margin-bottom': 18 },
  h4: { 'font-size': 16, 'font-weight': 'bold', 'margin-top': 21, 'margin-bottom': 21 },
  h5: { 'font-size': 13.28, 'font-weight': 'bold', 'margin-top': 22, 'margin-bottom': 22 },
  h6: { 'font-size': 10.72, 'font-weight': 'bold', 'margin-top': 24, 'margin-bottom': 24 },
  p: { 'margin-top': 16, 'margin-bottom': 16 },
  blockquote: {
    'margin-top': 16,
    'margin-bottom': 16,
    'margin-left': 40,
    'margin-right': 40,
  },
  pre: {
    'font-family': 'monospace',
    'white-space': 'pre',
    'margin-top': 16,
    'margin-bottom': 16,
  },
  code: { 'font-family': 'monospace' },
  b: { 'font-weight': 'bold' },
  strong: { 'font-weight': 'bold' },
  em: { 'font-style': 'italic' },
  i: { 'font-style': 'italic' },
  a: { color: '#0000ee', 'text-decoration': 'underline', cursor: 'pointer' },
  ul: { 'margin-top': 16, 'margin-bottom': 16, 'padding-left': 40 },
  ol: { 'margin-top': 16, 'margin-bottom': 16, 'padding-left': 40 },
  hr: {
    'margin-top': 8,
    'margin-bottom': 8,
    'border-top-width': 1,
    'border-top-style': 'solid',
    height: 0,
  },
  small: { 'font-size': 12.8 },
  mark: { 'background-color': '#ffff00', color: '#000000' },
  u: { 'text-decoration': 'underline' },
  ins: { 'text-decoration': 'underline' },
  s: { 'text-decoration': 'line-through' },
  del: { 'text-decoration': 'line-through' },
  cite: { 'font-style': 'italic' },
  dfn: { 'font-style': 'italic' },
  var: { 'font-style': 'italic' },
  kbd: { 'font-family': 'monospace', 'font-size': 14.4 },
  samp: { 'font-family': 'monospace' },
  figure: { 'margin-top': 16, 'margin-bottom': 16, 'margin-left': 40, 'margin-right': 40 },
  dl: { 'margin-top': 16, 'margin-bottom': 16 },
  dd: { 'margin-left': 40 },
  th: { 'font-weight': 'bold', 'text-align': 'center', padding: 1 },
  td: { padding: 1 },
  caption: { 'text-align': 'center' },
});

/**
 * Apply User-Agent default CSS declarations at the `css` value source tier so author
 * stylesheets and local overrides always outrank them, while honoring `preflight`.
 */
export function applyUaCss(view: ViewBase, declarations: UaStyleDeclarations): void {
  for (const prop in declarations) {
    if (!Object.prototype.hasOwnProperty.call(declarations, prop)) continue;
    if (isPreflightReset(prop)) continue;
    const raw = declarations[prop];
    if (raw === undefined) continue;
    try {
      applyCssPropertyValue(view, prop, raw, 'css');
    } catch {
      // Ignore unsupported property on minimal views
    }
  }
}
