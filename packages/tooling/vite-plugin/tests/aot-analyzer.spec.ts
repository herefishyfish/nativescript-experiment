import { describe, expect, it } from 'vitest';
import { analyzeSourceCompatibility } from '../src/index.js';

describe('analyzeSourceCompatibility (N-API vs AOT detection)', () => {
  it('marks pure flat @ns-experiment/* intrinsic code as AOT-compatible', () => {
    const source = `
      import { createKernel } from '@ns-experiment/kernel';
      import { createView, setViewCornerRadius } from '@ns-experiment/widget-view';
      import { createText, setTextContent } from '@ns-experiment/widget-text';

      export function mount() {
        const kernel = createKernel();
        const root = createView(kernel);
        setViewCornerRadius(kernel, root, 12);
        const label = createText(kernel);
        setTextContent(kernel, label, 'Hello AOT');
        return root;
      }
    `;

    const result = analyzeSourceCompatibility(source, 'src/app.ts');
    expect(result.compatible).toBe(true);
    expect(result.recommendedMode).toBe('aot');
    expect(result.usesLegacyCore).toBe(false);
    expect(result.reasons).toEqual([]);
    expect(result.importedNsExperimentPackages).toEqual([
      '@ns-experiment/kernel',
      '@ns-experiment/widget-text',
      '@ns-experiment/widget-view',
    ]);
  });

  it('ignores eval, Proxy, and @nativescript/core mentions inside comments and string literals', () => {
    const source = `
      import { createView } from '@ns-experiment/widget-view';
      // Never use eval() or new Proxy() or @nativescript/core here!
      /* registerElement('Legacy', LegacyView) */
      export const note = "eval('1+1') new Proxy({}, {}) @nativescript/core";
      export function run(sink: any) {
        return createView(sink);
      }
    `;

    const result = analyzeSourceCompatibility(source, 'src/clean.ts');
    expect(result.compatible).toBe(true);
    expect(result.recommendedMode).toBe('aot');
    expect(result.reasons).toEqual([]);
  });

  it('flags eval() and new Function() as N-API-only', () => {
    const source = `
      export function dynamicExec(expr: string) {
        const a = eval(expr);
        const b = new Function('x', 'return x + 1')(a);
        return b;
      }
    `;

    const result = analyzeSourceCompatibility(source, 'src/dyn.ts');
    expect(result.compatible).toBe(false);
    expect(result.recommendedMode).toBe('napi');
    expect(result.reasons.map((r) => r.code)).toEqual([
      'eval',
      'new-function',
    ]);
  });

  it('flags Proxy construction and Proxy.revocable as N-API-only', () => {
    const source = `
      export function wrap(target: object) {
        const p = new Proxy(target, {});
        const rev = Proxy.revocable(target, {});
        return [p, rev];
      }
    `;

    const result = analyzeSourceCompatibility(source, 'src/proxy.ts');
    expect(result.compatible).toBe(false);
    expect(result.recommendedMode).toBe('napi');
    expect(result.reasons.map((r) => r.code)).toEqual(['proxy', 'proxy']);
  });

  it('flags legacy @nativescript/core imports and registerElement() calls', () => {
    const source = `
      import { View } from '@nativescript/core';
      export class CustomLegacy extends View {}
      registerElement('CustomLegacy', () => CustomLegacy);
    `;

    const result = analyzeSourceCompatibility(source, 'src/legacy.ts');
    expect(result.compatible).toBe(false);
    expect(result.recommendedMode).toBe('napi');
    expect(result.usesLegacyCore).toBe(true);
    expect(result.reasons.map((r) => r.code)).toEqual([
      'legacy-nativescript-core',
      'legacy-register-element',
    ]);
  });

  it('flags direct marshalled native runtime globals and dynamic require()', () => {
    const source = `
      export function legacyAndroid(ctx: any, modName: string) {
        const tv = new android.widget.TextView(ctx);
        const mod = require(modName);
        return { tv, mod };
      }
    `;

    const result = analyzeSourceCompatibility(source, 'src/native.ts');
    expect(result.compatible).toBe(false);
    expect(result.recommendedMode).toBe('napi');
    expect(result.reasons.map((r) => r.code)).toContain('dynamic-require');
    expect(result.reasons.map((r) => r.code)).toContain('direct-native-global');
  });
});
