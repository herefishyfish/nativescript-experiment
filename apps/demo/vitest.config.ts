import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/kernel/src/index.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout-mason/src/index.ts'),
      '@ns-experiment/widget-view': path.resolve(__dirname, '../../packages/widget-view/src/index.ts'),
      '@ns-experiment/widget-text': path.resolve(__dirname, '../../packages/widget-text/src/index.ts'),
      '@ns-experiment/widget-image': path.resolve(__dirname, '../../packages/widget-image/src/index.ts'),
      '@ns-experiment/vite-plugin': path.resolve(__dirname, '../../packages/vite-plugin/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
  },
});
