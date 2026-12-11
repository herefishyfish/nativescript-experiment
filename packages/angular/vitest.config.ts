import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { nsAngularPlugin } from '../vite-plugin/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  plugins: [nsAngularPlugin()],
  resolve: {
    alias: {
      '@ns-experiment/core': path.resolve(__dirname, '../core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../kernel/src/index.ts'),
      '@ns-experiment/layout-mason/angular': path.resolve(__dirname, '../layout-mason/src/angular.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../layout-mason/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
    server: {
      deps: {
        inline: [/@angular\//],
      },
    },
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
