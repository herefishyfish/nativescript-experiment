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

export default defineConfig({
  plugins: [androidNodeBuiltinShim()],
  resolve: {
    alias: {
      '@ns-experiment/kernel': path.resolve(repoRoot, 'packages/runtime/kernel/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(repoRoot, 'packages/layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(repoRoot, 'packages/layout/mason/core/src/index.ts'),
      '@ns-experiment/layout-mason-android': path.resolve(
        repoRoot,
        'packages/layout/mason/android/src/index.ts',
      ),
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
      external: [/^@nativescript\//],
    },
  },
});
