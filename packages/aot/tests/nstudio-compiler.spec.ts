import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildNstudioCompileArgs, resolveNstudioCompiler } from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

describe('@nstudio/nativescript-compiler integration helper', () => {
  it('resolves the installed @nstudio/nativescript-compiler package and Android kit', () => {
    const resolved = resolveNstudioCompiler(path.join(repoRoot, 'apps', 'demo-aot'));

    expect(resolved.packageName).toBe('@nstudio/nativescript-compiler');
    expect(resolved.version).toMatch(/^9\.2\.0-/);
    expect(resolved.binPath.endsWith(path.join('bin', 'ns-compiled.js'))).toBe(true);
    expect(resolved.doctorBinPath.endsWith(path.join('bin', 'ns-compiled-doctor.js'))).toBe(true);
    expect(resolved.expectedCoreVersion).toBe('9.2.0-next.20');
    expect(resolved.widgetsAarPath?.endsWith('widgets-release.aar')).toBe(true);
    expect(resolved.capabilities).toEqual({
      android: true,
      ios: true,
      narrowKitKeeps: true,
      profileStartup: true,
      verifyTrace: true,
      doctor: true,
    });
  });

  it('throws a descriptive error when @nstudio/nativescript-compiler is absent', () => {
    const emptyDir = mkdtempSync(path.join(tmpdir(), 'ns-nstudio-missing-'));
    try {
      expect(() => resolveNstudioCompiler(emptyDir)).toThrow(
        /Unable to resolve @nstudio\/nativescript-compiler/,
      );
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('builds default Android compile arguments with --build enabled', () => {
    const args = buildNstudioCompileArgs({
      appDir: 'apps/demo-aot',
    });

    expect(args).toEqual(['apps/demo-aot', '--platform', 'android', '--build']);
  });

  it('builds full ns-compiled CLI arguments and honors build: false', () => {
    const args = buildNstudioCompileArgs({
      appDir: 'apps/demo-aot',
      platform: 'android',
      outDir: 'apps/demo-aot/platforms/compiled/android',
      name: 'DemoAot',
      bundleId: 'org.nativescript.experiment.aot',
      build: false,
      aab: true,
      widgetsAar: 'widgets-release.aar',
      profileStartup: true,
      verifyTrace: true,
      allowCoreMismatch: true,
      allowUnimplementedProperties: true,
      xmlStrict: true,
      skipToolchainCheck: true,
    });

    expect(args).toEqual([
      'apps/demo-aot',
      '--platform',
      'android',
      '--out',
      'apps/demo-aot/platforms/compiled/android',
      '--name',
      'DemoAot',
      '--bundle',
      'org.nativescript.experiment.aot',
      '--aab',
      '--widgets',
      'widgets-release.aar',
      '--profile-startup',
      '--verify-trace',
      '--allow-core-mismatch',
      '--allow-unimplemented-properties',
      '--xml-strict',
      '--skip-toolchain-check',
    ]);
  });
});
