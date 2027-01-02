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
      '@ns-experiment/core': path.resolve(repoRoot, 'packages/runtime/core/src/index.ts'),
      '@ns-experiment/compat/mason-v2-web': path.resolve(repoRoot, 'packages/runtime/compat/core/src/mason-v2-web.ts'),
      '@ns-experiment/compat': path.resolve(repoRoot, 'packages/runtime/compat/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(repoRoot, 'packages/runtime/kernel/src/index.ts'),
      '@ns-experiment/widget-collection-view': path.resolve(
        repoRoot,
        'packages/widgets/collection-view/core/src/index.ts',
      ),
      '@ns-experiment/image-cache': path.resolve(repoRoot, 'packages/runtime/image-cache/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: process.env.NS_CORE_DROPIN_PKG_DIR
      ? path.resolve(process.env.NS_CORE_DROPIN_PKG_DIR)
      : path.resolve(repoRoot, 'dist/core-dropin/pkg'),
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    lib: {
      entry: {
        index: path.resolve(__dirname, 'src/index.ts'),
        'ns-kernel': path.resolve(__dirname, 'src/ns-kernel.ts'),
        'mason-v2/web': path.resolve(__dirname, 'src/mason-v2-web.ts'),
      },
      formats: ['es'],
    },
    rollupOptions: {
      external: [],
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
});
