import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/kernel': path.resolve(__dirname, '../kernel/src/index.ts'),
      '@ns-experiment/aot': path.resolve(__dirname, '../../tooling/aot/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../layout/mason/core/src/index.ts'),
      '@ns-experiment/widget-view': path.resolve(__dirname, '../../widgets/view/src/index.ts'),
      '@ns-experiment/widget-text': path.resolve(__dirname, '../../widgets/text/src/index.ts'),
      '@ns-experiment/widget-image': path.resolve(__dirname, '../../widgets/image/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
