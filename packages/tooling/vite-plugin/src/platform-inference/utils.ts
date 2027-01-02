import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { TARGET_PLATFORMS, type TargetPlatform } from '../types.js';

export const LAYOUT_BACKEND_SPI = 'org.nativescript.experiment.NsLayoutBackend';
export const WIDGET_PLUGIN_SPI = 'org.nativescript.experiment.NsWidgetPlugin';

export const VIRTUAL_WIRE_MANIFEST_ID = 'virtual:ns-experiment/wire-manifest';
export const RESOLVED_VIRTUAL_WIRE_MANIFEST_ID =
  '\0virtual:ns-experiment/wire-manifest';

export const SWIFT_MODULES_METADATA_KEY = 'swift:modules';
export const SWIFT_CAN_IMPORT_PREFIX = 'swift:canImport:';

export const PLATFORM_SET: ReadonlySet<string> = new Set<string>(
  TARGET_PLATFORMS,
);

export const SUFFIX_EXT_RE =
  /\.(android|ios|macos|windows|linux)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;

export const CPP_SOURCE_EXT_RE = /\.(?:cpp|cc|cxx|c|h|hpp|hh|mm|m)$/i;
export const NATIVE_LIB_EXT_RE = /\.(?:lib|a|node|so|dll|dylib)$/i;

export interface RawPackageJson {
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

export function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function safeRealpath(targetPath: string): string {
  try {
    return realpathSync(targetPath);
  } catch {
    return resolve(targetPath);
  }
}

export function isTargetPlatform(value: string): value is TargetPlatform {
  return PLATFORM_SET.has(value);
}

export function sortPlatforms(
  platforms: Iterable<TargetPlatform>,
): TargetPlatform[] {
  return [...new Set(platforms)].sort();
}

export function toPosixRelative(baseDir: string, fullPath: string): string {
  return relative(baseDir, fullPath).replace(/\\/g, '/');
}

export function collectFilesMatching(
  rootDir: string,
  extRe: RegExp,
  options?: { readonly skipDirs?: ReadonlySet<string>; readonly maxDepth?: number },
): string[] {
  if (!existsSync(rootDir)) return [];
  const skip =
    options?.skipDirs ??
    new Set(['node_modules', '.git', 'tests', 'test', '__tests__', 'build']);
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

export function readSimpleServiceFile(filePath: string): string[] {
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

export function readPackageDepNamesForDiscovery(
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
