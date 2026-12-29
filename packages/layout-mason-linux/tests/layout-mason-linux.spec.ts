import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASON_LINUX_METADATA,
  getMasonLinuxPackageRoot,
  getMasonLinuxPlatformDir,
  getMasonLinuxPrebuiltPath,
  resolveMasonLinuxLib,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('@ns-experiment/layout-mason-linux companion package', () => {
  it('declares linux/x64 metadata, zero custom ns manifest, and platforms/linux/ metadata', () => {
    const pkgRoot = getMasonLinuxPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe('@ns-experiment/layout-mason-linux');
    expect(pkg['os']).toEqual(['linux']);
    expect(pkg['cpu']).toEqual(['x64']);
    expect(pkg['ns']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');

    const metaPath = path.join(getMasonLinuxPlatformDir(), 'mason-prebuilt.json');
    expect(fs.existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
    expect(meta['platform']).toBe(MASON_LINUX_METADATA.platform);
    expect(meta['triple']).toBe(MASON_LINUX_METADATA.triple);
    expect(meta['library']).toBe(MASON_LINUX_METADATA.libraryName);
  });

  it('resolves libns_mason_core.a from companion package first with clean fallback path', () => {
    const res = resolveMasonLinuxLib();
    expect(res.candidates[0]).toBe(getMasonLinuxPrebuiltPath());
    expect(res.candidates[0]).toContain('layout-mason-linux');
    expect(res.candidates[1]).toContain('layout-mason');
    expect(res.buildCommand).toBe('node scripts/build-mason-core.mjs --target=linux');

    if (fs.existsSync(getMasonLinuxPrebuiltPath())) {
      expect(res.exists).toBe(true);
      expect(res.source).toBe('companion');
      expect(res.path).toBe(getMasonLinuxPrebuiltPath());
    }

    const tmpFallback = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-mason-linux-fb-'));
    tempDirs.push(tmpFallback);
    const resWithCustomFallback = resolveMasonLinuxLib({ fallbackBaseDir: tmpFallback });
    expect(resWithCustomFallback.candidates[1]).toBe(
      path.join(tmpFallback, 'native', 'prebuilt', 'linux-x86_64', 'libns_mason_core.a'),
    );
  });
});
