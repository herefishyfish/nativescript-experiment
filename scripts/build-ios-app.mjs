#!/usr/bin/env node
/**
 * Shared multi-app iOS build script for `@ns-experiment` apps on iOS.
 *
 * Zero-manifest generic native package discovery:
 *   Walks the target app's `package.json` dependency graph recursively and automatically stages
 *   every discovered package that provides a `platforms/ios/` directory:
 *     - `platforms/ios/src/** /*.swift` (and any `*.swift` outside `*.xcframework`)
 *     - `platforms/ios/objc/** /*.{m,mm,h}`
 *     - `platforms/ios/include/** /*.h`
 *     - `platforms/ios/*.podspec`
 *     - `platforms/ios/Podfile`
 *     - `platforms/ios/** /*.xcframework`
 *     - `platforms/ios/** /module.modulemap`
 *
 * Usage:
 *   node scripts/build-ios-app.mjs <app-dir> --bundle-id=<org.nativescript.experiment.xxx> --app-name=<Label>
 *     [--ios-runtime=<dir>] [--backend=standard|mason|hybrid|none | --backends=<pkg1,pkg2|none>]
 *     [--simulator|--device] [--release] [--dry-run-discovery] [--clean]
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
const defaultIosRuntimeDir = path.join(repoRoot, 'node_modules', '@nativescript', 'ios');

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
    'Usage: node scripts/build-ios-app.mjs <app-dir> --bundle-id=<org.nativescript.experiment.xxx> --app-name=<Label> [--ios-runtime=<dir>] [--backend=standard|mason|hybrid|none | --backends=<pkg1,pkg2|none>] [--simulator|--device] [--release] [--dry-run-discovery] [--clean]',
  );
  process.exit(exitCode);
}

export function parseArgs(argv) {
  let appDirArg = null;
  let bundleId = null;
  let appName = null;
  let backendPreset = null;
  let backendsOverride = null;
  let iosRuntimeArg = null;
  let destination = 'simulator';
  let release = false;
  let clean = false;
  let dryRunDiscovery = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage(0);
    } else if (arg === '--clean') {
      clean = true;
    } else if (arg === '--release') {
      release = true;
    } else if (arg === '--simulator') {
      destination = 'simulator';
    } else if (arg === '--device') {
      destination = 'device';
    } else if (arg === '--dry-run-discovery') {
      dryRunDiscovery = true;
    } else if (arg.startsWith('--bundle-id=')) {
      bundleId = arg.slice('--bundle-id='.length);
    } else if (arg === '--bundle-id' && i + 1 < argv.length) {
      bundleId = argv[++i];
    } else if (arg.startsWith('--app-name=')) {
      appName = arg.slice('--app-name='.length);
    } else if (arg === '--app-name' && i + 1 < argv.length) {
      appName = argv[++i];
    } else if (arg.startsWith('--backend=')) {
      backendPreset = arg.slice('--backend='.length);
    } else if (arg === '--backend' && i + 1 < argv.length) {
      backendPreset = argv[++i];
    } else if (arg.startsWith('--backends=')) {
      backendsOverride = arg.slice('--backends='.length);
    } else if (arg === '--backends' && i + 1 < argv.length) {
      backendsOverride = argv[++i];
    } else if (arg.startsWith('--ios-runtime=')) {
      iosRuntimeArg = arg.slice('--ios-runtime='.length);
    } else if (arg === '--ios-runtime' && i + 1 < argv.length) {
      iosRuntimeArg = argv[++i];
    } else if (!arg.startsWith('-') && !appDirArg) {
      appDirArg = arg;
    } else {
      console.error(`[build-ios-app] Unknown argument: ${arg}`);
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
    console.error('[build-ios-app] Missing required <app-dir> argument.');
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
  if (!bundleId) {
    const pkgPath = path.join(appDir, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      const nsId =
        typeof pkg?.nativescript?.id === 'string'
          ? pkg.nativescript.id
          : pkg?.nativescript?.id?.ios;
      if (nsId) {
        bundleId = nsId;
      }
    }
  }
  if (!bundleId) {
    const suffix =
      baseName.replace(/^(ios|demo)-/, '').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase() || 'app';
    bundleId = `org.nativescript.experiment.${suffix}`;
  }

  if (!/^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z][a-zA-Z0-9-]*)+$/.test(bundleId)) {
    throw new Error(`Invalid iOS --bundle-id: "${bundleId}"`);
  }

  if (!appName) {
    appName = baseName;
  }

  const iosRuntimeDir = iosRuntimeArg
    ? path.resolve(process.cwd(), iosRuntimeArg)
    : defaultIosRuntimeDir;

  return {
    appDir,
    bundleId,
    appName,
    backendsOverride,
    iosRuntimeDir,
    destination,
    release,
    clean,
    dryRunDiscovery,
  };
}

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

function sanitizePackageDirName(pkgName) {
  return pkgName.replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function indexPackagesDir(packagesDir, workspaceCache) {
  const cached = workspaceCache.get(packagesDir);
  if (cached) return cached;

  const map = new Map();
  if (!existsSync(packagesDir)) {
    workspaceCache.set(packagesDir, map);
    return map;
  }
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
    const pkgDir = path.join(packagesDir, entry.name);
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!existsSync(pkgJsonPath)) continue;
    try {
      const parsed = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
      if (typeof parsed?.name === 'string' && parsed.name.length > 0 && !map.has(parsed.name)) {
        map.set(parsed.name, pkgDir);
      }
    } catch {
      // Ignore malformed package.json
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

function collectIosPayload(iosDir) {
  const swiftFiles = [];
  const objcFiles = [];
  const headerFiles = [];
  const podspecFiles = [];
  const xcframeworks = [];
  const moduleMaps = [];
  let hasPodfile = false;

  const walk = (dir, relPrefix) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        compareAscii(a.name, b.name),
      );
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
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
          moduleMaps.push(relPosix);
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
  moduleMaps.sort(compareAscii);

  return {
    swiftFiles,
    objcFiles,
    headerFiles,
    podspecFiles,
    hasPodfile,
    xcframeworks,
    moduleMaps,
  };
}

function inspectIosPackage(pkgName, pkgDir) {
  const iosDir = path.join(pkgDir, 'platforms', 'ios');
  if (!existsSync(iosDir)) return null;
  try {
    if (!statSync(iosDir).isDirectory()) return null;
  } catch {
    return null;
  }

  const payload = collectIosPayload(iosDir);
  const hasIosPayload =
    payload.swiftFiles.length > 0 ||
    payload.objcFiles.length > 0 ||
    payload.headerFiles.length > 0 ||
    payload.podspecFiles.length > 0 ||
    payload.hasPodfile ||
    payload.xcframeworks.length > 0 ||
    payload.moduleMaps.length > 0;

  if (!hasIosPayload) return null;

  return {
    name: pkgName,
    dir: pkgDir,
    realDir: safeRealpath(pkgDir),
    iosDir,
    ...payload,
  };
}

function isLayoutBackendPackage(pkg) {
  return pkg.name === '@ns-experiment/compat' || pkg.name.startsWith('@ns-experiment/layout-');
}

function discoverAllIosPackages(appDir, workspaceCache) {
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

    const inspected = inspectIosPackage(name, pkgDir);
    if (inspected && !discoveredNames.has(inspected.name)) {
      discoveredByRealDir.set(realDir, inspected);
      discoveredNames.add(inspected.name);
    }

    enqueueDeps(path.join(pkgDir, 'package.json'), pkgDir, false);
  }

  return [...discoveredByRealDir.values()].sort((a, b) => compareAscii(a.name, b.name));
}

/**
 * Recursively walks `package.json` dependencies across workspace `packages/*` and `node_modules/**`
 * and returns every discovered package shipping a `platforms/ios/` payload.
 * When `backendsOverride` is provided, selects only those layout backend package(s) while keeping
 * non-layout native packages (such as `widget-collection-view` or `image-cache`).
 */
export function discoverIosPlatformPackages(appDir, backendsOverride = null) {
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
          const inspected = inspectIosPackage(candidate, pkgDir);
          if (inspected && !selectedByRealDir.has(inspected.realDir)) {
            selectedByRealDir.set(inspected.realDir, inspected);
            selectedNames.add(inspected.name);
          }
          matched = true;
          break;
        }
      }
      if (!matched) {
        console.warn(`[build-ios-app] Warning: --backends entry "${tok}" could not be resolved.`);
      }
    }

    for (const pkg of discoverAllIosPackages(resolvedAppDir, workspaceCache)) {
      if (isLayoutBackendPackage(pkg)) continue;
      if (!selectedByRealDir.has(pkg.realDir) && !selectedNames.has(pkg.name)) {
        selectedByRealDir.set(pkg.realDir, pkg);
        selectedNames.add(pkg.name);
      }
    }

    return [...selectedByRealDir.values()].sort((a, b) => compareAscii(a.name, b.name));
  }

  return discoverAllIosPackages(resolvedAppDir, workspaceCache);
}

export function formatDiscoverySummary(discoveredIosPackages) {
  if (discoveredIosPackages.length === 0) {
    return '[build-ios-app] Auto-discovered native iOS packages: (none)';
  }
  const items = discoveredIosPackages.map((pkg) => {
    const tags = [];
    if (pkg.swiftFiles.length > 0) tags.push(`swift=${pkg.swiftFiles.length}`);
    if (pkg.objcFiles.length > 0) tags.push(`objc=${pkg.objcFiles.length}`);
    if (pkg.headerFiles.length > 0) tags.push(`headers=${pkg.headerFiles.length}`);
    if (pkg.podspecFiles.length > 0) tags.push(`podspec=${pkg.podspecFiles.join('+')}`);
    if (pkg.hasPodfile) tags.push('Podfile');
    if (pkg.xcframeworks.length > 0) tags.push(`xcframework=${pkg.xcframeworks.join('+')}`);
    if (pkg.moduleMaps.length > 0) tags.push('module.modulemap');
    return tags.length > 0 ? `${pkg.name} [${tags.join(', ')}]` : pkg.name;
  });
  return `[build-ios-app] Auto-discovered native iOS packages (${discoveredIosPackages.length}): ${items.join('; ')}`;
}

export function generatePodfile({ targetName, discoveredPackages }) {
  const lines = [
    "platform :ios, '15.0'",
    'use_frameworks! :linkage => :static',
    '',
    `target '${targetName}' do`,
  ];

  const podEntries = [];
  for (const pkg of discoveredPackages) {
    const stagedName = sanitizePackageDirName(pkg.name);
    for (const podspecRel of pkg.podspecFiles) {
      const podName = path.basename(podspecRel, '.podspec');
      const podDirPosix = path.posix.join('Vendor', stagedName, path.posix.dirname(podspecRel));
      podEntries.push(`  pod '${podName}', :path => '${podDirPosix}'`);
    }
  }

  if (podEntries.length === 0) {
    lines.push('  # Zero external CocoaPods required (pure SwiftPM / staged UIKit sources)');
  } else {
    lines.push(...podEntries);
  }
  lines.push('end', '');
  return lines.join('\n');
}

export function generateInfoPlist({ bundleId, appName }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>${escapeXml(appName)}</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>${escapeXml(bundleId)}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSRequiresIPhoneOS</key>
  <true/>
  <key>UILaunchScreen</key>
  <dict/>
  <key>UISupportedInterfaceOrientations</key>
  <array>
    <string>UIInterfaceOrientationPortrait</string>
    <string>UIInterfaceOrientationLandscapeLeft</string>
    <string>UIInterfaceOrientationLandscapeRight</string>
  </array>
</dict>
</plist>
`;
}

function stageIosPackage(pkg, vendorRoot) {
  const dstDir = path.join(vendorRoot, sanitizePackageDirName(pkg.name));
  rmSync(dstDir, { recursive: true, force: true });
  mkdirSync(dstDir, { recursive: true });
  cpSync(pkg.iosDir, dstDir, { recursive: true });
  return dstDir;
}

function buildViteBundle(appDir) {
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
}

function formatPackageDetails(pkg) {
  const lines = [`[build-ios-app]   - ${pkg.name} (${pkg.dir})`];
  if (pkg.swiftFiles.length > 0) lines.push(`[build-ios-app]       swift: ${pkg.swiftFiles.join(', ')}`);
  if (pkg.objcFiles.length > 0) lines.push(`[build-ios-app]       objc: ${pkg.objcFiles.join(', ')}`);
  if (pkg.headerFiles.length > 0) lines.push(`[build-ios-app]       headers: ${pkg.headerFiles.join(', ')}`);
  if (pkg.podspecFiles.length > 0) lines.push(`[build-ios-app]       podspec: ${pkg.podspecFiles.join(', ')}`);
  if (pkg.hasPodfile) lines.push('[build-ios-app]       Podfile: present');
  if (pkg.xcframeworks.length > 0) {
    lines.push(`[build-ios-app]       xcframework: ${pkg.xcframeworks.join(', ')}`);
  }
  if (pkg.moduleMaps.length > 0) {
    lines.push(`[build-ios-app]       module.modulemap: ${pkg.moduleMaps.join(', ')}`);
  }
  return lines.join('\n');
}

function main() {
  const {
    appDir,
    bundleId,
    appName,
    backendsOverride,
    iosRuntimeDir,
    destination,
    release,
    clean,
    dryRunDiscovery,
  } = parseArgs(process.argv.slice(2));

  const discoveredIosPackages = discoverIosPlatformPackages(appDir, backendsOverride);
  const containsMason = discoveredIosPackages.some(
    (p) => p.name === '@ns-experiment/layout-mason' || p.name.includes('mason'),
  );

  if (dryRunDiscovery) {
    console.log(formatDiscoverySummary(discoveredIosPackages));
    console.log(`[build-ios-app] Mason included: ${containsMason ? 'yes' : 'no'}`);
    for (const pkg of discoveredIosPackages) {
      console.log(formatPackageDetails(pkg));
    }
    const destFlag = destination === 'device' ? '--device' : '--simulator';
    const relFlag = release ? ' --release' : '';
    const backendFlag = backendsOverride ? ` --backends=${backendsOverride}` : '';
    console.log(
      `[build-ios-app] Next step (macOS): node scripts/build-ios-app.mjs ${path.relative(repoRoot, appDir).replace(/\\/g, '/')} --bundle-id=${bundleId} --app-name="${appName}"${backendFlag} ${destFlag}${relFlag}`,
    );
    return;
  }

  const configuration = release ? 'Release' : 'Debug';
  const xcodeDest =
    destination === 'device' ? 'generic/platform=iOS' : 'generic/platform=iOS Simulator';
  const stageDir = path.join(appDir, 'platforms', 'ios-experiment');
  const vendorDir = path.join(stageDir, 'Vendor');
  const stagedAppDir = path.join(stageDir, 'app');
  const targetName = appName.replace(/[^a-zA-Z0-9_]/g, '') || 'NsExperimentApp';

  console.log(
    `[build-ios-app] Target: ${path.relative(repoRoot, appDir)} (bundleId=${bundleId}, name="${appName}", destination=${destination}, config=${configuration})`,
  );

  console.log('[build-ios-app] 1. Building Vite bundle (dist/bundle.js)...');
  buildViteBundle(appDir);

  const bundlePath = path.join(appDir, 'dist', 'bundle.js');
  if (!existsSync(bundlePath)) {
    throw new Error(`Expected Vite bundle not found at ${bundlePath}`);
  }

  if (clean && existsSync(stageDir)) {
    console.log('[build-ios-app] Cleaning platforms/ios-experiment...');
    rmSync(stageDir, { recursive: true, force: true });
  }

  console.log('[build-ios-app] 2. Staging discovered platforms/ios/ packages, Podfile, Info.plist, and bundle...');
  mkdirSync(vendorDir, { recursive: true });
  mkdirSync(stagedAppDir, { recursive: true });

  console.log(formatDiscoverySummary(discoveredIosPackages));
  const stagedManifest = [];
  for (const pkg of discoveredIosPackages) {
    const dst = stageIosPackage(pkg, vendorDir);
    stagedManifest.push({
      packageName: pkg.name,
      stagedDir: path.relative(stageDir, dst).replace(/\\/g, '/'),
      swiftFiles: pkg.swiftFiles,
      objcFiles: pkg.objcFiles,
      headerFiles: pkg.headerFiles,
      podspecFiles: pkg.podspecFiles,
      hasPodfile: pkg.hasPodfile,
      xcframeworks: pkg.xcframeworks,
      moduleMaps: pkg.moduleMaps,
    });
  }

  const podfileText = generatePodfile({
    targetName,
    discoveredPackages: discoveredIosPackages,
  });
  writeFileSync(path.join(stageDir, 'Podfile'), podfileText, 'utf8');
  writeFileSync(path.join(stageDir, 'Info.plist'), generateInfoPlist({ bundleId, appName }), 'utf8');
  writeFileSync(
    path.join(stageDir, 'ios-discovery-manifest.json'),
    `${JSON.stringify(
      {
        bundleId,
        appName,
        destination,
        configuration,
        containsMason,
        iosRuntimeInstalled: existsSync(iosRuntimeDir),
        packages: stagedManifest,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  cpSync(bundlePath, path.join(stagedAppDir, 'bundle.js'));
  writeFileSync(
    path.join(stagedAppDir, 'package.json'),
    `${JSON.stringify({ id: bundleId, main: 'bundle.js' }, null, 2)}\n`,
    'utf8',
  );

  const stageRelPosix = path.relative(repoRoot, stageDir).replace(/\\/g, '/');
  if (process.platform !== 'darwin') {
    console.log(
      `[build-ios-app] Non-macOS host (${process.platform}): staged ${stagedManifest.length} iOS package(s) to ${stageRelPosix}.`,
    );
    console.log(
      `[build-ios-app] Run on macOS: xcodebuild build -scheme ${targetName} -destination '${xcodeDest}' -configuration ${configuration}`,
    );
    return;
  }

  if (stagedManifest.some((p) => p.podspecFiles.length > 0)) {
    const podCheck = spawnSync('which', ['pod'], { encoding: 'utf8' });
    if (podCheck.status === 0) {
      console.log('[build-ios-app] 3. Running pod install...');
      const podRes = spawnSync('pod', ['install'], { cwd: stageDir, stdio: 'inherit' });
      if (podRes.status !== 0) {
        process.exit(podRes.status ?? 1);
      }
    } else {
      console.warn('[build-ios-app] Warning: CocoaPods (pod) not found; skipping pod install.');
    }
  }

  if (!existsSync(path.join(repoRoot, 'Package.swift')) && !existsSync(iosRuntimeDir)) {
    console.log(
      `[build-ios-app] Staged iOS bundle & sources at ${stageRelPosix}; install @nativescript/ios or provide Package.swift to run xcodebuild.`,
    );
    return;
  }

  const workspaceEntries = readdirSync(stageDir).filter((f) => f.endsWith('.xcworkspace'));
  const projectEntries = readdirSync(stageDir).filter((f) => f.endsWith('.xcodeproj'));
  const xcodeArgs = ['build'];
  if (workspaceEntries.length > 0) {
    xcodeArgs.push('-workspace', path.join(stageDir, workspaceEntries[0]));
  } else if (projectEntries.length > 0) {
    xcodeArgs.push('-project', path.join(stageDir, projectEntries[0]));
  }
  xcodeArgs.push(
    '-scheme',
    targetName,
    '-destination',
    xcodeDest,
    '-configuration',
    configuration,
  );

  console.log(`[build-ios-app] 4. Running xcodebuild ${xcodeArgs.join(' ')}...`);
  const xcodeRes = spawnSync('xcodebuild', xcodeArgs, {
    cwd: workspaceEntries.length > 0 || projectEntries.length > 0 ? stageDir : repoRoot,
    stdio: 'inherit',
  });
  if (xcodeRes.status !== 0) {
    process.exit(xcodeRes.status ?? 1);
  }
  console.log(`[build-ios-app] SUCCESS (${bundleId}): ${stageRelPosix}`);
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
