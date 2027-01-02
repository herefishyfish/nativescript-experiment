import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { build, createServer, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import solid from 'vite-plugin-solid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  isNativeScriptVueCustomElement,
  nsAngularPlugin,
  nsCssHmrPlugin,
  nsVueStylePlugin,
} from '../src/index.js';

interface TarEntry {
  readonly name: string;
  readonly content: Buffer;
}

/**
 * Pure-Node ustar/POSIX `.tgz` reader (zero external deps, cross-platform).
 */
function readTgzEntries(tgzPath: string): TarEntry[] {
  const raw = gunzipSync(readFileSync(tgzPath));
  const entries: TarEntry[] = [];
  let offset = 0;

  while (offset + 512 <= raw.length) {
    const header = raw.subarray(offset, offset + 512);
    // Two consecutive zero blocks mark end-of-archive.
    if (header.every((b) => b === 0)) {
      break;
    }

    const namePart = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefixPart = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = prefixPart ? `${prefixPart}/${namePart}` : namePart;

    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const size = sizeOctal ? Number.parseInt(sizeOctal, 8) : 0;
    const typeFlag = header[156];

    offset += 512;
    const data = raw.subarray(offset, offset + size);
    // Only record regular files (typeFlag 0 or '0' = 48).
    if (typeFlag === 0 || typeFlag === 48) {
      entries.push({ name: fullName, content: Buffer.from(data) });
    }
    offset += Math.ceil(size / 512) * 512;
  }

  return entries;
}

const UNRESOLVED_NS_IMPORT_RE =
  /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)['"]@ns-experiment\//;

describe('Vite Thin Dev Mode, CSS HMR (replaceTaggedAdditionalCSS), and Flavor Drop-ins', () => {
  const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..');
  const tempRoot = join(
    repoRoot,
    'packages',
    'tooling', 'vite-plugin',
    `.tmp-thin-dev-hmr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  );
  const packedOutDir = join(tempRoot, 'packed-flavors');

  beforeAll(() => {
    mkdirSync(packedOutDir, { recursive: true });
    execFileSync(
      process.execPath,
      [
        join(repoRoot, 'scripts', 'pack-flavor-dropins.mjs'),
        `--out-dir=${packedOutDir}`,
      ],
      {
        cwd: repoRoot,
        stdio: 'pipe',
      },
    );
  }, 90_000);

  afterAll(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('packs all 3 flavor drop-ins (.tgz) with index.js, index.d.ts, package.json, 0 .aar/.so, and 0 unresolved @ns-experiment/* imports', () => {
    const tgzFiles = readdirSync(packedOutDir).filter((f) => f.endsWith('.tgz')).sort();
    expect(tgzFiles).toHaveLength(3);

    const expectations = [
      {
        prefix: 'nativescript-vue-',
        pkgName: 'nativescript-vue',
        expectedExports: [
          'createApp',
          'start',
          'registerElement',
          'createNsVueHostContext',
          'createNsVueRendererOptions',
          'runNativeScriptVueApp',
          'registerVueStyles',
          'createNativeScriptVueRouter',
        ],
      },
      {
        prefix: 'nativescript-angular-',
        pkgName: '@nativescript/angular',
        expectedExports: [
          'bootstrapApplication',
          'runNativeScriptAngularApp',
          'platformNativeScript',
          'NsAngularRenderer',
          'NsAngularRendererFactory',
          'provideNativeScriptRouter',
          'provideNativeScriptHttpClient',
          'registerElement',
          'NS_FORMS_DIRECTIVES',
        ],
      },
      {
        prefix: 'ns-experiment-solid-dropin-',
        pkgName: '@ns-experiment/solid-dropin',
        expectedExports: [
          'start',
          'registerElement',
          'createElement',
          'createTextNode',
          'insertNode',
          'setProp',
          'render',
          'createNsSolidRenderer',
          'createNsSolidHostContext',
          'runNativeScriptSolidApp',
          'NavigationStack',
        ],
      },
    ];

    for (const spec of expectations) {
      const tgzName = tgzFiles.find((f) => f.startsWith(spec.prefix));
      expect(tgzName, `Missing tarball with prefix ${spec.prefix}`).toBeDefined();

      const entries = readTgzEntries(join(packedOutDir, tgzName!));
      const names = entries.map((e) => e.name);

      expect(names).toContain('package/index.js');
      expect(names).toContain('package/index.d.ts');
      expect(names).toContain('package/package.json');

      // Zero native binaries (.aar / .so) — shared single @nativescript/core/ns-kernel
      const nativeBinaries = names.filter((n) => /\.(?:aar|so)$/i.test(n));
      expect(nativeBinaries).toEqual([]);

      // Zero unresolved @ns-experiment/* imports across every JS and .d.ts file in the tarball
      for (const entry of entries) {
        if (/\.(?:js|mjs|d\.ts)$/i.test(entry.name)) {
          const text = entry.content.toString('utf8');
          expect(
            UNRESOLVED_NS_IMPORT_RE.test(text),
            `Unexpected @ns-experiment/* import in ${tgzName}:${entry.name}`,
          ).toBe(false);
        }
      }

      const indexJs = entries.find((e) => e.name === 'package/index.js')!.content.toString('utf8');
      expect(indexJs).toContain('@nativescript/core/ns-kernel');
      for (const sym of spec.expectedExports) {
        expect(indexJs, `Expected ${spec.pkgName} index.js to export ${sym}`).toContain(sym);
      }

      const pkgJson = JSON.parse(
        entries.find((e) => e.name === 'package/package.json')!.content.toString('utf8'),
      ) as {
        name: string;
        main: string;
        types: string;
        peerDependencies?: Record<string, string>;
      };
      expect(pkgJson.name).toBe(spec.pkgName);
      expect(pkgJson.main).toBe('./index.js');
      expect(pkgJson.types).toBe('./index.d.ts');
      expect(pkgJson.peerDependencies?.['@nativescript/core']).toBe('*');
    }
  });

  it('builds and resolves Vue, Angular, Solid, and React drop-in entries cleanly against @nativescript/core', async () => {
    const vuePkgEntry = join(packedOutDir, 'vue', 'pkg', 'index.js');
    const angularPkgEntry = join(packedOutDir, 'angular', 'pkg', 'index.js');
    const solidPkgEntry = join(packedOutDir, 'solid', 'pkg', 'index.js');
    const builtReactDropinEntry = join(repoRoot, 'dist', 'react-dropin', 'pkg', 'index.js');
    const reactPkgEntry = existsSync(builtReactDropinEntry)
      ? builtReactDropinEntry
      : join(repoRoot, 'tools', 'react-dropin', 'src', 'index.ts');

    // 1. Vue drop-in (`nativescript-vue`) + SFC
    const vueDir = join(tempRoot, 'app-vue');
    mkdirSync(vueDir, { recursive: true });
    writeFileSync(
      join(vueDir, 'App.vue'),
      `<script setup lang="ts">
import { ref } from 'vue';
const title = ref('Vue Drop-in');
</script>
<template>
  <StackLayout class="shell"><Label>{{ title }}</Label></StackLayout>
</template>
<style scoped>
.shell { padding: 12; }
</style>
`,
      'utf8',
    );
    writeFileSync(
      join(vueDir, 'main.ts'),
      `import { Application } from '@nativescript/core';
import { createApp, registerElement } from 'nativescript-vue';
import App from './App.vue';
registerElement('CustomBadge', () => ({}));
export function boot() {
  return { appName: typeof Application.run, app: createApp(App) };
}
`,
      'utf8',
    );

    const vueBuild = await build({
      root: vueDir,
      logLevel: 'silent',
      resolve: {
        alias: {
          'nativescript-vue': vuePkgEntry,
        },
      },
      plugins: [
        nsVueStylePlugin({ runtimeModule: 'nativescript-vue' }),
        vue({
          template: {
            compilerOptions: {
              isCustomElement: isNativeScriptVueCustomElement,
            },
          },
        }),
      ],
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(vueDir, 'main.ts'),
          formats: ['es'],
          fileName: () => 'vue-app.mjs',
        },
        rollupOptions: {
          external: [
            'vue',
            '@vue/runtime-core',
            '@vue/reactivity',
            '@vue/shared',
            'vue-router',
            '@nativescript/core',
            /^@nativescript\/core\//,
          ],
        },
      },
    });
    const vueOut = Array.isArray(vueBuild) ? vueBuild[0]! : vueBuild;
    const vueChunk = 'output' in vueOut ? vueOut.output.find((o) => o.type === 'chunk') : undefined;
    const vueCode = vueChunk && vueChunk.type === 'chunk' ? vueChunk.code : '';
    expect(vueCode).toContain('@nativescript/core/ns-kernel');
    expect(vueCode).toContain('registerVueStyles');
    expect(UNRESOLVED_NS_IMPORT_RE.test(vueCode)).toBe(false);

    // 2. Angular drop-in (`@nativescript/angular`) + AOT @Component
    const ngDir = join(tempRoot, 'app-angular');
    mkdirSync(ngDir, { recursive: true });
    writeFileSync(
      join(ngDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'Bundler',
            experimentalDecorators: true,
            skipLibCheck: true,
          },
          include: ['./**/*.ts'],
        },
        null,
        2,
      ),
      'utf8',
    );
    writeFileSync(
      join(ngDir, 'app.component.ts'),
      `import { Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
@Component({
  selector: 'ns-dropin-app',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  template: '<StackLayout><Label [text]="title()"></Label></StackLayout>',
})
export class AppComponent {
  readonly title = signal('Angular Drop-in');
}
`,
      'utf8',
    );
    writeFileSync(
      join(ngDir, 'main.ts'),
      `import { Application } from '@nativescript/core';
import {
  bootstrapApplication,
  platformNativeScript,
  provideNativeScriptRouter,
  runNativeScriptAngularApp,
} from '@nativescript/angular';
import { AppComponent } from './app.component';
export function boot() {
  return {
    hasCore: typeof Application.run === 'function',
    platform: platformNativeScript(),
    run: () =>
      runNativeScriptAngularApp({
        headless: true,
        appModuleBootstrap: () =>
          bootstrapApplication(AppComponent, {
            providers: [provideNativeScriptRouter([])],
          }),
      }),
  };
}
`,
      'utf8',
    );

    const ngBuild = await build({
      root: ngDir,
      logLevel: 'silent',
      resolve: {
        alias: {
          '@nativescript/angular': angularPkgEntry,
        },
      },
      plugins: [nsAngularPlugin({ tsconfig: join(ngDir, 'tsconfig.json') })],
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(ngDir, 'main.ts'),
          formats: ['es'],
          fileName: () => 'angular-app.mjs',
        },
        rollupOptions: {
          external: [
            /^@angular\//,
            'rxjs',
            /^rxjs\//,
            '@nativescript/core',
            /^@nativescript\/core\//,
          ],
        },
      },
    });
    const ngOut = Array.isArray(ngBuild) ? ngBuild[0]! : ngBuild;
    const ngChunk = 'output' in ngOut ? ngOut.output.find((o) => o.type === 'chunk') : undefined;
    const ngCode = ngChunk && ngChunk.type === 'chunk' ? ngChunk.code : '';
    expect(ngCode).toContain('@nativescript/core/ns-kernel');
    expect(ngCode).toContain('ɵɵdefineComponent');
    expect(UNRESOLVED_NS_IMPORT_RE.test(ngCode)).toBe(false);

    // 3. SolidJS drop-in (`@ns-experiment/solid-dropin`) + universal JSX
    const solidDir = join(tempRoot, 'app-solid');
    mkdirSync(solidDir, { recursive: true });
    writeFileSync(
      join(solidDir, 'App.tsx'),
      `import { createSignal } from 'solid-js';
import { start, registerElement } from '@ns-experiment/solid-dropin';

registerElement('TickerBadge', () => ({}));

export function MarketsApp() {
  const [count, setCount] = createSignal(1);
  return (
    <view onTap={() => setCount((c) => c + 1)}>
      <text text={String(count())} />
    </view>
  );
}

export function boot() {
  return start(MarketsApp, { headless: true });
}
`,
      'utf8',
    );

    const solidBuild = await build({
      root: solidDir,
      logLevel: 'silent',
      resolve: {
        alias: {
          '@ns-experiment/solid-dropin': solidPkgEntry,
        },
      },
      plugins: [
        solid({
          ssr: false,
          solid: {
            generate: 'universal',
            moduleName: '@ns-experiment/solid-dropin',
          },
        }),
      ],
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(solidDir, 'App.tsx'),
          formats: ['es'],
          fileName: () => 'solid-app.mjs',
        },
        rollupOptions: {
          external: [
            'solid-js',
            'solid-js/universal',
            'solid-js/store',
            '@nativescript/core',
            /^@nativescript\/core\//,
          ],
        },
      },
    });
    const solidOut = Array.isArray(solidBuild) ? solidBuild[0]! : solidBuild;
    const solidChunk =
      'output' in solidOut ? solidOut.output.find((o) => o.type === 'chunk') : undefined;
    const solidCode = solidChunk && solidChunk.type === 'chunk' ? solidChunk.code : '';
    expect(solidCode).toContain('@nativescript/core/ns-kernel');
    expect(solidCode).toContain('solid-js/universal');
    expect(UNRESOLVED_NS_IMPORT_RE.test(solidCode)).toBe(false);

    // 4. React drop-in (`react-nativescript`) + TSX
    const reactDir = join(tempRoot, 'app-react');
    mkdirSync(reactDir, { recursive: true });
    writeFileSync(
      join(reactDir, 'App.tsx'),
      `import { Application } from '@nativescript/core';
import { Label, StackLayout, StyleSheet, start } from 'react-nativescript';

const styles = StyleSheet.create({
  root: { padding: 12 },
});

export function ReactApp() {
  return (
    <StackLayout style={styles.root}>
      <Label text="React Drop-in" />
    </StackLayout>
  );
}

export function boot() {
  return { hasCore: typeof Application.run === 'function', start: () => start(<ReactApp />, { headless: true }) };
}
`,
      'utf8',
    );

    const reactAliases: Record<string, string> = {
      'react-nativescript': reactPkgEntry,
      '@ns-experiment/kernel': '@nativescript/core/ns-kernel',
      '@ns-experiment/core': '@nativescript/core',
      '@ns-experiment/host': join(repoRoot, 'packages', 'hosts', 'core', 'src', 'index.ts'),
      '@ns-experiment/widget-navigation': join(
        repoRoot,
        'packages',
        'widgets', 'navigation', 'core',
        'src',
        'index.ts',
      ),
      '@ns-experiment/widget-animations': join(
        repoRoot,
        'packages',
        'widgets', 'animations',
        'src',
        'index.ts',
      ),
      '@ns-experiment/react': join(repoRoot, 'packages', 'frameworks', 'react', 'src', 'index.ts'),
    };

    const reactBuild = await build({
      root: reactDir,
      logLevel: 'silent',
      esbuild: { jsx: 'automatic' },
      resolve: { alias: reactAliases },
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(reactDir, 'App.tsx'),
          formats: ['es'],
          fileName: () => 'react-app.mjs',
        },
        rollupOptions: {
          external: [
            'react',
            'react/jsx-runtime',
            'react-reconciler',
            'react-reconciler/constants',
            '@nativescript/core',
            /^@nativescript\/core\//,
          ],
        },
      },
    });
    const reactOut = Array.isArray(reactBuild) ? reactBuild[0]! : reactBuild;
    const reactChunk =
      'output' in reactOut ? reactOut.output.find((o) => o.type === 'chunk') : undefined;
    const reactCode = reactChunk && reactChunk.type === 'chunk' ? reactChunk.code : '';
    expect(reactCode).toContain('@nativescript/core/ns-kernel');
    expect(UNRESOLVED_NS_IMPORT_RE.test(reactCode)).toBe(false);
  }, 60_000);

  it('preserves @layer and stylesheet cascade order across live thin-dev CSS HMR updates via replaceTaggedAdditionalCSS', async () => {
    const devRoot = join(tempRoot, 'thin-dev-css-hmr');
    mkdirSync(join(devRoot, 'styles'), { recursive: true });

    const layersCssPath = join(devRoot, 'styles', 'layers.css');
    const themeCssPath = join(devRoot, 'styles', 'theme.css');
    const firstUnlayeredPath = join(devRoot, 'styles', 'first.css');
    const secondUnlayeredPath = join(devRoot, 'styles', 'second.css');
    const harnessPath = join(devRoot, 'harness.ts');

    writeFileSync(
      layersCssPath,
      `@layer base, theme;
@layer base {
  Label { color: #111111; font-size: 14; }
}
`,
      'utf8',
    );
    writeFileSync(
      themeCssPath,
      `@layer theme {
  Label { color: #2255aa; }
}
`,
      'utf8',
    );
    writeFileSync(firstUnlayeredPath, 'Label { font-weight: normal; }\n', 'utf8');
    writeFileSync(secondUnlayeredPath, 'Label { font-weight: bold; }\n', 'utf8');
    writeFileSync(
      harnessPath,
      `import {
  Color,
  CssScope,
  Label,
  StackLayout,
  clearTaggedAdditionalCSS,
  getApplicationCssVersion,
  setColorConstructor,
} from '@nativescript/core';

setColorConstructor(Color as never);

export function resetCss() {
  clearTaggedAdditionalCSS();
}

export function evaluateCascade() {
  const root = new StackLayout();
  const lbl = new Label();
  lbl.id = 'hero';
  lbl.className = 'title';
  root.addChild(lbl);

  const scope = new CssScope('');
  scope.apply(root);

  return {
    colorHex: lbl.style.color?.hex ?? null,
    fontSize: lbl.fontSize,
    fontWeight: lbl.style.fontWeight ?? null,
    version: getApplicationCssVersion(),
  };
}
`,
      'utf8',
    );

    const cssHmrPlugin = nsCssHmrPlugin({ coreModule: '@nativescript/core' });
    const server = await createServer({
      root: devRoot,
      logLevel: 'silent',
      server: {
        middlewareMode: true,
        hmr: false,
        fs: {
          allow: [repoRoot],
        },
      },
      resolve: {
        alias: {
          '@nativescript/core': join(repoRoot, 'packages', 'runtime', 'compat', 'core', 'src', 'index.ts'),
          '@ns-experiment/core': join(repoRoot, 'packages', 'runtime', 'core', 'core', 'src', 'index.ts'),
          '@ns-experiment/kernel': join(repoRoot, 'packages', 'runtime', 'kernel', 'src', 'index.ts'),
          '@ns-experiment/host': join(repoRoot, 'packages', 'hosts', 'core', 'src', 'index.ts'),
        },
      },
      plugins: [cssHmrPlugin],
    });

    try {
      const harness = (await server.ssrLoadModule('/harness.ts')) as {
        resetCss: () => void;
        evaluateCascade: () => {
          colorHex: string | null;
          fontSize: number;
          fontWeight: string | null;
          version: number;
        };
      };
      harness.resetCss();

      // Load stylesheets in initial cascade order
      const layersMod1 = (await server.ssrLoadModule('/styles/layers.css')) as {
        cssTag: string;
        default: string;
      };
      const themeMod1 = (await server.ssrLoadModule('/styles/theme.css')) as {
        cssTag: string;
        default: string;
      };
      await server.ssrLoadModule('/styles/first.css');
      await server.ssrLoadModule('/styles/second.css');

      expect(layersMod1.cssTag).toBe('ns-css:styles/layers.css');
      expect(themeMod1.cssTag).toBe('ns-css:styles/theme.css');

      const initial = harness.evaluateCascade();
      expect(initial.colorHex).toBe('#2255AA');
      expect(initial.fontSize).toBe(14);
      expect(initial.fontWeight).toBe('bold');

      // Live HMR update #1: edit layers.css with a MUCH higher specificity selector in @layer base.
      // Because replaceTaggedAdditionalCSS updates layers.css IN-PLACE, @layer theme must STILL win color!
      writeFileSync(
        layersCssPath,
        `@layer base, theme;
@layer base {
  #hero.title { color: #ff0000; font-size: 22; }
}
`,
        'utf8',
      );

      const handleHotUpdate = (cssHmrPlugin as Plugin).handleHotUpdate;
      const hotFn =
        typeof handleHotUpdate === 'function' ? handleHotUpdate : handleHotUpdate?.handler;
      expect(hotFn).toBeDefined();

      const updatedLayersMods = await hotFn!.call(
        {} as never,
        {
          file: layersCssPath,
          timestamp: Date.now(),
          modules: [],
          read: () => readFileSync(layersCssPath, 'utf8'),
          server,
        } as never,
      );
      expect(Array.isArray(updatedLayersMods) && updatedLayersMods.length).toBeGreaterThan(0);

      // Re-evaluate hot-reloaded module via Vite thin dev server
      await server.ssrLoadModule('/styles/layers.css');
      const afterLayersHmr = harness.evaluateCascade();
      expect(afterLayersHmr.version).toBeGreaterThan(initial.version);
      // @layer theme STILL beats @layer base even after layers.css hot-reloaded later!
      expect(afterLayersHmr.colorHex).toBe('#2255AA');
      // New font-size from hot-reloaded layers.css applied immediately
      expect(afterLayersHmr.fontSize).toBe(22);

      // Live HMR update #2: edit theme.css -> new theme color wins immediately
      writeFileSync(
        themeCssPath,
        `@layer theme {
  Label { color: #00aa55; }
}
`,
        'utf8',
      );
      await hotFn!.call(
        {} as never,
        {
          file: themeCssPath,
          timestamp: Date.now(),
          modules: [],
          read: () => readFileSync(themeCssPath, 'utf8'),
          server,
        } as never,
      );
      await server.ssrLoadModule('/styles/theme.css');
      const afterThemeHmr = harness.evaluateCascade();
      expect(afterThemeHmr.colorHex).toBe('#00AA55');
      expect(afterThemeHmr.fontSize).toBe(22);

      // Live HMR update #3: edit first.css (unlayered) -> second.css must STILL win font-weight!
      writeFileSync(firstUnlayeredPath, 'Label { font-weight: italic; }\n', 'utf8');
      await hotFn!.call(
        {} as never,
        {
          file: firstUnlayeredPath,
          timestamp: Date.now(),
          modules: [],
          read: () => readFileSync(firstUnlayeredPath, 'utf8'),
          server,
        } as never,
      );
      await server.ssrLoadModule('/styles/first.css');
      const afterFirstUnlayeredHmr = harness.evaluateCascade();
      expect(afterFirstUnlayeredHmr.fontWeight).toBe('bold');

      // Live HMR update #4: clearing layers.css removes its rules cleanly without breaking theme.css
      writeFileSync(layersCssPath, '', 'utf8');
      await hotFn!.call(
        {} as never,
        {
          file: layersCssPath,
          timestamp: Date.now(),
          modules: [],
          read: () => '',
          server,
        } as never,
      );
      await server.ssrLoadModule('/styles/layers.css');
      const afterClearHmr = harness.evaluateCascade();
      expect(afterClearHmr.colorHex).toBe('#00AA55');
      expect(afterClearHmr.fontSize).not.toBe(22);

      harness.resetCss();
    } finally {
      await server.close();
    }
  }, 30_000);
});
