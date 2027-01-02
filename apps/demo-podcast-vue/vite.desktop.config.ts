import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import {
  isNativeScriptVueCustomElement,
  nsVueStylePlugin,
} from '@ns-experiment/vite-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vite desktop bundle config for `@ns-experiment/demo-podcast-vue` (PulseCast).
 *
 * Compiles the shared Vue 3 SFC app (`App.vue`, screens, router, store) into a
 * Node.js ESM bundle (`dist/desktop/main.desktop.mjs`) targeting
 * `@ns-experiment/host-windows` on `win32` and `@ns-experiment/host-linux` on `linux`.
 */
export default defineConfig({
  define: {
    __VUE_OPTIONS_API__: 'false',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    'process.env.NODE_ENV': '"production"',
  },
  resolve: {
    dedupe: ['vue', '@vue/runtime-core', '@vue/reactivity', '@vue/shared', 'vue-router'],
    alias: {
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/hosts/core/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(
        __dirname,
        '../../packages/runtime/image-cache/core/src/index.ts',
      ),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/batch-protocol.ts',
      ),
      '@ns-experiment/layout-mason': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/index.ts',
      ),
      '@ns-experiment/vue/router': path.resolve(
        __dirname,
        '../../packages/frameworks/vue/src/router.ts',
      ),
      '@ns-experiment/vue': path.resolve(__dirname, '../../packages/frameworks/vue/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(
        __dirname,
        '../../packages/widgets/animations/src/index.ts',
      ),
      '@ns-experiment/widget-collection-view': path.resolve(
        __dirname,
        '../../packages/widgets/collection-view/core/src/index.ts',
      ),
      '@ns-experiment/widget-gestures': path.resolve(
        __dirname,
        '../../packages/widgets/gestures/src/index.ts',
      ),
      '@ns-experiment/widget-navigation': path.resolve(
        __dirname,
        '../../packages/widgets/navigation/core/src/index.ts',
      ),
    },
  },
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
    target: 'node20',
    outDir: 'dist/desktop',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: path.resolve(__dirname, 'src/main.desktop.ts'),
      formats: ['es'],
      fileName: () => 'main.desktop.mjs',
    },
    rollupOptions: {
      external: [/^node:/, '@ns-experiment/host-windows', '@ns-experiment/host-linux'],
    },
  },
});
