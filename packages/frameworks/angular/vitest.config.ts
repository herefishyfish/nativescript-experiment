import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { nsAngularPlugin } from '../../tooling/vite-plugin/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  plugins: [
    nsAngularPlugin({
      compilerOptions: {
        lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@ns-experiment/angular/forms': path.resolve(__dirname, './src/forms.ts'),
      '@ns-experiment/core': path.resolve(__dirname, '../../runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../hosts/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../runtime/kernel/src/index.ts'),
      '@ns-experiment/layout-mason/angular': path.resolve(__dirname, '../../layout/mason/core/src/angular.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../layout/mason/core/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(
        __dirname,
        '../../widgets/animations/src/index.ts',
      ),
      '@ns-experiment/widget-navigation': path.resolve(
        __dirname,
        '../../widgets/navigation/core/src/index.ts',
      ),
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
