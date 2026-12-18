#!/usr/bin/env node
/**
 * Shared multi-app Android build script for `@ns-experiment` apps on `@nativescript/android@9.1.3`.
 *
 * Usage:
 *   node scripts/build-android-app.mjs <app-dir> --app-id=<org.nativescript.experiment.xxx> --app-name=<Label> [--abis=x86_64] [--clean] [--release]
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const frameworkDir = path.join(repoRoot, 'node_modules', '@nativescript', 'android', 'framework');
const templateAppResDir = path.join(repoRoot, 'apps', 'demo', 'App_Resources', 'Android');

function usage(exitCode = 1) {
  console.error(
    'Usage: node scripts/build-android-app.mjs <app-dir> --app-id=<org.nativescript.experiment.xxx> --app-name=<Label> [--abis=x86_64] [--clean] [--release | --non-debuggable]',
  );
  process.exit(exitCode);
}

function parseArgs(argv) {
  let appDirArg = null;
  let appId = null;
  let appName = null;
  let abis = 'x86_64';
  let clean = false;
  let release = false;
  let nonDebuggable = false;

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
    } else if (!arg.startsWith('-') && !appDirArg) {
      appDirArg = arg;
    } else {
      console.error(`[build-android-app] Unknown argument: ${arg}`);
      usage(1);
    }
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

  return { appDir, appId, appName, abis, clean, release, nonDebuggable };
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

function generateAppGradle(sourceGradlePath, { appId, cppDir, hasMasonKitAar, variant, nonDebuggable }) {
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
  text = text.replace(
    /namespace\s*=\s*"[^"]+"/,
    `namespace = "${appId}"`,
  );
  text = text.replace(
    /applicationId\s*=\s*"[^"]+"/,
    `applicationId = "${appId}"`,
  );
  if (hasMasonKitAar) {
    text += `
// Native Rust MasonKit AAR (@ns-experiment/layout-mason/platforms/android/masonkit-release.aar)
dependencies {
    implementation "com.google.code.gson:gson:2.10"
    implementation "com.github.bumptech.glide:glide:4.14.2"
    implementation "org.nativescript:fontmanager:1.0.8"
    implementation "androidx.recyclerview:recyclerview:1.3.2"
}

android {
    defaultConfig {
        multiDexEnabled true
    }
    packagingOptions {
        pickFirst "lib/armeabi-v7a/libc++_shared.so"
        pickFirst "lib/arm64-v8a/libc++_shared.so"
        pickFirst "lib/x86_64/libc++_shared.so"
        pickFirst "lib/x86/libc++_shared.so"
        pickFirst "lib/armeabi-v7a/libNativeScript.so"
        pickFirst "lib/arm64-v8a/libNativeScript.so"
        pickFirst "lib/x86_64/libNativeScript.so"
        pickFirst "lib/x86/libNativeScript.so"
    }
}
`;
  }
  // Ensure fresh builds that exclude `runSbg` still populate `mdg-java-dependencies.txt`
  // (android.jar + runtime AAR JARs) before `buildMetadata` generates V8 metadata, and
  // satisfy Gradle 8 task ordering after `compileDebugKotlin` on incremental builds.
  text += `
tasks.matching { it.name == 'cleanupAllJars' || it.name.startsWith('extract_') || it.name == 'collectAllJars' }.configureEach {
    mustRunAfter('compile${variant}Kotlin')
}
tasks.matching { it.name == 'buildMetadata' }.configureEach {
    dependsOn('collectAllJars')
}
`;
  if (nonDebuggable) {
    // Benchmark builds: a debuggable APK runs all app-side Kotlin (NsAndroidRuntime + the
    // MasonKit AAR) in ART's debug interpreter/JIT with CheckJNI enabled, while framework
    // views (LinearLayout/TextView) stay AOT-compiled in the boot image. That skews any
    // comparison against a pure-Android baseline, so benchmarks should run non-debuggable.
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

function patchManifest(manifestText, appId, { nonDebuggable = false } = {}) {
  let patched = manifestText.replace(/org\.nativescript\.next\.demo/g, appId);
  if (/\bpackage="[^"]*"/.test(patched)) {
    patched = patched.replace(/\bpackage="[^"]*"/, `package="${appId}"`);
  }
  if (nonDebuggable && !/<profileable\b/.test(patched)) {
    // Keep simpleperf / Perfetto app profiling available on the non-debuggable build.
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

const { appDir, appId, appName, abis, clean, release, nonDebuggable } = parseArgs(process.argv.slice(2));
// Release: non-debuggable APK with the `nativescript-optimized` runtime (no V8 inspector),
// signed with the local debug keystore so it installs over adb. Benchmarks must use this.
// --non-debuggable: debug variant (inspector-capable runtime) with debuggable=false, for profiling.
const variant = release ? 'Release' : 'Debug';
const platformAndroidDir = path.join(appDir, 'platforms', 'android');
const appMainDir = path.join(platformAndroidDir, 'app', 'src', 'main');
const assetsAppDir = path.join(appMainDir, 'assets', 'app');
const stagedResourcesRoot = path.join(platformAndroidDir, '.ns-experiment-app-resources');
const stagedResourcesAndroidDir = path.join(stagedResourcesRoot, 'Android');

if (!existsSync(frameworkDir)) {
  throw new Error(`@nativescript/android framework not found at ${frameworkDir}. Run yarn install first.`);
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
  console.log('[build-android-app] 2. Staging @nativescript/android@9.1.3 Gradle project...');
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

// Empty NativeScript plugin dependencies list (all workspace widget Kotlin sources
// are wired directly via staged app.gradle with zero legacy ns plugin manifests).
writeFileSync(path.join(platformAndroidDir, 'dependencies.json'), '[]\n', 'utf8');

console.log('[build-android-app] 3. Syncing shared native runtime, per-app config, and Vite bundle...');
const templateMainDir = path.join(templateAppResDir, 'src', 'main');
const localAppResDir = path.join(appDir, 'App_Resources', 'Android');
const localMainDir = path.join(localAppResDir, 'src', 'main');
const hasDistinctLocalMain =
  existsSync(localMainDir) && path.resolve(localMainDir) !== path.resolve(templateMainDir);

cpSync(path.join(templateMainDir, 'java'), path.join(appMainDir, 'java'), { recursive: true });
cpSync(path.join(templateMainDir, 'res'), path.join(appMainDir, 'res'), { recursive: true });
cpSync(
  path.join(templateMainDir, 'AndroidManifest.xml'),
  path.join(appMainDir, 'AndroidManifest.xml'),
);

if (hasDistinctLocalMain) {
  if (existsSync(path.join(localMainDir, 'java'))) {
    cpSync(path.join(localMainDir, 'java'), path.join(appMainDir, 'java'), { recursive: true });
  }
  if (existsSync(path.join(localMainDir, 'res'))) {
    cpSync(path.join(localMainDir, 'res'), path.join(appMainDir, 'res'), { recursive: true });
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

// Stage generated app.gradle with per-app namespace & applicationId and shared C11/N-API CMake path
const sourceAppGradle = existsSync(path.join(localAppResDir, 'app.gradle'))
  ? path.join(localAppResDir, 'app.gradle')
  : path.join(templateAppResDir, 'app.gradle');
const cppDir = existsSync(path.join(localMainDir, 'cpp', 'CMakeLists.txt'))
  ? path.join(localMainDir, 'cpp')
  : path.join(templateMainDir, 'cpp');

const masonKitAarPath = path.join(
  repoRoot,
  'packages',
  'layout-mason',
  'platforms',
  'android',
  'masonkit-release.aar',
);
const hasMasonKitAar = existsSync(masonKitAarPath);

mkdirSync(stagedResourcesAndroidDir, { recursive: true });
if (hasMasonKitAar) {
  const stagedLibsDir = path.join(stagedResourcesAndroidDir, 'libs');
  mkdirSync(stagedLibsDir, { recursive: true });
  cpSync(masonKitAarPath, path.join(stagedLibsDir, 'masonkit-release.aar'));
  console.log('[build-android-app]   + Wired native Rust MasonKit AAR (masonkit-release.aar)');
}
writeFileSync(
  path.join(stagedResourcesAndroidDir, 'app.gradle'),
  generateAppGradle(sourceAppGradle, { appId, cppDir, hasMasonKitAar, variant, nonDebuggable: nonDebuggable && !release }),
  'utf8',
);

// Stage Vite bundle & per-app assets/app/package.json
mkdirSync(assetsAppDir, { recursive: true });
cpSync(bundlePath, path.join(assetsAppDir, 'bundle.js'));
writeFileSync(
  path.join(assetsAppDir, 'package.json'),
  JSON.stringify({ id: appId, main: 'bundle.js' }, null, 2) + '\n',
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
