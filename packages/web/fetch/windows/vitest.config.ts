import { defineConfig } from 'vitest/config';

const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.ts'],
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
