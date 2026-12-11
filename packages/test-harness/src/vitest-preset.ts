import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ViteUserConfig } from 'vitest/config';

export interface NsVitestConfigOptions {
  readonly include?: readonly string[];
  readonly testTimeoutMs?: number;
}

const currentDir = dirname(fileURLToPath(import.meta.url));
const tkUnitEntry = resolve(currentDir, 'tk-unit.js');

export function createNsVitestConfig(
  options: NsVitestConfigOptions = {},
): ViteUserConfig {
  const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

  return {
    resolve: {
      alias: [
        { find: /^(\.\.\/)+tk-unit(\.ts|\.js)?$/, replacement: tkUnitEntry },
        { find: /^\.\/tk-unit(\.ts|\.js)?$/, replacement: tkUnitEntry },
        { find: 'tk-unit', replacement: tkUnitEntry },
      ],
    },
    test: {
      environment: 'node',
      include: [...(options.include ?? ['tests/**/*.{spec,test}.ts'])],
      testTimeout: options.testTimeoutMs ?? 15_000,
      reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
      ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
    },
  };
}
