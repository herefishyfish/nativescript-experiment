import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { build } from 'vite';
import {
  COMPAT_PACKAGE,
  createLegacyCompatAliases,
  detectLegacyCompatUsage,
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

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 3 @nativescript/core -> @ns-experiment/compat auto-aliasing', () => {
  it('does NOT emit compat alias for a pure @ns-experiment app (compat tree-shakes to 0 bytes)', async () => {
    const appRoot = createTempDir('ns-pure-app-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'pure-ns-experiment-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/kernel': '0.0.0',
        '@ns-experiment/widget-view': '0.0.0',
      },
    });
    writeJson(join(appRoot, 'node_modules/@ns-experiment/kernel/package.json'), {
      name: '@ns-experiment/kernel',
      version: '0.0.0',
      type: 'module',
      exports: { '.': './index.js' },
    });
    writeText(
      join(appRoot, 'node_modules/@ns-experiment/kernel/index.js'),
      'export const createKernel = () => ({ id: 1 });\n',
    );
    writeJson(join(appRoot, 'node_modules/@ns-experiment/widget-view/package.json'), {
      name: '@ns-experiment/widget-view',
      version: '0.0.0',
      type: 'module',
      exports: { '.': { android: './index.js', default: './index.js' } },
    });
    writeText(
      join(appRoot, 'node_modules/@ns-experiment/widget-view/index.js'),
      'export const createView = () => 1;\n',
    );
    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import { createKernel } from '@ns-experiment/kernel';
        import { createView } from '@ns-experiment/widget-view';
        export const boot = () => ({ k: createKernel(), v: createView() });
      `,
    );

    const detection = detectLegacyCompatUsage(appRoot, {
      entries: ['src/main.ts'],
    });
    expect(detection.needsCompatAlias).toBe(false);
    expect(detection.reason).toBe('none');

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(plugin.isCompatAliasEnabled()).toBe(false);

    const configHook = plugin.config as (cfg: Record<string, unknown>) => {
      resolve?: { conditions?: string[]; alias?: unknown };
    };
    const viteCfg = configHook({});
    expect(viteCfg.resolve?.alias).toBeUndefined();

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
    if ('output' in bundle) {
      const chunk = bundle.output.find((item) => item.type === 'chunk');
      const code = chunk && chunk.type === 'chunk' ? chunk.code : '';
      expect(code).not.toContain('@ns-experiment/compat');
      expect(code).not.toContain('COMPAT_SENTINEL');
    }
  });

  it('aliases @nativescript/core and @nativescript/core/* to @ns-experiment/compat when legacy import is detected', async () => {
    const appRoot = createTempDir('ns-legacy-import-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'legacy-import-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.0.0',
      },
    });
    writeJson(join(appRoot, 'node_modules/@ns-experiment/compat/package.json'), {
      name: '@ns-experiment/compat',
      version: '0.0.0',
      type: 'module',
      exports: { '.': './index.js' },
    });
    writeText(
      join(appRoot, 'node_modules/@ns-experiment/compat/index.js'),
      'export class View { static marker = "COMPAT_VIEW_ACTIVE"; }\nexport class Label extends View {}\n',
    );
    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import { View } from '@nativescript/core';
        import { Label } from '@nativescript/core/ui/label';
        export class CustomLegacy extends View {}
        export const labelCtor = Label;
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    expect(plugin.isCompatAliasEnabled()).toBe(true);
    expect(plugin.getLegacyCompatDetection().reason).toBe('legacy-import');

    const configHook = plugin.config as (cfg: Record<string, unknown>) => {
      resolve?: { alias?: Array<{ find: RegExp; replacement: string }> };
    };
    const viteCfg = configHook({});
    expect(viteCfg.resolve?.alias).toBeDefined();
    expect(viteCfg.resolve?.alias?.[0]?.replacement).toBe(COMPAT_PACKAGE);
    expect(viteCfg.resolve?.alias?.[0]?.find.test('@nativescript/core')).toBe(true);
    expect(
      viteCfg.resolve?.alias?.[0]?.find.test('@nativescript/core/ui/label'),
    ).toBe(true);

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
    if ('output' in bundle) {
      const chunk = bundle.output.find((item) => item.type === 'chunk');
      const code = chunk && chunk.type === 'chunk' ? chunk.code : '';
      expect(code).toContain('COMPAT_VIEW_ACTIVE');
    }
  });

  it('enables compat alias when registerElement() View subclass is detected without explicit @nativescript/core dependency', () => {
    const appRoot = createTempDir('ns-register-el-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'legacy-register-element-app',
      private: true,
      type: 'module',
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `
        export function init(registerElement: any, MyLegacyView: any) {
          registerElement('MyLegacyView', () => MyLegacyView);
        }
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'ios',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    expect(plugin.isCompatAliasEnabled()).toBe(true);
    expect(plugin.getLegacyCompatDetection().reason).toBe('register-element');
    expect(plugin.getRegistrySnapshot().compat.enabled).toBe(true);
    expect(plugin.getRegistrySnapshot().runtimeMode).toBe('napi');
  });

  it('detects legacy @nativescript/core dependency in a third-party plugin package', () => {
    const appRoot = createTempDir('ns-legacy-plugin-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'app-with-legacy-plugin',
      private: true,
      type: 'module',
      dependencies: {
        'nativescript-legacy-badge': '1.0.0',
      },
    });
    writeJson(
      join(appRoot, 'node_modules/nativescript-legacy-badge/package.json'),
      {
        name: 'nativescript-legacy-badge',
        version: '1.0.0',
      },
    );
    writeText(
      join(appRoot, 'node_modules/nativescript-legacy-badge/src/index.ts'),
      `import { View } from '@nativescript/core';\nexport class Badge extends View {}\n`,
    );
    writeText(
      join(appRoot, 'src/main.ts'),
      `import { Badge } from 'nativescript-legacy-badge';\nexport { Badge };\n`,
    );

    const detection = detectLegacyCompatUsage(appRoot, {
      entries: ['src/main.ts'],
    });
    expect(detection.needsCompatAlias).toBe(true);
    expect(detection.reason).toBe('legacy-dependency');
    expect(detection.detectedPackages).toContain('nativescript-legacy-badge');

    const aliases = createLegacyCompatAliases();
    expect(aliases[0]?.replacement).toBe('@ns-experiment/compat');
  });
});
