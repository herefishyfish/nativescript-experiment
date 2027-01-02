#!/usr/bin/env node
/**
 * Thin Android AOT build wrapper delegating 100% of compilation and Gradle builds
 * directly to `@nstudio/nativescript-compiler` (`ns-compiled` / `ns-compiled-doctor`).
 *
 * Usage:
 *   node scripts/build-android-aot.mjs [appDir] [options]
 *
 * Options:
 *   --out <dir>              Output Gradle project directory
 *   --name <Name>            App name (PascalCase)
 *   --bundle <id>            Android applicationId
 *   --build / --no-build     Run Gradle release build (default: true)
 *   --profile-startup        Pass --profile-startup to ns-compiled
 *   --verify-trace           Pass --verify-trace to ns-compiled
 *   --allow-core-mismatch    Pass --allow-core-mismatch to ns-compiled
 *   --widgets <aar>          Override path to widgets-release.aar
 *   --kit <stock|experiment> Select Android kit: stock (@nstudio) or experiment (packages/tooling/aot-kit-android)
 *   --doctor                 Run ns-compiled-doctor for Android instead of compiling
 *   --audit                  Audit the built release APK (size, .so, bundle.js, DEX, icons)
 *   --help, -h               Show usage
 */

import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function usage(exitCode = 1) {
  console.error(
    [
      'Usage: node scripts/build-android-aot.mjs [appDir] [options]',
      '',
      'Options:',
      '  --out <dir>              Output Gradle project directory',
      '  --name <Name>            App name',
      '  --bundle <id>            Android applicationId',
      '  --build                  Build release APK with Gradle (default: true)',
      '  --no-build               Generate Kotlin/Gradle project only',
      '  --profile-startup        Enable startup timing instrumentation',
      '  --verify-trace           Enable NS_VERIFY_EVENT trace output',
      '  --allow-core-mismatch    Allow @nativescript/core version mismatch',
      '  --widgets <aar>          Explicit path to widgets-release.aar',
      '  --kit <stock|experiment> Android kit implementation (default: stock)',
      '  --doctor                 Run ns-compiled-doctor --platform android',
      '  --audit                  Inspect resulting release APK (size, .so, bundle.js, DEX)',
      '  --help, -h               Show this help',
    ].join('\n'),
  );
  process.exit(exitCode);
}

export function parseArgs(argv) {
  const opts = {
    appDir: 'apps/demo-aot',
    out: undefined,
    name: undefined,
    bundle: undefined,
    build: true,
    profileStartup: false,
    verifyTrace: false,
    allowCoreMismatch: false,
    widgets: undefined,
    kit: 'stock',
    doctor: false,
    audit: false,
  };

  let positionalApp = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage(0);
    } else if (arg === '--build') {
      opts.build = true;
    } else if (arg === '--no-build') {
      opts.build = false;
    } else if (arg === '--profile-startup') {
      opts.profileStartup = true;
    } else if (arg === '--verify-trace') {
      opts.verifyTrace = true;
    } else if (arg === '--allow-core-mismatch') {
      opts.allowCoreMismatch = true;
    } else if (arg === '--doctor') {
      opts.doctor = true;
    } else if (arg === '--audit') {
      opts.audit = true;
    } else if (arg === '--out' && i + 1 < argv.length) {
      opts.out = argv[++i];
    } else if (arg.startsWith('--out=')) {
      opts.out = arg.slice('--out='.length);
    } else if (arg === '--name' && i + 1 < argv.length) {
      opts.name = argv[++i];
    } else if (arg.startsWith('--name=')) {
      opts.name = arg.slice('--name='.length);
    } else if (arg === '--bundle' && i + 1 < argv.length) {
      opts.bundle = argv[++i];
    } else if (arg.startsWith('--bundle=')) {
      opts.bundle = arg.slice('--bundle='.length);
    } else if (arg === '--widgets' && i + 1 < argv.length) {
      opts.widgets = argv[++i];
    } else if (arg.startsWith('--widgets=')) {
      opts.widgets = arg.slice('--widgets='.length);
    } else if (arg === '--kit' && i + 1 < argv.length) {
      opts.kit = argv[++i];
    } else if (arg.startsWith('--kit=')) {
      opts.kit = arg.slice('--kit='.length);
    } else if (!arg.startsWith('-') && !positionalApp) {
      opts.appDir = arg;
      positionalApp = true;
    } else {
      console.error(`[build-android-aot] Unknown argument: ${arg}`);
      usage(1);
    }
  }

  if (opts.kit !== 'stock' && opts.kit !== 'experiment') {
    console.error(`[build-android-aot] Invalid --kit value "${opts.kit}". Expected "stock" or "experiment".`);
    usage(1);
  }

  return opts;
}

function findInNodeModules(startDir, relPath) {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, 'node_modules', relPath);
    if (existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const fromRepo = path.join(repoRoot, 'node_modules', relPath);
  if (existsSync(fromRepo)) {
    return fromRepo;
  }
  return null;
}

export function resolveNstudioBin(appDir, binFile = 'ns-compiled.js') {
  const found = findInNodeModules(
    appDir,
    path.join('@nstudio', 'nativescript-compiler', 'bin', binFile),
  );
  if (!found) {
    throw new Error(
      `Could not find @nstudio/nativescript-compiler/bin/${binFile} from ${appDir} or workspace root. Run yarn install first.`,
    );
  }
  return found;
}

export function resolveNstudioKitAndroidDir(appDir) {
  const found = findInNodeModules(
    appDir,
    path.join('@nstudio', 'nativescript-compiler', 'kit-android'),
  );
  if (!found) {
    throw new Error(
      `Could not find @nstudio/nativescript-compiler/kit-android from ${appDir} or workspace root. Run yarn install first.`,
    );
  }
  return found;
}

export function resolveExperimentKitDir() {
  const dir = path.join(repoRoot, 'packages', 'tooling', 'aot-kit-android');
  if (!existsSync(path.join(dir, 'build.gradle.kts'))) {
    throw new Error(`Experimental AOT kit not found at ${dir}`);
  }
  return dir;
}

function toGradleSlash(p) {
  return p.replace(/\\/g, '/');
}

function kotlinStringLiteral(s) {
  return JSON.stringify(s);
}

/**
 * Rewires a generated Android project's `:kit` projectDir to `packages/tooling/aot-kit-android`
 * and injects `nstudioKitDir` in `gradle.properties` without touching `node_modules`.
 */
export function applyExperimentKitHook(outDir, nstudioKitDir, experimentKitDir = resolveExperimentKitDir()) {
  const settingsPath = path.join(outDir, 'settings.gradle.kts');
  if (!existsSync(settingsPath)) {
    throw new Error(`Expected generated settings.gradle.kts at ${settingsPath}`);
  }
  const relKitDir = toGradleSlash(path.relative(realpathSync(outDir), realpathSync(experimentKitDir)));
  const settingsText = readFileSync(settingsPath, 'utf8');
  const projectDirRe = /^project\(":kit"\)\.projectDir\s*=\s*file\([^)]*\)\s*$/m;
  if (!projectDirRe.test(settingsText)) {
    throw new Error(`Could not find project(":kit").projectDir in ${settingsPath}`);
  }
  const nextSettings = settingsText.replace(
    projectDirRe,
    `project(":kit").projectDir = file(${kotlinStringLiteral(relKitDir)})`,
  );
  if (nextSettings !== settingsText) {
    writeFileSync(settingsPath, nextSettings, 'utf8');
  }

  const propsPath = path.join(outDir, 'gradle.properties');
  const propsText = existsSync(propsPath) ? readFileSync(propsPath, 'utf8') : '';
  const propLine = `nstudioKitDir=${toGradleSlash(realpathSync(nstudioKitDir))}`;
  const propRe = /^nstudioKitDir=.*$/m;
  const nextProps = propRe.test(propsText)
    ? propsText.replace(propRe, propLine)
    : `${propsText.endsWith('\n') || propsText.length === 0 ? propsText : `${propsText}\n`}${propLine}\n`;
  if (nextProps !== propsText) {
    writeFileSync(propsPath, nextProps, 'utf8');
  }
}

function runGradleReleaseBuild(outDir, nstudioKitDir) {
  const isWin = process.platform === 'win32';
  const gradlew = path.join(nstudioKitDir, isWin ? 'gradlew.bat' : 'gradlew');
  if (!existsSync(gradlew)) {
    throw new Error(`Gradle wrapper not found at ${gradlew}`);
  }
  const gradleArgs = [
    '-p',
    outDir,
    ':assembleRelease',
    `-PnstudioKitDir=${toGradleSlash(realpathSync(nstudioKitDir))}`,
    '--quiet',
  ];
  console.log(`[build-android-aot] Building release APK with experimental kit (@ns-experiment/aot-kit-android)...`);
  const res = isWin
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', gradlew, ...gradleArgs], {
        stdio: 'inherit',
      })
    : spawnSync(gradlew, gradleArgs, { stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

export function resolveWidgetsAar(appDir) {
  return findInNodeModules(
    appDir,
    path.join('@nativescript', 'core', 'platforms', 'android', 'widgets-release.aar'),
  );
}

export function resolveAppBundleId(appDir) {
  for (const filename of ['nativescript.config.ts', 'nativescript.config.js']) {
    const configPath = path.join(appDir, filename);
    if (!existsSync(configPath)) continue;
    const text = readFileSync(configPath, 'utf8');
    const match = /\bid\s*:\s*['"]([a-zA-Z0-9_.]+)['"]/.exec(text);
    if (match) return match[1];
  }
  return undefined;
}

function readZipEntries(zipBuffer) {
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid APK/ZIP archive: End of Central Directory record not found.');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entries = [];
  let offset = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (zipBuffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory entry at offset ${offset}`);
    }
    const method = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(offset + 24);
    const nameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(offset + 42);
    const name = zipBuffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');

    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function extractZipEntry(zipBuffer, entry) {
  const lh = entry.localHeaderOffset;
  if (zipBuffer.readUInt32LE(lh) !== 0x04034b50) {
    throw new Error(`Invalid ZIP local header for ${entry.name}`);
  }
  const nameLen = zipBuffer.readUInt16LE(lh + 26);
  const extraLen = zipBuffer.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const raw = zipBuffer.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.method === 0) return raw;
  if (entry.method === 8) return inflateRawSync(raw);
  throw new Error(`Unsupported ZIP compression method ${entry.method} for ${entry.name}`);
}

function readUleb128(buf, pos) {
  let result = 0;
  let shift = 0;
  let offset = pos;
  while (offset < buf.length) {
    const byte = buf[offset++];
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result, next: offset };
}

function readDexClassDescriptors(dexBuf) {
  const magic = dexBuf.subarray(0, 4).toString('ascii');
  if (magic !== 'dex\n') return [];

  const stringIdsSize = dexBuf.readUInt32LE(56);
  const stringIdsOff = dexBuf.readUInt32LE(60);
  const typeIdsSize = dexBuf.readUInt32LE(64);
  const typeIdsOff = dexBuf.readUInt32LE(68);
  const classDefsSize = dexBuf.readUInt32LE(96);
  const classDefsOff = dexBuf.readUInt32LE(100);

  const readString = (idx) => {
    if (idx >= stringIdsSize) return '';
    const dataOff = dexBuf.readUInt32LE(stringIdsOff + idx * 4);
    const { next } = readUleb128(dexBuf, dataOff);
    let end = next;
    while (end < dexBuf.length && dexBuf[end] !== 0) end++;
    return dexBuf.subarray(next, end).toString('utf8');
  };

  const classes = [];
  for (let i = 0; i < classDefsSize; i++) {
    const classTypeIdx = dexBuf.readUInt32LE(classDefsOff + i * 32);
    if (classTypeIdx < typeIdsSize) {
      const descIdx = dexBuf.readUInt32LE(typeIdsOff + classTypeIdx * 4);
      const descriptor = readString(descIdx);
      if (descriptor.startsWith('L') && descriptor.endsWith(';')) {
        classes.push(descriptor.slice(1, -1).replace(/\//g, '.'));
      }
    }
  }
  return classes;
}

export function auditApk(apkPath) {
  const stat = statSync(apkPath);
  const buf = readFileSync(apkPath);
  const entries = readZipEntries(buf);

  const soFiles = entries.filter((e) => e.name.endsWith('.so')).map((e) => e.name);
  const jsBundleFiles = entries
    .filter((e) => e.name.includes('bundle.js') || e.name.startsWith('assets/app/'))
    .map((e) => e.name);
  const dexEntries = entries.filter((e) => /^classes\d*\.dex$/.test(e.name));
  const iconEntries = entries
    .filter((e) => e.name.includes('ic_launcher'))
    .map((e) => e.name);
  const arscEntry = entries.find((e) => e.name === 'resources.arsc');
  const arscIconNames = [];
  if (arscEntry) {
    const arscText = extractZipEntry(buf, arscEntry).toString('latin1');
    for (const token of [
      'ic_launcher_background',
      'ic_launcher_foreground',
      'ic_launcher_round',
      'ic_launcher',
    ]) {
      if (arscText.includes(token)) arscIconNames.push(token);
    }
  }

  const allClasses = [];
  for (const dexEntry of dexEntries) {
    const dexBuf = extractZipEntry(buf, dexEntry);
    allClasses.push(...readDexClassDescriptors(dexBuf));
  }

  const kitClasses = allClasses.filter((c) => c.startsWith('org.nativescript.kit.'));
  const appClasses = allClasses.filter(
    (c) =>
      c.startsWith('org.nativescript.') &&
      !c.startsWith('org.nativescript.kit.') &&
      !c.startsWith('org.nativescript.widgets.'),
  );
  const widgetClasses = allClasses.filter((c) => c.startsWith('org.nativescript.widgets.'));

  const summary = {
    apkPath,
    sizeBytes: stat.size,
    sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
    entryCount: entries.length,
    soFiles,
    jsBundleFiles,
    dexFiles: dexEntries.map((d) => ({ name: d.name, uncompressedBytes: d.uncompressedSize })),
    totalDexClasses: allClasses.length,
    kitClassCount: kitClasses.length,
    widgetClassCount: widgetClasses.length,
    appClasses: appClasses.sort(),
    iconEntries: iconEntries.sort(),
    arscIconNames,
  };

  console.log('\n=== Android Pure AOT APK Audit ===');
  console.log(`APK:               ${summary.apkPath}`);
  console.log(`Size:              ${summary.sizeBytes.toLocaleString()} bytes (${summary.sizeMB} MB)`);
  console.log(`Native .so libs:   ${summary.soFiles.length}${summary.soFiles.length ? ` [${summary.soFiles.join(', ')}]` : ' (0 — pure Kotlin/DEX, zero V8/libNativeScript.so)'}`);
  console.log(`JS bundle assets:  ${summary.jsBundleFiles.length}${summary.jsBundleFiles.length ? ` [${summary.jsBundleFiles.join(', ')}]` : ' (0 — zero assets/app/bundle.js)'}`);
  console.log(
    `DEX files:         ${summary.dexFiles.map((d) => `${d.name} (${(d.uncompressedBytes / 1024).toFixed(1)} KB)`).join(', ')}`,
  );
  console.log(`Total DEX classes: ${summary.totalDexClasses}`);
  console.log(`  org.nativescript.kit.*:     ${summary.kitClassCount}`);
  console.log(`  org.nativescript.widgets.*: ${summary.widgetClassCount}`);
  console.log(`  Compiled app classes:       ${summary.appClasses.length}`);
  if (summary.appClasses.length > 0) {
    console.log(`    ${summary.appClasses.slice(0, 20).join(', ')}${summary.appClasses.length > 20 ? ', ...' : ''}`);
  }
  const reportedIcons =
    summary.iconEntries.length > 0
      ? summary.iconEntries
      : summary.arscIconNames.map((n) => `resources.arsc:${n}`);
  console.log(`Launcher icons:    ${reportedIcons.length ? reportedIcons.join(', ') : '(none)'}`);
  console.log('==================================\n');

  return summary;
}

function findReleaseApk(outDir, name) {
  const releaseDir = path.join(outDir, 'build', 'outputs', 'apk', 'release');
  if (!existsSync(releaseDir)) return null;
  if (name) {
    const expected = path.join(releaseDir, `${name}-release.apk`);
    if (existsSync(expected)) return expected;
  }
  const apks = readdirSync(releaseDir)
    .filter((f) => f.endsWith('-release.apk') || f.endsWith('.apk'))
    .sort();
  return apks.length > 0 ? path.join(releaseDir, apks[0]) : null;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const appDir = path.resolve(process.cwd(), opts.appDir);
  if (!existsSync(appDir)) {
    console.error(`[build-android-aot] App directory not found: ${appDir}`);
    process.exit(1);
  }

  if (opts.doctor) {
    const doctorBin = resolveNstudioBin(appDir, 'ns-compiled-doctor.js');
    const doctorArgs = [doctorBin, appDir, '--platform', 'android'];
    console.log(`[build-android-aot] Delegating to @nstudio/nativescript-compiler doctor...`);
    const res = spawnSync(process.execPath, doctorArgs, { stdio: 'inherit' });
    process.exit(res.status ?? 1);
  }

  const compilerBin = resolveNstudioBin(appDir, 'ns-compiled.js');
  const outDir = opts.out
    ? path.resolve(process.cwd(), opts.out)
    : path.join(appDir, 'platforms', 'compiled', 'android');
  const widgetsAar = opts.widgets ? path.resolve(process.cwd(), opts.widgets) : resolveWidgetsAar(appDir);

  const bundleId = opts.bundle ?? resolveAppBundleId(appDir);

  const isExperimentKit = opts.kit === 'experiment';
  const args = [compilerBin, appDir, '--platform', 'android', '--out', outDir];
  if (opts.name) args.push('--name', opts.name);
  if (bundleId) args.push('--bundle', bundleId);
  if (opts.build && !isExperimentKit) args.push('--build');
  if (widgetsAar) args.push('--widgets', widgetsAar);
  if (opts.profileStartup) args.push('--profile-startup');
  if (opts.verifyTrace) args.push('--verify-trace');
  if (opts.allowCoreMismatch) args.push('--allow-core-mismatch');

  console.log(
    `[build-android-aot] Delegating to @nstudio/nativescript-compiler (${path.basename(compilerBin)}, kit=${opts.kit})`,
  );
  const res = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }

  if (isExperimentKit) {
    const nstudioKitDir = resolveNstudioKitAndroidDir(appDir);
    const experimentKitDir = resolveExperimentKitDir();
    applyExperimentKitHook(outDir, nstudioKitDir, experimentKitDir);
    console.log(
      `[build-android-aot] Hooked :kit -> ${path.relative(repoRoot, experimentKitDir)} (base=${path.relative(repoRoot, nstudioKitDir)})`,
    );
    if (opts.build) {
      runGradleReleaseBuild(outDir, nstudioKitDir);
    }
  }

  if (opts.audit) {
    if (!opts.build) {
      console.warn('[build-android-aot] --audit requested with --no-build; checking for existing release APK.');
    }
    const apkPath = findReleaseApk(outDir, opts.name);
    if (!apkPath) {
      console.error(`[build-android-aot] Could not locate built release APK under ${outDir}`);
      process.exit(1);
    }
    auditApk(apkPath);
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  main();
}
