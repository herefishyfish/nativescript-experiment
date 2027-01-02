import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { HmrContext, ModuleNode, Plugin } from 'vite';

export interface NsCssHmrPluginOptions {
  /** Module specifier exporting `replaceTaggedAdditionalCSS` and `removeTaggedAdditionalCSS`. Defaults to `'@nativescript/core'`. */
  readonly coreModule?: string;
  /** Prefix used for deterministic CSS cascade tags. Defaults to `'ns-css:'`. */
  readonly tagPrefix?: string;
}

const NS_CSS_HMR_PARAM = 'ns-css-hmr';
const NODE_MODULES_SEGMENT_RE = /(?:^|\/)node_modules(?:\/|$)/;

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

function stripQuery(id: string): string {
  const idx = id.indexOf('?');
  return idx >= 0 ? id.slice(0, idx) : id;
}

function parseCssRequest(id: string): {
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

function emitCssHmrModule(
  cssText: string,
  cssTag: string,
  coreModule: string,
): string {
  return (
    `import { replaceTaggedAdditionalCSS, removeTaggedAdditionalCSS } from ${JSON.stringify(coreModule)};\n` +
    `export const cssTag = ${JSON.stringify(cssTag)};\n` +
    `const __nsCssText = ${JSON.stringify(cssText)};\n` +
    `export function applyCssUpdate(nextCss = __nsCssText) {\n` +
    `  return replaceTaggedAdditionalCSS(nextCss, cssTag);\n` +
    `}\n` +
    `replaceTaggedAdditionalCSS(__nsCssText, cssTag);\n` +
    `if (import.meta.hot) {\n` +
    `  import.meta.hot.accept((nextMod) => {\n` +
    `    if (nextMod && typeof nextMod.default === 'string') {\n` +
    `      replaceTaggedAdditionalCSS(nextMod.default, cssTag);\n` +
    `    }\n` +
    `  });\n` +
    `  if (typeof import.meta.hot.prune === 'function') {\n` +
    `    import.meta.hot.prune(() => {\n` +
    `      removeTaggedAdditionalCSS(cssTag);\n` +
    `    });\n` +
    `  }\n` +
    `}\n` +
    `export default __nsCssText;\n`
  );
}

/**
 * Vite thin dev mode & CSS HMR plugin for NativeScript 9.2.2+.
 *
 * Compiles standalone `.css` imports into JS modules backed by
 * `replaceTaggedAdditionalCSS(css, tag)` so hot-reloading a stylesheet replaces
 * its rules and `@layer` declarations IN-PLACE at its original cascade position.
 */
export function nsCssHmrPlugin(options: NsCssHmrPluginOptions = {}): Plugin {
  const coreModule = options.coreModule ?? '@nativescript/core';
  const tagPrefix = options.tagPrefix ?? 'ns-css:';

  let projectRoot = resolve(process.cwd());
  let allowedRoots: string[] = [projectRoot];
  const allowedCssIds = new Set<string>();
  const fileToResolvedId = new Map<string, string>();

  function resolveCssFilePath(filePath: string): string {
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

  function registerAllowedCssId(resolvedFile: string, resolvedId: string): string {
    allowedCssIds.add(toAllowlistKey(resolvedId));
    fileToResolvedId.set(toAllowlistKey(resolvedFile), resolvedId);
    return resolvedId;
  }

  return {
    name: '@ns-experiment/vite-plugin:css-hmr',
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
      const { filename: parsedFilename, query } = parseCssRequest(candidate);

      if (NS_CSS_HMR_PARAM in query) {
        if (query[NS_CSS_HMR_PARAM] !== '1') {
          return null;
        }
        const resolvedPath = resolveCssFilePath(parsedFilename);
        const normalizedId = `${resolvedPath}${rawQuerySuffix}`;
        if (
          !allowedCssIds.has(toAllowlistKey(normalizedId)) ||
          extname(resolvedPath).toLowerCase() !== '.css' ||
          !isPathAllowed(resolvedPath)
        ) {
          return null;
        }
        return normalizedId;
      }

      if (isAtId) {
        return null;
      }

      const posixFilename = toPosixPath(parsedFilename);
      const lowerFilename = posixFilename.toLowerCase();
      if (
        !posixFilename ||
        !lowerFilename.endsWith('.css') ||
        lowerFilename.endsWith('.module.css') ||
        NODE_MODULES_SEGMENT_RE.test(posixFilename) ||
        'vue' in query ||
        'raw' in query ||
        'inline' in query ||
        'url' in query ||
        'module' in query
      ) {
        return null;
      }

      const resolvedFile = resolveCssFilePath(
        isAbsolute(parsedFilename) || !importer
          ? parsedFilename
          : resolve(dirname(stripQuery(importer)), parsedFilename),
      );
      const relToRoot = toPosixPath(relative(projectRoot, resolvedFile));
      if (
        NODE_MODULES_SEGMENT_RE.test(relToRoot) ||
        !isPathAllowed(resolvedFile) ||
        !existsSync(resolvedFile)
      ) {
        return null;
      }

      return registerAllowedCssId(
        resolvedFile,
        `${resolvedFile}?${NS_CSS_HMR_PARAM}=1&raw`,
      );
    },

    load(id: string): string | null {
      const cleanId = id.startsWith('/@id/') ? id.slice(5) : id;
      const qIdx = cleanId.indexOf('?');
      const rawQuerySuffix = qIdx >= 0 ? cleanId.slice(qIdx) : '';
      const { filename: rawFilename, query } = parseCssRequest(cleanId);
      if (query[NS_CSS_HMR_PARAM] !== '1') {
        return null;
      }

      const filename = resolveCssFilePath(rawFilename);
      const normalizedId = `${filename}${rawQuerySuffix}`;
      if (
        !allowedCssIds.has(toAllowlistKey(normalizedId)) ||
        extname(filename).toLowerCase() !== '.css' ||
        !isPathAllowed(filename)
      ) {
        return null;
      }

      if (typeof this?.addWatchFile === 'function') {
        this.addWatchFile(filename);
      }

      const rawCss = readFileSync(filename, 'utf8');
      const relTagPath = toPosixPath(relative(projectRoot, filename));
      const cssTag = `${tagPrefix}${relTagPath}`;
      return emitCssHmrModule(rawCss, cssTag, coreModule);
    },

    handleHotUpdate(ctx: HmrContext): ModuleNode[] | void {
      const resolvedFile = toPosixPath(resolve(ctx.file));
      if (!resolvedFile.toLowerCase().endsWith('.css')) {
        return;
      }

      const resolvedId = fileToResolvedId.get(toAllowlistKey(resolvedFile));
      const matched: ModuleNode[] = [];

      if (resolvedId) {
        const mod = ctx.server.moduleGraph.getModuleById(resolvedId);
        if (mod) {
          ctx.server.moduleGraph.invalidateModule(mod);
          matched.push(mod);
        }
      }

      const byFile = ctx.server.moduleGraph.getModulesByFile(resolvedFile);
      if (byFile) {
        for (const mod of byFile) {
          ctx.server.moduleGraph.invalidateModule(mod);
          if (!matched.includes(mod)) {
            matched.push(mod);
          }
        }
      }

      if (matched.length > 0) {
        return matched;
      }
    },
  };
}
