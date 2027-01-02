#!/usr/bin/env node
/**
 * Shared multi-app Android build script for `@ns-experiment` apps on `@nativescript/android@9.2.0`.
 *
 * Zero-manifest generic native package discovery:
 *   Walks the target app's `package.json` dependency graph recursively and automatically stages
 *   every discovered package that provides a `platforms/android/` directory:
 *     - `platforms/android/src/main/java/**` and `platforms/android/java/**` -> `app/src/main/java/`
 *     - `platforms/android/src/main/res/**` and `platforms/android/res/**` -> `app/src/main/res/`
 *     - `platforms/android/src/main/resources/**` -> `app/src/main/resources/` (merging `META-INF/services/*`)
 *     - `platforms/android/*.aar` (and `platforms/android/libs/*.aar`) -> staged `libs/`
 *     - `platforms/android/include.gradle` -> appended into generated `app.gradle`
 *
 * Usage:
 *   node scripts/build-android-app.mjs <app-dir> --app-id=<org.nativescript.experiment.xxx> --app-name=<Label>
 *     [--abis=x86_64] [--backend=standard|mason|hybrid|none | --backends=<pkg1,pkg2|none>] [--clean] [--release | --non-debuggable] [--code-cache] [--dry-run-discovery]
 */

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const defaultAndroidRuntimeDir = path.join(repoRoot, 'node_modules', '@nativescript', 'android');
const hostAndroidPlatformDir = path.join(repoRoot, 'packages', 'hosts', 'android', 'platforms', 'android');
const templateAppResDir = path.join(repoRoot, 'apps', 'demo', 'App_Resources', 'Android');

export const LAYOUT_BACKEND_SPI = 'org.nativescript.experiment.NsLayoutBackend';
export const WIDGET_PLUGIN_SPI = 'org.nativescript.experiment.NsWidgetPlugin';

const BACKEND_PRESETS = Object.freeze({
  standard: 'compat',
  mason: 'layout-mason',
  hybrid: 'compat,layout-mason',
  none: 'none',
});

export function resolveBackendPreset(preset) {
  const key = String(preset ?? '').trim().toLowerCase();
  const mapped = BACKEND_PRESETS[key];
  if (!mapped) {
    throw new Error(
      `Invalid --backend value "${preset}". Expected one of: ${Object.keys(BACKEND_PRESETS).join(', ')}.`,
    );
  }
  return mapped;
}

function usage(exitCode = 1) {
  console.error(
    'Usage: node scripts/build-android-app.mjs <app-dir> --app-id=<org.nativescript.experiment.xxx> --app-name=<Label> [--android-runtime=<dir>] [--abis=x86_64] [--backend=standard|mason|hybrid|none | --backends=<pkg1,pkg2|none>] [--clean] [--release | --non-debuggable] [--code-cache] [--dry-run-discovery]',
  );
  process.exit(exitCode);
}

export function parseArgs(argv) {
  let appDirArg = null;
  let appId = null;
  let appName = null;
  let abis = 'x86_64';
  let backendPreset = null;
  let backendsOverride = null;
  let androidRuntimeArg = null;
  let clean = false;
  let release = false;
  let nonDebuggable = false;
  let codeCache = false;
  let dryRunDiscovery = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage(0);
    } else if (arg === '--clean') {
      clean = true;
    } else if (arg === '--release') {
      release = true;
    } else if (arg === '--non-debuggable') {
      nonDebuggable = true;
    } else if (arg === '--code-cache') {
      codeCache = true;
    } else if (arg === '--dry-run-discovery') {
      dryRunDiscovery = true;
    } else if (arg.startsWith('--app-id=')) {
      appId = arg.slice('--app-id='.length);
    } else if (arg === '--app-id' && i + 1 < argv.length) {
      appId = argv[++i];
    } else if (arg.startsWith('--app-name=')) {
      appName = arg.slice('--app-name='.length);
    } else if (arg === '--app-name' && i + 1 < argv.length) {
      appName = argv[++i];
    } else if (arg.startsWith('--abis=')) {
      abis = arg.slice('--abis='.length);
    } else if (arg === '--abis' && i + 1 < argv.length) {
      abis = argv[++i];
    } else if (arg.startsWith('--backend=')) {
      backendPreset = arg.slice('--backend='.length);
    } else if (arg === '--backend' && i + 1 < argv.length) {
      backendPreset = argv[++i];
    } else if (arg.startsWith('--backends=')) {
      backendsOverride = arg.slice('--backends='.length);
    } else if (arg === '--backends' && i + 1 < argv.length) {
      backendsOverride = argv[++i];
    } else if (arg.startsWith('--android-runtime=')) {
      androidRuntimeArg = arg.slice('--android-runtime='.length);
    } else if (arg === '--android-runtime' && i + 1 < argv.length) {
      androidRuntimeArg = argv[++i];
    } else if (!arg.startsWith('-') && !appDirArg) {
      appDirArg = arg;
    } else {
      console.error(`[build-android-app] Unknown argument: ${arg}`);
      usage(1);
    }
  }

  if (backendPreset !== null && backendsOverride !== null) {
    throw new Error('Cannot specify both --backend and --backends at the same time.');
  }
  if (backendPreset !== null) {
    backendsOverride = resolveBackendPreset(backendPreset);
  }

  if (!appDirArg) {
    console.error('[build-android-app] Missing required <app-dir> argument.');
    usage(1);
  }

  let appDir = path.resolve(process.cwd(), appDirArg);
  if (!existsSync(appDir)) {
    const fromRepoRoot = path.resolve(repoRoot, appDirArg);
    if (existsSync(fromRepoRoot)) {
      appDir = fromRepoRoot;
    } else {
      throw new Error(`App directory not found: ${appDirArg}`);
    }
  }

  const baseName = path.basename(appDir);
  if (!appId) {
    const pkgPath = path.join(appDir, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      const nsId = typeof pkg?.nativescript?.id === 'string'
        ? pkg.nativescript.id
        : pkg?.nativescript?.id?.android;
      if (nsId) {
        appId = nsId;
      }
    }
  }
  if (!appId) {
    const suffix = baseName.replace(/^(android|demo)-/, '').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'app';
    appId = `org.nativescript.experiment.${suffix}`;
  }

  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(appId)) {
    throw new Error(`Invalid Android --app-id: "${appId}"`);
  }

  if (!appName) {
    appName = baseName;
  }

  const androidRuntimeDir = androidRuntimeArg
    ? path.resolve(process.cwd(), androidRuntimeArg)
    : defaultAndroidRuntimeDir;

  return {
    appDir,
    appId,
    appName,
    abis,
    backendsOverride,
    androidRuntimeDir,
    clean,
    release,
    nonDebuggable,
    codeCache,
    dryRunDiscovery,
  };
}

function escapeXml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

function findJavaHome() {
  if (process.env.JAVA_HOME && existsSync(process.env.JAVA_HOME)) {
    return process.env.JAVA_HOME;
  }
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(cmd, ['java'], { encoding: 'utf8' });
  if (res.status === 0 && res.stdout.trim()) {
    const javaBin = res.stdout.trim().split(/\r?\n/)[0].trim();
    return path.dirname(path.dirname(javaBin));
  }
  return undefined;
}

/* ============================================================================
 * Generic Zero-Manifest `platforms/android/` Discovery & Staging
 * ============================================================================ */

function compareAscii(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function safeRealpath(targetPath) {
  try {
    return realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

function indexPackagesDir(packagesDir, workspaceCache) {
  const cached = workspaceCache.get(packagesDir);
  if (cached) return cached;

  const map = new Map();
  if (!existsSync(packagesDir)) {
    workspaceCache.set(packagesDir, map);
    return map;
  }

  const registerPkgDir = (pkgDir) => {
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!existsSync(pkgJsonPath)) return false;
    try {
      const parsed = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
      if (typeof parsed?.name === 'string' && parsed.name.length > 0 && !map.has(parsed.name)) {
        map.set(parsed.name, pkgDir);
      }
      return true;
    } catch {
      // Ignore malformed package.json
      return false;
    }
  };

  let entries = [];
  try {
    entries = readdirSync(packagesDir, { withFileTypes: true });
  } catch {
    workspaceCache.set(packagesDir, map);
    return map;
  }
  entries.sort((a, b) => compareAscii(a.name, b.name));
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const entryDir = path.join(packagesDir, entry.name);
    if (registerPkgDir(entryDir)) continue;
    // Support grouped workspaces under `packages/<group>/<pkg>`.
    let nested = [];
    try {
      nested = readdirSync(entryDir, { withFileTypes: true });
    } catch {
      continue;
    }
    nested.sort((a, b) => compareAscii(a.name, b.name));
    for (const sub of nested) {
      if (!sub.isDirectory() && !sub.isSymbolicLink()) continue;
      registerPkgDir(path.join(entryDir, sub.name));
    }
  }
  workspaceCache.set(packagesDir, map);
  return map;
}

function resolvePackageDirectory(pkgName, fromDir, appDir, workspaceCache) {
  const pkgSegments = pkgName.split('/');

  const walkUp = (startDir) => {
    let cur = path.resolve(startDir);
    while (true) {
      // Check monorepo workspace `packages/*` at this ancestor first so live workspace packages
      // take precedence over any hoisted symlink at the same level, while local `node_modules`
      // in closer directories always win before reaching the workspace root.
      const packagesDir = path.join(cur, 'packages');
      if (existsSync(packagesDir)) {
        const wsDir = indexPackagesDir(packagesDir, workspaceCache).get(pkgName);
        if (wsDir && existsSync(path.join(wsDir, 'package.json'))) {
          return wsDir;
        }
      }

      const candidate = path.join(cur, 'node_modules', ...pkgSegments);
      if (existsSync(path.join(candidate, 'package.json'))) {
        return candidate;
      }

      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    return null;
  };

  const direct = walkUp(fromDir);
  if (direct) return direct;

  const realFromDir = safeRealpath(fromDir);
  if (realFromDir !== path.resolve(fromDir)) {
    const fromReal = walkUp(realFromDir);
    if (fromReal) return fromReal;
  }

  if (appDir && path.resolve(appDir) !== path.resolve(fromDir)) {
    const fromApp = walkUp(appDir);
    if (fromApp) return fromApp;
  }

  return null;
}

function readPackageDepNames(pkgJsonPath, includeDev) {
  if (!existsSync(pkgJsonPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    const out = new Set();
    const fields = includeDev
      ? [parsed.dependencies, parsed.optionalDependencies, parsed.devDependencies]
      : [parsed.dependencies, parsed.optionalDependencies];
    for (const field of fields) {
      if (field && typeof field === 'object' && !Array.isArray(field)) {
        for (const name of Object.keys(field)) {
          out.add(name);
        }
      }
    }
    return [...out].sort(compareAscii);
  } catch {
    return [];
  }
}

function parseServiceLines(content) {
  return String(content ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

export function mergeServiceFileContent(existingContent, incomingContent) {
  const merged = [
    ...new Set([
      ...parseServiceLines(existingContent),
      ...parseServiceLines(incomingContent),
    ]),
  ].sort(compareAscii);
  return merged.length > 0 ? `${merged.join('\n')}\n` : '';
}

function discoverServiceProviders(androidDir) {
  const servicesDir = path.join(androidDir, 'src', 'main', 'resources', 'META-INF', 'services');
  const providers = {};
  if (!existsSync(servicesDir)) return providers;
  let entries = [];
  try {
    entries = readdirSync(servicesDir, { withFileTypes: true });
  } catch {
    return providers;
  }
  entries.sort((a, b) => compareAscii(a.name, b.name));
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      const lines = [...new Set(parseServiceLines(readFileSync(path.join(servicesDir, entry.name), 'utf8')))].sort(
        compareAscii,
      );
      if (lines.length > 0) {
        providers[entry.name] = lines;
      }
    } catch {
      // Ignore unreadable SPI file
    }
  }
  return providers;
}

function inspectAndroidPackage(pkgName, pkgDir) {
  const androidDir = path.join(pkgDir, 'platforms', 'android');
  if (!existsSync(androidDir)) return null;
  try {
    if (!statSync(androidDir).isDirectory()) return null;
  } catch {
    return null;
  }

  const hasJavaSources =
    existsSync(path.join(androidDir, 'src', 'main', 'java')) ||
    existsSync(path.join(androidDir, 'java'));
  const hasRes =
    existsSync(path.join(androidDir, 'src', 'main', 'res')) ||
    existsSync(path.join(androidDir, 'res'));
  const hasResources = existsSync(path.join(androidDir, 'src', 'main', 'resources'));
  const hasIncludeGradle = existsSync(path.join(androidDir, 'include.gradle'));
  const aarFiles = collectAarFiles(androidDir).map((p) => path.basename(p));
  const serviceProviders = discoverServiceProviders(androidDir);
  const layoutBackends = serviceProviders[LAYOUT_BACKEND_SPI] ?? [];
  const widgetPlugins = serviceProviders[WIDGET_PLUGIN_SPI] ?? [];

  const hasAndroidPayload =
    hasJavaSources ||
    hasRes ||
    hasResources ||
    hasIncludeGradle ||
    aarFiles.length > 0 ||
    Object.keys(serviceProviders).length > 0;

  if (!hasAndroidPayload) return null;

  return {
    name: pkgName,
    dir: pkgDir,
    realDir: safeRealpath(pkgDir),
    androidDir,
    hasJavaSources,
    hasRes,
    hasResources,
    hasIncludeGradle,
    aarFiles,
    serviceProviders,
    layoutBackends,
    widgetPlugins,
  };
}

function isLayoutBackendPackage(pkg) {
  return (
    pkg.layoutBackends.length > 0 ||
    pkg.name === '@ns-experiment/compat' ||
    pkg.name.startsWith('@ns-experiment/layout-')
  );
}

function discoverAllAndroidPackages(appDir, workspaceCache) {
  const resolvedAppDir = path.resolve(appDir);
  const visitedRealDirs = new Set([safeRealpath(resolvedAppDir)]);
  const queuedPairs = new Set();
  const discoveredByRealDir = new Map();
  const discoveredNames = new Set();
  const queue = [];

  const enqueueDeps = (pkgJsonPath, fromDir, includeDev) => {
    for (const dep of readPackageDepNames(pkgJsonPath, includeDev)) {
      const pairKey = `${fromDir}\0${dep}`;
      if (!queuedPairs.has(pairKey)) {
        queuedPairs.add(pairKey);
        queue.push({ name: dep, fromDir });
      }
    }
  };

  enqueueDeps(path.join(resolvedAppDir, 'package.json'), resolvedAppDir, true);

  while (queue.length > 0) {
    const { name, fromDir } = queue.shift();
    const pkgDir = resolvePackageDirectory(name, fromDir, resolvedAppDir, workspaceCache);
    if (!pkgDir) continue;

    const realDir = safeRealpath(pkgDir);
    if (visitedRealDirs.has(realDir)) continue;
    visitedRealDirs.add(realDir);

    const inspected = inspectAndroidPackage(name, pkgDir);
    if (inspected && !discoveredNames.has(inspected.name)) {
      discoveredByRealDir.set(realDir, inspected);
      discoveredNames.add(inspected.name);
    }

    // Transitively walk runtime dependencies of workspace/installed packages
    enqueueDeps(path.join(pkgDir, 'package.json'), pkgDir, false);
  }

  return [...discoveredByRealDir.values()].sort((a, b) => compareAscii(a.name, b.name));
}

function discoverAndroidCompanionsForPackage(pkgName, pkgDir, appDir, workspaceCache) {
  const foundByRealDir = new Map();
  const foundNames = new Set();

  const tryAdd = (candidateName, fromDir) => {
    const compDir = resolvePackageDirectory(candidateName, fromDir, appDir, workspaceCache);
    if (!compDir) return;
    const inspected = inspectAndroidPackage(candidateName, compDir);
    if (!inspected) return;
    if (
      candidateName !== `${pkgName}-android` &&
      !isLayoutBackendPackage(inspected)
    ) {
      return;
    }
    if (!foundByRealDir.has(inspected.realDir) && !foundNames.has(inspected.name)) {
      foundByRealDir.set(inspected.realDir, inspected);
      foundNames.add(inspected.name);
    }
  };

  // 1. Standard `<pkg>-android` companion naming convention
  tryAdd(`${pkgName}-android`, pkgDir);

  // 2. Declared `dependencies` / `optionalDependencies` on the base package (esbuild/swc pattern)
  for (const dep of readPackageDepNames(path.join(pkgDir, 'package.json'), false)) {
    tryAdd(dep, pkgDir);
  }

  return [...foundByRealDir.values()].sort((a, b) => compareAscii(a.name, b.name));
}

/**
 * Recursively walks the app's `package.json` dependency graph across BOTH workspace
 * `packages/*` AND `node_modules/**` (symlink-safe, cycle-safe, deterministic) and returns
 * every discovered package that ships a native `platforms/android/` payload.
 *
 * When `backendsOverride` is provided (e.g. `--backend=standard` or `--backends=...`),
 * it selects the specified layout backend package(s) — resolving per-OS companion packages
 * like `@ns-experiment/layout-mason-android` automatically via `optionalDependencies` or
 * `<pkg>-android` naming — while preserving all auto-discovered non-layout-backend native
 * packages (such as `NsWidgetPlugin` plugins) from `package.json`.
 * Passing `--backend=none` / `--backends=none` returns an empty list.
 *
 * Strictly zero custom manifests and zero hardcoded third-party plugin lists.
 */
export function discoverAndroidPlatformPackages(appDir, backendsOverride = null) {
  const resolvedAppDir = path.resolve(appDir);
  const workspaceCache = new Map();
  const override = backendsOverride ?? null;

  if (override !== null) {
    const tokens = override
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 1 && tokens[0].toLowerCase() === 'none') {
      return [];
    }

    const selectedByRealDir = new Map();
    const selectedNames = new Set();

    for (const tok of tokens) {
      const candidates = [tok, `@ns-experiment/${tok}`, `@ns-experiment/layout-${tok}`];
      let matched = false;
      for (const candidate of candidates) {
        const pkgDir = resolvePackageDirectory(
          candidate,
          resolvedAppDir,
          resolvedAppDir,
          workspaceCache,
        );
        if (pkgDir) {
          const inspected = inspectAndroidPackage(candidate, pkgDir);
          if (inspected) {
            if (!selectedByRealDir.has(inspected.realDir)) {
              selectedByRealDir.set(inspected.realDir, inspected);
              selectedNames.add(inspected.name);
            }
            matched = true;
            break;
          }
          const companions = discoverAndroidCompanionsForPackage(
            candidate,
            pkgDir,
            resolvedAppDir,
            workspaceCache,
          );
          if (companions.length > 0) {
            for (const comp of companions) {
              if (!selectedByRealDir.has(comp.realDir) && !selectedNames.has(comp.name)) {
                selectedByRealDir.set(comp.realDir, comp);
                selectedNames.add(comp.name);
              }
            }
            matched = true;
            break;
          }
        }
      }
      if (!matched) {
        console.warn(`[build-android-app] Warning: --backends entry "${tok}" could not be resolved.`);
      }
    }

    // Preserve auto-discovered non-layout-backend native packages (e.g. third-party
    // NsWidgetPlugin packages or widget hosts) installed in the app's dependency graph,
    // while excluding unselected layout backends (e.g. @ns-experiment/layout-mason when
    // --backend=standard is specified).
    for (const pkg of discoverAllAndroidPackages(resolvedAppDir, workspaceCache)) {
      if (isLayoutBackendPackage(pkg)) continue;
      if (!selectedByRealDir.has(pkg.realDir) && !selectedNames.has(pkg.name)) {
        selectedByRealDir.set(pkg.realDir, pkg);
        selectedNames.add(pkg.name);
      }
    }

    return [...selectedByRealDir.values()].sort((a, b) => compareAscii(a.name, b.name));
  }

  return discoverAllAndroidPackages(resolvedAppDir, workspaceCache);
}

export function formatDiscoverySummary(discoveredAndroidPackages) {
  if (discoveredAndroidPackages.length === 0) {
    return '[build-android-app] Auto-discovered native Android packages: (none)';
  }
  const items = discoveredAndroidPackages.map((pkg) => {
    const tags = [];
    if (pkg.layoutBackends.length > 0) {
      tags.push(`layoutBackend=${pkg.layoutBackends.join('+')}`);
    }
    if (pkg.widgetPlugins.length > 0) {
      tags.push(`widgetPlugin=${pkg.widgetPlugins.join('+')}`);
    }
    if (pkg.aarFiles.length > 0) {
      tags.push(`aar=${pkg.aarFiles.join('+')}`);
    }
    if (pkg.hasIncludeGradle) {
      tags.push('include.gradle');
    }
    return tags.length > 0 ? `${pkg.name} [${tags.join(', ')}]` : pkg.name;
  });
  return `[build-android-app] Auto-discovered native Android packages (${discoveredAndroidPackages.length}): ${items.join('; ')}`;
}

/**
 * Recursively copies `srcResourcesDir` into `dstResourcesDir`, merging ANY
 * `META-INF/services/<service>` files line-by-line (deduplicated + deterministically sorted)
 * so multiple coexisting `NsLayoutBackend`, `NsWidgetPlugin`, and future SPI implementations
 * register cleanly with `java.util.ServiceLoader`.
 */
export function mergeResourcesDir(srcResourcesDir, dstResourcesDir) {
  if (!existsSync(srcResourcesDir)) return;
  const walk = (srcDir, relPath) => {
    const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
      compareAscii(a.name, b.name),
    );
    for (const entry of entries) {
      const srcPath = path.join(srcDir, entry.name);
      const childRel = relPath ? path.join(relPath, entry.name) : entry.name;
      const dstPath = path.join(dstResourcesDir, childRel);
      if (entry.isDirectory()) {
        mkdirSync(dstPath, { recursive: true });
        walk(srcPath, childRel);
      } else if (entry.isFile()) {
        mkdirSync(path.dirname(dstPath), { recursive: true });
        const normalizedRel = childRel.replace(/\\/g, '/');
        if (normalizedRel.startsWith('META-INF/services/')) {
          const existingContent = existsSync(dstPath) ? readFileSync(dstPath, 'utf8') : '';
          const incomingContent = readFileSync(srcPath, 'utf8');
          const merged = mergeServiceFileContent(existingContent, incomingContent);
          writeFileSync(dstPath, merged, 'utf8');
        } else {
          cpSync(srcPath, dstPath);
        }
      }
    }
  };
  walk(srcResourcesDir, '');
}

function collectAarFiles(androidDir) {
  const aars = [];
  for (const dir of [androidDir, path.join(androidDir, 'libs')]) {
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.aar')) {
        aars.push(path.join(dir, entry.name));
      }
    }
  }
  return aars.sort(compareAscii);
}

function generateAppGradle(
  sourceGradlePath,
  { appId, cppDir, includeGradles, variant, nonDebuggable },
) {
  let text = readFileSync(sourceGradlePath, 'utf8');
  const repoRootUnix = repoRoot.replace(/\\/g, '/');
  const cppDirUnix = cppDir.replace(/\\/g, '/');

  text = text.replace(
    /def\s+nsRepoRoot\s*=\s*.+/,
    `def nsRepoRoot = file("${repoRootUnix}").canonicalFile`,
  );
  text = text.replace(
    /def\s+nsCppDir\s*=\s*.+/,
    `def nsCppDir = file("${cppDirUnix}").canonicalFile`,
  );
  // All core host-android and discovered workspace Kotlin sources are staged into
  // `app/src/main/java` by this script, so clear template srcDirs additions to prevent
  // duplicate-class compilation or leaking unused widget hosts into apps.
  text = text.replace(
    /def\s+nsWidgetKotlinDirs\s*=\s*\[[\s\S]*?\]\.findAll\s*\{[^}]*\}/,
    'def nsWidgetKotlinDirs = []',
  );
  text = text.replace(
    /def\s+nsHostAndroidJava\s*=\s*new\s+File\(nsHostAndroidDir,\s*"src\/main\/java"\)\s*\r?\n\s*if\s*\(nsHostAndroidJava\.exists\(\)\)\s*\{\s*\r?\n\s*java\.srcDirs\s*\+=\s*nsHostAndroidJava\s*\r?\n\s*\}/,
    '// host-android Kotlin sources are staged into app/src/main/java by build-android-app.mjs',
  );
  text = text.replace(
    /namespace\s*=\s*"[^"]+"/,
    `namespace = "${appId}"`,
  );
  text = text.replace(
    /applicationId\s*=\s*"[^"]+"/,
    `applicationId = "${appId}"`,
  );

  for (const inc of includeGradles) {
    text += `\n// Auto-discovered from ${inc.name}/platforms/android/include.gradle\n${inc.content.trim()}\n`;
  }

  // Ensure fresh builds that exclude `runSbg` still populate `mdg-java-dependencies.txt`
  // (android.jar + runtime AAR JARs) before `buildMetadata` generates V8 metadata, and
  // satisfy Gradle 8 task ordering after `compile<Variant>Kotlin` on incremental builds.
  text += `
tasks.matching { it.name == 'cleanupAllJars' || it.name.startsWith('extract_') || it.name == 'collectAllJars' }.configureEach {
    mustRunAfter('compile${variant}Kotlin')
}
tasks.matching { it.name == 'buildMetadata' }.configureEach {
    dependsOn('collectAllJars')
}
`;
  if (nonDebuggable) {
    text += `
android {
    buildTypes {
        debug {
            debuggable false
            jniDebuggable false
        }
    }
}
`;
  }
  return text;
}

export function patchManifest(manifestText, appId, { nonDebuggable = false } = {}) {
  let patched = manifestText.replace(/org\.nativescript\.next\.demo/g, appId);
  if (/\bpackage="[^"]*"/.test(patched)) {
    patched = patched.replace(/\bpackage="[^"]*"/, `package="${appId}"`);
  }
  if (/\bandroid:enableOnBackInvokedCallback\s*=\s*"[^"]*"/.test(patched)) {
    patched = patched.replace(
      /\bandroid:enableOnBackInvokedCallback\s*=\s*"[^"]*"/,
      'android:enableOnBackInvokedCallback="true"',
    );
  } else {
    patched = patched.replace(
      /<application\b/,
      '<application\n        android:enableOnBackInvokedCallback="true"',
    );
  }
  if (nonDebuggable && !/<profileable\b/.test(patched)) {
    patched = patched.replace(/(<application\b[^>]*>)/, '$1\n        <profileable android:shell="true" />');
  }
  return patched;
}

function patchStringsXml(stringsText, appName) {
  const escaped = escapeXml(appName);
  let patched = stringsText.replace(
    /(<string\s+name="app_name">)[\s\S]*?(<\/string>)/,
    `$1${escaped}$2`,
  );
  patched = patched.replace(
    /(<string\s+name="title_activity_ns_experiment_demo">)[\s\S]*?(<\/string>)/,
    `$1${escaped}$2`,
  );
  return patched;
}

function main() {
  const {
    appDir,
    appId,
    appName,
    abis,
    backendsOverride,
    androidRuntimeDir,
    clean,
    release,
    nonDebuggable,
    codeCache,
    dryRunDiscovery,
  } = parseArgs(process.argv.slice(2));

  if (dryRunDiscovery) {
    const discoveredAndroidPackages = discoverAndroidPlatformPackages(appDir, backendsOverride);
    console.log(formatDiscoverySummary(discoveredAndroidPackages));
    for (const pkg of discoveredAndroidPackages) {
      const services = Object.entries(pkg.serviceProviders)
        .map(([spi, impls]) => `${spi}=${impls.join(',')}`)
        .join('; ');
      console.log(
        `[build-android-app]   - ${pkg.name} (${pkg.dir})${services ? ` services=[${services}]` : ''}`,
      );
    }
    return;
  }

const variant = release ? 'Release' : 'Debug';
const platformAndroidDir = path.join(appDir, 'platforms', 'android');
const appMainDir = path.join(platformAndroidDir, 'app', 'src', 'main');
const assetsAppDir = path.join(appMainDir, 'assets', 'app');
const stagedResourcesRoot = path.join(platformAndroidDir, '.ns-experiment-app-resources');
const stagedResourcesAndroidDir = path.join(stagedResourcesRoot, 'Android');

const frameworkDir = path.join(androidRuntimeDir, 'framework');
const runtimePkgPath = path.join(androidRuntimeDir, 'package.json');
const runtimeVersion = existsSync(runtimePkgPath)
  ? JSON.parse(readFileSync(runtimePkgPath, 'utf8'))?.version ?? 'unknown'
  : 'unknown';

if (!existsSync(frameworkDir)) {
  throw new Error(`@nativescript/android framework not found at ${frameworkDir}. Run yarn install first.`);
}
if (!existsSync(hostAndroidPlatformDir)) {
  throw new Error(`@ns-experiment/host-android native runtime not found at ${hostAndroidPlatformDir}.`);
}
if (!existsSync(templateAppResDir)) {
  throw new Error(`Shared Android App_Resources template not found at ${templateAppResDir}.`);
}

console.log(`[build-android-app] Target: ${path.relative(repoRoot, appDir)} (id=${appId}, name="${appName}", abis=${abis})`);

console.log('[build-android-app] 1. Building Vite bundle (dist/bundle.js)...');
const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const appPkgPath = path.join(appDir, 'package.json');
const appPkgBuild = existsSync(appPkgPath)
  ? JSON.parse(readFileSync(appPkgPath, 'utf8'))?.scripts?.build
  : null;
const isWorkspaceApp = path.relative(repoRoot, appDir).startsWith(`apps${path.sep}`);
if (existsSync(viteBin) && appPkgBuild === 'vite build') {
  execFileSync(process.execPath, [viteBin, 'build'], {
    cwd: appDir,
    stdio: 'inherit',
  });
} else if (isWorkspaceApp) {
  execFileSync(process.platform === 'win32' ? 'yarn.cmd' : 'yarn', ['build'], {
    cwd: appDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
} else {
  execFileSync(process.execPath, [viteBin, 'build'], {
    cwd: appDir,
    stdio: 'inherit',
  });
}

const bundlePath = path.join(appDir, 'dist', 'bundle.js');
if (!existsSync(bundlePath)) {
  throw new Error(`Expected Vite bundle not found at ${bundlePath}`);
}

if (clean && existsSync(platformAndroidDir)) {
  console.log('[build-android-app] Cleaning platforms/android...');
  rmSync(platformAndroidDir, { recursive: true, force: true });
}

if (!existsSync(path.join(platformAndroidDir, 'build.gradle'))) {
  console.log(`[build-android-app] 2. Staging @nativescript/android@${runtimeVersion} Gradle project...`);
  mkdirSync(platformAndroidDir, { recursive: true });
  cpSync(frameworkDir, platformAndroidDir, { recursive: true });

  const projectName = `ns_experiment_${path.basename(appDir).replace(/[^a-zA-Z0-9_]/g, '_')}`;
  const settingsGradlePath = path.join(platformAndroidDir, 'settings.gradle');
  const settingsText = readFileSync(settingsGradlePath, 'utf8').replace(
    '__PROJECT_NAME__',
    projectName,
  );
  writeFileSync(settingsGradlePath, settingsText, 'utf8');
}

// Empty NativeScript plugin dependencies list (all workspace Android platform packages
// are discovered generically from `package.json` + `platforms/android/` with zero manifests).
writeFileSync(path.join(platformAndroidDir, 'dependencies.json'), '[]\n', 'utf8');

console.log('[build-android-app] 3. Syncing @ns-experiment/host-android native runtime, discovered Android packages, and Vite bundle...');
const hostAndroidMainDir = path.join(hostAndroidPlatformDir, 'src', 'main');
const templateMainDir = path.join(templateAppResDir, 'src', 'main');
const localAppResDir = path.join(appDir, 'App_Resources', 'Android');
const localMainDir = path.join(localAppResDir, 'src', 'main');
const hasDistinctLocalMain =
  existsSync(localMainDir) && path.resolve(localMainDir) !== path.resolve(templateMainDir);

// Clear previously staged experiment & mason sources, SPI service files, and AAR libs so removed
// dependencies never linger across incremental builds.
rmSync(path.join(appMainDir, 'java', 'org', 'nativescript', 'experiment'), { recursive: true, force: true });
rmSync(path.join(appMainDir, 'java', 'org', 'nativescript', 'mason'), { recursive: true, force: true });
rmSync(path.join(appMainDir, 'res', 'animator'), { recursive: true, force: true });
rmSync(path.join(appMainDir, 'resources', 'META-INF', 'services'), { recursive: true, force: true });
rmSync(path.join(stagedResourcesAndroidDir, 'libs'), { recursive: true, force: true });

// Core Android host runtime from packages/hosts/android/platforms/android/src/main/java
cpSync(path.join(hostAndroidMainDir, 'java'), path.join(appMainDir, 'java'), { recursive: true });
if (existsSync(path.join(hostAndroidMainDir, 'resources'))) {
  mergeResourcesDir(path.join(hostAndroidMainDir, 'resources'), path.join(appMainDir, 'resources'));
}
// Shared app-template resources & manifest (icons, themes, AndroidManifest.xml)
if (existsSync(path.join(templateMainDir, 'java'))) {
  cpSync(path.join(templateMainDir, 'java'), path.join(appMainDir, 'java'), { recursive: true });
}
cpSync(path.join(templateMainDir, 'res'), path.join(appMainDir, 'res'), { recursive: true });
if (existsSync(path.join(templateMainDir, 'resources'))) {
  mergeResourcesDir(path.join(templateMainDir, 'resources'), path.join(appMainDir, 'resources'));
}
cpSync(
  path.join(templateMainDir, 'AndroidManifest.xml'),
  path.join(appMainDir, 'AndroidManifest.xml'),
);

// Generic zero-manifest auto-discovery of all `platforms/android/` packages in the app's dep graph
const discoveredAndroidPackages = discoverAndroidPlatformPackages(appDir, backendsOverride);
console.log(formatDiscoverySummary(discoveredAndroidPackages));
const includeGradles = [];
mkdirSync(stagedResourcesAndroidDir, { recursive: true });

for (const pkg of discoveredAndroidPackages) {
  const details = [];
  const srcMainJava = path.join(pkg.androidDir, 'src', 'main', 'java');
  if (existsSync(srcMainJava)) {
    cpSync(srcMainJava, path.join(appMainDir, 'java'), { recursive: true });
    details.push('src/main/java');
  }
  const legacyJava = path.join(pkg.androidDir, 'java');
  if (existsSync(legacyJava)) {
    cpSync(legacyJava, path.join(appMainDir, 'java'), { recursive: true });
    details.push('java');
  }
  const srcMainRes = path.join(pkg.androidDir, 'src', 'main', 'res');
  if (existsSync(srcMainRes)) {
    cpSync(srcMainRes, path.join(appMainDir, 'res'), { recursive: true });
    details.push('src/main/res');
  }
  const legacyRes = path.join(pkg.androidDir, 'res');
  if (existsSync(legacyRes)) {
    cpSync(legacyRes, path.join(appMainDir, 'res'), { recursive: true });
    details.push('res');
  }
  const srcMainResources = path.join(pkg.androidDir, 'src', 'main', 'resources');
  if (existsSync(srcMainResources)) {
    mergeResourcesDir(srcMainResources, path.join(appMainDir, 'resources'));
    details.push('src/main/resources');
  }
  const aarFiles = collectAarFiles(pkg.androidDir);
  if (aarFiles.length > 0) {
    const stagedLibsDir = path.join(stagedResourcesAndroidDir, 'libs');
    mkdirSync(stagedLibsDir, { recursive: true });
    for (const aarPath of aarFiles) {
      cpSync(aarPath, path.join(stagedLibsDir, path.basename(aarPath)));
      details.push(`aar:${path.basename(aarPath)}`);
    }
  }
  const includeGradlePath = path.join(pkg.androidDir, 'include.gradle');
  if (existsSync(includeGradlePath)) {
    includeGradles.push({
      name: pkg.name,
      content: readFileSync(includeGradlePath, 'utf8'),
    });
    details.push('include.gradle');
  }
  console.log(`[build-android-app]   + Android package ${pkg.name} (${details.join(', ') || 'empty'})`);
}

if (discoveredAndroidPackages.length === 0) {
  console.log('[build-android-app]   (no platforms/android packages discovered — zero-backend runtime)');
}

if (hasDistinctLocalMain) {
  if (existsSync(path.join(localMainDir, 'java'))) {
    cpSync(path.join(localMainDir, 'java'), path.join(appMainDir, 'java'), { recursive: true });
  }
  if (existsSync(path.join(localMainDir, 'res'))) {
    cpSync(path.join(localMainDir, 'res'), path.join(appMainDir, 'res'), { recursive: true });
  }
  if (existsSync(path.join(localMainDir, 'resources'))) {
    mergeResourcesDir(path.join(localMainDir, 'resources'), path.join(appMainDir, 'resources'));
  }
  if (existsSync(path.join(localMainDir, 'AndroidManifest.xml'))) {
    cpSync(
      path.join(localMainDir, 'AndroidManifest.xml'),
      path.join(appMainDir, 'AndroidManifest.xml'),
    );
  }
}

// Substitute per-app applicationId in AndroidManifest.xml
const stagedManifestPath = path.join(appMainDir, 'AndroidManifest.xml');
writeFileSync(
  stagedManifestPath,
  patchManifest(readFileSync(stagedManifestPath, 'utf8'), appId, { nonDebuggable: nonDebuggable || release }),
  'utf8',
);

// Substitute per-app label in res/values/strings.xml
const stagedStringsPath = path.join(appMainDir, 'res', 'values', 'strings.xml');
if (existsSync(stagedStringsPath)) {
  writeFileSync(
    stagedStringsPath,
    patchStringsXml(readFileSync(stagedStringsPath, 'utf8'), appName),
    'utf8',
  );
}

// Stage generated app.gradle with per-app namespace & applicationId and discovered include.gradle blocks
const sourceAppGradle = existsSync(path.join(localAppResDir, 'app.gradle'))
  ? path.join(localAppResDir, 'app.gradle')
  : path.join(templateAppResDir, 'app.gradle');
const cppDir = existsSync(path.join(localMainDir, 'cpp', 'CMakeLists.txt'))
  ? path.join(localMainDir, 'cpp')
  : path.join(hostAndroidMainDir, 'cpp');

writeFileSync(
  path.join(stagedResourcesAndroidDir, 'app.gradle'),
  generateAppGradle(sourceAppGradle, {
    appId,
    cppDir,
    includeGradles,
    variant,
    nonDebuggable: nonDebuggable && !release,
  }),
  'utf8',
);

// Stage Vite bundle & per-app assets/app/package.json
mkdirSync(assetsAppDir, { recursive: true });
cpSync(bundlePath, path.join(assetsAppDir, 'bundle.js'));
const appPackageJson = {
  id: appId,
  main: 'bundle.js',
  ...(codeCache ? { android: { codeCache: true } } : {}),
};
writeFileSync(
  path.join(assetsAppDir, 'package.json'),
  JSON.stringify(appPackageJson, null, 2) + '\n',
  'utf8',
);

const javaHome = findJavaHome();
const env = {
  ...process.env,
  ...(javaHome ? { JAVA_HOME: javaHome } : {}),
};

const gradlew = process.platform === 'win32'
  ? path.join(platformAndroidDir, 'gradlew.bat')
  : path.join(platformAndroidDir, 'gradlew');

console.log(
  `[build-android-app] 4. Running Gradle assemble${variant} (-Pabis=${abis}, appId=${appId}, JAVA_HOME=${javaHome ?? 'default'})...`,
);
const debugKeystore = path.join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.android', 'debug.keystore');
if (release && !existsSync(debugKeystore)) {
  throw new Error(`--release signs with the debug keystore, not found at ${debugKeystore}`);
}
const gradleArgs = [
  `assemble${variant}`,
  ...(release
    ? ['-Prelease', `-PksPath=${debugKeystore}`, '-PksPassword=android', '-Palias=androiddebugkey', '-Ppassword=android']
    : []),
  '-x',
  'runSbg',
  `-Pabis=${abis}`,
  '-PappPath=src',
  '-PappResourcesPath=platforms/android/.ns-experiment-app-resources',
  '--no-daemon',
];
const gradleRes = spawnSync(gradlew, gradleArgs, {
  cwd: platformAndroidDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (gradleRes.status !== 0) {
  process.exit(gradleRes.status ?? 1);
}

const apkPath = path.join(
  platformAndroidDir,
  'app',
  'build',
  'outputs',
  'apk',
  release ? 'release' : 'debug',
  release ? 'app-release.apk' : 'app-debug.apk',
);
  if (!existsSync(apkPath)) {
    throw new Error(`Expected APK not found at ${apkPath}`);
  }
  console.log(`[build-android-app] SUCCESS (${appId}): ${apkPath}`);
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
