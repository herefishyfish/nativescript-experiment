/**
 * `@nativescript/core/module-name-resolver` & `qualifier-matcher`-compatible
 * file qualifier matching and module name resolution.
 *
 * Qualifier priority (highest to lowest):
 * 1. `minWH<N>` (smallest dimension >= N, closest fit wins)
 * 2. `minW<N>` (width >= N, closest fit wins)
 * 3. `minH<N>` (height >= N, closest fit wins)
 * 4. `land` / `port` (orientation: `width > height` => landscape)
 * 5. `android` / `ios` (platform OS)
 */

const MIN_WH = 'minWH';
const MIN_W = 'minW';
const MIN_H = 'minH';
const PRIORITY_STEP = 10000;

export interface PlatformContext {
  width: number;
  height: number;
  os: string;
  deviceType: string;
}

export type ModuleListProvider = () => string[];

export interface ModuleNameResolverType {
  resolveModuleName(path: string, ext: string): string | null;
  clearCache(): void;
}

interface QualifierSpec {
  isMatch(path: string): boolean;
  getMatchOccurrences(path: string): string[] | null;
  getMatchValue(value: string, context: PlatformContext): number;
}

const minWidthHeightQualifier: QualifierSpec = {
  isMatch(path: string): boolean {
    return new RegExp(`\\.${MIN_WH}\\d+`).test(path);
  },
  getMatchOccurrences(path: string): string[] | null {
    return path.match(new RegExp(`\\.${MIN_WH}\\d+`, 'g'));
  },
  getMatchValue(value: string, context: PlatformContext): number {
    const numVal = Number.parseInt(value.substring(MIN_WH.length + 1), 10);
    if (Number.isNaN(numVal)) {
      return -1;
    }
    const actualLength = Math.min(context.width, context.height);
    if (actualLength < numVal) {
      return -1;
    }
    return PRIORITY_STEP - (actualLength - numVal);
  },
};

const minWidthQualifier: QualifierSpec = {
  isMatch(path: string): boolean {
    return new RegExp(`\\.${MIN_W}\\d+`).test(path) && !new RegExp(`\\.${MIN_WH}\\d+`).test(path);
  },
  getMatchOccurrences(path: string): string[] | null {
    return path.match(new RegExp(`\\.${MIN_W}\\d+`, 'g'));
  },
  getMatchValue(value: string, context: PlatformContext): number {
    const numVal = Number.parseInt(value.substring(MIN_W.length + 1), 10);
    if (Number.isNaN(numVal)) {
      return -1;
    }
    if (context.width < numVal) {
      return -1;
    }
    return PRIORITY_STEP - (context.width - numVal);
  },
};

const minHeightQualifier: QualifierSpec = {
  isMatch(path: string): boolean {
    return new RegExp(`\\.${MIN_H}\\d+`).test(path) && !new RegExp(`\\.${MIN_WH}\\d+`).test(path);
  },
  getMatchOccurrences(path: string): string[] | null {
    return path.match(new RegExp(`\\.${MIN_H}\\d+`, 'g'));
  },
  getMatchValue(value: string, context: PlatformContext): number {
    const numVal = Number.parseInt(value.substring(MIN_H.length + 1), 10);
    if (Number.isNaN(numVal)) {
      return -1;
    }
    if (context.height < numVal) {
      return -1;
    }
    return PRIORITY_STEP - (context.height - numVal);
  },
};

const orientationQualifier: QualifierSpec = {
  isMatch(path: string): boolean {
    return path.includes('.land') || path.includes('.port');
  },
  getMatchOccurrences(path: string): string[] | null {
    return path.match(/\.land|\.port/g);
  },
  getMatchValue(value: string, context: PlatformContext): number {
    const val = value.substring(1);
    const isLandscape = context.width > context.height ? 1 : -1;
    return val === 'land' ? isLandscape : -isLandscape;
  },
};

const platformQualifier: QualifierSpec = {
  isMatch(path: string): boolean {
    return path.includes('.android') || path.includes('.ios');
  },
  getMatchOccurrences(path: string): string[] | null {
    return path.match(/\.android|\.ios/g);
  },
  getMatchValue(value: string, context: PlatformContext): number {
    const val = value.substring(1);
    return val === context.os.toLowerCase() ? 1 : -1;
  },
};

/** Supported qualifiers ordered from highest to lowest priority. */
const supportedQualifiers: readonly QualifierSpec[] = [
  minWidthHeightQualifier,
  minWidthQualifier,
  minHeightQualifier,
  orientationQualifier,
  platformQualifier,
];

function checkQualifiers(path: string, context: PlatformContext): number {
  let result = 0;
  for (let i = 0; i < supportedQualifiers.length; i++) {
    const qualifier = supportedQualifiers[i]!;
    if (qualifier.isMatch(path)) {
      const occurrences = qualifier.getMatchOccurrences(path);
      if (!occurrences || occurrences.length === 0) {
        continue;
      }
      // Always take the last qualifier among identical occurrences
      const value = qualifier.getMatchValue(occurrences[occurrences.length - 1]!, context);
      if (value < 0) {
        return -1;
      }
      if (value > 0) {
        result += value + (supportedQualifiers.length - i) * PRIORITY_STEP;
      }
    }
  }
  return result;
}

export function stripQualifiers(path: string): string {
  let cleaned = path;
  for (let i = 0; i < supportedQualifiers.length; i++) {
    const qualifier = supportedQualifiers[i]!;
    if (qualifier.isMatch(cleaned)) {
      const occurrences = qualifier.getMatchOccurrences(cleaned);
      if (occurrences) {
        for (let j = 0; j < occurrences.length; j++) {
          cleaned = cleaned.replace(occurrences[j]!, '');
        }
      }
    }
  }
  return cleaned;
}

/**
 * Split platform qualifier (`.android` / `.ios`) from a file path if present.
 */
export function splitPlatform(path: string): { path: string; platform: string | undefined } {
  const matches = path.match(/\.(android|ios)(?=\.|$)/g);
  if (!matches || matches.length === 0) {
    return { path, platform: undefined };
  }
  const last = matches[matches.length - 1]!;
  const platform = last.substring(1);
  let stripped = path;
  for (const m of matches) {
    stripped = stripped.replace(m, '');
  }
  return { path: stripped, platform };
}

export function findMatch(
  path: string,
  ext: string | null | undefined,
  candidates: readonly string[],
  context: PlatformContext,
): string | null {
  const fullPath = ext ? path + ext : path;
  let bestValue = -1;
  let result: string | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const filePath = candidates[i]!;
    const cleanFilePath = stripQualifiers(filePath);
    if (cleanFilePath !== fullPath) {
      continue;
    }

    const value = checkQualifiers(filePath, context);
    if (value >= 0 && value > bestValue) {
      bestValue = value;
      result = filePath;
    }
  }

  return result;
}

export const QualifierMatcher = {
  findMatch,
  stripQualifiers,
  splitPlatform,
};

/**
 * Sanitize a NativeScript module name by trimming and removing leading `~/`, `~`, or `/`
 * and optionally stripping known source/markup extensions.
 */
export function sanitizeModuleName(moduleName: string, removeExtension = true): string {
  let sanitized = moduleName.trim();

  if (sanitized.startsWith('~/')) {
    sanitized = sanitized.substring(2);
  } else if (sanitized.startsWith('~')) {
    sanitized = sanitized.substring(1);
  } else if (sanitized.startsWith('/')) {
    sanitized = sanitized.substring(1);
  }

  if (removeExtension) {
    const extToRemove = ['js', 'mjs', 'ts', 'xml', 'html', 'css', 'scss'];
    const extensionRegEx = new RegExp(`(.*)\\.(?:${extToRemove.join('|')})$`, 'i');
    sanitized = sanitized.replace(extensionRegEx, '$1');
  }

  return sanitized;
}

/* ============================================================================
 * Headless / Global-compatible Module Registry & ModuleNameResolver
 * ============================================================================ */

type ModuleLoader = (name: string) => unknown;

interface GlobalModuleHost {
  registerModule?: (name: string, loader: ModuleLoader) => void;
  _unregisterModule?: (name: string) => void;
  getRegisteredModules?: () => string[];
  loadModule?: (name: string, isExtension?: boolean) => unknown;
}

const localModules = new Map<string, ModuleLoader>();

export function registerModule(name: string, loader: ModuleLoader): void {
  localModules.set(name, loader);
  const g = globalThis as unknown as GlobalModuleHost;
  if (typeof g.registerModule === 'function' && g.registerModule !== registerModule) {
    g.registerModule(name, loader);
  }
}

export function unregisterModule(name: string): void {
  localModules.delete(name);
  const g = globalThis as unknown as GlobalModuleHost;
  if (typeof g._unregisterModule === 'function' && g._unregisterModule !== unregisterModule) {
    g._unregisterModule(name);
  }
}

export function getRegisteredModules(): string[] {
  const g = globalThis as unknown as GlobalModuleHost;
  const globalNames =
    typeof g.getRegisteredModules === 'function' && g.getRegisteredModules !== getRegisteredModules
      ? g.getRegisteredModules()
      : [];
  if (localModules.size === 0) {
    return globalNames;
  }
  const merged = new Set<string>(globalNames);
  for (const key of localModules.keys()) {
    merged.add(key);
  }
  return Array.from(merged);
}

export function loadRegisteredModule(name: string): unknown {
  const localLoader = localModules.get(name);
  if (localLoader) {
    return localLoader(name);
  }
  const g = globalThis as unknown as GlobalModuleHost;
  if (typeof g.loadModule === 'function' && g.loadModule !== loadRegisteredModule) {
    return g.loadModule(name);
  }
  return undefined;
}

let appForModuleResolverCallback: (() => void) | undefined;

export function prepareAppForModuleResolver(callback: () => void): void {
  appForModuleResolverCallback = callback;
}

export function initAppForModuleResolver(): void {
  if (appForModuleResolverCallback) {
    const cb = appForModuleResolverCallback;
    appForModuleResolverCallback = undefined;
    cb();
  }
}

let resolverInstance: ModuleNameResolverType | undefined;

export function getResolveInstance(): ModuleNameResolverType | undefined {
  return resolverInstance;
}

export function _setResolver(resolver: ModuleNameResolverType | undefined): void {
  resolverInstance = resolver;
}

export function clearResolverCache(): void {
  resolverInstance?.clearCache();
}

export class ModuleNameResolver implements ModuleNameResolverType {
  private _cache: Record<string, string | null> = Object.create(null) as Record<
    string,
    string | null
  >;
  private readonly _context: PlatformContext;
  private readonly _moduleListProvider: ModuleListProvider;

  constructor(context: PlatformContext, moduleListProvider?: ModuleListProvider) {
    this._context = context;
    this._moduleListProvider = moduleListProvider ?? getRegisteredModules;
    initAppForModuleResolver();
  }

  public resolveModuleName(path: string, ext: string): string | null {
    const key = `${path}|${ext}`;
    if (key in this._cache) {
      return this._cache[key]!;
    }
    const result = this._resolveModuleNameImpl(path, ext);
    this._cache[key] = result;
    return result;
  }

  public clearCache(): void {
    this._cache = Object.create(null) as Record<string, string | null>;
  }

  private _resolveModuleNameImpl(path: string, ext: string): string | null {
    const dottedExt = ext ? (ext.startsWith('.') ? ext : '.' + ext) : '';
    const cleanPath = stripQualifiers(path);
    const candidates = this._getCandidates(cleanPath, dottedExt);
    return findMatch(cleanPath, dottedExt, candidates, this._context);
  }

  private _getCandidates(path: string, ext: string): string[] {
    return this._moduleListProvider().filter(
      (moduleName) => moduleName.startsWith(path) && (!ext || moduleName.endsWith(ext)),
    );
  }
}

function getDefaultPlatformContext(): PlatformContext {
  const g = globalThis as { android?: unknown };
  return {
    width: 400,
    height: 800,
    os: g.android !== undefined ? 'Android' : 'Android',
    deviceType: 'Phone',
  };
}

export function resolveModuleName(path: string, ext: string): string | null {
  if (!resolverInstance) {
    resolverInstance = new ModuleNameResolver(getDefaultPlatformContext());
  }
  return resolverInstance.resolveModuleName(path, ext);
}
