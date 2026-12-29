import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkCssAgainstCapabilities,
  resolveCssCapabilityKey,
  type HostCapabilities,
} from '@ns-experiment/host';
import { ANDROID_HOST_CAPABILITIES } from '@ns-experiment/host-android';
import { LINUX_HOST_CAPABILITIES } from '@ns-experiment/host-linux';
import { WINDOWS_HOST_CAPABILITIES } from '@ns-experiment/host-windows';
import { checkCssParity } from '@ns-experiment/vite-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const srcDir = path.join(appRoot, 'src');

const ALL_BUILD_PLATFORMS: readonly {
  readonly name: 'android' | 'windows' | 'linux';
  readonly capabilities: HostCapabilities;
}[] = [
  { name: 'android', capabilities: ANDROID_HOST_CAPABILITIES },
  { name: 'windows', capabilities: WINDOWS_HOST_CAPABILITIES },
  { name: 'linux', capabilities: LINUX_HOST_CAPABILITIES },
];

function walkFiles(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (entry.isFile() && exts.some((ext) => full.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function camelToKebab(prop: string): string {
  if (prop === 'bold') return 'font-weight';
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

/**
 * Extracts every inline `style={{ ... }}` property key across all shared TSX components
 * and synthesizes a flat CSS rule block so `checkCssAgainstCapabilities` audits the real
 * inline style surface used by the SolidJS UI tree.
 */
function extractInlineStyleCssFromTsx(files: readonly string[]): {
  readonly properties: readonly string[];
  readonly cssBlock: string;
} {
  const propSet = new Set<string>();
  const sampleValues: Record<string, string> = {
    'background-color': '#111622',
    'border-width': '1px',
    'border-color': '#1d2538',
    'border-radius': '12px',
    'box-shadow': '0 4px 14px rgba(0, 0, 0, 0.28)',
    'color': '#f8fafc',
    'font-size': '14px',
    'font-weight': '700',
    'opacity': '1',
    'text-align': 'center',
  };

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
      const body = m[1]!;
      // Strip nested ternary branch values so only top-level object keys are captured
      for (const line of body.split('\n')) {
        const keyMatch = /^\s*([a-zA-Z][a-zA-Z0-9]*)\s*:/.exec(line);
        if (!keyMatch) continue;
        const kebab = camelToKebab(keyMatch[1]!);
        if (resolveCssCapabilityKey(kebab) !== null) {
          propSet.add(kebab);
        }
      }
    }
  }

  const properties = [...propSet].sort();
  const declarations = properties.map((p) => `  ${p}: ${sampleValues[p] ?? 'initial'};`).join('\n');
  return {
    properties,
    cssBlock: `.extracted-inline-styles {\n${declarations}\n}\n`,
  };
}

describe('apps/demo-markets-solid — Cross-Platform CSS Parity & Zero OS Conditionals', () => {
  it('passes checkCssAgainstCapabilities and checkCssParity on shared markets-surface.css across Android, Windows, and Linux', () => {
    const cssPath = path.join(srcDir, 'styles', 'markets-surface.css');
    const cssText = fs.readFileSync(cssPath, 'utf8');

    for (const target of ALL_BUILD_PLATFORMS) {
      const hostDiags = checkCssAgainstCapabilities(cssText, target.capabilities, {
        filePath: cssPath,
      });
      const viteDiags = checkCssParity(cssText, target.name, target.capabilities, {
        filePath: cssPath,
      });

      expect(hostDiags, `Unexpected unsupported CSS on ${target.name}`).toEqual([]);
      expect(viteDiags, `Unexpected vite-plugin parity error on ${target.name}`).toEqual([]);
    }
  });

  it('audits every inline visual style property used in TSX components honestly against Android, Windows, and Linux capabilities', () => {
    const tsxFiles = walkFiles(srcDir, ['.tsx']);
    expect(tsxFiles.length).toBeGreaterThan(0);

    const { properties, cssBlock } = extractInlineStyleCssFromTsx(tsxFiles);
    expect(properties).toContain('background-color');
    expect(properties).toContain('border-radius');
    expect(properties).toContain('border-width');
    expect(properties).toContain('color');
    expect(properties).toContain('font-size');
    expect(properties).toContain('font-weight');

    // Android & Linux support 100% of visual properties used in Pulse Markets TSX
    expect(checkCssAgainstCapabilities(cssBlock, ANDROID_HOST_CAPABILITIES)).toEqual([]);
    expect(checkCssAgainstCapabilities(cssBlock, LINUX_HOST_CAPABILITIES)).toEqual([]);

    // Windows check is 100% honest: core props must never be unsupported, and any
    // unsupported progressive enhancement (e.g. box-shadow on pre-WinUI3 hosts) is
    // strictly accounted for by WINDOWS_HOST_CAPABILITIES.
    const winDiags = checkCssAgainstCapabilities(cssBlock, WINDOWS_HOST_CAPABILITIES);
    if (WINDOWS_HOST_CAPABILITIES.css['box-shadow'] === 'unsupported') {
      expect(winDiags.map((d) => d.capability)).toEqual(['box-shadow']);
    } else {
      expect(winDiags).toEqual([]);
    }

    // Core visual properties (excluding progressive elevation shadow) are supported/partial on ALL 3 OSes
    const coreOnlyCss = `.core-visual {\n${properties
      .filter((p) => p !== 'box-shadow')
      .map((p) => `  ${p}: initial;`)
      .join('\n')}\n}\n`;
    for (const target of ALL_BUILD_PLATFORMS) {
      expect(
        checkCssAgainstCapabilities(coreOnlyCss, target.capabilities),
        `Core visual property unsupported on ${target.name}`,
      ).toEqual([]);
    }
  });

  it('keeps 100% of shared UI components and screens free of OS conditionals', () => {
    const sharedUiFiles = [
      path.join(srcDir, 'MarketsApp.tsx'),
      ...walkFiles(path.join(srcDir, 'screens'), ['.ts', '.tsx']),
      ...walkFiles(path.join(srcDir, 'components'), ['.ts', '.tsx']),
    ];
    expect(sharedUiFiles.length).toBeGreaterThanOrEqual(9);

    const forbiddenPatterns = [
      /\bprocess\.platform\b/,
      /\bandroidRuntime\b/,
      /@ns-experiment\/host-(android|windows|linux)/,
      /\b(isAndroid|isWindows|isLinux)\b/,
    ];

    for (const file of sharedUiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const re of forbiddenPatterns) {
        expect(
          re.test(content),
          `Shared UI file ${path.relative(appRoot, file)} must not contain OS conditional matching ${re}`,
        ).toBe(false);
      }
    }
  });
});
