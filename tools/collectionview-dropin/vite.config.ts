import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  build: {
    target: 'es2022',
    outDir: process.env.NS_COLLECTIONVIEW_DROPIN_PKG_DIR
      ? path.resolve(process.env.NS_COLLECTIONVIEW_DROPIN_PKG_DIR)
      : path.resolve(repoRoot, 'dist/collectionview-dropin/pkg'),
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    lib: {
      entry: path.resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
    },
    rollupOptions: {
      external: ['@nativescript/core', /^@nativescript\/core\//],
    },
  },
});
