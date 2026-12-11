import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { resolveProjectDependencies } from './platform-inference.js';
import { scanAppImports } from './registry.js';
import type {
  LegacyCompatDetectionReason,
  LegacyCompatDetectionResult,
  ResolvedPackageInfo,
} from './types.js';

export const LEGACY_CORE_PACKAGE = '@nativescript/core';
export const COMPAT_PACKAGE = '@ns-experiment/compat';

/**
 * Inspects standard `package.json` dependencies (NO custom `ns` manifest),
 * resolved dependency sources, and app source files to determine whether
 * `@nativescript/core` (and `@nativescript/core/*`) should be aliased to
 * `@ns-experiment/compat`.
 *
 * Returns `needsCompatAlias: false` for pure `@ns-experiment/*` apps so `@ns-experiment/compat`
 * is never pulled into the bundle and tree-shakes to 0 bytes.
 */
export function detectLegacyCompatUsage(
  projectRoot: string,
  options?: {
    readonly entries?: readonly string[];
    readonly resolvedDependencies?: ReadonlyMap<string, ResolvedPackageInfo>;
  },
): LegacyCompatDetectionResult {
  const root = resolve(projectRoot);
  const detectedPackages = new Set<string>();
  const detectedFiles = new Set<string>();
  let reason: LegacyCompatDetectionReason = 'none';

  // 1. Check direct dependencies / optionalDependencies in package.json for @nativescript/core
  const pkgJsonPath = join(root, 'package.json');
  if (existsSync(pkgJsonPath)) {
    try {
      const raw = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
        dependencies?: Record<string, unknown>;
        optionalDependencies?: Record<string, unknown>;
      };
      const depGroups = [raw.dependencies, raw.optionalDependencies];
      for (const group of depGroups) {
        if (group && typeof group === 'object' && LEGACY_CORE_PACKAGE in group) {
          detectedPackages.add(LEGACY_CORE_PACKAGE);
          reason = 'legacy-dependency';
        }
      }
    } catch {
      // Ignore unreadable/malformed package.json
    }
  }

  // 2. Check resolved third-party plugins (e.g. a legacy NativeScript plugin depending on @nativescript/core or registerElement)
  const deps =
    options?.resolvedDependencies ?? resolveProjectDependencies(root);
  for (const [pkgName, info] of deps) {
    if (pkgName === LEGACY_CORE_PACKAGE || info.aotCompatibility.usesLegacyCore) {
      detectedPackages.add(pkgName);
      if (reason === 'none') {
        reason = 'legacy-dependency';
      }
    }
    for (const r of info.aotCompatibility.reasons) {
      if (r.code === 'legacy-register-element') {
        detectedPackages.add(pkgName);
        if (r.file) detectedFiles.add(r.file);
        if (reason === 'none') {
          reason = 'register-element';
        }
      }
    }
  }

  // 3. Scan app source imports and static AOT markers (legacy @nativescript/core import or registerElement())
  const scan = scanAppImports(root, options?.entries);
  if (
    scan.importedPackages.has(LEGACY_CORE_PACKAGE) ||
    scan.aotCompatibility.usesLegacyCore
  ) {
    detectedPackages.add(LEGACY_CORE_PACKAGE);
    for (const r of scan.aotCompatibility.reasons) {
      if (r.code === 'legacy-nativescript-core' && r.file) {
        detectedFiles.add(r.file);
      }
    }
    if (reason === 'none') {
      reason = 'legacy-import';
    }
  }

  for (const r of scan.aotCompatibility.reasons) {
    if (r.code === 'legacy-register-element') {
      if (r.file) detectedFiles.add(r.file);
      if (reason === 'none') {
        reason = 'register-element';
      }
    }
  }

  return {
    needsCompatAlias: reason !== 'none',
    reason,
    detectedPackages: [...detectedPackages].sort(),
    detectedFiles: [...detectedFiles].sort(),
  };
}

/**
 * Builds Vite `resolve.alias` entries redirecting `@nativescript/core` and
 * `@nativescript/core/*` to `compatTarget` (defaults to `@ns-experiment/compat`).
 */
export function createLegacyCompatAliases(
  compatTarget: string = COMPAT_PACKAGE,
): Array<{ find: RegExp; replacement: string }> {
  return [
    {
      find: /^@nativescript\/core(?:\/.*)?$/,
      replacement: compatTarget,
    },
  ];
}
