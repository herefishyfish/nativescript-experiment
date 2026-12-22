import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/test-harness/tk-unit': resolve(rootDir, '../test-harness/src/tk-unit.ts'),
      '@ns-experiment/kernel': resolve(rootDir, '../kernel/src/index.ts'),
      '@ns-experiment/layout-mason': resolve(rootDir, '../layout-mason/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{test,spec}.ts'],
  },
});
