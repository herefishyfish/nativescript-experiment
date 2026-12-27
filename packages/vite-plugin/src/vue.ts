import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  dirname,
  extname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from 'node:path';
import type { Plugin } from 'vite';

/**
 * NativeScript Next intrinsic element tags recognized as custom elements by
 * `@vitejs/plugin-vue`'s template compiler so Vue emits direct custom-renderer
 * element VNodes without `resolveComponent` warnings.
 *
 * Interactive form / virtualized tags (`TextField`, `Slider`, `Switch`,
 * `CollectionView`) are intentionally excluded so they can be used as Vue
 * components with standard SFC `v-model` compilation (`@vue/compiler-dom`).
 */
export const NATIVESCRIPT_VUE_CUSTOM_ELEMENTS: ReadonlySet<string> = new Set([
  'View',
  'view',
  'Text',
  'text',
  'Label',
  'label',
  'Span',
  'span',
  'Image',
  'image',
  'img',
  'Img',
  'Button',
  'button',
  'Scroll',
  'scroll',
  'ScrollView',
  'scroll-view',
  'StackLayout',
  'FlexboxLayout',
  'GridLayout',
  'WrapLayout',
  'DockLayout',
  'AbsoluteLayout',
  'ContentView',
  'Page',
  'ActionBar',
  'Canvas',
  'canvas',
  'List',
  'list',
  'Navigation',
  'navigation',
]);

/**
 * Predicate for `@vitejs/plugin-vue` `template.compilerOptions.isCustomElement`.
 */
export function isNativeScriptVueCustomElement(tag: string): boolean {
  return (
    NATIVESCRIPT_VUE_CUSTOM_ELEMENTS.has(tag) ||
    tag.startsWith('ns-') ||
    tag.startsWith('Ns')
  );
}

export interface NsVueStylePluginOptions {
  /** Module specifier exporting `registerVueStyles(css: string)`. Defaults to `'@ns-experiment/vue'`. */
  runtimeModule?: string;
}

type PluginLoadHook = NonNullable<Plugin['load']>;
type PluginTransformHook = NonNullable<Plugin['transform']>;
type PluginLoadHandler = Extract<PluginLoadHook, (...args: never[]) => unknown>;
type PluginTransformHandler = Extract<
  PluginTransformHook,
  (...args: never[]) => unknown
>;

function wrapLoadHandlerForceClient(
  handler: PluginLoadHandler,
): PluginLoadHandler {
  return function (this, id, options) {
    return handler.call(this, id, { ...options, ssr: false });
  };
}

function wrapTransformHandlerForceClient(
  handler: PluginTransformHandler,
): PluginTransformHandler {
  return function (this, code, id, options) {
    return handler.call(this, code, id, { ...options, ssr: false });
  };
}

/**
 * Wraps `@vitejs/plugin-vue` in place so `load` and `transform` always compile `.vue`
 * SFCs in client VNode mode (`ssr: false`), even under Vitest's `environment: 'node'`
 * where Vite otherwise passes `{ ssr: true }` and emits `ssrRender` + `useSSRContext()`.
 *
 * Preserves the original plugin & hook object references so `@vitejs/plugin-vue`'s
 * `configResolved` mutation of `plugin.transform.filter` remains intact.
 */
export function nsVueClientPlugin(vuePlugin: Plugin): Plugin {
  const loadHook = vuePlugin.load;
  if (typeof loadHook === 'function') {
    vuePlugin.load = wrapLoadHandlerForceClient(loadHook);
  } else if (loadHook && typeof loadHook.handler === 'function') {
    loadHook.handler = wrapLoadHandlerForceClient(loadHook.handler);
  }

  const transformHook = vuePlugin.transform;
  if (typeof transformHook === 'function') {
    vuePlugin.transform = wrapTransformHandlerForceClient(transformHook);
  } else if (transformHook && typeof transformHook.handler === 'function') {
    transformHook.handler = wrapTransformHandlerForceClient(
      transformHook.handler,
    );
  }

  return vuePlugin;
}

interface VueSfcCompilerLike {
  parse(
    source: string,
    options?: { filename?: string },
  ): {
    descriptor: {
      styles: Array<{ content: string; scoped?: boolean }>;
    };
  };
  compileStyle(options: {
    source: string;
    filename: string;
    id: string;
    scoped?: boolean;
  }): {
    code: string;
    errors: Array<Error | string>;
  };
}

const NS_VUE_STYLE_QUERY_PARAM = 'ns-vue-style';
const NODE_MODULES_SEGMENT_RE = /(?:^|\/)node_modules(?:\/|$)/;
const ALLOWED_STYLE_EXTENSIONS = new Set(['.css', '.vue']);

function toPosixPath(p: string): string {
  return p.replace(/\\/g, '/');
}

function toAllowlistKey(id: string): string {
  if (process.platform === 'win32') {
    return id.replace(
      /^([A-Z]):\//,
      (_match, drive: string) => `${drive.toLowerCase()}:/`,
    );
  }
  return id;
}

function isWithinRoot(candidate: string, root: string): boolean {
  const rel = relative(root, candidate);
  if (rel === '') return true;
  if (isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith('../');
}

function hasAllowedStyleExtension(
  filename: string,
  query: Record<string, string>,
): boolean {
  const ext = extname(filename).toLowerCase();
  if (!ALLOWED_STYLE_EXTENSIONS.has(ext)) {
    return false;
  }
  if (!('vue' in query)) {
    return ext === '.css';
  }
  if (!('src' in query)) {
    return ext === '.vue';
  }
  return ext === '.css' || ext === '.vue';
}

function hasUnsupportedStyleLang(query: Record<string, string>): boolean {
  for (const key of Object.keys(query)) {
    if (key.startsWith('lang.') && key !== 'lang.css') {
      return true;
    }
  }
  return false;
}

const sfcCompilerCache = new Map<string, VueSfcCompilerLike>();

function loadVueSfcCompiler(searchFrom: string): VueSfcCompilerLike {
  const resolvedSearchFrom = resolve(searchFrom);
  const cached = sfcCompilerCache.get(resolvedSearchFrom);
  if (cached) return cached;

  const candidates = [
    createRequire(resolve(resolvedSearchFrom, 'package.json')),
    createRequire(import.meta.url),
  ];
  for (const req of candidates) {
    try {
      const compiler = req('@vue/compiler-sfc') as VueSfcCompilerLike;
      sfcCompilerCache.set(resolvedSearchFrom, compiler);
      return compiler;
    } catch {
      // Try next resolution base
    }
  }
  throw new Error(
    '[@ns-experiment/vite-plugin:vue-styles] Could not resolve `@vue/compiler-sfc`. Install `vue` in the workspace.',
  );
}

function stripQuery(id: string): string {
  const idx = id.indexOf('?');
  return idx >= 0 ? id.slice(0, idx) : id;
}

function parseStyleRequest(id: string): {
  filename: string;
  query: Record<string, string>;
} {
  const idx = id.indexOf('?');
  const filename = idx >= 0 ? id.slice(0, idx) : id;
  const rawQuery = idx >= 0 ? id.slice(idx + 1) : '';
  const query = Object.create(null) as Record<string, string>;
  if (rawQuery) {
    for (const [k, v] of new URLSearchParams(rawQuery)) {
      query[k] = v;
    }
  }
  return { filename, query };
}

function emitRegisterModule(css: string, runtimeModule: string): string {
  if (css.trim().length === 0) {
    return 'export default "";\n';
  }
  return (
    `import { registerVueStyles } from ${JSON.stringify(runtimeModule)};\n` +
    `const __nsVueCss = ${JSON.stringify(css)};\n` +
    `registerVueStyles(__nsVueCss);\n` +
    `export default __nsVueCss;\n`
  );
}

/**
 * Vite 8 / Vitest plugin that converts Vue SFC `<style>` / `<style scoped>`
 * blocks and standalone `.css` imports into JS modules invoking
 * `registerVueStyles(css)` from `@ns-experiment/vue`.
 *
 * Works identically in headless Vitest (`environment: 'node'`) and Android V8
 * `vite build` bundles without DOM `<style>` injection or external `.css` files.
 */
export function nsVueStylePlugin(
  options: NsVueStylePluginOptions = {},
): Plugin {
  const runtimeModule = options.runtimeModule ?? '@ns-experiment/vue';
  let projectRoot = resolve(process.cwd());
  let allowedRoots: string[] = [projectRoot];
  const allowedStyleIds = new Set<string>();

  function resolveStyleFilePath(filePath: string): string {
    const posix = toPosixPath(filePath);
    if (posix.startsWith('/') && !existsSync(posix)) {
      const fromRoot = resolve(projectRoot, posix.slice(1));
      if (existsSync(fromRoot)) {
        return toPosixPath(fromRoot);
      }
    }
    return toPosixPath(resolve(projectRoot, filePath));
  }

  function isPathAllowed(filePath: string): boolean {
    if (!filePath || filePath.includes('\0')) {
      return false;
    }
    const resolvedPath = resolve(filePath);
    if (!allowedRoots.some((root) => isWithinRoot(resolvedPath, root))) {
      return false;
    }
    if (existsSync(resolvedPath)) {
      try {
        const realPath = realpathSync(resolvedPath);
        const withinRealRoot = allowedRoots.some((root) => {
          const realRoot = existsSync(root) ? realpathSync(root) : root;
          return isWithinRoot(realPath, realRoot);
        });
        if (!withinRealRoot) {
          return false;
        }
      } catch {
        return false;
      }
    }
    return true;
  }

  function registerAllowedStyleId(resolvedId: string): string {
    allowedStyleIds.add(toAllowlistKey(resolvedId));
    return resolvedId;
  }

  return {
    name: '@ns-experiment/vite-plugin:vue-styles',
    enforce: 'pre',

    configResolved(config): void {
      projectRoot = resolve(config.root);
      const roots = new Set<string>([projectRoot]);
      const fsAllow = config.server?.fs?.allow;
      if (Array.isArray(fsAllow)) {
        for (const entry of fsAllow) {
          if (entry) {
            roots.add(resolve(projectRoot, entry));
          }
        }
      }
      allowedRoots = [...roots];
    },

    resolveId(source: string, importer: string | undefined): string | null {
      if (source.startsWith('\0')) {
        return null;
      }

      const isAtId = source.startsWith('/@id/');
      const candidate = isAtId ? source.slice(5) : source;
      const qIdx = candidate.indexOf('?');
      const rawQuerySuffix = qIdx >= 0 ? candidate.slice(qIdx) : '';
      const { filename: parsedFilename, query } = parseStyleRequest(candidate);

      // 0. Already-rewritten style module IDs (strict param + allowlist + boundary)
      if (NS_VUE_STYLE_QUERY_PARAM in query) {
        if (query[NS_VUE_STYLE_QUERY_PARAM] !== '1') {
          return null;
        }
        const resolvedPath = resolveStyleFilePath(parsedFilename);
        const normalizedId = `${resolvedPath}${rawQuerySuffix}`;
        if (
          !allowedStyleIds.has(toAllowlistKey(normalizedId)) ||
          !hasAllowedStyleExtension(resolvedPath, query) ||
          !isPathAllowed(resolvedPath)
        ) {
          return null;
        }
        return normalizedId;
      }

      if (isAtId) {
        return null;
      }

      // 1. Vue SFC style sub-requests: `Foo.vue?vue&type=style&index=0&scoped=abc123&lang.css`
      if ('vue' in query && query['type'] === 'style') {
        if (
          'raw' in query ||
          'inline' in query ||
          'url' in query ||
          'module' in query ||
          hasUnsupportedStyleLang(query)
        ) {
          return null;
        }
        const resolvedFile = resolveStyleFilePath(
          isAbsolute(parsedFilename) || !importer
            ? parsedFilename
            : resolve(dirname(stripQuery(importer)), parsedFilename),
        );
        if (
          !hasAllowedStyleExtension(resolvedFile, query) ||
          !isPathAllowed(resolvedFile)
        ) {
          return null;
        }
        const params = new URLSearchParams();
        params.set('vue', '');
        params.set('type', 'ns-style');
        if (query['index'] !== undefined) params.set('index', query['index']);
        if (query['scoped'] !== undefined) params.set('scoped', query['scoped']);
        if (query['src'] !== undefined) params.set('src', query['src']);
        params.set(NS_VUE_STYLE_QUERY_PARAM, '1');
        return registerAllowedStyleId(
          `${resolvedFile}?${params.toString()}&raw`,
        );
      }

      // 2. Standalone `.css` imports (e.g. `import './styles/theme.css'`)
      const posixFilename = toPosixPath(parsedFilename);
      if (
        posixFilename &&
        posixFilename.toLowerCase().endsWith('.css') &&
        !posixFilename.toLowerCase().endsWith('.module.css') &&
        !NODE_MODULES_SEGMENT_RE.test(posixFilename) &&
        !('raw' in query) &&
        !('inline' in query) &&
        !('url' in query) &&
        !('module' in query) &&
        importer &&
        !importer.startsWith('\0')
      ) {
        const resolvedFile = resolveStyleFilePath(
          isAbsolute(parsedFilename)
            ? parsedFilename
            : resolve(dirname(stripQuery(importer)), parsedFilename),
        );
        const relToRoot = toPosixPath(relative(projectRoot, resolvedFile));
        if (
          !NODE_MODULES_SEGMENT_RE.test(relToRoot) &&
          isPathAllowed(resolvedFile) &&
          existsSync(resolvedFile)
        ) {
          return registerAllowedStyleId(
            `${resolvedFile}?${NS_VUE_STYLE_QUERY_PARAM}=1&raw`,
          );
        }
      }

      return null;
    },

    load(id: string): string | null {
      const cleanId = id.startsWith('/@id/') ? id.slice(5) : id;
      const qIdx = cleanId.indexOf('?');
      const rawQuerySuffix = qIdx >= 0 ? cleanId.slice(qIdx) : '';
      const { filename: rawFilename, query } = parseStyleRequest(cleanId);
      if (query[NS_VUE_STYLE_QUERY_PARAM] !== '1') {
        return null;
      }

      const filename = resolveStyleFilePath(rawFilename);
      const normalizedId = `${filename}${rawQuerySuffix}`;
      if (
        !allowedStyleIds.has(toAllowlistKey(normalizedId)) ||
        !hasAllowedStyleExtension(filename, query) ||
        !isPathAllowed(filename)
      ) {
        return null;
      }

      this.addWatchFile(filename);

      // Standalone `.css` file
      if (!('vue' in query)) {
        const rawCss = readFileSync(filename, 'utf8');
        return emitRegisterModule(rawCss, runtimeModule);
      }

      // Vue SFC `<style>` block (or `<style src="...">`)
      const sfcCompiler = loadVueSfcCompiler(projectRoot);
      const rawFile = readFileSync(filename, 'utf8');

      let styleSource: string;
      let scoped = Boolean(query['scoped']);
      let scopeHash = query['scoped'] ?? '';

      if ('src' in query) {
        styleSource = rawFile;
        if (!scopeHash && query['src'] && query['src'] !== 'true') {
          scopeHash = query['src'];
          scoped = true;
        }
      } else {
        const parsed = sfcCompiler.parse(rawFile, { filename });
        const index = Number.parseInt(query['index'] ?? '0', 10);
        const block = parsed.descriptor.styles[index];
        if (!block) {
          return 'export default "";\n';
        }
        styleSource = block.content;
        if (block.scoped) {
          scoped = true;
        }
      }

      if (styleSource.trim().length === 0) {
        return 'export default "";\n';
      }

      const compiled = sfcCompiler.compileStyle({
        source: styleSource,
        filename,
        id: scopeHash ? `data-v-${scopeHash}` : '',
        scoped: scoped && Boolean(scopeHash),
      });

      if (compiled.errors.length > 0) {
        const messages = compiled.errors
          .map((e) => (e instanceof Error ? e.message : String(e)))
          .join('\n');
        throw new Error(
          `[@ns-experiment/vite-plugin:vue-styles] Failed to compile SFC style in ${filename}:\n${messages}`,
        );
      }

      return emitRegisterModule(compiled.code, runtimeModule);
    },
  };
}
