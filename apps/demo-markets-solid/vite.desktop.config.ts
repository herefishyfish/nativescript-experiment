import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vite desktop bundle config for `@ns-experiment/demo-markets-solid`.
 *
 * Compiles the exact same SolidJS JSX tree (`MarketsApp.tsx`, screens, components,
 * services) using `vite-plugin-solid` (`generate: 'universal'`, `moduleName: '@ns-experiment/solid'`)
 * into a Node.js ESM bundle (`dist-desktop/main.desktop.mjs`) that dynamically loads
 * `@ns-experiment/host-windows` on `win32` or `@ns-experiment/host-linux` on `linux`.
 */
export default defineConfig({
  resolve: {
    dedupe: ['solid-js'],
    alias: {
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/hosts/core/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(__dirname, '../../packages/runtime/image-cache/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../packages/layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout/mason/core/src/index.ts'),
      '@ns-experiment/solid': path.resolve(__dirname, '../../packages/frameworks/solid/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(
        __dirname,
        '../../packages/widgets/animations/src/index.ts',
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
    solid({
      ssr: false,
      solid: {
        generate: 'universal',
        moduleName: '@ns-experiment/solid',
      },
    }),
  ],
  build: {
    target: 'node20',
    outDir: 'dist/desktop',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: path.resolve(__dirname, 'src/main.desktop.ts'),
      formats: ['es'],
      fileName: () => 'main.desktop.mjs',
    },
    rollupOptions: {
      external: [
        /^node:/,
        '@ns-experiment/host-windows',
        '@ns-experiment/host-linux',
      ],
    },
  },
});
