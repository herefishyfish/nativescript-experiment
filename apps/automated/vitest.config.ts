import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { createNsVitestConfig } from '@ns-experiment/test-harness/vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const base = createNsVitestConfig();

export default defineConfig({
  ...base,
  resolve: {
    alias: {
      '@nativescript/core/file-system': path.resolve(__dirname, '../../packages/runtime/core/core/src/file-system/index.ts'),
      '@nativescript/core/connectivity': path.resolve(__dirname, '../../packages/runtime/core/core/src/connectivity/index.ts'),
      '@nativescript/core/application': path.resolve(__dirname, '../../packages/runtime/core/core/src/application/index.ts'),
      '@nativescript/core/utils/types': path.resolve(__dirname, '../../packages/runtime/core/core/src/utils/index.ts'),
      '@nativescript/core/utils': path.resolve(__dirname, '../../packages/runtime/core/core/src/utils/index.ts'),
      '@nativescript/core/timer': path.resolve(__dirname, '../../packages/runtime/core/core/src/utils/index.ts'),
      '@nativescript/core/platform': path.resolve(__dirname, '../../packages/runtime/core/core/src/platform/index.ts'),
      '@nativescript/core/trace': path.resolve(__dirname, '../../packages/runtime/core/core/src/trace/index.ts'),
      '@nativescript/core/color': path.resolve(__dirname, '../../packages/runtime/core/core/src/color/index.ts'),
      '@nativescript/core/ui/dialogs': path.resolve(__dirname, '../../packages/runtime/core/core/src/dialogs.ts'),
      '@nativescript/core/data/observable': path.resolve(__dirname, '../../packages/runtime/compat/core/src/observable.ts'),
      '@nativescript/core/data/observable-array': path.resolve(__dirname, '../../packages/runtime/compat/core/src/observable.ts'),
      '@nativescript/core/ui/core/view': path.resolve(__dirname, '../../packages/runtime/compat/core/src/view.ts'),
      '@nativescript/core/ui/core/properties': path.resolve(__dirname, '../../packages/runtime/compat/core/src/properties.ts'),
      '@nativescript/core': path.resolve(__dirname, './nativescript-core-compat.ts'),
      '@ns-experiment/core/file-system': path.resolve(__dirname, '../../packages/runtime/core/core/src/file-system/index.ts'),
      '@ns-experiment/core/connectivity': path.resolve(__dirname, '../../packages/runtime/core/core/src/connectivity/index.ts'),
      '@ns-experiment/core/application': path.resolve(__dirname, '../../packages/runtime/core/core/src/application/index.ts'),
      '@ns-experiment/core/utils': path.resolve(__dirname, '../../packages/runtime/core/core/src/utils/index.ts'),
      '@ns-experiment/core/platform': path.resolve(__dirname, '../../packages/runtime/core/core/src/platform/index.ts'),
      '@ns-experiment/core/trace': path.resolve(__dirname, '../../packages/runtime/core/core/src/trace/index.ts'),
      '@ns-experiment/core/color': path.resolve(__dirname, '../../packages/runtime/core/core/src/color/index.ts'),
      '@ns-experiment/core': path.resolve(__dirname, '../../packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/compat': path.resolve(__dirname, '../../packages/runtime/compat/core/src/index.ts'),
      '@ns-experiment/kernel': path.resolve(__dirname, '../../packages/runtime/kernel/src/index.ts'),
      '@ns-experiment/layout-mason/batch-protocol': path.resolve(__dirname, '../../packages/layout/mason/core/src/batch-protocol.ts'),
      '@ns-experiment/layout-mason': path.resolve(__dirname, '../../packages/layout/mason/core/src/index.ts'),
      '@ns-experiment/widget-view': path.resolve(__dirname, '../../packages/widgets/view/src/index.ts'),
      '@ns-experiment/widget-text': path.resolve(__dirname, '../../packages/widgets/text/src/index.ts'),
      '@ns-experiment/widget-image': path.resolve(__dirname, '../../packages/widgets/image/src/index.ts'),
      '@ns-experiment/test-harness/tk-unit': path.resolve(__dirname, '../../packages/tooling/test-harness/src/tk-unit.ts'),
      '@ns-experiment/test-harness': path.resolve(__dirname, '../../packages/tooling/test-harness/src/index.ts'),
    },
  },
});
