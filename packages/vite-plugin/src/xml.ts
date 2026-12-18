import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { HmrContext, Plugin, ResolvedConfig } from 'vite';
import { TARGET_PLATFORMS, type TargetPlatform } from './types.js';

export const VIRTUAL_XML_MODULES_ID = 'virtual:ns-experiment/xml-modules';
export const RESOLVED_VIRTUAL_XML_MODULES_ID = '\0' + VIRTUAL_XML_MODULES_ID;

const SKIP_DIRS = new Set(['node_modules', 'dist']);
const CODE_BEHIND_EXTENSIONS = ['.ts', '.mts', '.js'] as const;
const IGNORED_CODE_BEHIND_SUFFIXES = ['.d.ts', '.spec.ts', '.test.ts'] as const;

export interface NsXmlPluginOptions {
  /** Directory containing `.xml` / `.css` / code-behind files, relative to Vite root. Defaults to `'src/app'` if present, else `'src'`. */
  readonly appDir?: string | undefined;
  /** Optional target platform for platform-suffixed files (`*.android.xml`, `*.ios.css`, `*.android.ts`). */
  readonly platform?: TargetPlatform | undefined;
  /** Global CSS file(s) relative to Vite root or appDir. Defaults to auto-detecting `<appDir>/app.css` and `src/app.css`. */
  readonly globalCss?: string | readonly string[] | undefined;
  /** Package specifier providing `registerXmlModules` and `registerGlobalStyles`. Defaults to `'@ns-experiment/xml'`. */
  readonly xmlPackage?: string | undefined;
}

export interface DiscoveredXmlModule {
  readonly moduleName: string;
  readonly xmlPath: string;
  readonly cssPath: string | null;
  readonly codeBehindPath: string | null;
}

interface XmlCandidateGroup {
  generic?: string;
  readonly byPlatform: Map<TargetPlatform, string>;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

function normalizePathKey(filePath: string): string {
  const resolved = resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isExistingFile(filePath: string): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isExistingDirectory(dirPath: string): boolean {
  try {
    return existsSync(dirPath) && statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function isPathInside(parentDir: string, targetFile: string): boolean {
  const rel = relative(
    normalizePathKey(parentDir),
    normalizePathKey(targetFile),
  );
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function resolveAppDir(
  resolvedRoot: string,
  appDirOption: string | undefined,
): string {
  if (appDirOption !== undefined) {
    return resolve(resolvedRoot, appDirOption);
  }
  const srcApp = resolve(resolvedRoot, 'src', 'app');
  return isExistingDirectory(srcApp) ? srcApp : resolve(resolvedRoot, 'src');
}

function parseXmlFileName(relPosixPath: string): {
  moduleName: string;
  platform: TargetPlatform | null;
} {
  const withoutExt = relPosixPath.slice(0, -4);
  const lastSlash = withoutExt.lastIndexOf('/');
  const dirPrefix = lastSlash >= 0 ? withoutExt.slice(0, lastSlash + 1) : '';
  const baseFile =
    lastSlash >= 0 ? withoutExt.slice(lastSlash + 1) : withoutExt;
  const lowerBase = baseFile.toLowerCase();

  for (const platform of TARGET_PLATFORMS) {
    const suffix = `.${platform}`;
    if (lowerBase.length > suffix.length && lowerBase.endsWith(suffix)) {
      return {
        moduleName: `${dirPrefix}${baseFile.slice(0, -suffix.length)}`,
        platform,
      };
    }
  }

  return { moduleName: withoutExt, platform: null };
}

function collectXmlCandidateGroups(
  appDirPath: string,
): Map<string, XmlCandidateGroup> {
  const groups = new Map<string, XmlCandidateGroup>();
  if (!isExistingDirectory(appDirPath)) {
    return groups;
  }

  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => compareStrings(a.name, b.name));

    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue;
      }
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          walk(fullPath);
        }
        continue;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.xml')) {
        continue;
      }

      const relPosix = toPosixPath(relative(appDirPath, fullPath));
      const parsed = parseXmlFileName(relPosix);
      if (!parsed.moduleName) {
        continue;
      }

      let group = groups.get(parsed.moduleName);
      if (!group) {
        group = { byPlatform: new Map() };
        groups.set(parsed.moduleName, group);
      }

      if (parsed.platform !== null) {
        group.byPlatform.set(parsed.platform, fullPath);
      } else {
        group.generic = fullPath;
      }
    }
  };

  walk(appDirPath);
  return groups;
}

function selectWinningXmlCandidate(
  group: XmlCandidateGroup,
  targetPlatform: TargetPlatform | undefined,
): { xmlPath: string; preferredPlatform: TargetPlatform | null } | null {
  if (targetPlatform !== undefined) {
    const platformMatch = group.byPlatform.get(targetPlatform);
    if (platformMatch !== undefined) {
      return { xmlPath: platformMatch, preferredPlatform: targetPlatform };
    }
    if (group.generic !== undefined) {
      return { xmlPath: group.generic, preferredPlatform: targetPlatform };
    }
    return null;
  }

  if (group.generic !== undefined) {
    return { xmlPath: group.generic, preferredPlatform: null };
  }

  for (const platform of TARGET_PLATFORMS) {
    const fallback = group.byPlatform.get(platform);
    if (fallback !== undefined) {
      return { xmlPath: fallback, preferredPlatform: platform };
    }
  }

  return null;
}

function resolveColocatedCss(
  baseFilePath: string,
  preferredPlatform: TargetPlatform | null,
): string | null {
  if (preferredPlatform !== null) {
    const platformCss = `${baseFilePath}.${preferredPlatform}.css`;
    if (isExistingFile(platformCss)) {
      return platformCss;
    }
  }
  const genericCss = `${baseFilePath}.css`;
  return isExistingFile(genericCss) ? genericCss : null;
}

function isIgnoredCodeBehindFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return IGNORED_CODE_BEHIND_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

function resolveColocatedCodeBehind(
  baseFilePath: string,
  preferredPlatform: TargetPlatform | null,
): string | null {
  for (const ext of CODE_BEHIND_EXTENSIONS) {
    if (preferredPlatform !== null) {
      const platformCandidate = `${baseFilePath}.${preferredPlatform}${ext}`;
      if (
        !isIgnoredCodeBehindFile(platformCandidate) &&
        isExistingFile(platformCandidate)
      ) {
        return platformCandidate;
      }
    }
    const genericCandidate = `${baseFilePath}${ext}`;
    if (
      !isIgnoredCodeBehindFile(genericCandidate) &&
      isExistingFile(genericCandidate)
    ) {
      return genericCandidate;
    }
  }
  return null;
}

function addUniqueExistingFile(
  target: string[],
  seen: Set<string>,
  candidatePath: string,
): void {
  if (!isExistingFile(candidatePath)) {
    return;
  }
  const key = normalizePathKey(candidatePath);
  if (!seen.has(key)) {
    seen.add(key);
    target.push(resolve(candidatePath));
  }
}

function resolveGlobalCssPaths(
  resolvedRoot: string,
  appDirPath: string,
  options: NsXmlPluginOptions | undefined,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  if (options?.globalCss !== undefined) {
    const explicitList =
      typeof options.globalCss === 'string'
        ? [options.globalCss]
        : options.globalCss;

    for (const entry of explicitList) {
      if (!entry) {
        continue;
      }
      const fromRoot = resolve(resolvedRoot, entry);
      if (isExistingFile(fromRoot)) {
        addUniqueExistingFile(result, seen, fromRoot);
      } else {
        addUniqueExistingFile(result, seen, resolve(appDirPath, entry));
      }
    }
    return result;
  }

  // Register shared app.css before platform-specific app.<platform>.css so
  // platform rules and CSS variables win in cascade order.
  const srcDir = resolve(resolvedRoot, 'src');
  const candidates: string[] = [
    resolve(srcDir, 'app.css'),
    resolve(appDirPath, 'app.css'),
  ];
  if (options?.platform !== undefined) {
    candidates.push(
      resolve(srcDir, `app.${options.platform}.css`),
      resolve(appDirPath, `app.${options.platform}.css`),
    );
  }

  for (const candidate of candidates) {
    addUniqueExistingFile(result, seen, candidate);
  }
  return result;
}

/**
 * Discovers `.xml` templates, co-located `.css` stylesheets, co-located
 * `.ts`/`.mts`/`.js` code-behind modules, and global `app.css` files under `appDir`.
 */
export function discoverXmlModules(
  projectRoot: string,
  options?: NsXmlPluginOptions,
): {
  appDirPath: string;
  modules: DiscoveredXmlModule[];
  globalCssPaths: string[];
} {
  const resolvedRoot = resolve(projectRoot);
  const appDirPath = resolveAppDir(resolvedRoot, options?.appDir);
  const groups = collectXmlCandidateGroups(appDirPath);
  const sortedModuleNames = [...groups.keys()].sort(compareStrings);
  const modules: DiscoveredXmlModule[] = [];

  for (const moduleName of sortedModuleNames) {
    const group = groups.get(moduleName);
    if (!group) {
      continue;
    }
    const selected = selectWinningXmlCandidate(group, options?.platform);
    if (!selected) {
      continue;
    }

    const baseFilePath = join(appDirPath, ...moduleName.split('/'));
    const cssPath = resolveColocatedCss(
      baseFilePath,
      selected.preferredPlatform,
    );
    const codeBehindPath = resolveColocatedCodeBehind(
      baseFilePath,
      selected.preferredPlatform,
    );

    modules.push({
      moduleName,
      xmlPath: selected.xmlPath,
      cssPath,
      codeBehindPath,
    });
  }

  const globalCssPaths = resolveGlobalCssPaths(
    resolvedRoot,
    appDirPath,
    options,
  );

  return { appDirPath, modules, globalCssPaths };
}

/**
 * Generates the ESM module source for `virtual:ns-experiment/xml-modules`
 * along with the list of discovered modules and files to watch.
 */
export function generateXmlModulesCode(
  projectRoot: string,
  options?: NsXmlPluginOptions,
): { code: string; watchFiles: string[]; modules: DiscoveredXmlModule[] } {
  const { modules, globalCssPaths } = discoverXmlModules(projectRoot, options);
  const xmlPackage = options?.xmlPackage ?? '@ns-experiment/xml';

  const watchFiles: string[] = [];
  const watchSeen = new Set<string>();
  const addWatch = (filePath: string): void => {
    const key = normalizePathKey(filePath);
    if (!watchSeen.has(key)) {
      watchSeen.add(key);
      watchFiles.push(filePath);
    }
  };

  for (const cssPath of globalCssPaths) {
    addWatch(cssPath);
  }

  const importLines: string[] = [
    `import { registerGlobalStyles, registerXmlModules } from ${JSON.stringify(xmlPackage)};`,
  ];
  const moduleEntryLines: string[] = [];
  let codeBehindIndex = 0;

  for (const mod of modules) {
    addWatch(mod.xmlPath);
    const xmlText = readFileSync(mod.xmlPath, 'utf8');
    const fields: string[] = [`    xml: ${JSON.stringify(xmlText)},`];

    if (mod.cssPath !== null) {
      addWatch(mod.cssPath);
      const cssText = readFileSync(mod.cssPath, 'utf8');
      fields.push(`    css: ${JSON.stringify(cssText)},`);
    }

    if (mod.codeBehindPath !== null) {
      addWatch(mod.codeBehindPath);
      const cbIdent = `__cb_${codeBehindIndex++}`;
      importLines.push(
        `import * as ${cbIdent} from ${JSON.stringify(toPosixPath(mod.codeBehindPath))};`,
      );
      fields.push(`    codeBehind: ${cbIdent},`);
    }

    moduleEntryLines.push(
      `  ${JSON.stringify(mod.moduleName)}: {\n${fields.join('\n')}\n  },`,
    );
  }

  const globalStylesBlock =
    globalCssPaths.length === 0
      ? 'export const xmlGlobalStyles = [];'
      : [
          'export const xmlGlobalStyles = [',
          ...globalCssPaths.map(
            (cssPath) =>
              `  ${JSON.stringify(readFileSync(cssPath, 'utf8'))},`,
          ),
          '];',
        ].join('\n');

  const xmlModulesBlock =
    moduleEntryLines.length === 0
      ? 'export const xmlModules = {};'
      : ['export const xmlModules = {', ...moduleEntryLines, '};'].join('\n');

  const code = [
    '// Auto-generated by @ns-experiment/vite-plugin:xml',
    ...importLines,
    '',
    globalStylesBlock,
    '',
    xmlModulesBlock,
    '',
    'export function registerAllXmlModules() {',
    '  for (const css of xmlGlobalStyles) {',
    '    registerGlobalStyles(css);',
    '  }',
    '  registerXmlModules(xmlModules);',
    '}',
    '',
    'registerAllXmlModules();',
    '',
  ].join('\n');

  return { code, watchFiles, modules };
}

/**
 * Vite plugin enabling direct `.xml` imports and auto-discovering all `.xml`
 * views, co-located `.css`, co-located `.ts`/`.js` code-behind modules, and
 * global `app.css` via `virtual:ns-experiment/xml-modules`.
 */
export function nsXmlPlugin(options: NsXmlPluginOptions = {}): Plugin {
  let projectRoot = process.cwd();

  return {
    name: '@ns-experiment/vite-plugin:xml',
    enforce: 'pre',

    configResolved(config: ResolvedConfig): void {
      projectRoot = resolve(config.root);
    },

    resolveId(source: string): string | null {
      if (source === VIRTUAL_XML_MODULES_ID) {
        return RESOLVED_VIRTUAL_XML_MODULES_ID;
      }
      return null;
    },

    load(id: string): string | null {
      if (id === RESOLVED_VIRTUAL_XML_MODULES_ID) {
        const generated = generateXmlModulesCode(projectRoot, options);
        if (typeof this?.addWatchFile === 'function') {
          for (const watchFile of generated.watchFiles) {
            this.addWatchFile(watchFile);
          }
        }
        return generated.code;
      }

      if (
        !id.startsWith('\0') &&
        !id.includes('?') &&
        id.toLowerCase().endsWith('.xml')
      ) {
        if (!isExistingFile(id)) {
          return null;
        }
        const xmlText = readFileSync(id, 'utf8');
        if (typeof this?.addWatchFile === 'function') {
          this.addWatchFile(id);
        }
        return `export default ${JSON.stringify(xmlText)};\n`;
      }

      return null;
    },

    handleHotUpdate(ctx: HmrContext) {
      const changedPath = resolve(ctx.file);
      const lowerPath = changedPath.toLowerCase();
      if (!lowerPath.endsWith('.xml') && !lowerPath.endsWith('.css')) {
        return;
      }

      const { appDirPath, globalCssPaths } = discoverXmlModules(
        projectRoot,
        options,
      );
      const changedKey = normalizePathKey(changedPath);
      const isGlobalCss = globalCssPaths.some(
        (cssPath) => normalizePathKey(cssPath) === changedKey,
      );
      if (!isPathInside(appDirPath, changedPath) && !isGlobalCss) {
        return;
      }

      const virtualMod = ctx.server.moduleGraph.getModuleById(
        RESOLVED_VIRTUAL_XML_MODULES_ID,
      );
      if (!virtualMod) {
        return;
      }

      ctx.server.moduleGraph.invalidateModule(virtualMod);
      const existingModules = Array.isArray(ctx.modules) ? ctx.modules : [];
      return existingModules.includes(virtualMod)
        ? existingModules
        : [...existingModules, virtualMod];
    },
  };
}
