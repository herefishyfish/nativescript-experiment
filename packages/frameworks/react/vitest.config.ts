import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsonOutputFile = process.env['NS_VITEST_JSON_OUT'];

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@ns-experiment\/core\/(.+)$/, replacement: `${path.resolve(__dirname, '../../runtime/core/core/src')}/$1` },
      { find: /^@ns-experiment\/core$/, replacement: path.resolve(__dirname, '../../runtime/core/core/src/index.ts') },
      { find: /^@ns-experiment\/compat\/(.+)$/, replacement: `${path.resolve(__dirname, '../../runtime/compat/core/src')}/$1` },
      { find: /^@ns-experiment\/compat$/, replacement: path.resolve(__dirname, '../../runtime/compat/core/src/index.ts') },
      { find: /^@ns-experiment\/host$/, replacement: path.resolve(__dirname, '../../hosts/core/src/index.ts') },
      { find: /^@ns-experiment\/kernel$/, replacement: path.resolve(__dirname, '../../runtime/kernel/src/index.ts') },
      { find: /^@ns-experiment\/layout-mason\/batch-protocol$/, replacement: path.resolve(__dirname, '../../layout/mason/core/src/batch-protocol.ts') },
      { find: /^@ns-experiment\/layout-mason$/, replacement: path.resolve(__dirname, '../../layout/mason/core/src/index.ts') },
      { find: /^@ns-experiment\/widget-animations$/, replacement: path.resolve(__dirname, '../../widgets/animations/src/index.ts') },
      { find: /^@ns-experiment\/widget-collection-view$/, replacement: path.resolve(__dirname, '../../widgets/collection-view/core/src/index.ts') },
      { find: /^@ns-experiment\/widget-navigation$/, replacement: path.resolve(__dirname, '../../widgets/navigation/core/src/index.ts') },
      { find: /^@ns-experiment\/image-cache$/, replacement: path.resolve(__dirname, '../../runtime/image-cache/core/src/index.ts') },
      { find: /^@ns-experiment\/react$/, replacement: path.resolve(__dirname, 'src/index.ts') },
      { find: /^@nativescript\/core\/ns-kernel$/, replacement: path.resolve(__dirname, '../../runtime/kernel/src/index.ts') },
      { find: /^@nativescript\/core$/, replacement: path.resolve(__dirname, '../../../tools/core-dropin/src/index.ts') },
    ],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.{spec,test}.{ts,tsx}'],
    reporters: jsonOutputFile ? ['default', 'json'] : ['default'],
    ...(jsonOutputFile ? { outputFile: { json: jsonOutputFile } } : {}),
  },
});
