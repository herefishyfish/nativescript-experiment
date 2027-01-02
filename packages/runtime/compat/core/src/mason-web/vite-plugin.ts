/**
 * Zero-dependency Vite plugin (`masonWebVitePlugin`) for Mason Web Compat.
 */

import {
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
  type MasonWebCssTransformOptions,
} from './css-transform.js';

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
  name: 'ns-mason-web';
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
    name: 'ns-mason-web',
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
