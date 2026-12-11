import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { analyzeDirectoryCompatibility } from './aot-analyzer.js';
import {
  TARGET_PLATFORMS,
  type PackageKind,
  type PlatformInferenceSignals,
  type ResolvedPackageInfo,
  type TargetPlatform,
} from './types.js';

const PLATFORM_SET: ReadonlySet<string> = new Set<string>(TARGET_PLATFORMS);

const SUFFIX_EXT_RE =
  /\.(android|ios|macos|windows|linux)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;

interface RawPackageJson {
  readonly name?: unknown;
  readonly version?: unknown;
  readonly exports?: unknown;
  readonly dependencies?: unknown;
  readonly optionalDependencies?: unknown;
  readonly peerDependencies?: unknown;
  // Strictly NO `ns` manifest field is ever read!
}

export class PlatformMismatchError extends Error {
  readonly packageName: string;
  readonly targetPlatform: TargetPlatform;
  readonly supportedPlatforms: readonly TargetPlatform[];

  constructor(
    packageName: string,
    targetPlatform: TargetPlatform,
    supportedPlatforms: readonly TargetPlatform[],
  ) {
    super(
      `Package "${packageName}" does not support target platform "${targetPlatform}". ` +
        `Inferred supported platforms: [${supportedPlatforms.join(', ')}].`,
    );
    this.name = 'PlatformMismatchError';
    this.packageName = packageName;
    this.targetPlatform = targetPlatform;
    this.supportedPlatforms = supportedPlatforms;
  }
}

function isTargetPlatform(value: string): value is TargetPlatform {
  return PLATFORM_SET.has(value);
}

function sortPlatforms(platforms: Iterable<TargetPlatform>): TargetPlatform[] {
  return [...new Set(platforms)].sort();
}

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

/**
 * Resolves a package directory by inspecting standard Node `node_modules`
 * resolution walking upward from `projectRoot`, plus workspace sibling
 * `packages/` fallback if present.
 */
export function resolvePackageDir(
  projectRoot: string,
  packageName: string,
): string | null {
  let current = resolve(projectRoot);
  while (true) {
    const candidate = join(current, 'node_modules', ...packageName.split('/'));
    if (existsSync(join(candidate, 'package.json'))) {
      return candidate;
    }

    // Monorepo workspace fallback: packages/<unscoped-name>
    const workspacePackagesDir = join(current, 'packages');
    if (existsSync(workspacePackagesDir)) {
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

    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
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

  const explicitPlatforms = sortPlatforms([
    ...exportsInfo.platforms,
    ...suffixedFiles,
    ...platformDirs,
  ]);

  const isUniversal = explicitPlatforms.length === 0;
  const platforms: readonly TargetPlatform[] = isUniversal
    ? [...TARGET_PLATFORMS]
    : explicitPlatforms;

  const signals: PlatformInferenceSignals = {
    exportsConditions: exportsInfo.platforms,
    suffixedFiles,
    platformDirs,
    hasDefaultExport: exportsInfo.hasDefaultExport,
  };

  const kind = classifyPackageKind(
    name,
    options?.extraWidgets,
    options?.extraLayouts,
  );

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

  return resolved;
}

/**
 * Validates that every package in `packages` supports `targetPlatform`.
 * Throws `PlatformMismatchError` on the first unsupported package.
 */
export function validatePlatformSupport(
  packages: Iterable<ResolvedPackageInfo>,
  targetPlatform: TargetPlatform,
): void {
  for (const pkg of packages) {
    if (!pkg.platforms.includes(targetPlatform)) {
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

  // Avoid double-suffixing an already platform-suffixed file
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
