import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { analyzeDirectoryCompatibility } from './aot-analyzer.js';
import {
  TARGET_PLATFORMS,
  type NativePlatformPackageInfo,
  type NativePluginRegistryOutput,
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
        // Ignore malformed workspace package.json
        return false;
      }
    };
    try {
      const entries = readdirSync(workspacePackagesDir, {
        withFileTypes: true,
      }).sort((a, b) => compareAscii(a.name, b.name));
      for (const entry of entries) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const wsCandidate = join(workspacePackagesDir, entry.name);
        if (registerWorkspacePkg(wsCandidate)) continue;
        // Support grouped workspaces under `packages/<group>/<pkg>`.
        try {
          const nested = readdirSync(wsCandidate, {
            withFileTypes: true,
          }).sort((a, b) => compareAscii(a.name, b.name));
          for (const sub of nested) {
            if (!sub.isDirectory() && !sub.isSymbolicLink()) continue;
            registerWorkspacePkg(join(wsCandidate, sub.name));
          }
        } catch {
          // Ignore unreadable group directory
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

  let kind = classifyPackageKind(
    name,
    options?.extraWidgets,
    options?.extraLayouts,
  );

  // Honest multi-platform inference: when a package ships native code under
  // `platforms/<os>/`, its directly supported platforms are inferred strictly
  // from those native directories (plus installed companion packages resolved
  // at the project graph level). Generic `"exports"` keys must never claim
  // support for native OSes the package does not ship code for.
  // Exception: `@ns-experiment/compat` (`kind === 'compat'`) is the cross-platform
  // compat TS layer driven by each OS's `host-<os>` package (while optionally
  // bundling Android's Standard layout backend under `platforms/android/`).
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

function isCompanionForPlatform(
  pkg: ResolvedPackageInfo,
  candidate: ResolvedPackageInfo,
  targetPlatform: TargetPlatform,
): boolean {
  if (candidate.name === pkg.name) return false;
  if (!candidate.platforms.includes(targetPlatform)) return false;

  // 1) Naming convention: `<pkg>-<os>` (works for both scoped `@scope/pkg-windows` and unscoped `pkg-linux`)
  if (candidate.name === `${pkg.name}-${targetPlatform}`) {
    return true;
  }

  // 1b) Platform host package (`@ns-experiment/host-<os>`) satisfies compat layer on `<os>`
  if (
    pkg.kind === 'compat' &&
    candidate.name === `@ns-experiment/host-${targetPlatform}`
  ) {
    return true;
  }

  // 2) Shared native widget/backend plugin identifier declared for `targetPlatform`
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

/**
 * Enriches resolved packages with additional platforms provided by installed
 * companion packages (e.g. `@acme/camera-windows`, or a package declaring the
 * same native widget/backend identifier for another OS).
 */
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

const CPP_SOURCE_EXT_RE = /\.(?:cpp|cc|cxx|c|h|hpp|hh|mm|m)$/i;
const NATIVE_LIB_EXT_RE = /\.(?:lib|a|node|so|dll|dylib)$/i;

function toPosixRelative(baseDir: string, fullPath: string): string {
  return relative(baseDir, fullPath).replace(/\\/g, '/');
}

function collectFilesMatching(
  rootDir: string,
  extRe: RegExp,
  options?: { readonly skipDirs?: ReadonlySet<string>; readonly maxDepth?: number },
): string[] {
  if (!existsSync(rootDir)) return [];
  const skip = options?.skipDirs ?? new Set(['node_modules', '.git']);
  const maxDepth = options?.maxDepth ?? 6;
  const found: string[] = [];

  function walk(dir: string, depth: number): void {
    if (depth > maxDepth) return;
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
        if (!skip.has(entry.name)) {
          walk(full, depth + 1);
        }
      } else if (entry.isFile() && extRe.test(entry.name)) {
        found.push(toPosixRelative(rootDir, full));
      }
    }
  }

  walk(rootDir, 0);
  return [...new Set(found)].sort(compareAscii);
}

function discoverXcframeworksInPlatformDir(platformDir: string): string[] {
  if (!existsSync(platformDir)) return [];
  const found = new Set<string>();
  const scanDirs = [platformDir, join(platformDir, 'Frameworks'), join(platformDir, 'libs')];
  for (const dir of scanDirs) {
    if (!existsSync(dir)) continue;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name.toLowerCase().endsWith('.xcframework')) {
          found.add(entry.name);
        }
      }
    } catch {
      // Ignore unreadable dir
    }
  }
  return [...found].sort(compareAscii);
}

function discoverNativeLibrariesForPackage(
  pkgDir: string,
  platformDir: string,
): string[] {
  const found = new Set<string>();
  for (const rel of collectFilesMatching(platformDir, NATIVE_LIB_EXT_RE)) {
    found.add(rel);
  }
  const buildDir = join(pkgDir, 'build');
  if (existsSync(buildDir)) {
    for (const rel of collectFilesMatching(buildDir, NATIVE_LIB_EXT_RE, { maxDepth: 2 })) {
      found.add(`build/${rel}`);
    }
  }
  return [...found].sort(compareAscii);
}

function readSimpleServiceFile(filePath: string): string[] {
  if (!existsSync(filePath)) return [];
  try {
    return [
      ...new Set(
        readFileSync(filePath, 'utf8')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && !line.startsWith('#')),
      ),
    ].sort(compareAscii);
  } catch {
    return [];
  }
}

interface DiscoveredPlatformSymbols {
  readonly layoutBackends: readonly string[];
  readonly widgetPlugins: readonly string[];
  readonly pluginIds: readonly string[];
  readonly serviceProviders: Readonly<Record<string, readonly string[]>>;
}

function discoverCppSymbolsInPlatformDir(
  platformDir: string,
): DiscoveredPlatformSymbols {
  const layoutBackends = new Set<string>();
  const widgetPlugins = new Set<string>();
  const pluginIds = new Set<string>();

  for (const serviceBase of [join(platformDir, 'services'), join(platformDir, 'META-INF', 'services')]) {
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsLayoutBackend')),
      ...readSimpleServiceFile(join(serviceBase, LAYOUT_BACKEND_SPI)),
    ]) {
      layoutBackends.add(cls);
      pluginIds.add(cls);
    }
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsWidgetPlugin')),
      ...readSimpleServiceFile(join(serviceBase, WIDGET_PLUGIN_SPI)),
    ]) {
      widgetPlugins.add(cls);
      pluginIds.add(cls);
    }
  }

  const cppFiles = collectFilesMatching(platformDir, CPP_SOURCE_EXT_RE);
  const widgetMacroRe =
    /\bNS_REGISTER_WIDGET_PLUGIN\s*\(\s*(?:"([^"]+)"\s*,\s*)?([A-Za-z_][A-Za-z0-9_:]*)\s*\)/g;
  const backendMacroRe =
    /\bNS_REGISTER_LAYOUT_BACKEND\s*\(\s*(?:"([^"]+)"\s*,\s*)?([A-Za-z_][A-Za-z0-9_:]*)\s*\)/g;
  const widgetClassRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:final\s*)?:\s*(?:public\s+)?(?:[A-Za-z_][A-Za-z0-9_]*::)*(?:NsDesktopWidgetPlugin|NsWidgetPlugin)\b/g;
  const backendClassRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:final\s*)?:\s*(?:public\s+)?(?:[A-Za-z_][A-Za-z0-9_]*::)*(?:NsLayoutBackend|NsPlatformViewBackend)\b/g;

  for (const rel of cppFiles) {
    let text: string;
    try {
      text = readFileSync(join(platformDir, rel), 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(widgetMacroRe)) {
      if (match[1]) pluginIds.add(match[1]);
      if (match[2]) {
        widgetPlugins.add(match[2]);
        pluginIds.add(match[2]);
      }
    }
    for (const match of text.matchAll(backendMacroRe)) {
      if (match[1]) pluginIds.add(match[1]);
      if (match[2]) {
        layoutBackends.add(match[2]);
        pluginIds.add(match[2]);
      }
    }
    for (const match of text.matchAll(widgetClassRe)) {
      if (match[1]) {
        widgetPlugins.add(match[1]);
        pluginIds.add(match[1]);
      }
    }
    for (const match of text.matchAll(backendClassRe)) {
      if (match[1]) {
        layoutBackends.add(match[1]);
        pluginIds.add(match[1]);
      }
    }
  }

  return {
    layoutBackends: [...layoutBackends].sort(compareAscii),
    widgetPlugins: [...widgetPlugins].sort(compareAscii),
    pluginIds: [...pluginIds].sort(compareAscii),
    serviceProviders: {},
  };
}

function discoverSwiftSymbolsInPlatformDir(
  platformDir: string,
): DiscoveredPlatformSymbols {
  const layoutBackends = new Set<string>();
  const widgetPlugins = new Set<string>();
  const pluginIds = new Set<string>();

  for (const serviceBase of [join(platformDir, 'services'), join(platformDir, 'META-INF', 'services')]) {
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsLayoutBackend')),
      ...readSimpleServiceFile(join(serviceBase, LAYOUT_BACKEND_SPI)),
    ]) {
      layoutBackends.add(cls);
      pluginIds.add(cls);
    }
    for (const cls of [
      ...readSimpleServiceFile(join(serviceBase, 'NsWidgetPlugin')),
      ...readSimpleServiceFile(join(serviceBase, WIDGET_PLUGIN_SPI)),
    ]) {
      widgetPlugins.add(cls);
      pluginIds.add(cls);
    }
  }

  const swiftFiles = collectFilesMatching(platformDir, /\.swift$/i);
  const widgetSwiftRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:[^{]*\bNsWidgetPlugin\b/g;
  const backendSwiftRe =
    /\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:[^{]*\bNsLayoutBackend\b/g;
  const pluginIdPropRe =
    /\b(?:widgetTypeName|pluginId|widgetId)\s*(?::\s*String)?\s*=\s*"([^"]+)"/g;

  for (const rel of swiftFiles) {
    let text: string;
    try {
      text = readFileSync(join(platformDir, rel), 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(widgetSwiftRe)) {
      if (match[1]) {
        widgetPlugins.add(match[1]);
        pluginIds.add(match[1]);
      }
    }
    for (const match of text.matchAll(backendSwiftRe)) {
      if (match[1]) {
        layoutBackends.add(match[1]);
        pluginIds.add(match[1]);
      }
    }
    for (const match of text.matchAll(pluginIdPropRe)) {
      if (match[1]) pluginIds.add(match[1]);
    }
  }

  return {
    layoutBackends: [...layoutBackends].sort(compareAscii),
    widgetPlugins: [...widgetPlugins].sort(compareAscii),
    pluginIds: [...pluginIds].sort(compareAscii),
    serviceProviders: {},
  };
}

function discoverAndroidPluginIdsInPlatformDir(
  platformDir: string,
  serviceProviders: Readonly<Record<string, readonly string[]>>,
): string[] {
  const ids = new Set<string>();
  for (const cls of serviceProviders[LAYOUT_BACKEND_SPI] ?? []) {
    ids.add(cls);
    const simple = cls.split('.').pop();
    if (simple) ids.add(simple);
  }
  for (const cls of serviceProviders[WIDGET_PLUGIN_SPI] ?? []) {
    ids.add(cls);
    const simple = cls.split('.').pop();
    if (simple) ids.add(simple);
  }
  // Also scan Kotlin/Java widget plugin type names (e.g. `override val widgetTypeName = "acme/Camera"`)
  const ktJavaFiles = collectFilesMatching(platformDir, /\.(?:kt|java)$/i);
  const typeNameRe =
    /\b(?:widgetTypeName|pluginId|widgetId)\s*(?::\s*String)?\s*=\s*"([^"]+)"/g;
  for (const rel of ktJavaFiles) {
    try {
      const text = readFileSync(join(platformDir, rel), 'utf8');
      for (const match of text.matchAll(typeNameRe)) {
        if (match[1]) ids.add(match[1]);
      }
    } catch {
      // Ignore unreadable source
    }
  }
  return [...ids].sort(compareAscii);
}

function discoverPlatformNativeSymbols(
  platformDir: string,
  platform: TargetPlatform,
): DiscoveredPlatformSymbols {
  if (platform === 'android') {
    const serviceProviders = discoverServiceProvidersInPlatformDir(platformDir);
    const layoutBackends = serviceProviders[LAYOUT_BACKEND_SPI] ?? [];
    const widgetPlugins = serviceProviders[WIDGET_PLUGIN_SPI] ?? [];
    const pluginIds = discoverAndroidPluginIdsInPlatformDir(
      platformDir,
      serviceProviders,
    );
    return {
      layoutBackends,
      widgetPlugins,
      pluginIds,
      serviceProviders,
    };
  }
  if (platform === 'windows' || platform === 'linux') {
    return discoverCppSymbolsInPlatformDir(platformDir);
  }
  return discoverSwiftSymbolsInPlatformDir(platformDir);
}

/**
 * Zero-manifest recursive discovery of packages in the app's dependency graph across
 * BOTH workspace `packages/*` AND `node_modules/**` that ship native platform code
 * under `platforms/<targetPlatform>/` across all 5 OS targets (`android`, `ios`,
 * `macos`, `windows`, `linux`).
 *
 * Strictly inspects ONLY standard `package.json` dependencies + filesystem conventions:
 * - Android: `META-INF/services/*`, `*.aar`, `include.gradle`, `src/main/java`
 * - Windows / Linux: `CMakeLists.txt`, `.cpp`/`.c`/`.h`, `.lib`/`.a`/`.node`, `<pkg>-<os>` companions
 * - iOS / macOS: `Package.swift`, `*.swift`, `*.xcframework`
 *
 * Cycle-safe and symlink-safe via `realpathSync` deduplication, deterministic sorted order.
 */
export function discoverNativePlatformPackages(
  projectRoot: string,
  targetPlatform: TargetPlatform = 'android',
  options?: {
    readonly widgetPackages?: readonly string[];
    readonly layoutPackages?: readonly string[];
    readonly includeDevDependencies?: boolean;
    readonly includeWorkspacePackages?: boolean;
  },
): NativePlatformPackageInfo[] {
  const root = resolve(projectRoot);
  const extraWidgets = new Set(options?.widgetPackages ?? []);
  const extraLayouts = new Set(options?.layoutPackages ?? []);
  const includeRootDev = options?.includeDevDependencies ?? true;
  const includeWorkspacePackages = options?.includeWorkspacePackages ?? false;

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

  if (includeWorkspacePackages) {
    const workspacePackagesDir = join(root, 'packages');
    if (existsSync(workspacePackagesDir)) {
      const enqueueWorkspacePkg = (candidateDir: string): boolean => {
        const pkgJsonPath = join(candidateDir, 'package.json');
        if (!existsSync(pkgJsonPath)) return false;
        try {
          const parsed = JSON.parse(
            readFileSync(pkgJsonPath, 'utf8'),
          ) as RawPackageJson;
          if (typeof parsed.name === 'string') {
            const pairKey = `${root}\0${parsed.name}`;
            if (!queuedPairs.has(pairKey)) {
              queuedPairs.add(pairKey);
              queue.push({ name: parsed.name, fromDir: root });
            }
          }
          return true;
        } catch {
          // Ignore malformed workspace package.json
          return false;
        }
      };
      try {
        const entries = readdirSync(workspacePackagesDir, {
          withFileTypes: true,
        }).sort((a, b) => compareAscii(a.name, b.name));
        for (const entry of entries) {
          if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
          const entryDir = join(workspacePackagesDir, entry.name);
          if (enqueueWorkspacePkg(entryDir)) continue;
          try {
            const nested = readdirSync(entryDir, {
              withFileTypes: true,
            }).sort((a, b) => compareAscii(a.name, b.name));
            for (const sub of nested) {
              if (!sub.isDirectory() && !sub.isSymbolicLink()) continue;
              enqueueWorkspacePkg(join(entryDir, sub.name));
            }
          } catch {
            // Ignore unreadable group directory
          }
        }
      } catch {
        // Ignore unreadable workspace directory
      }
    }
  }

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
      const hasMacos = nativePlatforms.includes('macos');
      const hasWindows = nativePlatforms.includes('windows');
      const hasLinux = nativePlatforms.includes('linux');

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
      const androidServiceProviders = hasAndroid
        ? discoverServiceProvidersInPlatformDir(androidDir)
        : {};

      const isDesktopTarget =
        targetPlatform === 'windows' || targetPlatform === 'linux';
      const isAppleTarget =
        targetPlatform === 'ios' || targetPlatform === 'macos';

      const hasCMakeLists =
        isDesktopTarget && existsSync(join(platformDir, 'CMakeLists.txt'));
      const nativeSources = isDesktopTarget
        ? collectFilesMatching(platformDir, CPP_SOURCE_EXT_RE)
        : [];
      const nativeLibraries = isDesktopTarget
        ? discoverNativeLibrariesForPackage(pkgDir, platformDir)
        : [];

      const hasPackageSwift =
        isAppleTarget && existsSync(join(platformDir, 'Package.swift'));
      const swiftSources = isAppleTarget
        ? collectFilesMatching(platformDir, /\.swift$/i).filter(
            (rel) => rel !== 'Package.swift',
          )
        : [];
      const xcframeworks = isAppleTarget
        ? discoverXcframeworksInPlatformDir(platformDir)
        : [];

      const targetSymbols = discoverPlatformNativeSymbols(
        platformDir,
        targetPlatform,
      );
      const serviceProviders =
        targetPlatform === 'android'
          ? targetSymbols.serviceProviders
          : androidServiceProviders;
      const layoutBackends = targetSymbols.layoutBackends;
      const widgetPlugins = targetSymbols.widgetPlugins;

      const companionSuffix = `-${targetPlatform}`;
      const companionOf =
        name.endsWith(companionSuffix) &&
        name.length > companionSuffix.length
          ? name.slice(0, -companionSuffix.length)
          : undefined;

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
          hasMacos,
          hasWindows,
          hasLinux,
          nativePlatforms,
          hasJavaSources,
          hasResources,
          hasIncludeGradle,
          aarFiles,
          hasCMakeLists,
          nativeSources,
          nativeLibraries,
          hasPackageSwift,
          swiftSources,
          xcframeworks,
          ...(companionOf ? { companionOf } : {}),
          serviceProviders,
          layoutBackends,
          widgetPlugins,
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
      hasMacos: pkg.hasMacos,
      hasWindows: pkg.hasWindows,
      hasLinux: pkg.hasLinux,
      nativePlatforms: [...pkg.nativePlatforms],
      hasJavaSources: pkg.hasJavaSources,
      hasResources: pkg.hasResources,
      hasIncludeGradle: pkg.hasIncludeGradle,
      aarFiles: [...pkg.aarFiles],
      hasCMakeLists: pkg.hasCMakeLists,
      nativeSources: [...pkg.nativeSources],
      nativeLibraries: [...pkg.nativeLibraries],
      hasPackageSwift: pkg.hasPackageSwift,
      swiftSources: [...pkg.swiftSources],
      xcframeworks: [...pkg.xcframeworks],
      ...(pkg.companionOf ? { companionOf: pkg.companionOf } : {}),
      layoutBackends: [...pkg.layoutBackends],
      widgetPlugins: [...pkg.widgetPlugins],
      serviceProviders: pkg.serviceProviders,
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
 * Deterministic build-time native plugin registry emitter across all 5 OS targets:
 * - `android`: emits merged `META-INF/services/*` SPI files
 * - `windows` / `linux`: emits C++17 `ns_native_plugin_registry.generated.h` (+ CMake snippet)
 * - `ios` / `macos`: emits Swift `NsNativePluginRegistry.generated.swift`
 *
 * Strictly zero absolute host paths; identical input manifests produce byte-identical output.
 */
export function emitNativePluginRegistry(
  manifest: WireManifest,
  targetPlatform: TargetPlatform = manifest.targetPlatform,
): NativePluginRegistryOutput {
  const sortedBackends = [...manifest.backends].sort(
    (a, b) =>
      compareAscii(a.packageName, b.packageName) ||
      compareAscii(a.className, b.className),
  );
  const sortedWidgets = [...manifest.widgetPlugins].sort(
    (a, b) =>
      compareAscii(a.packageName, b.packageName) ||
      compareAscii(a.className, b.className),
  );
  const sortedPackages = [...manifest.packages].sort((a, b) =>
    compareAscii(a.packageName, b.packageName),
  );

  if (targetPlatform === 'android') {
    const mergedServices = new Map<string, Set<string>>();
    const addService = (spi: string, cls: string): void => {
      let set = mergedServices.get(spi);
      if (!set) {
        set = new Set();
        mergedServices.set(spi, set);
      }
      set.add(cls);
    };

    for (const b of sortedBackends) addService(LAYOUT_BACKEND_SPI, b.className);
    for (const w of sortedWidgets) addService(WIDGET_PLUGIN_SPI, w.className);
    for (const pkg of sortedPackages) {
      for (const [spi, impls] of Object.entries(pkg.serviceProviders)) {
        for (const cls of impls) addService(spi, cls);
      }
    }

    const files: Record<string, string> = {};
    const sortedSpis = [...mergedServices.keys()].sort(compareAscii);
    const sections: string[] = [];
    for (const spi of sortedSpis) {
      const lines = [...mergedServices.get(spi)!].sort(compareAscii);
      const content = `${lines.join('\n')}\n`;
      const relPath = `META-INF/services/${spi}`;
      files[relPath] = content;
      sections.push(`# ${relPath}\n${content}`);
    }

    return {
      targetPlatform,
      format: 'meta-inf-services',
      files,
      code: sections.join('\n'),
    };
  }

  if (targetPlatform === 'windows' || targetPlatform === 'linux') {
    const headerLines: string[] = [
      '// Auto-generated by @ns-experiment/vite-plugin (zero-manifest native plugin registry)',
      `// Target platform: ${targetPlatform}`,
      '#pragma once',
      '',
      '#include <cstddef>',
      '',
      'namespace ns::generated {',
      '',
      'struct NativePluginDescriptor {',
      '  const char* package_name;',
      '  const char* symbol_name;',
      '};',
      '',
      `inline constexpr std::size_t kLayoutBackendCount = ${sortedBackends.length}u;`,
      `inline constexpr std::size_t kWidgetPluginCount = ${sortedWidgets.length}u;`,
      '',
    ];

    if (sortedBackends.length > 0) {
      headerLines.push('inline constexpr NativePluginDescriptor kLayoutBackends[] = {');
      for (const b of sortedBackends) {
        headerLines.push(
          `  { ${JSON.stringify(b.packageName)}, ${JSON.stringify(b.className)} },`,
        );
      }
      headerLines.push('};', '');
    } else {
      headerLines.push('inline constexpr const NativePluginDescriptor* kLayoutBackends = nullptr;', '');
    }

    if (sortedWidgets.length > 0) {
      headerLines.push('inline constexpr NativePluginDescriptor kWidgetPlugins[] = {');
      for (const w of sortedWidgets) {
        headerLines.push(
          `  { ${JSON.stringify(w.packageName)}, ${JSON.stringify(w.className)} },`,
        );
      }
      headerLines.push('};', '');
    } else {
      headerLines.push('inline constexpr const NativePluginDescriptor* kWidgetPlugins = nullptr;', '');
    }

    // Forward-declare C factory hooks for each discovered symbol
    for (const b of sortedBackends) {
      const fn = `ns_create_layout_backend_${b.className.replace(/[^A-Za-z0-9_]/g, '_')}`;
      headerLines.push(`extern "C" void* ${fn}();`);
    }
    for (const w of sortedWidgets) {
      const fn = `ns_create_widget_plugin_${w.className.replace(/[^A-Za-z0-9_]/g, '_')}`;
      headerLines.push(`extern "C" void* ${fn}();`);
    }
    if (sortedBackends.length > 0 || sortedWidgets.length > 0) {
      headerLines.push('');
    }

    headerLines.push(
      'template <typename Registry>',
      'inline void registerAllNativePlugins(Registry& registry) {',
    );
    for (const b of sortedBackends) {
      const fn = `ns_create_layout_backend_${b.className.replace(/[^A-Za-z0-9_]/g, '_')}`;
      headerLines.push(
        `  registry.registerLayoutBackend(${JSON.stringify(b.packageName)}, ${JSON.stringify(b.className)}, ${fn});`,
      );
    }
    for (const w of sortedWidgets) {
      const fn = `ns_create_widget_plugin_${w.className.replace(/[^A-Za-z0-9_]/g, '_')}`;
      headerLines.push(
        `  registry.registerWidgetPlugin(${JSON.stringify(w.packageName)}, ${JSON.stringify(w.className)}, ${fn});`,
      );
    }
    headerLines.push('}', '', '} // namespace ns::generated', '');

    const cmakeLines: string[] = [
      '# Auto-generated by @ns-experiment/vite-plugin (zero-manifest native plugin CMake manifest)',
      `# Target platform: ${targetPlatform}`,
      `set(NS_NATIVE_PLUGIN_PACKAGES`,
      ...sortedPackages.map((p) => `  ${JSON.stringify(p.packageName)}`),
      ')',
      'set(NS_NATIVE_PLUGIN_LIBRARIES',
      ...sortedPackages.flatMap((p) =>
        p.nativeLibraries.map((lib) => `  ${JSON.stringify(`${p.packageName}:${lib}`)}`),
      ),
      ')',
      '',
    ];

    const headerCode = headerLines.join('\n');
    const cmakeCode = cmakeLines.join('\n');
    return {
      targetPlatform,
      format: 'cpp',
      files: {
        'ns_native_plugin_registry.generated.h': headerCode,
        'ns_native_plugins.generated.cmake': cmakeCode,
      },
      code: headerCode,
    };
  }

  // iOS / macOS Swift registry
  const swiftLines: string[] = [
    '// Auto-generated by @ns-experiment/vite-plugin (zero-manifest native plugin registry)',
    `// Target platform: ${targetPlatform}`,
    'import Foundation',
    '',
    'public enum NsGeneratedPluginRegistry {',
    `  public static let targetPlatform: String = ${JSON.stringify(targetPlatform)}`,
    '  public static let packageNames: [String] = [',
    ...sortedPackages.map((p) => `    ${JSON.stringify(p.packageName)},`),
    '  ]',
    '  public static let layoutBackendNames: [String] = [',
    ...sortedBackends.map((b) => `    ${JSON.stringify(b.className)},`),
    '  ]',
    '  public static let widgetPluginNames: [String] = [',
    ...sortedWidgets.map((w) => `    ${JSON.stringify(w.className)},`),
    '  ]',
    '',
    '  public static func registerAll(',
    '    registerBackend: (String, AnyObject) -> Void,',
    '    registerWidget: (String, AnyObject) -> Void',
    '  ) {',
    ...sortedBackends.map(
      (b) => `    registerBackend(${JSON.stringify(b.packageName)}, ${b.className}())`,
    ),
    ...sortedWidgets.map(
      (w) => `    registerWidget(${JSON.stringify(w.packageName)}, ${w.className}())`,
    ),
    '  }',
    '}',
    '',
  ];
  const swiftCode = swiftLines.join('\n');
  return {
    targetPlatform,
    format: 'swift',
    files: {
      'NsNativePluginRegistry.generated.swift': swiftCode,
    },
    code: swiftCode,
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
    readonly includeWorkspacePackages?: boolean;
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
