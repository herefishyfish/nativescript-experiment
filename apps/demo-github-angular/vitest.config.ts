import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { nsAngularPlugin } from '../../packages/tooling/vite-plugin/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  plugins: [nsAngularPlugin()],
  resolve: {
    dedupe: ['@angular/core', '@angular/common', '@angular/forms', '@angular/router', 'rxjs'],
    alias: {
      '@nativescript/angular/forms': path.resolve(__dirname, '../../packages/frameworks/angular/src/forms.ts'),
      '@nativescript/angular': path.resolve(__dirname, '../../packages/frameworks/angular/src/index.ts'),
      '@ns-experiment/angular/forms': path.resolve(__dirname, '../../packages/frameworks/angular/src/forms.ts'),
      '@ns-experiment/angular': path.resolve(__dirname, '../../packages/frameworks/angular/src/index.ts'),
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/hosts/core/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(__dirname, '../../packages/runtime/image-cache/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@triniwiz/nativescript-masonkit/angular': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/angular': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../packages/layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout/mason/core/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(
        __dirname,
        '../../packages/widgets/animations/src/index.ts',
      ),
      '@ns-experiment/widget-collection-view': path.resolve(
        __dirname,
        '../../packages/widgets/collection-view/core/src/index.ts',
      ),
      '@ns-experiment/widget-gestures': path.resolve(
        __dirname,
        '../../packages/widgets/gestures/src/index.ts',
      ),
      '@ns-experiment/widget-navigation': path.resolve(
        __dirname,
        '../../packages/widgets/navigation/core/src/index.ts',
      ),
      '@ns-experiment/vite-plugin': path.resolve(__dirname, '../../packages/tooling/vite-plugin/src/index.ts'),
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
