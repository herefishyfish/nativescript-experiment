import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  MASON_V2_WEB_BASE_CSS,
  MASON_V2_WEB_STYLE_ID,
  MASON_WEB_LENGTH_PROPERTIES,
  MASON_WEB_UNITLESS_PROPERTIES,
  createMasonWebPostcssPlugin,
  createWebResizeObserver,
  getWebComputedStyle,
  getWebSystemAppearance,
  installMasonV2Web,
  masonWebVitePlugin,
  normalizeMasonCssValue,
  onWebSystemAppearanceChange,
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
  type MasonWebDocumentLike,
  type MasonWebPostcssDeclLike,
  type MasonWebWindowLike,
} from '../src/mason-v2-web.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface MockPostcssDecl extends MasonWebPostcssDeclLike {
  cloned: Array<{ prop: string; value: string; important?: boolean }>;
}

function runPostcssRule(
  decls: Array<{ prop: string; value: string; important?: boolean }>,
  options?: Parameters<typeof createMasonWebPostcssPlugin>[0],
): Array<{ prop: string; value: string; important?: boolean }> {
  const plugin = createMasonWebPostcssPlugin(options);
  const nodes: MockPostcssDecl[] = decls.map((d) => ({
    type: 'decl',
    prop: d.prop,
    value: d.value,
    important: d.important,
    cloned: [],
  }));

  const parent = {
    nodes,
    some(cb: (node: MasonWebPostcssDeclLike) => boolean) {
      return nodes.some(cb);
    },
  };

  for (const node of nodes) {
    node.parent = parent;
    node.cloneAfter = (overrides) => {
      node.cloned.push(overrides);
      const inserted: MockPostcssDecl = {
        type: 'decl',
        prop: overrides.prop,
        value: overrides.value,
        important: overrides.important,
        parent,
        cloned: [],
      };
      const idx = nodes.indexOf(node);
      if (idx !== -1) {
        nodes.splice(idx + 1, 0, inserted);
      } else {
        nodes.push(inserted);
      }
      return inserted;
    };
  }

  // Snapshot original declarations (matching PostCSS visitor traversal on author decls)
  for (const node of [...nodes]) {
    plugin.Declaration(node);
  }

  return nodes.map((n) => ({
    prop: n.prop,
    value: n.value,
    ...(n.important ? { important: true } : {}),
  }));
}

describe('mason-v2-web: browser Web target, PostCSS & Vite plugins', () => {
  it('stays 100% browser-safe with zero Node-only or postcss imports', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/mason-v2-web.ts'), 'utf8');
    expect(src).not.toMatch(/\bfrom\s+['"](?:node:|fs|path|url|module|postcss|vite)['"]/);
    expect(src).not.toMatch(/\brequire\s*\(\s*['"](?:node:|fs|path|postcss|vite)['"]\s*\)/);
  });

  describe('MASON_V2_WEB_BASE_CSS', () => {
    it('covers all semantic HTML and NativeScript/Mason compat elements plus [hidden]', () => {
      for (const selector of [
        'scroll',
        'GridLayout',
        'StackLayout',
        'FlexboxLayout',
        'DockLayout',
        'AbsoluteLayout',
        'details',
        'summary',
        'table',
        'thead',
        'tbody',
        'tfoot',
        'tr',
        'th',
        'td',
        'select',
        'option',
        'list',
        'ListView',
        'CollectionView',
        'NsCollectionView',
      ]) {
        expect(MASON_V2_WEB_BASE_CSS).toContain(selector);
      }
      expect(MASON_V2_WEB_BASE_CSS).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
      expect(MASON_V2_WEB_BASE_CSS).toContain('ListView[orientation="horizontal"]');
      expect(MASON_V2_WEB_BASE_CSS).toContain('NsCollectionView[orientation="horizontal"]');
    });
  });

  describe('createMasonWebPostcssPlugin()', () => {
    it('exposes a standard PostCSS 8 plugin object with .postcss = true', () => {
      const plugin = createMasonWebPostcssPlugin();
      expect(plugin.postcssPlugin).toBe('ns-mason-v2-web');
      expect(typeof plugin.Declaration).toBe('function');
      expect((createMasonWebPostcssPlugin as { postcss?: boolean }).postcss).toBe(true);
    });

    it('converts unitless DIPs to px on length properties and preserves unitless & CSS functions', () => {
      const result = runPostcssRule([
        { prop: 'width', value: '240' },
        { prop: 'padding', value: '8 16 0 12' },
        { prop: 'margin-inline', value: '10dip 20dp' },
        { prop: 'gap', value: '6' },
        { prop: 'border', value: '1 solid #333' },
        { prop: '--fontsize', value: '15' },
        { prop: 'height', value: 'calc(100% - 24px)' },
        { prop: 'min-width', value: 'var(--card-w)' },
        { prop: 'max-width', value: 'min(480px, 90vw)' },
        { prop: 'font-size', value: 'clamp(12px, 2vw, 18px)' },
        { prop: 'top', value: '0' },
        { prop: 'line-height', value: '1.5' },
        { prop: 'opacity', value: '0.8' },
        { prop: 'z-index', value: '10' },
        { prop: 'flex-grow', value: '1' },
        { prop: 'flex-shrink', value: '0' },
        { prop: 'font-weight', value: '600' },
        { prop: 'order', value: '2' },
      ]);

      const byProp = new Map(result.map((d) => [d.prop, d.value]));
      expect(byProp.get('width')).toBe('240px');
      expect(byProp.get('padding')).toBe('8px 16px 0 12px');
      expect(byProp.get('margin-inline')).toBe('10px 20px');
      expect(byProp.get('gap')).toBe('6px');
      expect(byProp.get('border')).toBe('1px solid #333');
      expect(byProp.get('--fontsize')).toBe('15px');
      expect(byProp.get('height')).toBe('calc(100% - 24px)');
      expect(byProp.get('min-width')).toBe('var(--card-w)');
      expect(byProp.get('max-width')).toBe('min(480px, 90vw)');
      expect(byProp.get('font-size')).toBe('clamp(12px, 2vw, 18px)');
      expect(byProp.get('top')).toBe('0');
      expect(byProp.get('line-height')).toBe('1.5');
      expect(byProp.get('opacity')).toBe('0.8');
      expect(byProp.get('z-index')).toBe('10');
      expect(byProp.get('flex-grow')).toBe('1');
      expect(byProp.get('flex-shrink')).toBe('0');
      expect(byProp.get('font-weight')).toBe('600');
      expect(byProp.get('order')).toBe('2');

      // Ensure every property in MASON_WEB_LENGTH_PROPERTIES converts positive unitless numbers
      for (const prop of MASON_WEB_LENGTH_PROPERTIES) {
        expect(normalizeMasonCssValue(prop, '12')).toBe('12px');
      }
      for (const prop of MASON_WEB_UNITLESS_PROPERTIES) {
        expect(normalizeMasonCssValue(prop, '2')).toBe('2');
      }
    });

    it('adds implicit border-*-style: solid when border-*-width > 0 unless style already declared', () => {
      const added = runPostcssRule([
        { prop: 'border-bottom-width', value: '1' },
        { prop: 'border-bottom-color', value: '#222' },
      ]);
      expect(added).toEqual([
        { prop: 'border-bottom-width', value: '1px' },
        { prop: 'border-bottom-style', value: 'solid' },
        { prop: 'border-bottom-color', value: '#222' },
      ]);

      const zeroWidth = runPostcssRule([{ prop: 'border-width', value: '0' }]);
      expect(zeroWidth).toEqual([{ prop: 'border-width', value: '0' }]);

      const alreadyStyled = runPostcssRule([
        { prop: 'border-top-width', value: '2' },
        { prop: 'border-top-style', value: 'dashed' },
      ]);
      expect(alreadyStyled).toEqual([
        { prop: 'border-top-width', value: '2px' },
        { prop: 'border-top-style', value: 'dashed' },
      ]);

      const varWidth = runPostcssRule([{ prop: 'border-left-width', value: 'var(--bw)' }]);
      expect(varWidth).toEqual([
        { prop: 'border-left-width', value: 'var(--bw)' },
        { prop: 'border-left-style', value: 'solid' },
      ]);
    });

    it('normalizes visibility: collapse -> display: none by default and respects normalizeCollapse: false', () => {
      const collapsed = runPostcssRule([{ prop: 'visibility', value: 'collapse', important: true }]);
      expect(collapsed).toEqual([{ prop: 'display', value: 'none', important: true }]);

      const preserved = runPostcssRule([{ prop: 'visibility', value: 'collapse' }], {
        normalizeCollapse: false,
      });
      expect(preserved).toEqual([{ prop: 'visibility', value: 'collapse' }]);

      const hidden = runPostcssRule([{ prop: 'visibility', value: 'hidden' }]);
      expect(hidden).toEqual([{ prop: 'visibility', value: 'hidden' }]);
    });

    it('normalizes NativeScript horizontal-align and vertical-align shims', () => {
      const shims = runPostcssRule([
        { prop: 'horizontal-align', value: 'right' },
        { prop: 'vertical-align', value: 'center' },
      ]);
      expect(shims).toEqual([
        { prop: 'justify-self', value: 'end' },
        { prop: 'vertical-align', value: 'middle' },
        { prop: 'align-self', value: 'center' },
      ]);

      const stretched = runPostcssRule([
        { prop: 'horizontal-align', value: 'stretch' },
        { prop: 'vertical-align', value: 'stretch' },
      ]);
      expect(stretched).toEqual([
        { prop: 'justify-self', value: 'stretch' },
        { prop: 'align-self', value: 'stretch' },
      ]);

      // Does not duplicate align-self if author already provided one
      const existingAlignSelf = runPostcssRule([
        { prop: 'vertical-align', value: 'top' },
        { prop: 'align-self', value: 'flex-end' },
      ]);
      expect(existingAlignSelf).toEqual([
        { prop: 'vertical-align', value: 'top' },
        { prop: 'align-self', value: 'flex-end' },
      ]);
    });
  });

  describe('transformMasonCssForWeb() & transformMasonInlineStyleForWeb()', () => {
    it('supports visibility: collapse and horizontal/vertical alignment shims consistently', () => {
      const css = transformMasonCssForWeb(`
        .panel {
          padding: 12 24;
          visibility: collapse;
          horizontal-align: center;
          vertical-align: bottom;
        }
      `);
      expect(css).toContain('padding: 12px 24px');
      expect(css).toContain('display: none');
      expect(css).toContain('justify-self: center');
      expect(css).toContain('align-self: flex-end');

      const keepCollapse = transformMasonInlineStyleForWeb('visibility: collapse; width: 40;', {
        normalizeCollapse: false,
      });
      expect(keepCollapse).toContain('visibility: collapse');
      expect(keepCollapse).toContain('width: 40px');
    });
  });

  describe('masonWebVitePlugin()', () => {
    it('transforms .css files (including query URLs) and skips unchanged / node_modules', () => {
      const plugin = masonWebVitePlugin();
      expect(plugin.name).toBe('ns-mason-v2-web');
      expect(plugin.enforce).toBe('pre');

      const cssResult = plugin.transform(
        `.card { padding: 8 16; border-bottom-width: 1; visibility: collapse; line-height: 1.4; }`,
        '/src/styles/card.css?inline',
      );
      expect(cssResult).not.toBeNull();
      expect(cssResult?.code).toContain('padding: 8px 16px');
      expect(cssResult?.code).toContain('border-bottom-width: 1px');
      expect(cssResult?.code).toContain('border-bottom-style: solid');
      expect(cssResult?.code).toContain('display: none');
      expect(cssResult?.code).toContain('line-height: 1.4');
      expect(cssResult?.map).toBeNull();

      // Vue SFC virtual style module
      const vueStyle = plugin.transform(
        `.row { gap: 12; }`,
        '/src/App.vue?vue&type=style&index=0&lang.css',
      );
      expect(vueStyle?.code).toContain('gap: 12px');

      // Skips node_modules by default
      expect(plugin.transform('.x { padding: 10; }', '/repo/node_modules/pkg/index.css')).toBeNull();
      // Skips unrelated .ts files
      expect(plugin.transform('const s = "style=\\"width: 10\\"";', '/src/main.ts')).toBeNull();
    });

    it('transforms inline style="..." templates in .tsx/.jsx/.vue/.html without touching dynamic bindings', () => {
      const plugin = masonWebVitePlugin();

      const tsx = `
        export function Card() {
          return (
            <view style="padding: 8 16; border-width: 1; visibility: collapse" data-style="width: 10">
              <text style={{ fontSize: 14 }}>Hello</text>
            </view>
          );
        }
      `;
      const tsxOut = plugin.transform(tsx, '/src/Card.tsx');
      expect(tsxOut).not.toBeNull();
      expect(tsxOut?.code).toContain(
        'style="padding: 8px 16px; border-width: 1px; border-style: solid; display: none;"',
      );
      // Must NOT rewrite data-style or JSX style={{ ... }}
      expect(tsxOut?.code).toContain('data-style="width: 10"');
      expect(tsxOut?.code).toContain('style={{ fontSize: 14 }}');

      const vue = `
        <template>
          <stacklayout style='gap: 10; width: 200' :style="{ width: dynamicW }">
            <text>Hi</text>
          </stacklayout>
        </template>
        <style scoped>
          .title { margin: 4 8; }
        </style>
      `;
      const vueOut = plugin.transform(vue, '/src/Home.vue');
      expect(vueOut).not.toBeNull();
      expect(vueOut?.code).toContain("style='gap: 10px; width: 200px;'");
      expect(vueOut?.code).toContain(':style="{ width: dynamicW }"');
      expect(vueOut?.code).toContain('margin: 4px 8px');

      const html = `<div style="height: 48; padding: 4 8"></div><style>.a { width: 100; }</style>`;
      const htmlOut = plugin.transform(html, '/index.html');
      expect(htmlOut?.code).toContain('style="height: 48px; padding: 4px 8px;"');
      expect(htmlOut?.code).toContain('width: 100px');
    });
  });

  describe('installMasonV2Web() & browser helpers', () => {
    function createMockDom(initialHeadChildren: Array<{ id: string; textContent: string | null }> = []) {
      const byId = new Map<string, { id: string; textContent: string | null }>();
      const appended: Array<{ id: string; textContent: string | null }> = [...initialHeadChildren];
      for (const child of initialHeadChildren) {
        if (child.id) byId.set(child.id, child);
      }
      const listeners = new Map<string, Array<(ev: any) => void>>();

      const doc: MasonWebDocumentLike = {
        getElementById: (id) => byId.get(id) ?? null,
        createElement: () => ({ id: '', textContent: null }),
        head: {
          get firstChild() {
            return appended[0] ?? null;
          },
          insertBefore(node, ref) {
            byId.set(node.id, node);
            const idx = ref ? appended.indexOf(ref) : -1;
            if (idx >= 0) {
              appended.splice(idx, 0, node);
            } else {
              appended.push(node);
            }
            return node;
          },
          appendChild(node) {
            byId.set(node.id, node);
            appended.push(node);
            return node;
          },
        },
        addEventListener(type, fn) {
          const list = listeners.get(type) ?? [];
          list.push(fn);
          listeners.set(type, list);
        },
      };

      return { doc, appended, listeners };
    }

    it('prepends MASON_V2_WEB_BASE_CSS as the first child of head so app stylesheets win the cascade', () => {
      const appStyle = { id: 'app-styles', textContent: 'scroll { overflow-y: hidden; }' };
      const { doc, appended } = createMockDom([appStyle]);

      const installed = installMasonV2Web(doc);
      expect(installed?.id).toBe(MASON_V2_WEB_STYLE_ID);
      expect(appended).toHaveLength(2);
      expect(appended[0]).toBe(installed);
      expect(appended[1]).toBe(appStyle);
    });

    it('injects MASON_V2_WEB_BASE_CSS idempotently and supports extraCss normalization', () => {
      const { doc, appended } = createMockDom();

      const first = installMasonV2Web(doc);
      const second = installMasonV2Web(doc);
      expect(first).toBe(second);
      expect(first?.id).toBe(MASON_V2_WEB_STYLE_ID);
      expect(appended).toHaveLength(1);
      expect(first?.textContent).toContain('[hidden]');
      expect(first?.textContent).toContain('NsCollectionView');

      // Updating with extraCss normalizes unitless DIPs without duplicating <style>
      const third = installMasonV2Web(doc, { extraCss: '.app-shell { padding: 12 20; }' });
      expect(third).toBe(first);
      expect(appended).toHaveLength(1);
      expect(third?.textContent).toContain('padding: 12px 20px');

      // Returns null cleanly when no document is available
      expect(installMasonV2Web(null)).toBeNull();
    });

    it('bridges click AND keyboard Enter/Space accessibility events to bubbling tap CustomEvents', () => {
      const { doc, listeners } = createMockDom();
      installMasonV2Web(doc);

      const dispatched: Array<{ type: string; init: any }> = [];
      const prevCustomEvent = (globalThis as Record<string, unknown>)['CustomEvent'];
      (globalThis as Record<string, unknown>)['CustomEvent'] = class {
        constructor(
          public type: string,
          public init: any,
        ) {}
      };

      try {
        const clickHandler = listeners.get('click')?.[0];
        const keydownHandler = listeners.get('keydown')?.[0];
        expect(clickHandler).toBeDefined();
        expect(keydownHandler).toBeDefined();

        const viewTarget = {
          tagName: 'VIEW',
          dispatchEvent(ev: any) {
            dispatched.push(ev);
          },
        };

        // Click -> tap
        clickHandler!({ target: viewTarget, clientX: 12, clientY: 34 });
        expect(dispatched).toHaveLength(1);
        expect(dispatched[0]?.type).toBe('tap');
        expect(dispatched[0]?.init?.bubbles).toBe(true);
        expect(dispatched[0]?.init?.detail?.clientX).toBe(12);

        // Enter on custom <view> -> tap
        keydownHandler!({ key: 'Enter', target: viewTarget });
        expect(dispatched).toHaveLength(2);
        expect(dispatched[1]?.type).toBe('tap');
        expect(dispatched[1]?.init?.detail?.keyboard).toBe(true);
        expect(dispatched[1]?.init?.detail?.key).toBe('Enter');

        // Space on custom <view> -> preventDefault() + tap
        const preventDefault = vi.fn();
        keydownHandler!({ key: ' ', target: viewTarget, preventDefault });
        expect(preventDefault).toHaveBeenCalledTimes(1);
        expect(dispatched).toHaveLength(3);
        expect(dispatched[2]?.init?.detail?.key).toBe(' ');

        // Native <input>, <button>, and contentEditable MUST NOT dispatch duplicate keyboard tap
        const inputTarget = { tagName: 'INPUT', dispatchEvent: (ev: any) => dispatched.push(ev) };
        const buttonTarget = { tagName: 'BUTTON', dispatchEvent: (ev: any) => dispatched.push(ev) };
        const editableTarget = {
          tagName: 'DIV',
          isContentEditable: true,
          dispatchEvent: (ev: any) => dispatched.push(ev),
        };
        keydownHandler!({ key: 'Enter', target: inputTarget });
        keydownHandler!({ key: ' ', target: buttonTarget });
        keydownHandler!({ key: 'Enter', target: editableTarget });
        keydownHandler!({ key: 'Enter', target: viewTarget, repeat: true });
        keydownHandler!({ key: 'Escape', target: viewTarget });
        expect(dispatched).toHaveLength(3);
      } finally {
        if (prevCustomEvent === undefined) {
          delete (globalThis as Record<string, unknown>)['CustomEvent'];
        } else {
          (globalThis as Record<string, unknown>)['CustomEvent'] = prevCustomEvent;
        }
      }
    });

    it('provides safe getWebSystemAppearance, onWebSystemAppearanceChange, getWebComputedStyle & createWebResizeObserver', () => {
      // SSR / headless defaults
      const emptyWin: MasonWebWindowLike = {};
      expect(getWebSystemAppearance(emptyWin)).toBe('light');
      expect(getWebComputedStyle({ nodeType: 1 }, null, emptyWin)).toBeNull();
      const noopRo = createWebResizeObserver(() => {}, emptyWin);
      expect(() => {
        noopRo.observe({});
        noopRo.unobserve({});
        noopRo.disconnect();
      }).not.toThrow();

      // Mock browser window with dark mode matchMedia, getComputedStyle, and ResizeObserver
      let changeCb: ((ev: { matches: boolean }) => void) | null = null;
      const removeEventListener = vi.fn();
      const observed: unknown[] = [];
      let disconnected = false;

      const mockWin: MasonWebWindowLike = {
        matchMedia: (query) => ({
          matches: query === '(prefers-color-scheme: dark)',
          addEventListener(_type, fn) {
            changeCb = fn;
          },
          removeEventListener,
        }),
        getComputedStyle: () => ({
          getPropertyValue: (prop: string) => (prop === 'color' ? 'rgb(255, 255, 255)' : ''),
        }),
        ResizeObserver: class {
          constructor(private cb: any) {}
          observe(target: unknown) {
            observed.push(target);
            this.cb([{ target, contentRect: { x: 0, y: 0, width: 320, height: 180, top: 0, right: 320, bottom: 180, left: 0 } }], this);
          }
          unobserve() {}
          disconnect() {
            disconnected = true;
          }
        },
      };

      expect(getWebSystemAppearance(mockWin)).toBe('dark');

      const seenModes: string[] = [];
      const unsub = onWebSystemAppearanceChange((mode) => seenModes.push(mode), mockWin);
      changeCb?.({ matches: false });
      changeCb?.({ matches: true });
      unsub();
      expect(seenModes).toEqual(['light', 'dark']);
      expect(removeEventListener).toHaveBeenCalledTimes(1);

      const computed = getWebComputedStyle({ id: 'el' }, null, mockWin);
      expect(computed?.getPropertyValue('color')).toBe('rgb(255, 255, 255)');

      const widths: number[] = [];
      const ro = createWebResizeObserver((entries) => {
        widths.push(entries[0]?.contentRect?.width ?? 0);
      }, mockWin);
      ro.observe({ id: 'box' });
      ro.disconnect();
      expect(observed).toHaveLength(1);
      expect(widths).toEqual([320]);
      expect(disconnected).toBe(true);
    });
  });
});
