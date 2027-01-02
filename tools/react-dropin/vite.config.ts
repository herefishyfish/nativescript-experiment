import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  resolve: {
    alias: {
      '@ns-experiment/kernel': '@nativescript/core/ns-kernel',
      '@ns-experiment/core': '@nativescript/core',
      '@ns-experiment/widget-collection-view': '@nativescript/core',
      '@ns-experiment/image-cache': '@nativescript/core',
      '@ns-experiment/host': path.resolve(repoRoot, 'packages/hosts/core/src/index.ts'),
      '@ns-experiment/widget-navigation': path.resolve(repoRoot, 'packages/widgets/navigation/core/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(repoRoot, 'packages/widgets/animations/src/index.ts'),
      '@ns-experiment/react': path.resolve(repoRoot, 'packages/frameworks/react/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: process.env.NS_REACT_DROPIN_PKG_DIR
      ? path.resolve(process.env.NS_REACT_DROPIN_PKG_DIR)
      : path.resolve(repoRoot, 'dist/react-dropin/pkg'),
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    lib: {
      entry: path.resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
    },
    rollupOptions: {
      external: [
        'react',
        'react/jsx-runtime',
        'react-reconciler',
        'react-reconciler/constants',
        '@nativescript/core',
        /^@nativescript\/core\//,
      ],
    },
  },
});
