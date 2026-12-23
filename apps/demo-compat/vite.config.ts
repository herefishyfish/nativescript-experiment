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
      '@ns-experiment/kernel': path.resolve(repoRoot, 'packages/kernel/src/index.ts'),
      '@ns-experiment/compat': path.resolve(repoRoot, 'packages/compat/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(
        repoRoot,
        'packages/widget-animations/src/index.ts',
      ),
      '@ns-experiment/widget-collection-view': path.resolve(
        repoRoot,
        'packages/widget-collection-view/src/index.ts',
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
