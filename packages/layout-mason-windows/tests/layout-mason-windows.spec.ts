import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_WINDOWS_METADATA,
  getMasonWindowsPackageRoot,
  getMasonWindowsPlatformDir,
  getMasonWindowsPrebuiltPath,
  resolveMasonWindowsLib,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('@ns-experiment/layout-mason-windows companion package', () => {
  it('declares win32/x64 metadata, zero custom ns manifest, and platforms/windows/ metadata', () => {
    const pkgRoot = getMasonWindowsPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe('@ns-experiment/layout-mason-windows');
    expect(pkg['os']).toEqual(['win32']);
    expect(pkg['cpu']).toEqual(['x64']);
    expect(pkg['ns']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');

    const metaPath = path.join(getMasonWindowsPlatformDir(), 'mason-prebuilt.json');
    expect(fs.existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
    expect(meta['platform']).toBe(MASON_WINDOWS_METADATA.platform);
    expect(meta['triple']).toBe(MASON_WINDOWS_METADATA.triple);
    expect(meta['library']).toBe(MASON_WINDOWS_METADATA.libraryName);
  });

  it('resolves ns_mason_core.lib from companion package first with clean fallback path', () => {
    const res = resolveMasonWindowsLib();
    expect(res.candidates[0]).toBe(getMasonWindowsPrebuiltPath());
    expect(res.candidates[0]).toContain('layout-mason-windows');
    expect(res.candidates[1]).toContain('layout-mason');
    expect(res.buildCommand).toBe('node scripts/build-mason-core.mjs --target=windows');

    if (fs.existsSync(getMasonWindowsPrebuiltPath())) {
      expect(res.exists).toBe(true);
      expect(res.source).toBe('companion');
      expect(res.path).toBe(getMasonWindowsPrebuiltPath());
    }

    const tmpFallback = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-mason-win-fb-'));
    tempDirs.push(tmpFallback);
    const resWithCustomFallback = resolveMasonWindowsLib({ fallbackBaseDir: tmpFallback });
    expect(resWithCustomFallback.candidates[1]).toBe(
      path.join(tmpFallback, 'native', 'prebuilt', 'windows-x86_64', 'ns_mason_core.lib'),
    );
  });
});
