import { dirname, resolve } from 'node:path';
import type { Plugin, ResolvedConfig, UserConfig } from 'vite';
import {
  analyzeSourceCompatibility,
  extractPackageNameFromSpecifier,
  extractStaticImports,
  mergeAotCompatibilityResults,
} from './aot-analyzer.js';
import {
  COMPAT_PACKAGE,
  LEGACY_CORE_PACKAGE,
  createLegacyCompatAliases,
  detectLegacyCompatUsage,
} from './compat-alias.js';
import {
  CssParityError,
  checkCssParity,
  type CssParityDiagnostic,
} from './css-parity.js';
import {
  RESOLVED_VIRTUAL_WIRE_MANIFEST_ID,
  VIRTUAL_WIRE_MANIFEST_ID,
  buildWireManifest,
  discoverNativePlatformPackages,
  generateWireManifestModuleCode,
  resolvePlatformSuffixedFile,
  resolveProjectDependencies,
  validatePlatformSupport,
} from './platform-inference.js';
import {
  buildRegistrySnapshot,
  generateRegistryModuleCode,
  RESOLVED_VIRTUAL_REGISTRY_ID,
  scanAppImports,
  VIRTUAL_REGISTRY_ID,
} from './registry.js';
import type {
  AotCompatibilityResult,
  LegacyCompatDetectionResult,
  NativePlatformPackageInfo,
  NsExperimentPluginOptions,
  RegistrySnapshot,
  ResolvedPackageInfo,
  WireManifest,
} from './types.js';

export interface NsExperimentPluginInstance extends Plugin {
  /** Exposes the latest computed registry snapshot for tooling & tests. */
  getRegistrySnapshot(): RegistrySnapshot;
  /** Exposes all zero-manifest resolved dependencies from package.json. */
  getResolvedDependencies(): ReadonlyMap<string, ResolvedPackageInfo>;
  /** Discovers all packages in the dependency graph providing `platforms/<platform>/`. */
  getNativePlatformPackages(): readonly NativePlatformPackageInfo[];
  /** Builds the deterministic wire manifest exposed by `virtual:ns-experiment/wire-manifest`. */
  getWireManifest(): WireManifest;
  /** Returns whether `@nativescript/core` -> `@ns-experiment/compat` auto-aliasing is enabled. */
  isCompatAliasEnabled(): boolean;
  /** Exposes the detailed legacy compat detection result. */
  getLegacyCompatDetection(): LegacyCompatDetectionResult;
  /** Exposes CSS parity diagnostics collected against `hostCapabilities`. */
  getCssParityDiagnostics(): readonly CssParityDiagnostic[];
}

/**
 * Zero-manifest NativeScript Experiment Vite plugin:
 * - Resolves platform conditions via standard `package.json` `"exports"` and `*.<platform>.*` files.
 * - Infers platform support from `"exports"`, platform-suffixed files, and `platforms/<os>` dirs.
 * - Detects AOT vs N-API compatibility via static import/source analysis.
 * - Assigns deterministic opcodes (0xA0 View, 0xA1 Text, 0xA2 Image, 0xA3..0xFF sorted plugins).
 * - Emits `virtual:ns-experiment/registry` containing ONLY widgets/layouts/compat actually imported.
 */
export function nsExperimentPlugin(
  options: NsExperimentPluginOptions,
): NsExperimentPluginInstance {
  const targetPlatform = options.platform;
  const strictPlatformCheck = options.strictPlatformCheck ?? true;
  const compatAliasTarget = options.compatAliasTarget ?? COMPAT_PACKAGE;
  const cssParityMode = options.cssParity ?? 'warn';
  const hostCapabilities = options.hostCapabilities ?? null;
  const reportPartialCss = options.reportPartialCss ?? false;
  const cssParityDiagnostics: CssParityDiagnostic[] = [];
  const extraWidgets = new Set(options.widgetPackages ?? []);
  const extraLayouts = new Set(options.layoutPackages ?? []);

  let projectRoot = options.root ? resolve(options.root) : process.cwd();
  let resolvedDependencies = new Map<string, ResolvedPackageInfo>();
  const liveImportedPackages = new Set<string>();
  const liveAotResults = new Map<string, AotCompatibilityResult>();
  let preScanned = false;
  let legacyCompatDetection: LegacyCompatDetectionResult | null = null;

  function ensureLegacyCompatDetected(): LegacyCompatDetectionResult {
    if (legacyCompatDetection === null) {
      ensureDependenciesLoaded();
      legacyCompatDetection = detectLegacyCompatUsage(projectRoot, {
        ...(options.entries ? { entries: options.entries } : {}),
        resolvedDependencies,
      });
    }
    return legacyCompatDetection;
  }

  function ensureDependenciesLoaded(): void {
    if (resolvedDependencies.size === 0) {
      resolvedDependencies = resolveProjectDependencies(projectRoot, {
        ...(options.widgetPackages
          ? { widgetPackages: options.widgetPackages }
          : {}),
        ...(options.layoutPackages
          ? { layoutPackages: options.layoutPackages }
          : {}),
      });
    }
  }

  function ensurePreScannedIfEmpty(): void {
    if (!preScanned && liveImportedPackages.size === 0) {
      preScanned = true;
      const scan = scanAppImports(projectRoot, options.entries, targetPlatform);
      for (const pkg of scan.importedPackages) {
        liveImportedPackages.add(pkg);
      }
      if (scan.scannedFiles.length > 0) {
        liveAotResults.set('__prescan__', scan.aotCompatibility);
      }
    }
  }

  function computeSnapshot(): RegistrySnapshot {
    ensureDependenciesLoaded();
    ensurePreScannedIfEmpty();
    const mergedAppAot = mergeAotCompatibilityResults([
      ...liveAotResults.values(),
    ]);
    return buildRegistrySnapshot({
      targetPlatform,
      resolvedDependencies,
      importedPackages: liveImportedPackages,
      appAotCompatibility: mergedAppAot,
      extraWidgets,
      extraLayouts,
      strictPlatformCheck,
    });
  }

  function computeWireManifest(): WireManifest {
    return buildWireManifest(projectRoot, targetPlatform, {
      ...(options.widgetPackages
        ? { widgetPackages: options.widgetPackages }
        : {}),
      ...(options.layoutPackages
        ? { layoutPackages: options.layoutPackages }
        : {}),
    });
  }

  const plugin: NsExperimentPluginInstance = {
    name: '@ns-experiment/vite-plugin',
    enforce: 'pre',

    config(userConfig: UserConfig): UserConfig {
      if (!options.root && userConfig.root) {
        projectRoot = resolve(userConfig.root);
        resolvedDependencies = new Map();
        legacyCompatDetection = null;
      }

      const existingConditions = userConfig.resolve?.conditions ?? [];
      const conditions = [
        targetPlatform,
        ...existingConditions.filter((c) => c !== targetPlatform),
      ];

      const compatCheck = ensureLegacyCompatDetected();
      if (!compatCheck.needsCompatAlias) {
        return {
          resolve: {
            conditions,
          },
        };
      }

      return {
        resolve: {
          conditions,
          alias: createLegacyCompatAliases(compatAliasTarget),
        },
      };
    },

    configResolved(config: ResolvedConfig): void {
      projectRoot = options.root ? resolve(options.root) : resolve(config.root);
      resolvedDependencies = resolveProjectDependencies(projectRoot, {
        ...(options.widgetPackages
          ? { widgetPackages: options.widgetPackages }
          : {}),
        ...(options.layoutPackages
          ? { layoutPackages: options.layoutPackages }
          : {}),
      });
      liveImportedPackages.clear();
      liveAotResults.clear();
      preScanned = false;
      legacyCompatDetection = null;
      ensureLegacyCompatDetected();

      // Pre-scan explicit entries (if configured) so platform mismatches fail fast
      if (options.entries && options.entries.length > 0) {
        const scan = scanAppImports(projectRoot, options.entries, targetPlatform);
        preScanned = true;
        for (const pkg of scan.importedPackages) {
          liveImportedPackages.add(pkg);
        }
        liveAotResults.set('__prescan__', scan.aotCompatibility);

        if (strictPlatformCheck) {
          const activeDeps: ResolvedPackageInfo[] = [];
          for (const pkg of scan.importedPackages) {
            const info = resolvedDependencies.get(pkg);
            if (info) activeDeps.push(info);
          }
          validatePlatformSupport(
            activeDeps,
            targetPlatform,
            resolvedDependencies.values(),
          );
        }
      }
    },

    resolveId(source: string, importer: string | undefined): string | null {
      if (source === VIRTUAL_REGISTRY_ID) {
        return RESOLVED_VIRTUAL_REGISTRY_ID;
      }
      if (source === VIRTUAL_WIRE_MANIFEST_ID) {
        return RESOLVED_VIRTUAL_WIRE_MANIFEST_ID;
      }

      // Track package imports
      const pkgName = extractPackageNameFromSpecifier(source);
      if (pkgName) {
        ensureDependenciesLoaded();
        liveImportedPackages.add(pkgName);
        if (
          pkgName === LEGACY_CORE_PACKAGE &&
          ensureLegacyCompatDetected().needsCompatAlias
        ) {
          liveImportedPackages.add(COMPAT_PACKAGE);
        }
        if (strictPlatformCheck) {
          const info = resolvedDependencies.get(pkgName);
          if (info) {
            validatePlatformSupport(
              [info],
              targetPlatform,
              resolvedDependencies.values(),
            );
          }
        }
      }

      // Resolve platform-suffixed relative files (e.g. ./host -> ./host.android.ts)
      if (importer && source.startsWith('.')) {
        const cleanImporter = importer.split('?')[0] ?? importer;
        const basePath = resolve(dirname(cleanImporter), source);
        const suffixed = resolvePlatformSuffixedFile(basePath, targetPlatform);
        if (suffixed) {
          return suffixed;
        }
      }

      return null;
    },

    transform(code: string, id: string): null {
      const cleanId = id.split('?')[0] ?? id;
      const lowerCleanId = cleanId.toLowerCase();
      if (
        lowerCleanId.endsWith('.css') &&
        !id.startsWith('\0') &&
        !id.includes('node_modules') &&
        hostCapabilities &&
        cssParityMode !== 'off'
      ) {
        const diags = checkCssParity(code, targetPlatform, hostCapabilities, {
          filePath: cleanId,
          reportPartial: reportPartialCss,
        });
        if (diags.length > 0) {
          cssParityDiagnostics.push(...diags);
          if (cssParityMode === 'strict') {
            throw new CssParityError(diags);
          }
          for (const d of diags) {
            console.warn(`${cleanId}: ${d.message}`);
          }
        }
        return null;
      }
      if (
        id.startsWith('\0') ||
        id.includes('node_modules') ||
        lowerCleanId.endsWith('.json') ||
        lowerCleanId.endsWith('.css') ||
        lowerCleanId.endsWith('.xml')
      ) {
        return null;
      }

      const aotResult = analyzeSourceCompatibility(code, cleanId);
      liveAotResults.set(cleanId, aotResult);

      for (const spec of extractStaticImports(code)) {
        const pkgName = extractPackageNameFromSpecifier(spec);
        if (pkgName) {
          liveImportedPackages.add(pkgName);
        }
      }

      return null;
    },

    load(id: string): string | null {
      if (id === RESOLVED_VIRTUAL_REGISTRY_ID) {
        const snapshot = computeSnapshot();
        return generateRegistryModuleCode(snapshot);
      }
      if (id === RESOLVED_VIRTUAL_WIRE_MANIFEST_ID) {
        return generateWireManifestModuleCode(computeWireManifest());
      }
      return null;
    },

    getRegistrySnapshot(): RegistrySnapshot {
      return computeSnapshot();
    },

    getResolvedDependencies(): ReadonlyMap<string, ResolvedPackageInfo> {
      ensureDependenciesLoaded();
      return resolvedDependencies;
    },

    getNativePlatformPackages(): readonly NativePlatformPackageInfo[] {
      return discoverNativePlatformPackages(projectRoot, targetPlatform, {
        ...(options.widgetPackages
          ? { widgetPackages: options.widgetPackages }
          : {}),
        ...(options.layoutPackages
          ? { layoutPackages: options.layoutPackages }
          : {}),
      });
    },

    getWireManifest(): WireManifest {
      return computeWireManifest();
    },

    isCompatAliasEnabled(): boolean {
      return ensureLegacyCompatDetected().needsCompatAlias;
    },

    getLegacyCompatDetection(): LegacyCompatDetectionResult {
      return ensureLegacyCompatDetected();
    },

    getCssParityDiagnostics(): readonly CssParityDiagnostic[] {
      return [...cssParityDiagnostics];
    },
  };

  return plugin;
}
