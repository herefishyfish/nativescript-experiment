import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { build } from 'vite';
import {
  PlatformMismatchError,
  RESOLVED_VIRTUAL_REGISTRY_ID,
  VIRTUAL_REGISTRY_ID,
  nsExperimentPlugin,
} from '../src/index.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeJson(filePath: string, data: unknown): void {
  mkdirSync(join(filePath, '..'), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function writeText(filePath: string, text: string): void {
  mkdirSync(join(filePath, '..'), { recursive: true });
  writeFileSync(filePath, text, 'utf8');
}

function createFakePackage(
  appRoot: string,
  name: string,
  options: {
    exports?: Record<string, unknown>;
    platforms?: string[];
    sourceCode?: string;
  } = {},
): void {
  const pkgDir = join(appRoot, 'node_modules', ...name.split('/'));
  writeJson(join(pkgDir, 'package.json'), {
    name,
    version: '0.0.0',
    type: 'module',
    exports: options.exports ?? { '.': './src/index.js' },
  });
  for (const platform of options.platforms ?? []) {
    writeText(join(pkgDir, 'platforms', platform, 'stub.txt'), platform);
  }
  writeText(
    join(pkgDir, 'src/index.js'),
    options.sourceCode ?? 'export const loaded = true;\n',
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('nsExperimentPlugin and virtual:ns-experiment/registry', () => {
  it('emits an empty widget and layout registry for a zero-layout, zero-widget canvas app', async () => {
    const appRoot = createTempDir('ns-canvas-app-');
    // Even if widgets and layout are installed in package.json, the canvas app does NOT import them!
    writeJson(join(appRoot, 'package.json'), {
      name: 'zero-widget-canvas-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/kernel': '0.0.0',
        '@ns-experiment/layout-mason': '0.0.0',
        '@ns-experiment/widget-view': '0.0.0',
        '@ns-experiment/widget-text': '0.0.0',
      },
    });
    createFakePackage(appRoot, '@ns-experiment/kernel', {
      sourceCode: 'export function bootCanvas() { return 42; }\n',
    });
    createFakePackage(appRoot, '@ns-experiment/layout-mason', {
      platforms: ['android', 'ios', 'macos'],
    });
    createFakePackage(appRoot, '@ns-experiment/widget-view', {
      platforms: ['android', 'ios', 'macos'],
    });
    createFakePackage(appRoot, '@ns-experiment/widget-text', {
      platforms: ['android', 'ios', 'macos'],
    });

    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import { bootCanvas } from '@ns-experiment/kernel';
        import registry from 'virtual:ns-experiment/registry';
        export const result = { canvas: bootCanvas(), registry };
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    const snapshot = plugin.getRegistrySnapshot();
    expect(snapshot.targetPlatform).toBe('android');
    expect(snapshot.runtimeMode).toBe('aot');
    expect(snapshot.widgets).toEqual([]);
    expect(snapshot.layouts).toEqual([]);
    expect(snapshot.opcodes).toEqual({});
    expect(snapshot.compat).toEqual({ enabled: false, packages: [] });

    // Bundle with real Vite build() to verify virtual:ns-experiment/registry executes cleanly
    const output = await build({
      root: appRoot,
      logLevel: 'silent',
      plugins: [plugin],
      build: {
        write: false,
        lib: {
          entry: join(appRoot, 'src/main.ts'),
          formats: ['es'],
          fileName: 'bundle',
        },
      },
    });

    const bundle = Array.isArray(output) ? output[0]! : output;
    expect('output' in bundle).toBe(true);
    if ('output' in bundle) {
      const chunk = bundle.output.find((item) => item.type === 'chunk');
      expect(chunk).toBeDefined();
      const code = chunk!.type === 'chunk' ? chunk!.code : '';
      expect(code).not.toContain('@ns-experiment/widget-view');
      expect(code).not.toContain('@ns-experiment/widget-text');
      expect(code).not.toContain('@ns-experiment/layout-mason');
      expect(code).toContain('targetPlatform');
    }
  });

  it('generates virtual:ns-experiment/registry with ONLY imported widgets, layout, and deterministic opcodes', () => {
    const appRoot = createTempDir('ns-full-app-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'full-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/kernel': '0.0.0',
        '@ns-experiment/layout-mason': '0.0.0',
        '@ns-experiment/widget-view': '0.0.0',
        '@ns-experiment/widget-text': '0.0.0',
        '@ns-experiment/widget-image': '0.0.0',
        '@ns-experiment/widget-map': '0.0.0',
      },
    });
    createFakePackage(appRoot, '@ns-experiment/kernel');
    createFakePackage(appRoot, '@ns-experiment/layout-mason', {
      platforms: ['android', 'ios', 'macos'],
    });
    createFakePackage(appRoot, '@ns-experiment/widget-view', {
      platforms: ['android', 'ios', 'macos'],
    });
    createFakePackage(appRoot, '@ns-experiment/widget-text', {
      platforms: ['android', 'ios', 'macos'],
    });
    createFakePackage(appRoot, '@ns-experiment/widget-image', {
      platforms: ['android', 'ios', 'macos'],
    });
    createFakePackage(appRoot, '@ns-experiment/widget-map', {
      platforms: ['android', 'ios'],
    });

    // App imports View, Text, Map, and Mason layout — intentionally NOT Image!
    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import '@ns-experiment/kernel';
        import '@ns-experiment/layout-mason';
        import '@ns-experiment/widget-view';
        import '@ns-experiment/widget-text';
        import '@ns-experiment/widget-map';
        import registry from 'virtual:ns-experiment/registry';
        export { registry };
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'ios',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    const snapshot = plugin.getRegistrySnapshot();
    expect(snapshot.targetPlatform).toBe('ios');
    expect(snapshot.runtimeMode).toBe('aot');
    expect(snapshot.widgets.map((w) => [w.packageName, w.opcode])).toEqual([
      ['@ns-experiment/widget-view', 0xa0],
      ['@ns-experiment/widget-text', 0xa1],
      ['@ns-experiment/widget-map', 0xa3],
    ]);
    expect(snapshot.opcodes).toEqual({
      '@ns-experiment/widget-view': 0xa0,
      '@ns-experiment/widget-text': 0xa1,
      '@ns-experiment/widget-map': 0xa3,
    });
    expect(snapshot.layouts.map((l) => l.packageName)).toEqual([
      '@ns-experiment/layout-mason',
    ]);
    expect(snapshot.compat).toEqual({ enabled: false, packages: [] });

    // Verify plugin resolveId & load hooks
    const resolveIdHook = plugin.resolveId as (
      source: string,
      importer: string | undefined,
    ) => string | null;
    const loadHook = plugin.load as (id: string) => string | null;

    expect(resolveIdHook(VIRTUAL_REGISTRY_ID, undefined)).toBe(
      RESOLVED_VIRTUAL_REGISTRY_ID,
    );
    const code = loadHook(RESOLVED_VIRTUAL_REGISTRY_ID);
    expect(code).toContain('"@ns-experiment/widget-view"');
    expect(code).toContain('"@ns-experiment/widget-map"');
    expect(code).not.toContain('"@ns-experiment/widget-image"');
  });

  it('switches runtimeMode to napi and enables compat when @nativescript/core is imported', () => {
    const appRoot = createTempDir('ns-legacy-app-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'legacy-app',
      private: true,
      dependencies: {
        '@nativescript/core': '8.0.0',
      },
    });
    createFakePackage(appRoot, '@nativescript/core', {
      platforms: ['android', 'ios'],
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import { View } from '@nativescript/core';
        export class LegacyButton extends View {}
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    const snapshot = plugin.getRegistrySnapshot();
    expect(snapshot.runtimeMode).toBe('napi');
    expect(snapshot.compat.enabled).toBe(true);
    expect(snapshot.compat.packages).toEqual(['@nativescript/core']);
    expect(snapshot.aotReasons.some((r) => r.code === 'legacy-nativescript-core')).toBe(
      true,
    );
  });

  it('throws PlatformMismatchError when an imported widget does not support the target platform', () => {
    const appRoot = createTempDir('ns-mismatch-app-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'mismatch-app',
      private: true,
      dependencies: {
        '@ns-experiment/widget-arkit': '0.1.0',
      },
    });
    createFakePackage(appRoot, '@ns-experiment/widget-arkit', {
      platforms: ['ios'],
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `import '@ns-experiment/widget-arkit';\n`,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    expect(() => plugin.getRegistrySnapshot()).toThrow(PlatformMismatchError);
  });

  it('injects target platform into Vite resolve.conditions and resolves platform-suffixed files', () => {
    const appRoot = createTempDir('ns-suffix-resolve-');
    writeText(join(appRoot, 'src/main.ts'), "import './host';\n");
    writeText(join(appRoot, 'src/host.ts'), 'export const p = "default";\n');
    writeText(
      join(appRoot, 'src/host.android.ts'),
      'export const p = "android";\n',
    );
    writeText(join(appRoot, 'src/host.ios.ts'), 'export const p = "ios";\n');

    const androidPlugin = nsExperimentPlugin({ platform: 'android', root: appRoot });
    const configHook = androidPlugin.config as (cfg: Record<string, unknown>) => {
      resolve?: { conditions?: string[] };
    };
    const resolveIdHook = androidPlugin.resolveId as (
      source: string,
      importer: string | undefined,
    ) => string | null;

    const mergedConfig = configHook({ resolve: { conditions: ['module'] } });
    expect(mergedConfig.resolve?.conditions).toEqual(['android', 'module']);

    const resolvedAndroid = resolveIdHook('./host', join(appRoot, 'src/main.ts'));
    expect(resolvedAndroid).toBe(join(appRoot, 'src/host.android.ts'));

    const iosPlugin = nsExperimentPlugin({ platform: 'ios', root: appRoot });
    const resolveIos = iosPlugin.resolveId as (
      source: string,
      importer: string | undefined,
    ) => string | null;
    expect(resolveIos('./host', join(appRoot, 'src/main.ts'))).toBe(
      join(appRoot, 'src/host.ios.ts'),
    );
  });
});
