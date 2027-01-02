import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type {
  NativePlatformPackageInfo,
  TargetPlatform,
  WireManifest,
  WireManifestBackendEntry,
  WireManifestPackageEntry,
  WireManifestWidgetPluginEntry,
} from '../types.js';
import {
  discoverAarFilesInPlatformDir,
  discoverNativeLibrariesForPackage,
  discoverPlatformNativeSymbols,
  discoverServiceProvidersInPlatformDir,
  discoverXcframeworksInPlatformDir,
} from './native-symbols.js';
import {
  classifyPackageKind,
  inferPlatformsFromPlatformDirs,
  resolvePackageDir,
} from './package-signals.js';
import {
  CPP_SOURCE_EXT_RE,
  collectFilesMatching,
  compareAscii,
  readPackageDepNamesForDiscovery,
  safeRealpath,
  type RawPackageJson,
} from './utils.js';

/**
 * Zero-manifest recursive discovery of packages in the app's dependency graph across
 * BOTH workspace `packages/*` AND `node_modules/**` that ship native platform code
 * under `platforms/<targetPlatform>/` across all 5 OS targets (`android`, `ios`,
 * `macos`, `windows`, `linux`).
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
          return false;
        }
      };
      const walkEnqueue = (dir: string, depth: number): void => {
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
          const entryDir = join(dir, entry.name);
          if (enqueueWorkspacePkg(entryDir)) continue;
          walkEnqueue(entryDir, depth + 1);
        }
      };
      walkEnqueue(workspacePackagesDir, 1);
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
      const serviceProviders: Readonly<Record<string, readonly string[]>> =
        targetPlatform === 'android'
          ? targetSymbols.serviceProviders
          : isAppleTarget
            ? { ...androidServiceProviders, ...targetSymbols.serviceProviders }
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
