import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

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

function compatCoreShim(): Plugin {
  const virtualId = '\0ns-experiment-demo-aot:core-compat';
  const compatEntry = path.resolve(repoRoot, 'packages/runtime/compat/core/src/index.ts').replace(/\\/g, '/');
  const coreEntry = path.resolve(repoRoot, 'packages/runtime/core/core/src/index.ts').replace(/\\/g, '/');
  return {
    name: 'ns-experiment-demo-aot-core-compat',
    enforce: 'pre',
    resolveId(id) {
      if (id === '@nativescript/core') {
        return virtualId;
      }
      return null;
    },
    load(id) {
      if (id === virtualId) {
        return `export * from '${compatEntry}';\nexport { Application } from '${coreEntry}';\n`;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [androidNodeBuiltinShim(), compatCoreShim()],
  resolve: {
    alias: {
      '@ns-experiment/compat': path.resolve(repoRoot, 'packages/runtime/compat/core/src/index.ts'),
      '@ns-experiment/core': path.resolve(repoRoot, 'packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(repoRoot, 'packages/runtime/kernel/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    minify: true,
    lib: {
      entry: 'src/app.ts',
      formats: ['cjs'],
      fileName: () => 'bundle.js',
    },
    rollupOptions: {
      external: [/^@nativescript\/android/],
    },
  },
});
