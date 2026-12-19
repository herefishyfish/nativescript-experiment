import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

function androidNodeBuiltinShim(): Plugin {
  const virtualId = '\0ns-experiment-dropin:node-module-shim';
  return {
    name: 'ns-experiment-dropin-node-shim',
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
      '@ns-experiment/core': path.resolve(repoRoot, 'packages/core/src/index.ts'),
      '@ns-experiment/compat': path.resolve(repoRoot, 'packages/compat/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(repoRoot, 'packages/kernel/src/index.ts'),
      '@ns-experiment/widget-collection-view': path.resolve(
        repoRoot,
        'packages/widget-collection-view/src/index.ts',
      ),
    },
  },
  build: {
    target: 'es2022',
    outDir: path.resolve(repoRoot, 'dist/core-dropin/pkg'),
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    lib: {
      entry: path.resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
    },
    rollupOptions: {
      external: [],
    },
  },
});
