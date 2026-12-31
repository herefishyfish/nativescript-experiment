import { describe, expect, it, vi } from 'vitest';
import {
  CssParityError,
  checkCssParity,
  nsExperimentPlugin,
  type HostCssCapabilitiesLike,
} from '../src/index.js';

const MOCK_WIN32_CAPS: HostCssCapabilitiesLike = {
  platform: 'windows',
  css: {
    'background-color': 'supported',
    'background-image': 'unsupported',
    'box-shadow': 'unsupported',
    'backdrop-filter': 'unsupported',
    'border-radius': 'partial',
  },
  notes: {
    'box-shadow': 'Win32 HWNDs do not paint CSS drop shadows',
  },
};

describe('CSS capability parity checking in @ns-experiment/vite-plugin', () => {
  it('flags unsupported CSS properties in warn mode and collects diagnostics', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const plugin = nsExperimentPlugin({
        platform: 'windows',
        cssParity: 'warn',
        hostCapabilities: MOCK_WIN32_CAPS,
      });

      const css = `
        .card {
          background: #202020;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
          backdrop-filter: blur(8px);
          border-radius: 8px;
        }
      `;
      const transform = plugin.transform as (code: string, id: string) => null;
      transform(css, '/app/src/app.css');

      const diags = plugin.getCssParityDiagnostics();
      expect(diags.map((d) => d.capability).sort()).toEqual(['backdrop-filter', 'box-shadow']);
      expect(warnSpy).toHaveBeenCalledTimes(2);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('throws CssParityError in strict mode on unsupported CSS', () => {
    const plugin = nsExperimentPlugin({
      platform: 'windows',
      cssParity: 'strict',
      hostCapabilities: MOCK_WIN32_CAPS,
    });
    const transform = plugin.transform as (code: string, id: string) => null;
    expect(() =>
      transform('.hero { background-image: linear-gradient(90deg, red, blue); }', '/app/src/app.css'),
    ).toThrow(CssParityError);
  });

  it('silences diagnostics for platform-suffixed *.css files (including *.web.css) and @supports blocks', () => {
    const css = `
      @supports (backdrop-filter: blur(10px)) {
        .glass { backdrop-filter: blur(10px); }
      }
    `;
    expect(checkCssParity(css, 'windows', MOCK_WIN32_CAPS, { filePath: '/app/src/app.css' })).toEqual([]);
    expect(
      checkCssParity('.card { box-shadow: 0 4px 12px black; }', 'windows', MOCK_WIN32_CAPS, {
        filePath: '/app/src/app.android.css',
      }),
    ).toEqual([]);
    expect(
      checkCssParity(
        '.glass { box-shadow: 0 4px 12px black; backdrop-filter: blur(12px); }',
        'windows',
        MOCK_WIN32_CAPS,
        { filePath: '/app/src/app.web.css' },
      ),
    ).toEqual([]);
  });

  it('exempts *.web.css in strict plugin transform mode consistent with @ns-experiment/host', () => {
    const plugin = nsExperimentPlugin({
      platform: 'windows',
      cssParity: 'strict',
      hostCapabilities: MOCK_WIN32_CAPS,
    });
    const transform = plugin.transform as (code: string, id: string) => null;
    expect(() =>
      transform(
        '.web-only { backdrop-filter: blur(16px); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); }',
        '/app/src/theme.web.css',
      ),
    ).not.toThrow();
    expect(plugin.getCssParityDiagnostics()).toEqual([]);
  });
});
