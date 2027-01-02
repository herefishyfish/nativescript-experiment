import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { nsAngularPlugin } from '@ns-experiment/vite-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vite desktop bundle config for `@ns-experiment/demo-github-angular`.
 *
 * Compiles the shared standalone Angular 22 GitHub app (`AppComponent`, routes,
 * interceptors, services) via `nsAngularPlugin()` into a Node.js ESM bundle
 * (`dist/desktop/main.desktop.mjs`) targeting `@ns-experiment/host-windows` on
 * `win32` and `@ns-experiment/host-linux` on `linux`.
 */
export default defineConfig({
  define: {
    ngDevMode: 'false',
    ngJitMode: 'false',
  },
  resolve: {
    dedupe: ['@angular/core', '@angular/common', '@angular/forms', '@angular/router', 'rxjs'],
    alias: {
      '@nativescript/angular/forms': path.resolve(
        __dirname,
        '../../packages/frameworks/angular/src/forms.ts',
      ),
      '@nativescript/angular': path.resolve(
        __dirname,
        '../../packages/frameworks/angular/src/index.ts',
      ),
      '@ns-experiment/angular/forms': path.resolve(
        __dirname,
        '../../packages/frameworks/angular/src/forms.ts',
      ),
      '@ns-experiment/angular': path.resolve(
        __dirname,
        '../../packages/frameworks/angular/src/index.ts',
      ),
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/host': path.resolve(__dirname, '../../packages/hosts/core/src/index.ts'),
      '@ns-experiment/image-cache': path.resolve(
        __dirname,
        '../../packages/runtime/image-cache/core/src/index.ts',
      ),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@triniwiz/nativescript-masonkit/angular': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/angular': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/angular.ts',
      ),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/batch-protocol.ts',
      ),
      '@ns-experiment/layout-mason': path.resolve(
        __dirname,
        '../../packages/layout/mason/core/src/index.ts',
      ),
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
    },
  },
  plugins: [nsAngularPlugin()],
  build: {
    target: 'node20',
    outDir: 'dist/desktop',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: path.resolve(__dirname, 'src/main.desktop.ts'),
      formats: ['es'],
      fileName: () => 'main.desktop.mjs',
    },
    rollupOptions: {
      external: [/^node:/, '@ns-experiment/host-windows', '@ns-experiment/host-linux'],
    },
  },
});
