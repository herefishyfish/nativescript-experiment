import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { analyzeDirectoryCompatibility } from './aot-analyzer.js';
import {
  TARGET_PLATFORMS,
  type NativePlatformPackageInfo,
  type PackageKind,
  type PlatformInferenceSignals,
  type ResolvedPackageInfo,
  type TargetPlatform,
  type WireManifest,
  type WireManifestBackendEntry,
  type WireManifestPackageEntry,
  type WireManifestWidgetPluginEntry,
} from './types.js';

export const LAYOUT_BACKEND_SPI = 'org.nativescript.experiment.NsLayoutBackend';
export const WIDGET_PLUGIN_SPI = 'org.nativescript.experiment.NsWidgetPlugin';

export const VIRTUAL_WIRE_MANIFEST_ID = 'virtual:ns-experiment/wire-manifest';
export const RESOLVED_VIRTUAL_WIRE_MANIFEST_ID =
  '\0virtual:ns-experiment/wire-manifest';

const PLATFORM_SET: ReadonlySet<string> = new Set<string>(TARGET_PLATFORMS);

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function safeRealpath(targetPath: string): string {
  try {
    return realpathSync(targetPath);
  } catch {
    return resolve(targetPath);
  }
}

const SUFFIX_EXT_RE =
  /\.(android|ios|macos|windows|linux)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;

interface RawPackageJson {
  readonly name?: unknown;
  readonly version?: unknown;
  readonly exports?: unknown;
  readonly dependencies?: unknown;
  readonly optionalDependencies?: unknown;
  readonly devDependencies?: unknown;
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
    // Fast path when no cache is supplied: try packages/<shortName> first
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
    try {
      const entries = readdirSync(workspacePackagesDir, {
        withFileTypes: true,
      }).sort((a, b) => compareAscii(a.name, b.name));
      for (const entry of entries) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const wsCandidate = join(workspacePackagesDir, entry.name);
        const wsPkgPath = join(wsCandidate, 'package.json');
        if (!existsSync(wsPkgPath)) continue;
        try {
          const parsed = JSON.parse(
            readFileSync(wsPkgPath, 'utf8'),
          ) as RawPackageJson;
          if (typeof parsed.name === 'string' && !index.has(parsed.name)) {
            index.set(parsed.name, wsCandidate);
          }
        } catch {
          // Ignore malformed workspace package.json
        }
      }
    } catch {
      // Ignore unreadable workspace directory
    }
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
      // Check workspace `packages/*` at this ancestor first so live workspace packages
      // take precedence over hoisted symlinks at the same level, while local `node_modules`
      // in closer directories always win before reaching the workspace root.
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

  let kind = classifyPackageKind(
    name,
    options?.extraWidgets,
    options?.extraLayouts,
  );
  if (kind === 'library' && platformDirs.includes('android')) {
    const androidServices = discoverServiceProvidersInPlatformDir(
      join(packageRootDir, 'platforms', 'android'),
    );
    if ((androidServices[LAYOUT_BACKEND_SPI]?.length ?? 0) > 0) {
      kind = 'layout';
    } else if ((androidServices[WIDGET_PLUGIN_SPI]?.length ?? 0) > 0) {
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

function readPackageDepNamesForDiscovery(
  pkgJsonPath: string,
  includeDev: boolean,
): string[] {
  if (!existsSync(pkgJsonPath)) return [];
  try {
    const raw = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as RawPackageJson;
    const out = new Set<string>();
    const fields = includeDev
      ? [raw.dependencies, raw.optionalDependencies, raw.devDependencies]
      : [raw.dependencies, raw.optionalDependencies];
    for (const field of fields) {
      if (field && typeof field === 'object' && !Array.isArray(field)) {
        for (const name of Object.keys(field as Record<string, unknown>)) {
          out.add(name);
        }
      }
    }
    return [...out].sort(compareAscii);
  } catch {
    return [];
  }
}

function discoverServiceProvidersInPlatformDir(
  platformDir: string,
): Record<string, readonly string[]> {
  const servicesDir = join(
    platformDir,
    'src',
    'main',
    'resources',
    'META-INF',
    'services',
  );
  const providers: Record<string, readonly string[]> = {};
  if (!existsSync(servicesDir)) return providers;
  try {
    const entries = readdirSync(servicesDir, { withFileTypes: true }).sort(
      (a, b) => compareAscii(a.name, b.name),
    );
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const lines = [
        ...new Set(
          readFileSync(join(servicesDir, entry.name), 'utf8')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0 && !line.startsWith('#')),
        ),
      ].sort(compareAscii);
      if (lines.length > 0) {
        providers[entry.name] = lines;
      }
    }
  } catch {
    return providers;
  }
  return providers;
}

function discoverAarFilesInPlatformDir(platformDir: string): string[] {
  const found = new Set<string>();
  for (const dir of [platformDir, join(platformDir, 'libs')]) {
    if (!existsSync(dir)) continue;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.aar')) {
          found.add(entry.name);
        }
      }
    } catch {
      // Ignore unreadable directory
    }
  }
  return [...found].sort(compareAscii);
}

interface IosPlatformPayload {
  readonly hasSwiftSources: boolean;
  readonly swiftFiles: string[];
  readonly objcFiles: string[];
  readonly headerFiles: string[];
  readonly podspecFiles: string[];
  readonly hasPodfile: boolean;
  readonly xcframeworks: string[];
  readonly hasModuleMap: boolean;
}

const EMPTY_IOS_PAYLOAD: IosPlatformPayload = {
  hasSwiftSources: false,
  swiftFiles: [],
  objcFiles: [],
  headerFiles: [],
  podspecFiles: [],
  hasPodfile: false,
  xcframeworks: [],
  hasModuleMap: false,
};

function discoverIosPayloadInPlatformDir(iosDir: string): IosPlatformPayload {
  const swiftFiles: string[] = [];
  const objcFiles: string[] = [];
  const headerFiles: string[] = [];
  const podspecFiles: string[] = [];
  const xcframeworks: string[] = [];
  let hasPodfile = false;
  let hasModuleMap = false;

  const walk = (dir: string, relPrefix: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        compareAscii(a.name, b.name),
      );
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = join(dir, entry.name);
      const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const lower = entry.name.toLowerCase();

      if (entry.isDirectory()) {
        if (lower.endsWith('.xcframework')) {
          xcframeworks.push(relPosix);
          continue;
        }
        walk(fullPath, relPosix);
      } else if (entry.isFile()) {
        if (lower.endsWith('.swift')) {
          swiftFiles.push(relPosix);
        } else if (
          relPosix.startsWith('objc/') &&
          (lower.endsWith('.m') || lower.endsWith('.mm') || lower.endsWith('.h'))
        ) {
          objcFiles.push(relPosix);
        } else if (relPosix.startsWith('include/') && lower.endsWith('.h')) {
          headerFiles.push(relPosix);
        } else if (lower.endsWith('.podspec')) {
          podspecFiles.push(relPosix);
        } else if (entry.name === 'Podfile' && relPrefix === '') {
          hasPodfile = true;
        } else if (entry.name === 'module.modulemap') {
          hasModuleMap = true;
        }
      }
    }
  };

  walk(iosDir, '');
  swiftFiles.sort(compareAscii);
  objcFiles.sort(compareAscii);
  headerFiles.sort(compareAscii);
  podspecFiles.sort(compareAscii);
  xcframeworks.sort(compareAscii);

  return {
    hasSwiftSources: swiftFiles.length > 0,
    swiftFiles,
    objcFiles,
    headerFiles,
    podspecFiles,
    hasPodfile,
    xcframeworks,
    hasModuleMap,
  };
}

/**
 * Zero-manifest recursive discovery of packages in the app's dependency graph across
 * BOTH workspace `packages/*` AND `node_modules/**` that ship native platform code
 * under `platforms/<targetPlatform>/` (e.g. standard/compat, Mason, Yoga, or any
 * third-party `NsLayoutBackend` / `NsWidgetPlugin` package).
 *
 * Strictly inspects ONLY standard `package.json` dependencies + filesystem conventions
 * (`platforms/<os>/`, `*.aar`, `include.gradle`, `META-INF/services/*`).
 * Cycle-safe and symlink-safe via `realpathSync` deduplication, deterministic sorted order.
 */
export function discoverNativePlatformPackages(
  projectRoot: string,
  targetPlatform: TargetPlatform = 'android',
  options?: {
    readonly widgetPackages?: readonly string[];
    readonly layoutPackages?: readonly string[];
    readonly includeDevDependencies?: boolean;
  },
): NativePlatformPackageInfo[] {
  const root = resolve(projectRoot);
  const extraWidgets = new Set(options?.widgetPackages ?? []);
  const extraLayouts = new Set(options?.layoutPackages ?? []);
  const includeRootDev = options?.includeDevDependencies ?? true;

  const workspaceCache = new Map<string, Map<string, string>>();
  const visitedRealDirs = new Set<string>([safeRealpath(root)]);
  const queuedPairs = new Set<string>();
  const discoveredByRealDir = new Map<string, NativePlatformPackageInfo>();
  const discoveredNames = new Set<string>();
  const queue: Array<{ name: string; fromDir: string }> = [];

  const enqueueDeps = (
    pkgJsonPath: string,
    fromDir: string,
    includeDev: boolean,
  ): void => {
    for (const dep of readPackageDepNamesForDiscovery(pkgJsonPath, includeDev)) {
      const pairKey = `${fromDir}\0${dep}`;
      if (!queuedPairs.has(pairKey)) {
        queuedPairs.add(pairKey);
        queue.push({ name: dep, fromDir });
      }
    }
  };

  enqueueDeps(join(root, 'package.json'), root, includeRootDev);

  while (queue.length > 0) {
    const { name, fromDir } = queue.shift()!;
    const pkgDir =
      resolvePackageDir(fromDir, name, workspaceCache) ??
      resolvePackageDir(root, name, workspaceCache);
    if (!pkgDir) continue;

    const realDir = safeRealpath(pkgDir);
    if (visitedRealDirs.has(realDir)) continue;
    visitedRealDirs.add(realDir);

    const platformDir = join(pkgDir, 'platforms', targetPlatform);
    if (existsSync(platformDir) && statSync(platformDir).isDirectory()) {
      const nativePlatforms = inferPlatformsFromPlatformDirs(pkgDir);
      const hasAndroid = nativePlatforms.includes('android');
      const hasIos = nativePlatforms.includes('ios');

      const androidDir = join(pkgDir, 'platforms', 'android');
      const hasJavaSources =
        hasAndroid &&
        (existsSync(join(androidDir, 'src', 'main', 'java')) ||
          existsSync(join(androidDir, 'java')));
      const hasResources =
        hasAndroid && existsSync(join(androidDir, 'src', 'main', 'resources'));
      const hasIncludeGradle =
        hasAndroid && existsSync(join(androidDir, 'include.gradle'));
      const aarFiles = hasAndroid
        ? discoverAarFilesInPlatformDir(androidDir)
        : [];
      const serviceProviders = hasAndroid
        ? discoverServiceProvidersInPlatformDir(androidDir)
        : {};
      const layoutBackends = serviceProviders[LAYOUT_BACKEND_SPI] ?? [];
      const widgetPlugins = serviceProviders[WIDGET_PLUGIN_SPI] ?? [];
      const iosPayload = hasIos
        ? discoverIosPayloadInPlatformDir(join(pkgDir, 'platforms', 'ios'))
        : EMPTY_IOS_PAYLOAD;

      let kind = classifyPackageKind(name, extraWidgets, extraLayouts);
      if (kind === 'library') {
        if (layoutBackends.length > 0) {
          kind = 'layout';
        } else if (widgetPlugins.length > 0) {
          kind = 'widget';
        }
      }

      if (!discoveredNames.has(name)) {
        discoveredByRealDir.set(realDir, {
          packageName: name,
          rootDir: pkgDir,
          platformDir,
          kind,
          hasAndroid,
          hasIos,
          nativePlatforms,
          hasJavaSources,
          hasResources,
          hasIncludeGradle,
          aarFiles,
          serviceProviders,
          layoutBackends,
          widgetPlugins,
          hasSwiftSources: iosPayload.hasSwiftSources,
          swiftFiles: iosPayload.swiftFiles,
          objcFiles: iosPayload.objcFiles,
          headerFiles: iosPayload.headerFiles,
          podspecFiles: iosPayload.podspecFiles,
          hasPodfile: iosPayload.hasPodfile,
          xcframeworks: iosPayload.xcframeworks,
          hasModuleMap: iosPayload.hasModuleMap,
        });
        discoveredNames.add(name);
      }
    }

    enqueueDeps(join(pkgDir, 'package.json'), pkgDir, false);
  }

  return [...discoveredByRealDir.values()].sort((a, b) =>
    compareAscii(a.packageName, b.packageName),
  );
}

/**
 * Converts discovered native platform packages into a deterministic, machine-independent
 * `WireManifest` (no absolute filesystem paths).
 */
export function buildWireManifestFromPackages(
  targetPlatform: TargetPlatform,
  nativePackages: readonly NativePlatformPackageInfo[],
): WireManifest {
  const sortedPkgs = [...nativePackages].sort((a, b) =>
    compareAscii(a.packageName, b.packageName),
  );

  const backends: WireManifestBackendEntry[] = [];
  const widgetPlugins: WireManifestWidgetPluginEntry[] = [];
  const packages: WireManifestPackageEntry[] = [];

  for (const pkg of sortedPkgs) {
    for (const className of pkg.layoutBackends) {
      backends.push({
        packageName: pkg.packageName,
        className,
        aarFiles: [...pkg.aarFiles],
        hasIncludeGradle: pkg.hasIncludeGradle,
      });
    }
    for (const className of pkg.widgetPlugins) {
      widgetPlugins.push({
        packageName: pkg.packageName,
        className,
        aarFiles: [...pkg.aarFiles],
        hasIncludeGradle: pkg.hasIncludeGradle,
      });
    }
    packages.push({
      packageName: pkg.packageName,
      kind: pkg.kind,
      hasAndroid: pkg.hasAndroid,
      hasIos: pkg.hasIos,
      nativePlatforms: [...pkg.nativePlatforms],
      hasJavaSources: pkg.hasJavaSources,
      hasResources: pkg.hasResources,
      hasIncludeGradle: pkg.hasIncludeGradle,
      aarFiles: [...pkg.aarFiles],
      layoutBackends: [...pkg.layoutBackends],
      widgetPlugins: [...pkg.widgetPlugins],
      serviceProviders: pkg.serviceProviders,
      hasSwiftSources: pkg.hasSwiftSources,
      swiftFiles: [...pkg.swiftFiles],
      objcFiles: [...pkg.objcFiles],
      headerFiles: [...pkg.headerFiles],
      podspecFiles: [...pkg.podspecFiles],
      hasPodfile: pkg.hasPodfile,
      xcframeworks: [...pkg.xcframeworks],
      hasModuleMap: pkg.hasModuleMap,
    });
  }

  backends.sort(
    (a, b) =>
      compareAscii(a.packageName, b.packageName) ||
      compareAscii(a.className, b.className),
  );
  widgetPlugins.sort(
    (a, b) =>
      compareAscii(a.packageName, b.packageName) ||
      compareAscii(a.className, b.className),
  );

  return {
    targetPlatform,
    backends,
    widgetPlugins,
    packages,
  };
}

/**
 * Discovers all native platform packages for `projectRoot` and builds the deterministic
 * `WireManifest` exported by `virtual:ns-experiment/wire-manifest`.
 */
export function buildWireManifest(
  projectRoot: string,
  targetPlatform: TargetPlatform = 'android',
  options?: {
    readonly widgetPackages?: readonly string[];
    readonly layoutPackages?: readonly string[];
    readonly includeDevDependencies?: boolean;
  },
): WireManifest {
  const nativePackages = discoverNativePlatformPackages(
    projectRoot,
    targetPlatform,
    options,
  );
  return buildWireManifestFromPackages(targetPlatform, nativePackages);
}

/**
 * Generates deterministic ESM source code for `virtual:ns-experiment/wire-manifest`.
 */
export function generateWireManifestModuleCode(manifest: WireManifest): string {
  const serializedBackends = JSON.stringify(manifest.backends, null, 2);
  const serializedWidgetPlugins = JSON.stringify(
    manifest.widgetPlugins,
    null,
    2,
  );
  const serializedPackages = JSON.stringify(manifest.packages, null, 2);

  return [
    '// Auto-generated by @ns-experiment/vite-plugin (zero-manifest native wire manifest)',
    `export const targetPlatform = ${JSON.stringify(manifest.targetPlatform)};`,
    `export const backends = Object.freeze(${serializedBackends});`,
    `export const widgetPlugins = Object.freeze(${serializedWidgetPlugins});`,
    `export const packages = Object.freeze(${serializedPackages});`,
    'export const wireManifest = Object.freeze({',
    '  targetPlatform,',
    '  backends,',
    '  widgetPlugins,',
    '  packages,',
    '});',
    'export default wireManifest;',
    '',
  ].join('\n');
}
