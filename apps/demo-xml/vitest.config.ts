import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { nsXmlPlugin } from '../../packages/vite-plugin/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  plugins: [nsXmlPlugin({ platform: 'android' })],
  resolve: {
    alias: {
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/host/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/kernel/src/index.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout-mason/src/index.ts'),
      '@ns-experiment/xml': path.resolve(__dirname, '../../packages/xml/src/index.ts'),
      '@ns-experiment/widget-collection-view': path.resolve(
        __dirname,
        '../../packages/widget-collection-view/src/index.ts',
      ),
      '@ns-experiment/widget-animations': path.resolve(
        __dirname,
        '../../packages/widget-animations/src/index.ts',
      ),
      '@ns-experiment/widget-gestures': path.resolve(
        __dirname,
        '../../packages/widget-gestures/src/index.ts',
      ),
      '@ns-experiment/widget-navigation': path.resolve(
        __dirname,
        '../../packages/widget-navigation/src/index.ts',
      ),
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
