import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RESOLVED_VIRTUAL_XML_MODULES_ID,
  VIRTUAL_XML_MODULES_ID,
  discoverXmlModules,
  generateXmlModulesCode,
  nsExperimentPlugin,
  nsXmlPlugin,
} from '../src/index.js';

describe('nsXmlPlugin and virtual:ns-experiment/xml-modules', () => {
  const repoRoot = resolve(import.meta.dirname, '..', '..', '..');
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = join(
      repoRoot,
      'packages',
      'vite-plugin',
      `.tmp-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    mkdirSync(dir, { recursive: true });
    tempDirs.push(dir);
    return dir;
  }

  function writeText(filePath: string, content: string): void {
    mkdirSync(join(filePath, '..'), { recursive: true });
    writeFileSync(filePath, content, 'utf8');
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('discovers nested modules, co-located css/code-behind, platform overrides, and global app.css', () => {
    const root = makeTempDir('xml-discover');

    // Global CSS under src/app.css + platform override
    writeText(join(root, 'src/app.css'), ':root { --accent: #3b82f6; }\n');
    writeText(
      join(root, 'src/app.android.css'),
      ':root { --accent: #10b981; }\n',
    );

    // Nested views under src/app (default appDir when src/app exists)
    writeText(
      join(root, 'src/app/app-root.xml'),
      '<Frame defaultPage="home/home-page" />\n',
    );
    writeText(
      join(root, 'src/app/home/home-page.xml'),
      '<Page><Label text="Generic" /></Page>\n',
    );
    writeText(
      join(root, 'src/app/home/home-page.android.xml'),
      '<Page><Label text="Android" /></Page>\n',
    );
    writeText(
      join(root, 'src/app/home/home-page.ios.xml'),
      '<Page><Label text="iOS" /></Page>\n',
    );
    writeText(join(root, 'src/app/home/home-page.css'), '.title { color: #111; }\n');
    writeText(
      join(root, 'src/app/home/home-page.android.css'),
      '.title { color: #222; }\n',
    );
    writeText(
      join(root, 'src/app/home/home-page.ts'),
      'export const origin = "generic";\n',
    );
    writeText(
      join(root, 'src/app/home/home-page.android.ts'),
      'export const origin = "android";\n',
    );

    // Generic XML with .mts / .js fallback and ignored test/declaration files
    writeText(
      join(root, 'src/app/demos/detail/detail-page.xml'),
      '<Page><Label text="Detail" /></Page>\n',
    );
    writeText(
      join(root, 'src/app/demos/detail/detail-page.mts'),
      'export const detail = true;\n',
    );
    writeText(
      join(root, 'src/app/demos/legacy-page.xml'),
      '<Page><Label text="Legacy" /></Page>\n',
    );
    writeText(
      join(root, 'src/app/demos/legacy-page.js'),
      'export const legacy = true;\n',
    );

    // iOS-only module must be ignored when platform === 'android'
    writeText(
      join(root, 'src/app/ios-only/cupertino-page.ios.xml'),
      '<Page><Label text="Cupertino" /></Page>\n',
    );

    // Ignored code-behind files (.d.ts, .spec.ts, .test.ts)
    writeText(join(root, 'src/app/ignored/alpha.d.xml'), '<Page />\n');
    writeText(join(root, 'src/app/ignored/alpha.d.ts'), 'export {};\n');
    writeText(join(root, 'src/app/ignored/beta.spec.xml'), '<Page />\n');
    writeText(join(root, 'src/app/ignored/beta.spec.ts'), 'export {};\n');
    writeText(join(root, 'src/app/ignored/gamma.test.xml'), '<Page />\n');
    writeText(join(root, 'src/app/ignored/gamma.test.ts'), 'export {};\n');

    const androidDiscovery = discoverXmlModules(root, { platform: 'android' });
    expect(androidDiscovery.appDirPath).toBe(join(root, 'src', 'app'));
    expect(androidDiscovery.globalCssPaths).toEqual([
      join(root, 'src', 'app.css'),
      join(root, 'src', 'app.android.css'),
    ]);

    expect(androidDiscovery.modules).toEqual([
      {
        moduleName: 'app-root',
        xmlPath: join(root, 'src', 'app', 'app-root.xml'),
        cssPath: null,
        codeBehindPath: null,
      },
      {
        moduleName: 'demos/detail/detail-page',
        xmlPath: join(root, 'src', 'app', 'demos', 'detail', 'detail-page.xml'),
        cssPath: null,
        codeBehindPath: join(
          root,
          'src',
          'app',
          'demos',
          'detail',
          'detail-page.mts',
        ),
      },
      {
        moduleName: 'demos/legacy-page',
        xmlPath: join(root, 'src', 'app', 'demos', 'legacy-page.xml'),
        cssPath: null,
        codeBehindPath: join(root, 'src', 'app', 'demos', 'legacy-page.js'),
      },
      {
        moduleName: 'home/home-page',
        xmlPath: join(root, 'src', 'app', 'home', 'home-page.android.xml'),
        cssPath: join(root, 'src', 'app', 'home', 'home-page.android.css'),
        codeBehindPath: join(root, 'src', 'app', 'home', 'home-page.android.ts'),
      },
      {
        moduleName: 'ignored/alpha.d',
        xmlPath: join(root, 'src', 'app', 'ignored', 'alpha.d.xml'),
        cssPath: null,
        codeBehindPath: null,
      },
      {
        moduleName: 'ignored/beta.spec',
        xmlPath: join(root, 'src', 'app', 'ignored', 'beta.spec.xml'),
        cssPath: null,
        codeBehindPath: null,
      },
      {
        moduleName: 'ignored/gamma.test',
        xmlPath: join(root, 'src', 'app', 'ignored', 'gamma.test.xml'),
        cssPath: null,
        codeBehindPath: null,
      },
    ]);

    // When platform is omitted, generic files take precedence over platform-suffixed files
    const genericDiscovery = discoverXmlModules(root);
    const genericHome = genericDiscovery.modules.find(
      (m) => m.moduleName === 'home/home-page',
    );
    expect(genericHome).toEqual({
      moduleName: 'home/home-page',
      xmlPath: join(root, 'src', 'app', 'home', 'home-page.xml'),
      cssPath: join(root, 'src', 'app', 'home', 'home-page.css'),
      codeBehindPath: join(root, 'src', 'app', 'home', 'home-page.ts'),
    });
    expect(genericDiscovery.globalCssPaths).toEqual([join(root, 'src', 'app.css')]);
  });

  it('defaults appDir to src and deduplicates src/app.css + explicit globalCss fallback', () => {
    const root = makeTempDir('xml-src-fallback');
    writeText(join(root, 'src/app.css'), '.btn { background-color: #2563eb; }\n');
    writeText(join(root, 'src/main-page.xml'), '<Page><Button text="Go" /></Page>\n');
    writeText(join(root, 'themes/brand.css'), '.brand { color: #ffffff; }\n');

    const defaultDiscovery = discoverXmlModules(root);
    expect(defaultDiscovery.appDirPath).toBe(join(root, 'src'));
    expect(defaultDiscovery.globalCssPaths).toEqual([join(root, 'src', 'app.css')]);
    expect(defaultDiscovery.modules.map((m) => m.moduleName)).toEqual(['main-page']);

    const explicitCssDiscovery = discoverXmlModules(root, {
      globalCss: ['themes/brand.css', 'app.css', 'themes/brand.css'],
    });
    expect(explicitCssDiscovery.globalCssPaths).toEqual([
      join(root, 'themes', 'brand.css'),
      join(root, 'src', 'app.css'),
    ]);

    const disabledCssDiscovery = discoverXmlModules(root, { globalCss: [] });
    expect(disabledCssDiscovery.globalCssPaths).toEqual([]);
  });

  it('generates virtual:ns-experiment/xml-modules ESM code and wires watchFiles & HMR invalidation', () => {
    const root = makeTempDir('xml-codegen');
    writeText(join(root, 'src/app.css'), ':root { --fg: #f8fafc; }\n');
    writeText(
      join(root, 'src/pages/about-page.xml'),
      '<Page><Label text="About" /></Page>\n',
    );
    writeText(
      join(root, 'src/pages/about-page.css'),
      'Label { color: var(--fg); }\n',
    );
    writeText(
      join(root, 'src/pages/about-page.ts'),
      'export function onLoaded() {}\n',
    );

    const generated = generateXmlModulesCode(root, {
      xmlPackage: '@custom/xml',
    });

    expect(generated.code).toContain(
      'import { registerGlobalStyles, registerXmlModules } from "@custom/xml";',
    );
    expect(generated.code).toContain(
      `import * as __cb_0 from "${join(root, 'src', 'pages', 'about-page.ts').replace(/\\/g, '/')}";`,
    );
    expect(generated.code).toContain('export const xmlGlobalStyles = [');
    expect(generated.code).toContain('"pages/about-page": {');
    expect(generated.code).toContain('codeBehind: __cb_0,');
    expect(generated.code).toContain('export function registerAllXmlModules()');
    expect(generated.code).toContain('\nregisterAllXmlModules();\n');
    expect(generated.watchFiles).toEqual([
      join(root, 'src', 'app.css'),
      join(root, 'src', 'pages', 'about-page.xml'),
      join(root, 'src', 'pages', 'about-page.css'),
      join(root, 'src', 'pages', 'about-page.ts'),
    ]);

    // Verify plugin resolveId, load, query skipping, and handleHotUpdate
    const plugin = nsXmlPlugin();
    const configResolved = plugin.configResolved as (cfg: { root: string }) => void;
    configResolved({ root });

    const resolveId = plugin.resolveId as (source: string) => string | null;
    expect(resolveId(VIRTUAL_XML_MODULES_ID)).toBe(RESOLVED_VIRTUAL_XML_MODULES_ID);
    expect(resolveId('./other.xml')).toBeNull();

    const watched: string[] = [];
    const load = plugin.load as (
      this: { addWatchFile: (id: string) => void },
      id: string,
    ) => string | null;

    const virtualCode = load.call(
      { addWatchFile: (id) => watched.push(id) },
      RESOLVED_VIRTUAL_XML_MODULES_ID,
    );
    expect(virtualCode).toContain('registerAllXmlModules();');
    expect(watched).toEqual(generated.watchFiles);

    // Direct .xml vs query-string .xml?raw
    const directXmlPath = join(root, 'src', 'pages', 'about-page.xml');
    expect(
      load.call({ addWatchFile: () => {} }, directXmlPath),
    ).toBe('export default "<Page><Label text=\\"About\\" /></Page>\\n";\n');
    expect(
      load.call({ addWatchFile: () => {} }, `${directXmlPath}?raw`),
    ).toBeNull();

    // handleHotUpdate invalidates virtual module on .xml / .css under appDir or globalCss
    const invalidateModule = vi.fn();
    const fakeVirtualMod = { id: RESOLVED_VIRTUAL_XML_MODULES_ID };
    const handleHotUpdate = plugin.handleHotUpdate as (ctx: unknown) => unknown;

    const hmrResult = handleHotUpdate({
      file: directXmlPath,
      modules: [],
      server: {
        moduleGraph: {
          getModuleById: (id: string) =>
            id === RESOLVED_VIRTUAL_XML_MODULES_ID ? fakeVirtualMod : undefined,
          invalidateModule,
        },
      },
    });
    expect(invalidateModule).toHaveBeenCalledTimes(1);
    expect(invalidateModule).toHaveBeenCalledWith(fakeVirtualMod);
    expect(hmrResult).toEqual([fakeVirtualMod]);

    // Ignore non-xml/css updates (e.g. .ts) and outside files
    handleHotUpdate({
      file: join(root, 'src', 'pages', 'about-page.ts'),
      modules: [],
      server: {
        moduleGraph: {
          getModuleById: () => fakeVirtualMod,
          invalidateModule,
        },
      },
    });
    expect(invalidateModule).toHaveBeenCalledTimes(1);
  });

  it('nsExperimentPlugin skips .xml files in transform()', () => {
    const root = makeTempDir('xml-skip-transform');
    const plugin = nsExperimentPlugin({ platform: 'android', root });
    const transform =
      typeof plugin.transform === 'function'
        ? plugin.transform
        : plugin.transform?.handler;
    expect(transform).toBeDefined();

    // Even if XML text mentions patterns like eval(...) or @nativescript/core, transform must skip .xml
    const xmlSource = `<Page><Label text="eval('1') import '@nativescript/core'" /></Page>`;
    expect(
      transform!.call(
        { addWatchFile: () => {} } as never,
        xmlSource,
        join(root, 'src', 'home.xml'),
      ),
    ).toBeNull();
    expect(
      transform!.call(
        { addWatchFile: () => {} } as never,
        xmlSource,
        `${join(root, 'src', 'home.xml')}?raw`,
      ),
    ).toBeNull();

    const snapshot = plugin.getRegistrySnapshot();
    expect(snapshot.runtimeMode).toBe('aot');
    expect(snapshot.aotReasons).toEqual([]);
    expect(snapshot.compat.enabled).toBe(false);
  });

  it('bundles direct .xml import and virtual:ns-experiment/xml-modules via real Vite build() and registers modules + global styles at runtime', async () => {
    const root = makeTempDir('xml-vite-build');
    const outDir = join(root, 'dist');

    writeText(
      join(root, 'package.json'),
      JSON.stringify(
        {
          name: 'mini-xml-app',
          private: true,
          type: 'module',
          dependencies: {
            '@ns-experiment/xml': '0.0.0',
            '@ns-experiment/kernel': '0.0.0',
            '@ns-experiment/layout-mason': '0.0.0',
          },
        },
        null,
        2,
      ),
    );

    writeText(
      join(root, 'src/app.css'),
      `:root { --brand-bg: #1e293b; }\n.hero { background-color: var(--brand-bg); }\n`,
    );
    writeText(
      join(root, 'src/app/app-root.xml'),
      `<Frame defaultPage="home/home-page" />\n`,
    );
    writeText(
      join(root, 'src/app/home/home-page.xml'),
      `<Page><Label id="title" text="Generic Home" /></Page>\n`,
    );
    writeText(
      join(root, 'src/app/home/home-page.android.xml'),
      `<Page navigatingTo="onNavigatingTo">
  <StackLayout id="box" class="hero" padding="12">
    <Label id="title" height="40" text="{{ heading }}" />
  </StackLayout>
</Page>
`,
    );
    writeText(
      join(root, 'src/app/home/home-page.ios.xml'),
      `<Page><Label id="title" text="iOS Home" /></Page>\n`,
    );
    writeText(
      join(root, 'src/app/home/home-page.android.css'),
      `#title { color: #f8fafc; }\n`,
    );
    writeText(
      join(root, 'src/app/home/home-page.android.ts'),
      `import { fromObject } from '@ns-experiment/xml';
export function onNavigatingTo(args: { object: { bindingContext: unknown } }) {
  args.object.bindingContext = fromObject({ heading: 'Android XML Works' });
}
`,
    );
    writeText(
      join(root, 'src/app/shared/snippet.xml'),
      `<Label text="Direct XML Snippet" />\n`,
    );
    writeText(
      join(root, 'src/app.ts'),
      `import 'virtual:ns-experiment/xml-modules';
import snippetXml from './app/shared/snippet.xml';
import snippetRawXml from './app/shared/snippet.xml?raw';
import {
  clearGlobalStyles,
  clearXmlModules,
  createNsXmlHostContext,
  getGlobalStylesheets,
  resolveXmlModule,
} from '@ns-experiment/xml';

export {
  clearGlobalStyles,
  clearXmlModules,
  createNsXmlHostContext,
  getGlobalStylesheets,
  resolveXmlModule,
  snippetRawXml,
  snippetXml,
};
`,
    );

    await build({
      root,
      logLevel: 'silent',
      resolve: {
        alias: {
          '@ns-experiment/xml': resolve(repoRoot, 'packages/xml/src/index.ts'),
          '@ns-experiment/host': resolve(repoRoot, 'packages/host/src/index.ts'),
          '@ns-experiment/core': resolve(repoRoot, 'packages/core/src/index.ts'),
          '@ns-experiment/kernel': resolve(repoRoot, 'packages/kernel/src/index.ts'),
          '@ns-experiment/layout-mason': resolve(
            repoRoot,
            'packages/layout-mason/src/index.ts',
          ),
        },
      },
      plugins: [
        nsXmlPlugin({ platform: 'android' }),
        nsExperimentPlugin({
          platform: 'android',
          entries: ['src/app.ts'],
        }),
      ],
      build: {
        outDir,
        minify: false,
        lib: {
          entry: join(root, 'src/app.ts'),
          formats: ['es'],
          fileName: () => 'xml-app.bundle.mjs',
        },
      },
    });

    const bundlePath = join(outDir, 'xml-app.bundle.mjs');
    const bundleCode = readFileSync(bundlePath, 'utf8');
    expect(bundleCode).not.toContain('iOS Home');
    expect(bundleCode).not.toContain('Generic Home');
    expect(bundleCode).toContain('Android XML Works');

    const mod = (await import(pathToFileURL(bundlePath).href)) as {
      snippetXml: string;
      snippetRawXml: string;
      resolveXmlModule: (name: string) => { xml?: string; css?: string; codeBehind?: Record<string, unknown> } | undefined;
      getGlobalStylesheets: () => readonly unknown[];
      createNsXmlHostContext: (opts?: { viewport?: { width: number; height: number } }) => {
        mount(entry: string): unknown;
        currentPage: { getViewById(id: string): { id: number; text?: string } | undefined } | null;
        getRect(id: number): { x: number; y: number; width: number; height: number };
        destroy(): void;
      };
      clearXmlModules: () => void;
      clearGlobalStyles: () => void;
    };

    try {
      expect(mod.snippetXml).toBe('<Label text="Direct XML Snippet" />\n');
      expect(mod.snippetRawXml).toBe('<Label text="Direct XML Snippet" />\n');
      expect(mod.getGlobalStylesheets().length).toBe(1);

      const homeEntry = mod.resolveXmlModule('home/home-page');
      expect(homeEntry?.xml).toContain('navigatingTo="onNavigatingTo"');
      expect(homeEntry?.xml).toContain('class="hero"');
      expect(homeEntry?.css).toContain('#title { color: #f8fafc; }');
      expect(typeof homeEntry?.codeBehind?.['onNavigatingTo']).toBe('function');

      const host = mod.createNsXmlHostContext({
        viewport: { width: 390, height: 800 },
      });
      host.mount('app-root');

      const title = host.currentPage?.getViewById('title');
      expect(title?.text).toBe('Android XML Works');
      expect(host.getRect(title!.id)).toEqual({
        x: 12,
        y: 12,
        width: 366,
        height: 40,
      });

      host.destroy();
    } finally {
      mod.clearXmlModules();
      mod.clearGlobalStyles();
    }
  }, 30_000);
});
