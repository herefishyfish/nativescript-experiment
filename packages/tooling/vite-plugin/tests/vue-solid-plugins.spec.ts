import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';
import solid from 'vite-plugin-solid';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isNativeScriptVueCustomElement,
  nsAngularPlugin,
  nsVueClientPlugin,
  nsVueStylePlugin,
} from '../src/index.js';

describe('Vue SFC, Solid Universal JSX, and Angular Forms Vite 8 pipelines', () => {
  const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..');
  const tempDirs: string[] = [];

  function makeTempFixtureDir(prefix: string): string {
    const dir = join(
      repoRoot,
      'packages',
      'tooling', 'vite-plugin',
      `.tmp-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    mkdirSync(dir, { recursive: true });
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('compiles Vue SFC with <style scoped>, NS custom elements, and component v-model into JS without external CSS', async () => {
    const dir = makeTempFixtureDir('vue-sfc');
    const sfcPath = join(dir, 'PlayerCard.vue');
    const outDir = join(dir, 'dist');

    writeFileSync(
      sfcPath,
      `<script setup lang="ts">
import { ref } from 'vue';
const query = ref('synthwave');
</script>

<template>
  <View class="card">
    <Label class="title">{{ query }}</Label>
    <TextField v-model="query" />
  </View>
</template>

<style scoped>
.card { padding: 12; background-color: #0f172a; }
.title { font-size: 16; }
</style>
`,
      'utf8',
    );

    await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        nsVueStylePlugin(),
        vue({
          template: {
            compilerOptions: {
              isCustomElement: isNativeScriptVueCustomElement,
            },
          },
        }),
      ],
      build: {
        outDir,
        minify: false,
        lib: {
          entry: sfcPath,
          formats: ['es'],
          fileName: () => 'player-card.bundle.mjs',
        },
        rollupOptions: {
          external: ['vue', '@ns-experiment/vue'],
        },
      },
    });

    const outFiles = readdirSync(outDir);
    expect(outFiles).toEqual(['player-card.bundle.mjs']);

    const bundleCode = readFileSync(
      join(outDir, 'player-card.bundle.mjs'),
      'utf8',
    );
    expect(bundleCode).toContain('registerVueStyles');
    expect(bundleCode).toMatch(/\.card\[data-v-[a-f0-9]+\]/);
    expect(bundleCode).toContain('"onUpdate:modelValue"');
    expect(bundleCode).toContain('resolveComponent("TextField")');
    expect(bundleCode).not.toContain('resolveComponent("View")');
    expect(bundleCode).not.toContain('resolveComponent("Label")');
  }, 30_000);

  it('nsVueClientPlugin forces client VNode render() even when Vite runs in SSR mode', async () => {
    const dir = makeTempFixtureDir('vue-client-ssr');
    const sfcPath = join(dir, 'MiniPlayer.vue');
    const outDir = join(dir, 'dist');

    writeFileSync(
      sfcPath,
      `<script setup lang="ts">
const label = 'Playing';
</script>
<template>
  <View><Label>{{ label }}</Label></View>
</template>
<style scoped>
.bar { padding: 8; }
</style>
`,
      'utf8',
    );

    await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        nsVueStylePlugin(),
        nsVueClientPlugin(
          vue({
            template: {
              compilerOptions: {
                isCustomElement: isNativeScriptVueCustomElement,
              },
            },
          }),
        ),
      ],
      build: {
        outDir,
        minify: false,
        ssr: sfcPath,
        rollupOptions: {
          external: ['vue', '@ns-experiment/vue'],
          output: {
            entryFileNames: 'mini-player.mjs',
          },
        },
      },
    });

    const code = readFileSync(join(outDir, 'mini-player.mjs'), 'utf8');
    expect(code).not.toContain('useSSRContext');
    expect(code).not.toContain('ssrRender');
    expect(code).toContain('createElementBlock');
    expect(code).toContain('registerVueStyles');
  }, 30_000);

  it('compiles Solid TSX via vite-plugin-solid with generate: "universal" targeting @ns-experiment/solid', async () => {
    const dir = makeTempFixtureDir('solid-universal');
    const tsxPath = join(dir, 'TickerRow.tsx');
    const outDir = join(dir, 'dist');

    writeFileSync(
      tsxPath,
      `import { createSignal } from 'solid-js';

export function TickerRow() {
  const [price, setPrice] = createSignal(64200);
  return (
    <view onTap={() => setPrice((p) => p + 10)}>
      <text text={String(price())} />
    </view>
  );
}
`,
      'utf8',
    );

    await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        solid({
          ssr: false,
          solid: {
            generate: 'universal',
            moduleName: '@ns-experiment/solid',
          },
        }),
      ],
      build: {
        outDir,
        minify: false,
        lib: {
          entry: tsxPath,
          formats: ['es'],
          fileName: () => 'ticker-row.bundle.mjs',
        },
        rollupOptions: {
          external: ['solid-js', '@ns-experiment/solid'],
        },
      },
    });

    const bundleCode = readFileSync(
      join(outDir, 'ticker-row.bundle.mjs'),
      'utf8',
    );
    expect(bundleCode).toMatch(/from\s+['"]@ns-experiment\/solid['"]/);
    expect(bundleCode).toContain('createElement');
    expect(bundleCode).toContain('setProp');
    expect(bundleCode).toContain('insertNode');
    expect(bundleCode).not.toContain('solid-js/web');
  }, 30_000);

  it('links partial-compiled @angular/forms fesm2022/forms.mjs removing all ɵɵngDeclare* calls', async () => {
    const formsPath = resolve(
      repoRoot,
      'node_modules',
      '@angular',
      'forms',
      'fesm2022',
      'forms.mjs',
    );
    const rawForms = readFileSync(formsPath, 'utf8');
    expect(rawForms).toContain('ɵɵngDeclareDirective');

    const plugin = nsAngularPlugin();
    const transform =
      typeof plugin.transform === 'function'
        ? plugin.transform
        : plugin.transform?.handler;
    expect(transform).toBeDefined();

    const result = await transform!.call(
      { addWatchFile: () => {} } as never,
      rawForms,
      formsPath,
    );

    expect(result).toBeTruthy();
    const linkedCode =
      typeof result === 'string' ? result : (result as { code: string }).code;
    expect(linkedCode).not.toContain('ɵɵngDeclare');
    expect(linkedCode).toContain('ɵɵdefineDirective');
  }, 20_000);

  it('rejects arbitrary file reads, external paths, and non-exact ns-vue-style query values in nsVueStylePlugin', () => {
    const projectDir = makeTempFixtureDir('vue-style-sec-root');
    const outsideDir = makeTempFixtureDir('vue-style-sec-outside');

    const pkgJsonPath = join(projectDir, 'package.json');
    const internalCssPath = join(projectDir, 'theme.css');
    const outsideCssPath = join(outsideDir, 'secret.css');
    const importerPath = join(projectDir, 'App.vue');

    writeFileSync(pkgJsonPath, '{"name":"secret-pkg"}', 'utf8');
    writeFileSync(internalCssPath, '.btn { color: red; }', 'utf8');
    writeFileSync(outsideCssPath, '.secret { color: black; }', 'utf8');
    writeFileSync(importerPath, '<template><View /></template>', 'utf8');

    const plugin = nsVueStylePlugin();
    const configResolved =
      typeof plugin.configResolved === 'function'
        ? plugin.configResolved
        : plugin.configResolved?.handler;
    const resolveId =
      typeof plugin.resolveId === 'function'
        ? plugin.resolveId
        : plugin.resolveId?.handler;
    const load =
      typeof plugin.load === 'function' ? plugin.load : plugin.load?.handler;

    expect(configResolved).toBeDefined();
    expect(resolveId).toBeDefined();
    expect(load).toBeDefined();

    configResolved!.call(
      {} as never,
      { root: projectDir, server: { fs: { allow: [projectDir] } } } as never,
    );

    const watched: string[] = [];
    const ctx = {
      addWatchFile: (file: string) => watched.push(file),
    } as never;

    const toPosix = (p: string) => p.replace(/\\/g, '/');

    // Direct load of package.json via /@id/ must return null
    expect(
      load!.call(ctx, `/@id/${toPosix(pkgJsonPath)}?ns-vue-style=1`),
    ).toBeNull();
    expect(
      load!.call(ctx, `${toPosix(pkgJsonPath)}?ns-vue-style=1`),
    ).toBeNull();

    // Direct load of external path outside projectRoot / server.fs.allow must return null
    expect(
      load!.call(ctx, `${toPosix(outsideCssPath)}?ns-vue-style=1`),
    ).toBeNull();
    expect(
      load!.call(
        ctx,
        `${toPosix(projectDir)}/../${outsideDir.split(/[\\/]/).pop()}/secret.css?ns-vue-style=1`,
      ),
    ).toBeNull();

    // Direct load of an un-resolved internal .css file (not in allowlist) must return null
    expect(
      load!.call(ctx, `${toPosix(internalCssPath)}?ns-vue-style=1&raw`),
    ).toBeNull();

    // resolveId must also reject external CSS imports and forged /@id/ requests
    expect(
      resolveId!.call(ctx, outsideCssPath, importerPath, {} as never),
    ).toBeNull();
    expect(
      resolveId!.call(
        ctx,
        `/@id/${toPosix(pkgJsonPath)}?ns-vue-style=1`,
        undefined,
        {} as never,
      ),
    ).toBeNull();

    // ns-vue-style=10 must NOT be intercepted by resolveId or load
    expect(
      resolveId!.call(
        ctx,
        `${toPosix(internalCssPath)}?ns-vue-style=10`,
        importerPath,
        {} as never,
      ),
    ).toBeNull();
    expect(
      load!.call(ctx, `${toPosix(internalCssPath)}?ns-vue-style=10`),
    ).toBeNull();

    // Legitimate standalone CSS import with a value containing 'raw' (not key 'raw') IS allowed
    const allowedId = resolveId!.call(
      ctx,
      './theme.css?variant=raw',
      importerPath,
      {} as never,
    );
    expect(typeof allowedId).toBe('string');
    const loadedCss = load!.call(ctx, allowedId as string);
    expect(typeof loadedCss).toBe('string');
    expect(loadedCss).toContain('registerVueStyles');
    expect(loadedCss).toContain('.btn { color: red; }');

    // Explicit ?raw query key on standalone CSS must NOT be intercepted
    expect(
      resolveId!.call(ctx, './theme.css?raw', importerPath, {} as never),
    ).toBeNull();
  });

  it('emits no @ns-experiment/vue import for empty <style> blocks', async () => {
    const dir = makeTempFixtureDir('vue-empty-style');
    const sfcPath = join(dir, 'EmptyStyle.vue');
    const outDir = join(dir, 'dist');

    writeFileSync(
      sfcPath,
      `<template>
  <View><Label>Empty Style</Label></View>
</template>

<style scoped>
   
</style>
`,
      'utf8',
    );

    await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        nsVueStylePlugin(),
        vue({
          template: {
            compilerOptions: {
              isCustomElement: isNativeScriptVueCustomElement,
            },
          },
        }),
      ],
      build: {
        outDir,
        minify: false,
        lib: {
          entry: sfcPath,
          formats: ['es'],
          fileName: () => 'empty-style.bundle.mjs',
        },
        rollupOptions: {
          external: ['vue', '@ns-experiment/vue'],
        },
      },
    });

    const bundleCode = readFileSync(
      join(outDir, 'empty-style.bundle.mjs'),
      'utf8',
    );
    expect(bundleCode).not.toContain('registerVueStyles');
    expect(bundleCode).not.toContain('@ns-experiment/vue');

    // Also verify missing style block index directly emits export default "";
    const plugin = nsVueStylePlugin();
    const configResolved =
      typeof plugin.configResolved === 'function'
        ? plugin.configResolved
        : plugin.configResolved?.handler;
    const resolveId =
      typeof plugin.resolveId === 'function'
        ? plugin.resolveId
        : plugin.resolveId?.handler;
    const load =
      typeof plugin.load === 'function' ? plugin.load : plugin.load?.handler;

    configResolved!.call(
      {} as never,
      { root: dir, server: { fs: { allow: [dir] } } } as never,
    );
    const ctx = { addWatchFile: () => {} } as never;
    const resolvedMissing = resolveId!.call(
      ctx,
      `${sfcPath}?vue&type=style&index=5&lang.css`,
      sfcPath,
      {} as never,
    );
    expect(typeof resolvedMissing).toBe('string');
    const missingCode = load!.call(ctx, resolvedMissing as string);
    expect(missingCode).toBe('export default "";\n');
  }, 30_000);

  it('does not hijack <style module> or non-CSS <style lang="scss"> blocks', async () => {
    const dir = makeTempFixtureDir('vue-style-module');
    const sfcPath = join(dir, 'ModuleCard.vue');
    const outDir = join(dir, 'dist');

    writeFileSync(
      sfcPath,
      `<template>
  <View :class="$style.card"><Label>CSS Module</Label></View>
</template>

<style module>
.card { padding: 12; }
</style>
`,
      'utf8',
    );

    // Direct resolveId checks for module and non-CSS preprocessors
    const plugin = nsVueStylePlugin();
    const configResolved =
      typeof plugin.configResolved === 'function'
        ? plugin.configResolved
        : plugin.configResolved?.handler;
    const resolveId =
      typeof plugin.resolveId === 'function'
        ? plugin.resolveId
        : plugin.resolveId?.handler;
    configResolved!.call(
      {} as never,
      { root: dir, server: { fs: { allow: [dir] } } } as never,
    );
    const ctx = { addWatchFile: () => {} } as never;

    expect(
      resolveId!.call(
        ctx,
        `${sfcPath}?vue&type=style&index=0&lang.module.css`,
        sfcPath,
        {} as never,
      ),
    ).toBeNull();
    expect(
      resolveId!.call(
        ctx,
        `${sfcPath}?vue&type=style&index=0&module=true&lang.css`,
        sfcPath,
        {} as never,
      ),
    ).toBeNull();
    expect(
      resolveId!.call(
        ctx,
        `${sfcPath}?vue&type=style&index=0&lang.scss`,
        sfcPath,
        {} as never,
      ),
    ).toBeNull();

    // End-to-end Vite build confirms <style module> exports a class map (not registerVueStyles string)
    await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        nsVueStylePlugin(),
        vue({
          template: {
            compilerOptions: {
              isCustomElement: isNativeScriptVueCustomElement,
            },
          },
        }),
      ],
      build: {
        outDir,
        minify: false,
        lib: {
          entry: sfcPath,
          formats: ['es'],
          fileName: () => 'module-card.bundle.mjs',
        },
        rollupOptions: {
          external: ['vue', '@ns-experiment/vue'],
        },
      },
    });

    const bundleCode = readFileSync(
      join(outDir, 'module-card.bundle.mjs'),
      'utf8',
    );
    expect(bundleCode).not.toContain('registerVueStyles');
    expect(bundleCode).toContain('__cssModules');
    expect(bundleCode).toMatch(/card\s*:\s*["']_card_/);
  }, 30_000);
});
