import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/host/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/kernel/src/index.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout-mason/src/index.ts'),
      '@ns-experiment/vue/router': path.resolve(__dirname, '../../packages/vue/src/router.ts'),
      '@ns-experiment/vue': path.resolve(__dirname, '../../packages/vue/src/index.ts'),
      '@ns-experiment/vite-plugin': path.resolve(__dirname, '../../packages/vite-plugin/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
