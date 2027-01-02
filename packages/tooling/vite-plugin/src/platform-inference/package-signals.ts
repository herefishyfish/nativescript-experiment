import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { analyzeDirectoryCompatibility } from '../aot-analyzer.js';
import {
  TARGET_PLATFORMS,
  type PackageKind,
  type PlatformInferenceSignals,
  type ResolvedPackageInfo,
  type TargetPlatform,
} from '../types.js';
import { discoverPlatformNativeSymbols } from './native-symbols.js';
import {
  PlatformMismatchError,
  SUFFIX_EXT_RE,
  compareAscii,
  isTargetPlatform,
  safeRealpath,
  sortPlatforms,
  type RawPackageJson,
} from './utils.js';

/**
 * Recursively extracts standard conditional `"exports"` platform keys
 * (`android`, `ios`, `macos`, `windows`, `linux`) and detects `"default"`.
 */
export function inferPlatformsFromExports(exportsField: unknown): {
  platforms: TargetPlatform[];
  hasDefaultExport: boolean;
} {
  const found = new Set<TargetPlatform>();
  let hasDefaultExport = false;

  function visit(node: unknown): void {
    if (!node || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }
      return;
    }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'default') {
        hasDefaultExport = true;
      } else if (isTargetPlatform(key)) {
        found.add(key);
      }
      visit(value);
    }
  }

  visit(exportsField);
  return {
    platforms: sortPlatforms(found),
    hasDefaultExport,
  };
}

/**
 * Scans a package directory for platform-suffixed files such as
 * `foo.android.ts`, `bar.ios.js`, `host.macos.ts`, `win.windows.ts`, `gtk.linux.ts`.
 */
export function inferPlatformsFromSuffixedFiles(
  packageRootDir: string,
): TargetPlatform[] {
  const found = new Set<TargetPlatform>();
  const skipDirs = new Set([
    'node_modules',
    'tests',
    'test',
    '__tests__',
    'platforms',
    '.git',
    'build',
  ]);

  function walk(dir: string, depth: number): void {
    if (depth > 5) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) {
          walk(full, depth + 1);
        }
      } else if (entry.isFile()) {
        const match = entry.name.match(SUFFIX_EXT_RE);
        if (match && match[1]) {
          const normalized = match[1].toLowerCase();
          if (isTargetPlatform(normalized)) {
            found.add(normalized);
          }
        }
      }
    }
  }

  walk(packageRootDir, 0);
  return sortPlatforms(found);
}

/**
 * Checks for native host directories under `platforms/<os>` (`platforms/ios`,
 * `platforms/android`, `platforms/macos`, `platforms/windows`, `platforms/linux`).
 */
export function inferPlatformsFromPlatformDirs(
  packageRootDir: string,
): TargetPlatform[] {
  const platformsDir = join(packageRootDir, 'platforms');
  if (!existsSync(platformsDir)) {
    return [];
  }

  const found = new Set<TargetPlatform>();
  try {
    const entries = readdirSync(platformsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const normalized = entry.name.toLowerCase();
      if (isTargetPlatform(normalized)) {
        found.add(normalized);
      }
    }
  } catch {
    return [];
  }

  return sortPlatforms(found);
}

export function classifyPackageKind(
  packageName: string,
  extraWidgets?: ReadonlySet<string>,
  extraLayouts?: ReadonlySet<string>,
): PackageKind {
  if (packageName === '@ns-experiment/kernel') {
    return 'kernel';
  }
  if (packageName === '@nativescript/core') {
    return 'legacy-core';
  }
  if (packageName === '@ns-experiment/compat') {
    return 'compat';
  }
  if (
    packageName.startsWith('@ns-experiment/widget-') ||
    extraWidgets?.has(packageName)
  ) {
    return 'widget';
  }
  if (
    packageName.startsWith('@ns-experiment/layout-') ||
    extraLayouts?.has(packageName)
  ) {
    return 'layout';
  }
  return 'library';
}

function findWorkspacePackageInDir(
  workspacePackagesDir: string,
  packageName: string,
  cache?: Map<string, Map<string, string>>,
): string | null {
  if (!existsSync(workspacePackagesDir)) {
    return null;
  }

  let index = cache?.get(workspacePackagesDir);
  if (!index) {
    if (!cache) {
      const shortName = packageName.startsWith('@')
        ? packageName.split('/')[1]
        : packageName;
      if (shortName) {
        const wsCandidate = join(workspacePackagesDir, shortName);
        const wsPkgPath = join(wsCandidate, 'package.json');
        if (existsSync(wsPkgPath)) {
          try {
            const parsed = JSON.parse(
              readFileSync(wsPkgPath, 'utf8'),
            ) as RawPackageJson;
            if (parsed.name === packageName) {
              return wsCandidate;
            }
          } catch {
            // Ignore malformed workspace package.json
          }
        }
      }
    }

    index = new Map<string, string>();
    const registerWorkspacePkg = (candidateDir: string): boolean => {
      const wsPkgPath = join(candidateDir, 'package.json');
      if (!existsSync(wsPkgPath)) return false;
      try {
        const parsed = JSON.parse(
          readFileSync(wsPkgPath, 'utf8'),
        ) as RawPackageJson;
        if (typeof parsed.name === 'string' && !index!.has(parsed.name)) {
          index!.set(parsed.name, candidateDir);
        }
        return true;
      } catch {
        return false;
      }
    };
    const walkWorkspace = (dir: string, depth: number): void => {
      if (depth > 3) return;
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
          compareAscii(a.name, b.name),
        );
      } catch {
        return;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        if (
          entry.name === 'node_modules' ||
          entry.name === 'dist' ||
          entry.name === 'platforms'
        ) {
          continue;
        }
        const candidate = join(dir, entry.name);
        if (registerWorkspacePkg(candidate)) continue;
        walkWorkspace(candidate, depth + 1);
      }
    };
    walkWorkspace(workspacePackagesDir, 1);
    cache?.set(workspacePackagesDir, index);
  }

  const found = index.get(packageName);
  return found && existsSync(join(found, 'package.json')) ? found : null;
}

/**
 * Resolves a package directory by inspecting standard Node `node_modules`
 * resolution walking upward from `projectRoot` AND workspace `packages/*`
 * directories at each ancestor. Symlink-safe via realpath fallback.
 */
export function resolvePackageDir(
  projectRoot: string,
  packageName: string,
  workspaceCache?: Map<string, Map<string, string>>,
): string | null {
  const pkgSegments = packageName.split('/');

  const walkUp = (startDir: string): string | null => {
    let current = resolve(startDir);
    while (true) {
      const workspacePackagesDir = join(current, 'packages');
      const wsMatch = findWorkspacePackageInDir(
        workspacePackagesDir,
        packageName,
        workspaceCache,
      );
      if (wsMatch) {
        return wsMatch;
      }

      const candidate = join(current, 'node_modules', ...pkgSegments);
      if (existsSync(join(candidate, 'package.json'))) {
        return candidate;
      }

      const parent = dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }
    return null;
  };

  const direct = walkUp(projectRoot);
  if (direct) return direct;

  const realRoot = safeRealpath(projectRoot);
  if (realRoot !== resolve(projectRoot)) {
    return walkUp(realRoot);
  }

  return null;
}

/**
 * Inspects a single resolved package directory using ZERO custom manifests:
 * only standard `package.json` `"exports"`, platform-suffixed files,
 * `platforms/<os>` directories, and static AOT source analysis.
 */
export function inspectPackage(
  packageRootDir: string,
  options?: {
    readonly extraWidgets?: ReadonlySet<string>;
    readonly extraLayouts?: ReadonlySet<string>;
  },
): ResolvedPackageInfo {
  const pkgJsonPath = join(packageRootDir, 'package.json');
  const raw = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as RawPackageJson;

  const name = typeof raw.name === 'string' ? raw.name : packageRootDir;
  const version = typeof raw.version === 'string' ? raw.version : '0.0.0';

  const exportsInfo = inferPlatformsFromExports(raw.exports);
  const suffixedFiles = inferPlatformsFromSuffixedFiles(packageRootDir);
  const platformDirs = inferPlatformsFromPlatformDirs(packageRootDir);

  let kind = classifyPackageKind(
    name,
    options?.extraWidgets,
    options?.extraLayouts,
  );

  const explicitPlatforms =
    platformDirs.length > 0 && kind !== 'compat'
      ? platformDirs
      : sortPlatforms([
          ...exportsInfo.platforms,
          ...suffixedFiles,
          ...platformDirs,
        ]);

  const isUniversal = explicitPlatforms.length === 0;
  const platforms: readonly TargetPlatform[] = isUniversal
    ? [...TARGET_PLATFORMS]
    : explicitPlatforms;

  const discoveredLayoutBackends = new Set<string>();
  const discoveredWidgetPlugins = new Set<string>();
  const discoveredPluginIds = new Set<string>();

  for (const plat of platformDirs) {
    const platDir = join(packageRootDir, 'platforms', plat);
    const nativeInfo = discoverPlatformNativeSymbols(platDir, plat);
    for (const backend of nativeInfo.layoutBackends) {
      discoveredLayoutBackends.add(backend);
    }
    for (const plugin of nativeInfo.widgetPlugins) {
      discoveredWidgetPlugins.add(plugin);
    }
    for (const id of nativeInfo.pluginIds) {
      discoveredPluginIds.add(id);
    }
  }

  const nativePluginIds = [...discoveredPluginIds].sort(compareAscii);
  const signals: PlatformInferenceSignals = {
    exportsConditions: exportsInfo.platforms,
    suffixedFiles,
    platformDirs,
    hasDefaultExport: exportsInfo.hasDefaultExport,
    ...(nativePluginIds.length > 0 ? { nativePluginIds } : {}),
  };

  if (kind === 'library' && platformDirs.length > 0) {
    if (discoveredLayoutBackends.size > 0) {
      kind = 'layout';
    } else if (discoveredWidgetPlugins.size > 0) {
      kind = 'widget';
    }
  }

  const aotCompatibility =
    kind === 'legacy-core'
      ? {
          compatible: false,
          recommendedMode: 'napi' as const,
          usesLegacyCore: true,
          importedNsExperimentPackages: [],
          reasons: [
            {
              code: 'legacy-nativescript-core' as const,
              message:
                'Legacy "@nativescript/core" package requires N-API compatibility mode.',
            },
          ],
        }
      : analyzeDirectoryCompatibility(packageRootDir);

  return {
    name,
    version,
    rootDir: packageRootDir,
    kind,
    platforms,
    isUniversal,
    signals,
    aotCompatibility,
  };
}

function isCompanionForPlatform(
  pkg: ResolvedPackageInfo,
  candidate: ResolvedPackageInfo,
  targetPlatform: TargetPlatform,
): boolean {
  if (candidate.name === pkg.name) return false;
  if (!candidate.platforms.includes(targetPlatform)) return false;

  if (candidate.name === `${pkg.name}-${targetPlatform}`) {
    return true;
  }

  if (
    pkg.kind === 'compat' &&
    candidate.name === `@ns-experiment/host-${targetPlatform}`
  ) {
    return true;
  }

  const pkgIds = pkg.signals.nativePluginIds;
  const candIds = candidate.signals.nativePluginIds;
  if (pkgIds && pkgIds.length > 0 && candIds && candIds.length > 0) {
    const pkgIdSet = new Set(pkgIds);
    for (const id of candIds) {
      if (pkgIdSet.has(id)) {
        return true;
      }
    }
  }

  return false;
}

function applyCompanionPlatformSupport(
  resolved: Map<string, ResolvedPackageInfo>,
): void {
  const allPackages = [...resolved.values()];
  for (const pkg of allPackages) {
    if (pkg.isUniversal) continue;
    const extraPlatforms = new Set<TargetPlatform>();
    const companions = new Set<string>();
    for (const targetPlatform of TARGET_PLATFORMS) {
      if (pkg.platforms.includes(targetPlatform)) continue;
      for (const candidate of allPackages) {
        if (isCompanionForPlatform(pkg, candidate, targetPlatform)) {
          extraPlatforms.add(targetPlatform);
          companions.add(candidate.name);
        }
      }
    }
    if (extraPlatforms.size > 0) {
      const mergedPlatforms = sortPlatforms([...pkg.platforms, ...extraPlatforms]);
      const companionList = [...companions].sort(compareAscii);
      resolved.set(pkg.name, {
        ...pkg,
        platforms: mergedPlatforms,
        signals: {
          ...pkg.signals,
          companionPackages: companionList,
        },
      });
    }
  }
}

/**
 * Zero-manifest dependency resolver: scans ONLY standard `dependencies`
 * (and `optionalDependencies`) declared in `projectRoot/package.json`.
 * Never reads any custom `ns` manifest field.
 */
export function resolveProjectDependencies(
  projectRoot: string,
  options?: {
    readonly widgetPackages?: readonly string[];
    readonly layoutPackages?: readonly string[];
  },
): Map<string, ResolvedPackageInfo> {
  const pkgJsonPath = join(resolve(projectRoot), 'package.json');
  if (!existsSync(pkgJsonPath)) {
    return new Map();
  }

  const raw = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as RawPackageJson;
  const depNames = new Set<string>();

  for (const field of [raw.dependencies, raw.optionalDependencies]) {
    if (field && typeof field === 'object' && !Array.isArray(field)) {
      for (const name of Object.keys(field as Record<string, unknown>)) {
        depNames.add(name);
      }
    }
  }

  const extraWidgets = new Set(options?.widgetPackages ?? []);
  const extraLayouts = new Set(options?.layoutPackages ?? []);

  const resolved = new Map<string, ResolvedPackageInfo>();
  const sortedNames = [...depNames].sort();

  for (const name of sortedNames) {
    const pkgDir = resolvePackageDir(projectRoot, name);
    if (!pkgDir) {
      continue;
    }
    const info = inspectPackage(pkgDir, { extraWidgets, extraLayouts });
    resolved.set(name, info);
  }

  applyCompanionPlatformSupport(resolved);
  return resolved;
}

/**
 * Validates that every package in `packages` supports `targetPlatform`
 * (either directly or via an installed companion package in `availablePackages`).
 * Throws `PlatformMismatchError` on the first unsupported package.
 */
export function validatePlatformSupport(
  packages: Iterable<ResolvedPackageInfo>,
  targetPlatform: TargetPlatform,
  availablePackages?: Iterable<ResolvedPackageInfo>,
): void {
  const targetList = [...packages];
  const pool = availablePackages ? [...availablePackages] : targetList;

  for (const pkg of targetList) {
    if (pkg.platforms.includes(targetPlatform)) {
      continue;
    }
    const satisfiedByCompanion = pool.some((candidate) =>
      isCompanionForPlatform(pkg, candidate, targetPlatform),
    );
    if (!satisfiedByCompanion) {
      throw new PlatformMismatchError(pkg.name, targetPlatform, pkg.platforms);
    }
  }
}

/**
 * Resolves a platform-suffixed module override if present on disk:
 * e.g. `./host` or `./host.ts` -> `./host.android.ts` when `platform === 'android'`.
 */
export function resolvePlatformSuffixedFile(
  baseFilePath: string,
  platform: TargetPlatform,
): string | null {
  const extensions = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs'];
  let stem = baseFilePath;
  for (const ext of extensions) {
    if (baseFilePath.endsWith(ext)) {
      stem = baseFilePath.slice(0, -ext.length);
      break;
    }
  }

  if (stem.endsWith(`.${platform}`)) {
    return null;
  }

  for (const ext of extensions) {
    const candidate = `${stem}.${platform}${ext}`;
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}
