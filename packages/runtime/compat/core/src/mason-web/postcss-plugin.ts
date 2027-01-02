/**
 * Zero-dependency PostCSS 8 plugin (`createMasonWebPostcssPlugin`) for Mason Web Compat.
 */

import {
  HORIZONTAL_ALIGN_MAP,
  MASON_WEB_BORDER_WIDTH_SIDE,
  VERTICAL_ALIGN_TO_ALIGN_SELF,
} from './constants.js';
import {
  hasPositiveBorderWidthValue,
  normalizeMasonCssValue,
  type MasonWebCssTransformOptions,
} from './css-transform.js';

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
  postcssPlugin: 'ns-mason-web';
  Declaration(decl: MasonWebPostcssDeclLike): void;
}

interface PostcssPluginCreator {
  (options?: MasonWebPostcssPluginOptions): MasonWebPostcssPlugin;
  postcss?: boolean;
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
    postcssPlugin: 'ns-mason-web',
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

const postcssCreator: PostcssPluginCreator = createMasonWebPostcssPlugin;
postcssCreator.postcss = true;
