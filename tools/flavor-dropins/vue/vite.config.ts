import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/kernel': '@nativescript/core/ns-kernel',
      '@ns-experiment/core': '@nativescript/core',
      '@ns-experiment/host': path.resolve(repoRoot, 'packages/hosts/core/src/index.ts'),
      '@ns-experiment/widget-navigation': path.resolve(repoRoot, 'packages/widgets/navigation/core/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(repoRoot, 'packages/widgets/animations/src/index.ts'),
      '@ns-experiment/vue': path.resolve(repoRoot, 'packages/frameworks/vue/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: process.env.NS_VUE_DROPIN_PKG_DIR
      ? path.resolve(process.env.NS_VUE_DROPIN_PKG_DIR)
      : path.resolve(repoRoot, 'dist/flavor-dropins/vue/pkg'),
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
        'vue',
        '@vue/runtime-core',
        '@vue/reactivity',
        '@vue/shared',
        'vue-router',
        '@nativescript/core',
        /^@nativescript\/core\//,
      ],
    },
  },
});
