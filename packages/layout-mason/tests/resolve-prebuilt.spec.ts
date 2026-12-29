import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_PREBUILT_TARGETS,
  getMasonNativeIncludeDir,
  getMasonPrebuiltOutputPath,
  resolveMasonPrebuiltInfo,
  resolveMasonPrebuiltLib,
} from '../native/resolve-prebuilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_PKG_DIR = path.resolve(__dirname, '..');

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('@ns-experiment/layout-mason base package & prebuilt resolver', () => {
  it('stays pure TS + C ABI header with optionalDependencies pointing to per-OS companions', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(BASE_PKG_DIR, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe('@ns-experiment/layout-mason');
    expect(pkg['ns']).toBeUndefined();
    expect(pkg['optionalDependencies']).toEqual({
      '@ns-experiment/layout-mason-android': 'workspace:*',
      '@ns-experiment/layout-mason-windows': 'workspace:*',
      '@ns-experiment/layout-mason-linux': 'workspace:*',
    });

    // Native Android files now live in @ns-experiment/layout-mason-android
    expect(fs.existsSync(path.join(BASE_PKG_DIR, 'platforms'))).toBe(false);
    // Shared C ABI header & Rust crate stay in base package
    expect(fs.existsSync(path.join(getMasonNativeIncludeDir(), 'ns_mason_v2.h'))).toBe(true);
    expect(fs.existsSync(path.join(BASE_PKG_DIR, 'crates', 'ns-mason-core', 'Cargo.toml'))).toBe(true);
  });

  it('prefers companion package prebuilt path over legacy fallback path', () => {
    const root = createTempDir('ns-mason-resolve-');
    const baseDir = path.join(root, 'layout-mason');
    const winDir = path.join(root, 'layout-mason-windows');
    const companionLib = path.join(winDir, 'native', 'prebuilt', 'windows-x86_64', 'ns_mason_core.lib');
    const fallbackLib = path.join(baseDir, 'native', 'prebuilt', 'windows-x86_64', 'ns_mason_core.lib');

    fs.mkdirSync(path.dirname(companionLib), { recursive: true });
    fs.mkdirSync(path.dirname(fallbackLib), { recursive: true });
    fs.writeFileSync(companionLib, 'companion');
    fs.writeFileSync(fallbackLib, 'fallback');

    const info = resolveMasonPrebuiltInfo('windows', {
      basePackageDir: baseDir,
      packagesDir: root,
    });
    expect(info.exists).toBe(true);
    expect(info.source).toBe('companion');
    expect(info.path).toBe(companionLib);
    expect(
      resolveMasonPrebuiltLib('windows', { basePackageDir: baseDir, packagesDir: root }),
    ).toBe(companionLib);
  });

  it('falls back cleanly to packages/layout-mason/native/prebuilt when companion archive is absent', () => {
    const root = createTempDir('ns-mason-fallback-');
    const baseDir = path.join(root, 'layout-mason');
    const fallbackLib = path.join(baseDir, 'native', 'prebuilt', 'linux-x86_64', 'libns_mason_core.a');

    fs.mkdirSync(path.dirname(fallbackLib), { recursive: true });
    fs.writeFileSync(fallbackLib, 'legacy-linux-archive');

    const info = resolveMasonPrebuiltInfo('linux', {
      basePackageDir: baseDir,
      packagesDir: root,
    });
    expect(info.exists).toBe(true);
    expect(info.source).toBe('fallback');
    expect(info.path).toBe(fallbackLib);
    expect(
      resolveMasonPrebuiltLib('linux', { basePackageDir: baseDir, packagesDir: root }),
    ).toBe(fallbackLib);
  });

  it('resolves node_modules companion package when workspace sibling is absent', () => {
    const root = createTempDir('ns-mason-nm-');
    const fakeApp = path.join(root, 'app');
    const baseDir = path.join(fakeApp, 'node_modules', '@ns-experiment', 'layout-mason');
    const nmCompanion = path.join(
      fakeApp,
      'node_modules',
      '@ns-experiment',
      'layout-mason-android',
    );
    const arm64Lib = path.join(
      nmCompanion,
      'native',
      'prebuilt',
      'android-arm64-v8a',
      'libns_mason_core.a',
    );

    fs.mkdirSync(baseDir, { recursive: true });
    fs.mkdirSync(path.dirname(arm64Lib), { recursive: true });
    fs.writeFileSync(
      path.join(nmCompanion, 'package.json'),
      JSON.stringify({ name: '@ns-experiment/layout-mason-android', version: '0.0.0' }),
    );
    fs.writeFileSync(arm64Lib, 'arm64-archive');

    const info = resolveMasonPrebuiltInfo('android-arm64', {
      basePackageDir: baseDir,
      packagesDir: path.join(root, 'empty-ws'),
      fromDir: baseDir,
    });
    expect(info.exists).toBe(true);
    expect(info.source).toBe('companion');
    expect(info.path).toBe(arm64Lib);
  });

  it('returns canonical companion path when missing and throws descriptive error when required: true', () => {
    const root = createTempDir('ns-mason-missing-');
    const baseDir = path.join(root, 'layout-mason');
    const expectedOutput = getMasonPrebuiltOutputPath('android-x86_64', { packagesDir: root });

    const info = resolveMasonPrebuiltInfo('android-x86_64', {
      basePackageDir: baseDir,
      packagesDir: root,
    });
    expect(info.exists).toBe(false);
    expect(info.source).toBe('missing');
    expect(info.path).toBe(expectedOutput);
    expect(info.buildCommand).toBe('node scripts/build-mason-core.mjs --target=android');

    expect(
      resolveMasonPrebuiltLib('android-x86_64', { basePackageDir: baseDir, packagesDir: root }),
    ).toBe(expectedOutput);

    expect(() =>
      resolveMasonPrebuiltLib('android-x86_64', {
        basePackageDir: baseDir,
        packagesDir: root,
        required: true,
      }),
    ).toThrow(/node scripts\/build-mason-core\.mjs --target=android/);

    expect(() => resolveMasonPrebuiltLib('unknown-target' as 'windows')).toThrow(
      /Unknown Mason prebuilt target/,
    );
    expect(Object.keys(MASON_PREBUILT_TARGETS).sort()).toEqual([
      'android-arm64',
      'android-x86_64',
      'linux',
      'windows',
    ]);
  });
});
