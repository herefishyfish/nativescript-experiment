import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const coreSrc = path.resolve(repoRoot, 'packages/runtime/core/core/src');
const compatSrc = path.resolve(repoRoot, 'packages/runtime/compat/core/src');

function androidNodeBuiltinShim(): Plugin {
  const virtualId = '\0ns-experiment-dropin:node-module-shim';
  return {
    name: 'ns-experiment-dropin-node-shim',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'node:module' || id === 'module') {
        return virtualId;
      }
      return null;
    },
    load(id) {
      if (id === virtualId) {
        return 'export function createRequire() { return () => { throw new Error("node:module createRequire is unavailable on Android V8"); }; }\n';
      }
      return null;
    },
  };
}

const minifySetting =
  process.env.NS_CORE_DROPIN_MINIFY === 'false' ? false : ('esbuild' as const);

export default defineConfig({
  plugins: [androidNodeBuiltinShim()],
  resolve: {
    alias: [
      // Fine-grained `@ns-experiment/core/*` subpath aliases (matched before root barrel)
      { find: /^@ns-experiment\/core\/application$/, replacement: path.resolve(coreSrc, 'application/index.ts') },
      { find: /^@ns-experiment\/core\/application-settings$/, replacement: path.resolve(coreSrc, 'application-settings.ts') },
      { find: /^@ns-experiment\/core\/color$/, replacement: path.resolve(coreSrc, 'color/index.ts') },
      { find: /^@ns-experiment\/core\/connectivity$/, replacement: path.resolve(coreSrc, 'connectivity/index.ts') },
      { find: /^@ns-experiment\/core\/dev-api$/, replacement: path.resolve(coreSrc, 'dev-api.ts') },
      { find: /^@ns-experiment\/core\/dialogs$/, replacement: path.resolve(coreSrc, 'dialogs.ts') },
      { find: /^@ns-experiment\/core\/file-system$/, replacement: path.resolve(coreSrc, 'file-system/index.ts') },
      { find: /^@ns-experiment\/core\/globals$/, replacement: path.resolve(coreSrc, 'globals.ts') },
      { find: /^@ns-experiment\/core\/http$/, replacement: path.resolve(coreSrc, 'http.ts') },
      { find: /^@ns-experiment\/core\/image-asset$/, replacement: path.resolve(coreSrc, 'image-asset.ts') },
      { find: /^@ns-experiment\/core\/image-source$/, replacement: path.resolve(coreSrc, 'image-source.ts') },
      { find: /^@ns-experiment\/core\/platform$/, replacement: path.resolve(coreSrc, 'platform/index.ts') },
      { find: /^@ns-experiment\/core\/profiling$/, replacement: path.resolve(coreSrc, 'profiling.ts') },
      { find: /^@ns-experiment\/core\/timer$/, replacement: path.resolve(coreSrc, 'timer.ts') },
      { find: /^@ns-experiment\/core\/trace$/, replacement: path.resolve(coreSrc, 'trace/index.ts') },
      { find: /^@ns-experiment\/core\/utils$/, replacement: path.resolve(coreSrc, 'utils/index.ts') },
      { find: /^@ns-experiment\/core$/, replacement: path.resolve(coreSrc, 'index.ts') },

      // Fine-grained `@ns-experiment/compat/*` subpath aliases (matched before root barrel)
      { find: /^@ns-experiment\/compat\/bootstrap$/, replacement: path.resolve(compatSrc, 'bootstrap.ts') },
      { find: /^@ns-experiment\/compat\/exports\/views$/, replacement: path.resolve(compatSrc, 'exports/views.ts') },
      { find: /^@ns-experiment\/compat\/exports\/widgets$/, replacement: path.resolve(compatSrc, 'exports/widgets.ts') },
      { find: /^@ns-experiment\/compat\/exports\/navigation$/, replacement: path.resolve(compatSrc, 'exports/navigation.ts') },
      { find: /^@ns-experiment\/compat\/exports\/css$/, replacement: path.resolve(compatSrc, 'exports/css.ts') },
      { find: /^@ns-experiment\/compat\/exports\/mason$/, replacement: path.resolve(compatSrc, 'exports/mason.ts') },
      { find: /^@ns-experiment\/compat\/android-bridge$/, replacement: path.resolve(compatSrc, 'android-bridge.ts') },
      { find: /^@ns-experiment\/compat\/animation$/, replacement: path.resolve(compatSrc, 'animation.ts') },
      { find: /^@ns-experiment\/compat\/builder$/, replacement: path.resolve(compatSrc, 'builder/index.ts') },
      { find: /^@ns-experiment\/compat\/core-types$/, replacement: path.resolve(compatSrc, 'core-types.ts') },
      { find: /^@ns-experiment\/compat\/css\/css-colors$/, replacement: path.resolve(compatSrc, 'css/css-colors.ts') },
      { find: /^@ns-experiment\/compat\/css\/css-keyframes$/, replacement: path.resolve(compatSrc, 'css/css-keyframes.ts') },
      { find: /^@ns-experiment\/compat\/css\/css-math$/, replacement: path.resolve(compatSrc, 'css/css-math.ts') },
      { find: /^@ns-experiment\/compat\/css\/css-shorthands$/, replacement: path.resolve(compatSrc, 'css/css-shorthands.ts') },
      { find: /^@ns-experiment\/compat\/css\/css-transitions$/, replacement: path.resolve(compatSrc, 'css/css-transitions.ts') },
      { find: /^@ns-experiment\/compat\/css\/css-tree$/, replacement: path.resolve(compatSrc, 'css/css-tree.ts') },
      { find: /^@ns-experiment\/compat\/css\/generated-content$/, replacement: path.resolve(compatSrc, 'css/generated-content.ts') },
      { find: /^@ns-experiment\/compat\/css\/media-container-queries$/, replacement: path.resolve(compatSrc, 'css/media-container-queries.ts') },
      { find: /^@ns-experiment\/compat\/css\/style$/, replacement: path.resolve(compatSrc, 'css/style.ts') },
      { find: /^@ns-experiment\/compat\/css\/ua-styles$/, replacement: path.resolve(compatSrc, 'css/ua-styles.ts') },
      { find: /^@ns-experiment\/compat\/css$/, replacement: path.resolve(compatSrc, 'css/index.ts') },
      { find: /^@ns-experiment\/compat\/gestures$/, replacement: path.resolve(compatSrc, 'gestures.ts') },
      { find: /^@ns-experiment\/compat\/kernel-host$/, replacement: path.resolve(compatSrc, 'kernel-host.ts') },
      { find: /^@ns-experiment\/compat\/layouts$/, replacement: path.resolve(compatSrc, 'layouts/index.ts') },
      { find: /^@ns-experiment\/compat\/mason-angular$/, replacement: path.resolve(compatSrc, 'mason-angular.ts') },
      { find: /^@ns-experiment\/compat\/mason-css$/, replacement: path.resolve(compatSrc, 'mason-css.ts') },
      { find: /^@ns-experiment\/compat\/mason-web$/, replacement: path.resolve(compatSrc, 'mason-web.ts') },
      { find: /^@ns-experiment\/compat\/mason$/, replacement: path.resolve(compatSrc, 'mason.ts') },
      { find: /^@ns-experiment\/compat\/navigation$/, replacement: path.resolve(compatSrc, 'navigation/index.ts') },
      { find: /^@ns-experiment\/compat\/observable$/, replacement: path.resolve(compatSrc, 'observable.ts') },
      { find: /^@ns-experiment\/compat\/pickers$/, replacement: path.resolve(compatSrc, 'pickers.ts') },
      { find: /^@ns-experiment\/compat\/properties$/, replacement: path.resolve(compatSrc, 'properties.ts') },
      { find: /^@ns-experiment\/compat\/repeater$/, replacement: path.resolve(compatSrc, 'repeater.ts') },
      { find: /^@ns-experiment\/compat\/sab-android$/, replacement: path.resolve(compatSrc, 'sab-android.ts') },
      { find: /^@ns-experiment\/compat\/touch-manager$/, replacement: path.resolve(compatSrc, 'touch-manager.ts') },
      { find: /^@ns-experiment\/compat\/view\/view-base$/, replacement: path.resolve(compatSrc, 'view/view-base.ts') },
      { find: /^@ns-experiment\/compat\/view$/, replacement: path.resolve(compatSrc, 'view.ts') },
      { find: /^@ns-experiment\/compat\/virtual-array$/, replacement: path.resolve(compatSrc, 'virtual-array.ts') },
      { find: /^@ns-experiment\/compat\/weak-event-listener$/, replacement: path.resolve(compatSrc, 'weak-event-listener.ts') },
      { find: /^@ns-experiment\/compat\/web\/html-elements$/, replacement: path.resolve(compatSrc, 'web/html-elements.ts') },
      { find: /^@ns-experiment\/compat\/widgets$/, replacement: path.resolve(compatSrc, 'widgets.ts') },
      { find: /^@ns-experiment\/compat\/windows-winui$/, replacement: path.resolve(compatSrc, 'windows-winui.ts') },
      { find: /^@ns-experiment\/compat$/, replacement: path.resolve(compatSrc, 'index.ts') },

      // Sibling runtime & widget packages
      { find: /^@ns-experiment\/kernel$/, replacement: path.resolve(repoRoot, 'packages/runtime/kernel/src/index.ts') },
      {
        find: /^@ns-experiment\/widget-collection-view$/,
        replacement: path.resolve(repoRoot, 'packages/widgets/collection-view/core/src/index.ts'),
      },
      { find: /^@ns-experiment\/image-cache$/, replacement: path.resolve(repoRoot, 'packages/runtime/image-cache/core/src/index.ts') },
    ],
  },
  build: {
    target: 'es2022',
    outDir: process.env.NS_CORE_DROPIN_PKG_DIR
      ? path.resolve(process.env.NS_CORE_DROPIN_PKG_DIR)
      : path.resolve(repoRoot, 'dist/core-dropin/pkg'),
    emptyOutDir: false,
    minify: minifySetting,
    sourcemap: false,
    lib: {
      entry: {
        index: path.resolve(__dirname, 'src/index.ts'),
        'ns-kernel': path.resolve(__dirname, 'src/ns-kernel.ts'),
        'mason/web': path.resolve(__dirname, 'src/mason-web.ts'),
        mason: path.resolve(__dirname, 'src/entries/mason.ts'),
        color: path.resolve(__dirname, 'src/entries/color.ts'),
        timer: path.resolve(__dirname, 'src/entries/timer.ts'),
        observable: path.resolve(__dirname, 'src/entries/observable.ts'),
        'file-system': path.resolve(__dirname, 'src/entries/file-system.ts'),
        application: path.resolve(__dirname, 'src/entries/application.ts'),
        'application-settings': path.resolve(__dirname, 'src/entries/application-settings.ts'),
        connectivity: path.resolve(__dirname, 'src/entries/connectivity.ts'),
        'core-types': path.resolve(__dirname, 'src/entries/core-types.ts'),
        dialogs: path.resolve(__dirname, 'src/entries/dialogs.ts'),
        http: path.resolve(__dirname, 'src/entries/http.ts'),
        'image-source': path.resolve(__dirname, 'src/entries/image-source.ts'),
        platform: path.resolve(__dirname, 'src/entries/platform.ts'),
        profiling: path.resolve(__dirname, 'src/entries/profiling.ts'),
        trace: path.resolve(__dirname, 'src/entries/trace.ts'),
        utils: path.resolve(__dirname, 'src/entries/utils.ts'),
        'ui/core/view': path.resolve(__dirname, 'src/entries/ui-core-view.ts'),
        'ui/layouts': path.resolve(__dirname, 'src/entries/ui-layouts.ts'),
        'ui/widgets': path.resolve(__dirname, 'src/entries/ui-widgets.ts'),
        'ui/navigation': path.resolve(__dirname, 'src/entries/ui-navigation.ts'),
        'ui/styling': path.resolve(__dirname, 'src/entries/ui-styling.ts'),
        'ui/gestures': path.resolve(__dirname, 'src/entries/ui-gestures.ts'),
        'ui/animation': path.resolve(__dirname, 'src/entries/ui-animation.ts'),
        'ui/builder': path.resolve(__dirname, 'src/entries/ui-builder.ts'),
        'platform-android': path.resolve(__dirname, 'src/entries/platform-android.ts'),
        'platform-windows': path.resolve(__dirname, 'src/entries/platform-windows.ts'),
        'platform-linux': path.resolve(__dirname, 'src/entries/platform-linux.ts'),
        'platform-ios': path.resolve(__dirname, 'src/entries/platform-ios.ts'),
      },
      formats: ['es'],
    },
    rollupOptions: {
      external: [],
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
});
