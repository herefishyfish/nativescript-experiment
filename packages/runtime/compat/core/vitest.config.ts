import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/test-harness/tk-unit': resolve(rootDir, '../../../tooling/test-harness/src/tk-unit.ts'),
      '@ns-experiment/kernel': resolve(rootDir, '../../kernel/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': resolve(
        rootDir,
        '../../../layout/mason/core/src/batch-protocol.ts',
      ),
      '@ns-experiment/layout-mason': resolve(rootDir, '../../../layout/mason/core/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
  },
});
