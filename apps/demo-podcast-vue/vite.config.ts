import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import {
  isNativeScriptVueCustomElement,
  nsExperimentPlugin,
  nsVueStylePlugin,
} from '@ns-experiment/vite-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Shims Node-only `node:module` (`createRequire`) for NativeScript V8 Android bundles,
 * where native N-API bindings are installed directly onto `globalThis.__nsExperimentNativeKernel`
 * via `NativeScriptNapiEnv()` from `<NapiRuntime.h>`.
 */
function androidNodeBuiltinShim(): Plugin {
  const virtualId = '\0ns-experiment-demo-podcast-vue:node-module-shim';
  return {
    name: 'ns-experiment-demo-podcast-vue-node-shim',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'node:module' || id === 'module') {
        return virtualId;
      }
      return null;
    },
    load(id) {
      if (id === virtualId) {
        return 'export function createRequire() { return () => { throw new Error("node:module createRequire is unavailable on Android V8"); }; }\n';
      }
      return null;
    },
  };
}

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
    },
  },
  plugins: [
    androidNodeBuiltinShim(),
    nsVueStylePlugin(),
    vue({
      template: {
        compilerOptions: {
          isCustomElement: isNativeScriptVueCustomElement,
        },
      },
    }),
    nsExperimentPlugin({
      platform: 'android',
      entries: ['src/app.ts'],
    }),
  ],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    lib: {
      entry: 'src/app.ts',
      formats: ['cjs'],
      fileName: () => 'bundle.js',
    },
    rollupOptions: {
      external: [/^@nativescript\//],
      output: {
        banner:
          'if (typeof globalThis.performance === "undefined") { globalThis.performance = { now: () => Date.now() }; }',
      },
    },
  },
});
