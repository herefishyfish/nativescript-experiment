import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  resolve: {
    alias: {
      '@ns-experiment/host-ios': path.resolve(__dirname, '../../../hosts/ios/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
