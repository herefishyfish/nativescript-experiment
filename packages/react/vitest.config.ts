import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/core': path.resolve(__dirname, '../core/src/index.ts'),
      '@ns-experiment/compat': path.resolve(__dirname, '../compat/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../host/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../kernel/src/index.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../layout-mason/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(__dirname, '../widget-animations/src/index.ts'),
      '@ns-experiment/widget-collection-view': path.resolve(__dirname, '../widget-collection-view/src/index.ts'),
      '@ns-experiment/widget-navigation': path.resolve(__dirname, '../widget-navigation/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(__dirname, '../image-cache/src/index.ts'),
      '@ns-experiment/react': path.resolve(__dirname, 'src/index.ts'),
      '@nativescript/core/ns-kernel': path.resolve(__dirname, '../kernel/src/index.ts'),
      '@nativescript/core': path.resolve(__dirname, '../../tools/core-dropin/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.{ts,tsx}'],
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
