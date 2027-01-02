import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildNstudioCompileArgs, resolveNstudioCompiler } from '../src/index.js';
import {
  applyExperimentKitHook,
  parseArgs,
  resolveExperimentKitDir,
  resolveNstudioKitAndroidDir,
} from '../../../../scripts/build-android-aot.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');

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

describe('build-android-aot --kit=experiment hook', () => {
  it('defaults --kit to stock and parses --kit=experiment and --kit experiment', () => {
    expect(parseArgs(['apps/demo-aot']).kit).toBe('stock');
    expect(parseArgs(['apps/demo-aot', '--kit=stock']).kit).toBe('stock');
    expect(parseArgs(['apps/demo-aot', '--kit=experiment']).kit).toBe('experiment');
    expect(parseArgs(['apps/demo-aot', '--kit', 'experiment']).kit).toBe('experiment');
  });

  it('resolves both @nstudio/nativescript-compiler kit-android and packages/tooling/aot-kit-android', () => {
    const stockKit = resolveNstudioKitAndroidDir(path.join(repoRoot, 'apps', 'demo-aot'));
    const experimentKit = resolveExperimentKitDir();

    expect(existsSync(path.join(stockKit, 'build.gradle.kts'))).toBe(true);
    expect(existsSync(path.join(experimentKit, 'build.gradle.kts'))).toBe(true);
    expect(experimentKit).toBe(path.join(repoRoot, 'packages', 'tooling', 'aot-kit-android'));
  });

  it('rewrites generated settings.gradle.kts and gradle.properties to mount packages/tooling/aot-kit-android', () => {
    const tempOut = mkdtempSync(path.join(tmpdir(), 'ns-aot-kit-hook-'));
    try {
      const settingsPath = path.join(tempOut, 'settings.gradle.kts');
      const propsPath = path.join(tempOut, 'gradle.properties');
      writeFileSync(
        settingsPath,
        [
          'rootProject.name = "DemoAot"',
          'include(":kit")',
          'project(":kit").projectDir = file("../../../node_modules/@nstudio/nativescript-compiler/kit-android")',
          '',
        ].join('\n'),
        'utf8',
      );
      writeFileSync(propsPath, 'android.useAndroidX=true\n', 'utf8');

      const stockKit = resolveNstudioKitAndroidDir(path.join(repoRoot, 'apps', 'demo-aot'));
      const experimentKit = resolveExperimentKitDir();

      applyExperimentKitHook(tempOut, stockKit, experimentKit);

      const rewrittenSettings = readFileSync(settingsPath, 'utf8');
      const rewrittenProps = readFileSync(propsPath, 'utf8');

      expect(rewrittenSettings).toContain('project(":kit").projectDir = file(');
      expect(rewrittenSettings).toContain('packages/tooling/aot-kit-android');
      expect(rewrittenSettings).not.toContain('node_modules/@nstudio/nativescript-compiler/kit-android');
      expect(rewrittenProps).toContain('android.useAndroidX=true');
      expect(rewrittenProps).toMatch(/^nstudioKitDir=.*kit-android$/m);
    } finally {
      rmSync(tempOut, { recursive: true, force: true });
    }
  });
});
