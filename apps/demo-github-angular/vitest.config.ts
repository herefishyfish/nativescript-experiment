import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { nsAngularPlugin } from '../../packages/vite-plugin/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  plugins: [nsAngularPlugin()],
  resolve: {
    dedupe: ['@angular/core', '@angular/common', '@angular/forms', '@angular/router', 'rxjs'],
    alias: {
      '@nativescript/angular/forms': path.resolve(__dirname, '../../packages/angular/src/forms.ts'),
      '@nativescript/angular': path.resolve(__dirname, '../../packages/angular/src/index.ts'),
      '@ns-experiment/angular/forms': path.resolve(__dirname, '../../packages/angular/src/forms.ts'),
      '@ns-experiment/angular': path.resolve(__dirname, '../../packages/angular/src/index.ts'),
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/host/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(__dirname, '../../packages/image-cache/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/kernel/src/index.ts'),
      '@triniwiz/nativescript-masonkit/angular': path.resolve(
        __dirname,
        '../../packages/layout-mason/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/angular': path.resolve(
        __dirname,
        '../../packages/layout-mason/src/angular.ts',
      ),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout-mason/src/index.ts'),
      '@ns-experiment/widget-animations': path.resolve(
        __dirname,
        '../../packages/widget-animations/src/index.ts',
      ),
      '@ns-experiment/widget-collection-view': path.resolve(
        __dirname,
        '../../packages/widget-collection-view/src/index.ts',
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
    server: {
      deps: {
        inline: [/@angular\//],
      },
    },
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
