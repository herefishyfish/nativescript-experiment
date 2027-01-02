import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  View,
  ViewBase,
  ViewPlatformRegistry,
  bootstrapCompat,
} from '../src/index.js';
import { getCompatViewHooks } from '../src/mason/types.js';
import { detectSystemCssPlatformClass } from '../../../../../tools/core-dropin/src/platform/runtime-detect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const compatRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(compatRoot, '../../../..');

describe('Wave 3: code splitting, package boundaries, ViewBase DIP, and core-dropin fixes', () => {
  it('replaces misleading "sideEffects": false with scoped side-effect entries and complete subpath exports', () => {
    const pkg = JSON.parse(readFileSync(path.join(compatRoot, 'package.json'), 'utf8')) as {
      sideEffects: unknown;
      exports: Record<string, unknown>;
    };

    expect(Array.isArray(pkg.sideEffects)).toBe(true);
    const sideEffects = pkg.sideEffects as string[];
    expect(sideEffects).toContain('./dist/bootstrap.js');
    expect(sideEffects).toContain('./dist/index.js');
    expect(sideEffects).toContain('./dist/mason.js');
    expect(sideEffects).toContain('./dist/web/html-elements.js');

    for (const subpath of [
      './bootstrap',
      './mason',
      './mason-css',
      './mason-web',
      './windows-winui',
      './sab-android',
      './android-bridge',
      './pickers',
      './view',
      './view/view-base',
      './view/platform-registry',
      './css/css-colors',
      './css/ua-styles',
      './css/css-tree',
      './css/style',
      './web/html-elements',
    ]) {
      expect(pkg.exports[subpath], `Missing subpath export ${subpath}`).toBeDefined();
    }
  });

  it('decouples view-base.ts from hard static imports of css-tree, style, sab-android, and windows-winui', () => {
    const viewBaseSrc = readFileSync(path.join(compatRoot, 'src/view/view-base.ts'), 'utf8');
    // Only `import type` may reference css-tree, style, sab-android, or windows-winui
    const valueImportRegex =
      /^import\s+(?!type\b)[^;]*?from\s+['"]\.\.\/(?:css\/css-tree|css\/style|sab-android|windows-winui)\.js['"]/gm;
    expect(viewBaseSrc.match(valueImportRegex)).toBeNull();

    // Runtime hooks are registered in ViewPlatformRegistry when subsystems load
    expect(ViewPlatformRegistry.getCssHooks()).not.toBeNull();
    expect(ViewPlatformRegistry.getStyleHooks()).not.toBeNull();
    expect(ViewPlatformRegistry.getAndroidSabHooks()).not.toBeNull();
    expect(ViewPlatformRegistry.getWinUIHooks()).not.toBeNull();
    expect(ViewPlatformRegistry.getMasonCssHooks()).not.toBeNull();

    // bootstrapCompat is idempotent
    expect(() => bootstrapCompat()).not.toThrow();
  });

  it('eliminates all `as unknown as` casts in mason/types.ts via typed ViewBase internal hooks', () => {
    const masonTypesSrc = readFileSync(path.join(compatRoot, 'src/mason/types.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(masonTypesSrc).not.toContain('as unknown as');

    const v = new View();
    const hooks = getCompatViewHooks(v);
    expect(hooks).toBe(v);
    expect(typeof hooks._getActiveCssScope).toBe('function');
    expect(typeof hooks._syncSabGestures).toBe('function');
  });

  it('detects ns-ios and ns-macos in detectSystemCssPlatformClass instead of falling back to ns-android', () => {
    const g = globalThis as Record<string, unknown>;
    const saved = {
      __IOS__: g['__IOS__'],
      __MACOS__: g['__MACOS__'],
      __WINDOWS__: g['__WINDOWS__'],
      __LINUX__: g['__LINUX__'],
      __ANDROID__: g['__ANDROID__'],
      __VISIONOS__: g['__VISIONOS__'],
    };
    try {
      delete g['__WINDOWS__'];
      delete g['__LINUX__'];
      delete g['__ANDROID__'];
      delete g['__VISIONOS__'];
      delete g['__MACOS__'];

      g['__IOS__'] = true;
      expect(detectSystemCssPlatformClass()).toBe('ns-ios');

      delete g['__IOS__'];
      g['__MACOS__'] = true;
      expect(detectSystemCssPlatformClass()).toBe('ns-macos');

      delete g['__MACOS__'];
      g['__ANDROID__'] = true;
      expect(detectSystemCssPlatformClass()).toBe('ns-android');
    } finally {
      for (const [k, val] of Object.entries(saved)) {
        if (val === undefined) delete g[k];
        else g[k] = val;
      }
    }
  });

  it('routes setAccessibilityIdentifier through NsAndroidRuntime.applyAccessibilityRole without clobbering contentDescription', async () => {
    const applyAccessibilityRole = vi.fn();
    const setContentDescription = vi.fn();
    const nativeView = {
      setTag: vi.fn(),
      setContentDescription,
    };

    const g = globalThis as Record<string, any>;
    const prevOrg = g['org'];
    g['org'] = {
      nativescript: {
        experiment: {
          NsAndroidRuntime: { applyAccessibilityRole },
        },
      },
    };

    try {
      const { applyAccessibilityIdentifier } = await import(
        '../../../../../tools/core-dropin/src/compat-shims.js'
      );
      const v = new ViewBase() as ViewBase & { accessibilityRole?: string };
      v.accessibilityRole = 'button';
      applyAccessibilityIdentifier(v, nativeView, 'login-submit-btn');

      expect(applyAccessibilityRole).toHaveBeenCalledTimes(1);
      expect(applyAccessibilityRole).toHaveBeenCalledWith(nativeView, 'button', 'login-submit-btn');
      expect(setContentDescription).not.toHaveBeenCalled();
    } finally {
      if (prevOrg === undefined) delete g['org'];
      else g['org'] = prevOrg;
    }
  });

  it('keeps compat/core/src/index.ts, view-base.ts, and tools/core-dropin/src/index.ts strictly under size limits', () => {
    const countLines = (rel: string): number =>
      readFileSync(path.join(repoRoot, rel), 'utf8').split(/\r?\n/).length;

    expect(countLines('packages/runtime/compat/core/src/index.ts')).toBeLessThan(300);
    expect(countLines('packages/runtime/compat/core/src/view/view-base.ts')).toBeLessThan(800);
    expect(countLines('packages/runtime/compat/core/src/view/platform-registry.ts')).toBeLessThan(800);
    expect(countLines('packages/runtime/compat/core/src/view/view-base-css.ts')).toBeLessThan(800);
    expect(countLines('packages/runtime/compat/core/src/view/view-base-native.ts')).toBeLessThan(800);
    expect(countLines('tools/core-dropin/src/index.ts')).toBeLessThan(300);
  });
});
