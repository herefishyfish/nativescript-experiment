import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import {
  isNativeScriptVueCustomElement,
  nsVueClientPlugin,
  nsVueStylePlugin,
} from '../../packages/tooling/vite-plugin/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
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
  resolve: {
    dedupe: ['vue', '@vue/runtime-core', '@vue/reactivity', '@vue/shared', 'vue-router'],
    alias: {
      vue: path.resolve(__dirname, '../../node_modules/vue/dist/vue.runtime.esm-bundler.js'),
      'vue-router': path.resolve(__dirname, '../../node_modules/vue-router/dist/vue-router.mjs'),
      '@vue/runtime-core': path.resolve(
        __dirname,
        '../../node_modules/@vue/runtime-core/dist/runtime-core.esm-bundler.js',
      ),
      '@vue/runtime-dom': path.resolve(
        __dirname,
        '../../node_modules/@vue/runtime-dom/dist/runtime-dom.esm-bundler.js',
      ),
      '@vue/reactivity': path.resolve(
        __dirname,
        '../../node_modules/@vue/reactivity/dist/reactivity.esm-bundler.js',
      ),
      '@vue/shared': path.resolve(
        __dirname,
        '../../node_modules/@vue/shared/dist/shared.esm-bundler.js',
      ),
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/hosts/core/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(__dirname, '../../packages/runtime/image-cache/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../packages/layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout/mason/core/src/index.ts'),
      '@ns-experiment/vue/router': path.resolve(__dirname, '../../packages/frameworks/vue/src/router.ts'),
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
      '@ns-experiment/vite-plugin': path.resolve(__dirname, '../../packages/tooling/vite-plugin/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
    server: {
      deps: {
        inline: [
          /^vue($|\/)/,
          /^@vue\//,
          /^vue-router($|\/)/,
          /node_modules[\\/]vue($|[\\/])/,
          /node_modules[\\/]@vue[\\/]/,
          /node_modules[\\/]vue-router[\\/]/,
        ],
      },
    },
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
