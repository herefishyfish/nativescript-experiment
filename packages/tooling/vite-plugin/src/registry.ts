import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import {
  analyzeSourceCompatibility,
  extractPackageNameFromSpecifier,
  extractStaticImports,
  mergeAotCompatibilityResults,
} from './aot-analyzer.js';
import { assignDeterministicOpcodes } from './opcodes.js';
import {
  classifyPackageKind,
  resolvePlatformSuffixedFile,
  validatePlatformSupport,
} from './platform-inference.js';
import type {
  AotCompatibilityReason,
  AotCompatibilityResult,
  LayoutRegistryEntry,
  RegistrySnapshot,
  ResolvedPackageInfo,
  TargetPlatform,
  WidgetRegistryEntry,
} from './types.js';

export const VIRTUAL_REGISTRY_ID = 'virtual:ns-experiment/registry';
export const RESOLVED_VIRTUAL_REGISTRY_ID = '\0virtual:ns-experiment/registry';

const LOCAL_EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs'];
const PLATFORM_SUFFIX_RE =
  /\.(android|ios|macos|windows|linux)\.(?:ts|tsx|mts|js|jsx|mjs)$/i;

function isOtherPlatformSuffixedFile(
  fileName: string,
  targetPlatform?: TargetPlatform,
): boolean {
  if (!targetPlatform) return false;
  const match = PLATFORM_SUFFIX_RE.exec(fileName);
  return Boolean(match && match[1] && match[1].toLowerCase() !== targetPlatform);
}

function resolveLocalImport(
  fromFile: string,
  specifier: string,
  targetPlatform?: TargetPlatform,
): string | null {
  const base = resolve(dirname(fromFile), specifier);
  if (targetPlatform) {
    const suffixed = resolvePlatformSuffixedFile(base, targetPlatform);
    if (suffixed) return suffixed;
  }
  const candidates: string[] = [base];
  if (base.endsWith('.js')) {
    candidates.push(`${base.slice(0, -3)}.ts`, `${base.slice(0, -3)}.tsx`);
  }
  for (const ext of LOCAL_EXTENSIONS) {
    candidates.push(`${base}${ext}`);
    candidates.push(join(base, `index${ext}`));
  }
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

export interface AppImportScanResult {
  readonly importedPackages: ReadonlySet<string>;
  readonly aotCompatibility: AotCompatibilityResult;
  readonly scannedFiles: readonly string[];
}

/**
 * Walks local static imports starting from `entryFiles` (or all source files under
 * `projectRoot/src` if `entryFiles` is omitted) to determine the exact set of
 * external packages actually referenced by the app and their AOT compatibility.
 */
export function scanAppImports(
  projectRoot: string,
  entryFiles?: readonly string[],
  targetPlatform?: TargetPlatform,
): AppImportScanResult {
  const visitedFiles = new Set<string>();
  const importedPackages = new Set<string>();
  const aotResults: AotCompatibilityResult[] = [];
  const queue: string[] = [];

  if (entryFiles && entryFiles.length > 0) {
    for (const entry of entryFiles) {
      const full = resolve(projectRoot, entry);
      if (existsSync(full) && statSync(full).isFile()) {
        queue.push(full);
      }
    }
  } else {
    const srcDir = join(resolve(projectRoot), 'src');
    const rootDir = existsSync(srcDir) && statSync(srcDir).isDirectory()
      ? srcDir
      : resolve(projectRoot);

    const walk = (dir: string): void => {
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
          if (
            entry.name !== 'node_modules' &&
            entry.name !== 'dist' &&
            entry.name !== 'platforms' &&
            entry.name !== 'tests'
          ) {
            walk(full);
          }
        } else if (entry.isFile()) {
          const ext = extname(entry.name);
          if (
            LOCAL_EXTENSIONS.includes(ext) &&
            !entry.name.endsWith('.d.ts') &&
            !entry.name.endsWith('.spec.ts') &&
            !entry.name.endsWith('.test.ts') &&
            !isOtherPlatformSuffixedFile(entry.name, targetPlatform)
          ) {
            queue.push(full);
          }
        }
      }
    };
    walk(rootDir);
  }

  while (queue.length > 0) {
    const file = queue.shift()!;
    if (visitedFiles.has(file)) continue;
    visitedFiles.add(file);

    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      continue;
    }

    aotResults.push(analyzeSourceCompatibility(source, file));

    for (const spec of extractStaticImports(source)) {
      if (spec.startsWith('.')) {
        const local = resolveLocalImport(file, spec, targetPlatform);
        if (local && !visitedFiles.has(local)) {
          queue.push(local);
        }
      } else {
        const pkg = extractPackageNameFromSpecifier(spec);
        if (pkg) {
          importedPackages.add(pkg);
        }
      }
    }
  }

  return {
    importedPackages,
    aotCompatibility: mergeAotCompatibilityResults(aotResults),
    scannedFiles: [...visitedFiles].sort(),
  };
}

export interface BuildRegistrySnapshotInput {
  readonly targetPlatform: TargetPlatform;
  readonly resolvedDependencies: ReadonlyMap<string, ResolvedPackageInfo>;
  readonly importedPackages: ReadonlySet<string>;
  readonly appAotCompatibility?: AotCompatibilityResult;
  readonly extraWidgets?: ReadonlySet<string>;
  readonly extraLayouts?: ReadonlySet<string>;
  readonly strictPlatformCheck?: boolean;
}

/**
 * Builds the minimal `RegistrySnapshot` containing ONLY the widgets, layout
 * engines, and compat adapters actually imported by the app.
 */
export function buildRegistrySnapshot(
  input: BuildRegistrySnapshotInput,
): RegistrySnapshot {
  const {
    targetPlatform,
    resolvedDependencies,
    importedPackages,
    extraWidgets,
    extraLayouts,
    strictPlatformCheck = true,
  } = input;

  const activeWidgetPkgs: ResolvedPackageInfo[] = [];
  const activeLayoutPkgs: ResolvedPackageInfo[] = [];
  const activeCompatPkgNames = new Set<string>();
  const aotChecks: AotCompatibilityResult[] = [];

  if (input.appAotCompatibility) {
    aotChecks.push(input.appAotCompatibility);
  }

  const sortedImported = [...importedPackages].sort();

  for (const pkgName of sortedImported) {
    const resolved = resolvedDependencies.get(pkgName);
    const kind =
      resolved?.kind ?? classifyPackageKind(pkgName, extraWidgets, extraLayouts);

    if (resolved && strictPlatformCheck) {
      validatePlatformSupport(
        [resolved],
        targetPlatform,
        resolvedDependencies.values(),
      );
    }

    if (resolved) {
      aotChecks.push(resolved.aotCompatibility);
    }

    if (kind === 'widget') {
      activeWidgetPkgs.push(
        resolved ?? {
          name: pkgName,
          version: '0.0.0',
          rootDir: '',
          kind: 'widget',
          platforms: [targetPlatform],
          isUniversal: false,
          signals: {
            exportsConditions: [],
            suffixedFiles: [],
            platformDirs: [],
            hasDefaultExport: true,
          },
          aotCompatibility: {
            compatible: true,
            recommendedMode: 'aot',
            usesLegacyCore: false,
            importedNsExperimentPackages: [],
            reasons: [],
          },
        },
      );
    } else if (kind === 'layout') {
      activeLayoutPkgs.push(
        resolved ?? {
          name: pkgName,
          version: '0.0.0',
          rootDir: '',
          kind: 'layout',
          platforms: [targetPlatform],
          isUniversal: false,
          signals: {
            exportsConditions: [],
            suffixedFiles: [],
            platformDirs: [],
            hasDefaultExport: true,
          },
          aotCompatibility: {
            compatible: true,
            recommendedMode: 'aot',
            usesLegacyCore: false,
            importedNsExperimentPackages: [],
            reasons: [],
          },
        },
      );
    } else if (kind === 'compat' || kind === 'legacy-core') {
      activeCompatPkgNames.add(pkgName);
      if (kind === 'legacy-core' && !resolved) {
        aotChecks.push({
          compatible: false,
          recommendedMode: 'napi',
          usesLegacyCore: true,
          importedNsExperimentPackages: [],
          reasons: [
            {
              code: 'legacy-nativescript-core',
              message:
                'Imports legacy "@nativescript/core", enabling compat shim in N-API mode.',
            },
          ],
        });
      }
    }
  }

  const mergedAot = mergeAotCompatibilityResults(aotChecks);
  const opcodes = assignDeterministicOpcodes(
    activeWidgetPkgs.map((pkg) => pkg.name),
  );

  const widgets: WidgetRegistryEntry[] = activeWidgetPkgs
    .map((pkg) => ({
      packageName: pkg.name,
      opcode: opcodes[pkg.name]!,
      platforms: pkg.platforms,
      aotCompatible: pkg.aotCompatibility.compatible,
    }))
    .sort((a, b) => a.opcode - b.opcode);

  const layouts: LayoutRegistryEntry[] = activeLayoutPkgs
    .map((pkg) => ({
      packageName: pkg.name,
      platforms: pkg.platforms,
      aotCompatible: pkg.aotCompatibility.compatible,
    }))
    .sort((a, b) =>
      a.packageName < b.packageName ? -1 : a.packageName > b.packageName ? 1 : 0,
    );

  const compatPackages = [...activeCompatPkgNames].sort();
  const hasRegisterElement = mergedAot.reasons.some(
    (r) => r.code === 'legacy-register-element',
  );
  const compatEnabled =
    compatPackages.length > 0 ||
    mergedAot.usesLegacyCore ||
    hasRegisterElement;

  const aotReasons: readonly AotCompatibilityReason[] = mergedAot.reasons;

  return {
    targetPlatform,
    runtimeMode: mergedAot.recommendedMode,
    widgets,
    layouts,
    compat: {
      enabled: compatEnabled,
      packages: compatPackages,
    },
    opcodes,
    aotReasons,
  };
}

/**
 * Generates ESM JavaScript source for the `virtual:ns-experiment/registry` virtual module.
 * Zero widgets or layouts are imported or referenced when the snapshot is empty.
 */
export function generateRegistryModuleCode(snapshot: RegistrySnapshot): string {
  const serializedWidgets = JSON.stringify(snapshot.widgets, null, 2);
  const serializedLayouts = JSON.stringify(snapshot.layouts, null, 2);
  const serializedCompat = JSON.stringify(snapshot.compat, null, 2);
  const serializedOpcodes = JSON.stringify(snapshot.opcodes, null, 2);
  const serializedReasons = JSON.stringify(snapshot.aotReasons, null, 2);

  return [
    '// Auto-generated by @ns-experiment/vite-plugin (zero-manifest virtual registry)',
    `export const targetPlatform = ${JSON.stringify(snapshot.targetPlatform)};`,
    `export const runtimeMode = ${JSON.stringify(snapshot.runtimeMode)};`,
    `export const widgets = Object.freeze(${serializedWidgets});`,
    `export const layouts = Object.freeze(${serializedLayouts});`,
    `export const compat = Object.freeze(${serializedCompat});`,
    `export const opcodes = Object.freeze(${serializedOpcodes});`,
    `export const aotReasons = Object.freeze(${serializedReasons});`,
    'export const registry = Object.freeze({',
    '  targetPlatform,',
    '  runtimeMode,',
    '  widgets,',
    '  layouts,',
    '  compat,',
    '  opcodes,',
    '  aotReasons,',
    '});',
    'export default registry;',
    '',
  ].join('\n');
}
