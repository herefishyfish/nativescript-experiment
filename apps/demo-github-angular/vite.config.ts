import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { nsAngularPlugin, nsExperimentPlugin } from '@ns-experiment/vite-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Shims Node-only `node:module` (`createRequire`) for NativeScript V8 Android bundles,
 * where native N-API bindings are installed directly onto `globalThis.__nsExperimentNativeKernel`
 * via `NativeScriptNapiEnv()` from `<NapiRuntime.h>`.
 */
function androidNodeBuiltinShim(): Plugin {
  const virtualId = '\0ns-experiment-demo-github-angular:node-module-shim';
  return {
    name: 'ns-experiment-demo-github-angular-node-shim',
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
    ngDevMode: 'false',
    ngJitMode: 'false',
  },
  resolve: {
    dedupe: ['@angular/core', '@angular/common', '@angular/forms', '@angular/router', 'rxjs'],
    alias: {
      '@nativescript/angular/forms': path.resolve(__dirname, '../../packages/frameworks/angular/src/forms.ts'),
      '@nativescript/angular': path.resolve(__dirname, '../../packages/frameworks/angular/src/index.ts'),
      '@ns-experiment/angular/forms': path.resolve(__dirname, '../../packages/frameworks/angular/src/forms.ts'),
      '@ns-experiment/angular': path.resolve(__dirname, '../../packages/frameworks/angular/src/index.ts'),
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/hosts/core/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(__dirname, '../../packages/runtime/image-cache/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@triniwiz/nativescript-masonkit/angular': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/angular': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../packages/layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout/mason/core/src/index.ts'),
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
    nsAngularPlugin(),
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
      external: [/^@nativescript\/(?!angular(?:\/forms)?$)/],
      output: {
        banner:
          'if (typeof globalThis.performance === "undefined") { globalThis.performance = { now: () => Date.now() }; }',
      },
    },
  },
});
