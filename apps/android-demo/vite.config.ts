import { defineConfig, type Plugin } from 'vite';
import { nsExperimentPlugin } from '@ns-experiment/vite-plugin';

/**
 * Shims Node-only `node:module` (`createRequire`) for NativeScript V8 Android bundles,
 * where native N-API bindings are installed directly onto `globalThis.__nsExperimentNativeKernel`
 * via `NativeScriptNapiEnv()` from `<NapiRuntime.h>`.
 */
function androidNodeBuiltinShim(): Plugin {
  const virtualId = '\0ns-experiment-android:node-module-shim';
  return {
    name: 'ns-experiment-android-node-shim',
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
  plugins: [
    androidNodeBuiltinShim(),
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
    },
  },
});
