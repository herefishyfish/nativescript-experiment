import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const toPosix = (p: string): string => p.replace(/\\/g, '/');
const canonicalPath = (p: string): string => {
  try {
    return toPosix(realpathSync.native(p));
  } catch {
    return toPosix(path.resolve(p));
  }
};
const repoRoot = canonicalPath(path.resolve(__dirname, '../..'));

function getMainGitRepoRoot(): string {
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (commonDir) {
      return path.dirname(commonDir);
    }
  } catch {
    // ignore if git is unavailable
  }
  return repoRoot;
}

function locateLegacyAutomatedRoot(): string {
  const mainRepoRoot = getMainGitRepoRoot();
  const candidates = [
    process.env.NS_LEGACY_AUTOMATED_DIR || '',
    path.resolve(repoRoot, '.ai/research/NativeScript/apps/automated/src'),
    path.resolve(repoRoot, 'research/NativeScript/apps/automated/src'),
    path.resolve(mainRepoRoot, '.ai/research/NativeScript/apps/automated/src'),
    path.resolve(mainRepoRoot, 'research/NativeScript/apps/automated/src'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'test-runner.ts'))) {
      return candidate;
    }
  }
  throw new Error(
    `Could not locate unmodified legacy @nativescript/core automated tests (checked: ${candidates.join(', ')})`,
  );
}

const legacyRoot = canonicalPath(locateLegacyAutomatedRoot());
const legacyRootNormalized = path.resolve(legacyRoot).toLowerCase();
const compatBarrel = canonicalPath(path.resolve(repoRoot, 'apps/automated/nativescript-core-compat.ts'));
const compatIndex = canonicalPath(path.resolve(repoRoot, 'packages/runtime/compat/core/src/index.ts'));
const coreAppIndex = canonicalPath(path.resolve(repoRoot, 'packages/runtime/core/core/src/application/index.ts'));
const tkUnitAndroid = canonicalPath(path.resolve(__dirname, 'src/tk-unit-android.ts'));
const layoutHelperAndroid = canonicalPath(path.resolve(__dirname, 'src/layout-helper-android.ts'));

const p = (rel: string): string => canonicalPath(path.resolve(repoRoot, rel));

/**
 * Strict `@nativescript/core` subpath map pointing exclusively to `@ns-experiment/core`
 * and `@ns-experiment/compat`. ZERO fallback to `node_modules/@nativescript/core`.
 */
const STRICT_CORE_SUBPATHS = new Map<string, string>([
  ['@nativescript/core', compatBarrel],
  ['@nativescript/core/application', coreAppIndex],
  ['@nativescript/core/application/helpers-common', coreAppIndex],
  ['@nativescript/core/application-settings', p('packages/runtime/core/core/src/application-settings.ts')],
  ['@nativescript/core/color', p('packages/runtime/core/core/src/color/index.ts')],
  ['@nativescript/core/connectivity', p('packages/runtime/core/core/src/connectivity/index.ts')],
  ['@nativescript/core/file-system', p('packages/runtime/core/core/src/file-system/index.ts')],
  ['@nativescript/core/fps-meter', p('packages/runtime/core/core/src/fps-meter.ts')],
  ['@nativescript/core/globals', p('packages/runtime/core/core/src/globals.ts')],
  ['@nativescript/core/http', p('packages/runtime/core/core/src/http.ts')],
  ['@nativescript/core/http/http-request-internal', p('packages/runtime/core/core/src/http.ts')],
  ['@nativescript/core/image-asset', p('packages/runtime/core/core/src/image-asset.ts')],
  ['@nativescript/core/image-source', p('packages/runtime/core/core/src/image-source.ts')],
  ['@nativescript/core/platform', p('packages/runtime/core/core/src/platform/index.ts')],
  ['@nativescript/core/profiling', p('packages/runtime/core/core/src/profiling.ts')],
  ['@nativescript/core/trace', p('packages/runtime/core/core/src/trace/index.ts')],
  ['@nativescript/core/utils', p('packages/runtime/core/core/src/utils/index.ts')],
  ['@nativescript/core/utils/lazy', p('packages/runtime/core/core/src/lazy.ts')],
  ['@nativescript/core/utils/types', p('packages/runtime/core/core/src/utils/index.ts')],
  ['@nativescript/core/timer', p('packages/runtime/core/core/src/timer.ts')],
  ['@nativescript/core/xhr', p('packages/runtime/core/core/src/xhr.ts')],
  ['@nativescript/core/ui/dialogs', p('packages/runtime/core/core/src/dialogs.ts')],
  ['@nativescript/core/ui/image-cache', p('packages/runtime/core/core/src/image-cache.ts')],
  ['@nativescript/core/core-types', p('packages/runtime/compat/core/src/core-types.ts')],
  ['@nativescript/core/data/observable', p('packages/runtime/compat/core/src/observable.ts')],
  ['@nativescript/core/data/observable-array', p('packages/runtime/compat/core/src/observable.ts')],
  ['@nativescript/core/data/virtual-array', p('packages/runtime/compat/core/src/virtual-array.ts')],
  ['@nativescript/core/debugger/devtools-elements', p('packages/runtime/compat/core/src/debugger/devtools-elements.ts')],
  ['@nativescript/core/debugger/dom-types', p('packages/runtime/compat/core/src/debugger/devtools-elements.ts')],
  ['@nativescript/core/ui', compatIndex],
  ['@nativescript/core/ui/animation/keyframe-animation', p('packages/runtime/compat/core/src/css/keyframe-animation.ts')],
  ['@nativescript/core/ui/core/view', p('packages/runtime/compat/core/src/view.ts')],
  ['@nativescript/core/ui/core/view/view-common', p('packages/runtime/compat/core/src/view.ts')],
  ['@nativescript/core/ui/core/view-base', p('packages/runtime/compat/core/src/view.ts')],
  ['@nativescript/core/ui/core/properties', compatIndex],
  ['@nativescript/core/ui/core/weak-event-listener', p('packages/runtime/compat/core/src/weak-event-listener.ts')],
  ['@nativescript/core/ui/styling/css-selector', p('packages/runtime/compat/core/src/css/selector.ts')],
  ['@nativescript/core/ui/styling/style-scope', p('packages/runtime/compat/core/src/css/css-tree.ts')],
  ['@nativescript/core/ui/styling/font', p('packages/runtime/compat/core/src/css/font.ts')],
  ['@nativescript/core/ui/styling/linear-gradient', p('packages/runtime/compat/core/src/css/linear-gradient.ts')],
  ['@nativescript/core/ui/styling/style', p('packages/runtime/compat/core/src/css/style.ts')],
  ['@nativescript/core/ui/frame', p('packages/runtime/compat/core/src/navigation/frame.ts')],
  ['@nativescript/core/ui/page', p('packages/runtime/compat/core/src/navigation/page.ts')],
  ['@nativescript/core/ui/action-bar', p('packages/runtime/compat/core/src/navigation/action-bar.ts')],
  ['@nativescript/core/ui/tab-view', p('packages/runtime/compat/core/src/navigation/tab-view.ts')],
  ['@nativescript/core/ui/transition', p('packages/runtime/compat/core/src/navigation/transition.ts')],
  ['@nativescript/core/ui/proxy-view-container', p('packages/runtime/compat/core/src/navigation/proxy-view-container.ts')],
  ['@nativescript/core/ui/placeholder', p('packages/runtime/compat/core/src/navigation/placeholder.ts')],
  ['@nativescript/core/ui/builder', p('packages/runtime/compat/core/src/builder/index.ts')],
  ['@nativescript/core/ui/builder/binding-builder', p('packages/runtime/compat/core/src/builder/binding-builder.ts')],
  ['@nativescript/core/module-name-resolver', p('packages/runtime/compat/core/src/builder/module-name-resolver.ts')],
  ['@nativescript/core/module-name-resolver/qualifier-matcher', p('packages/runtime/compat/core/src/builder/module-name-resolver.ts')],
  ['@nativescript/core/xml', p('packages/runtime/compat/core/src/builder/xml-parser.ts')],
  ['@nativescript/core/ui/repeater', p('packages/runtime/compat/core/src/repeater.ts')],
  ['@nativescript/core/ui/gestures', p('packages/runtime/compat/core/src/gestures.ts')],
  ['@nativescript/core/ui/layouts/layout-base', compatIndex],
  ['@nativescript/core/ui/layouts/stack-layout', compatIndex],
  ['@nativescript/core/ui/layouts/grid-layout', compatIndex],
  ['@nativescript/core/ui/layouts/flexbox-layout', compatIndex],
  ['@nativescript/core/ui/layouts/dock-layout', compatIndex],
  ['@nativescript/core/ui/layouts/wrap-layout', compatIndex],
  ['@nativescript/core/ui/layouts/absolute-layout', compatIndex],
  ['@nativescript/core/ui/content-view', compatIndex],
  ['@nativescript/core/ui/text-base', compatIndex],
  ['@nativescript/core/ui/label', compatIndex],
  ['@nativescript/core/ui/button', compatIndex],
  ['@nativescript/core/ui/image', compatIndex],
  ['@nativescript/core/ui/scroll-view', compatIndex],
  ['@nativescript/core/ui/list-view', compatIndex],
  ['@nativescript/core/ui/switch', compatIndex],
  ['@nativescript/core/ui/slider', compatIndex],
  ['@nativescript/core/ui/text-field', compatIndex],
  ['@nativescript/core/ui/text-view', compatIndex],
  ['@nativescript/core/ui/activity-indicator', compatIndex],
  ['@nativescript/core/ui/progress', compatIndex],
  ['@nativescript/core/ui/html-view', compatIndex],
  ['@nativescript/core/ui/web-view', compatIndex],
  ['@nativescript/core/ui/search-bar', compatIndex],
  ['@nativescript/core/ui/segmented-bar', compatIndex],
  ['@nativescript/core/text/formatted-string', compatIndex],
  ['@nativescript/core/text/span', compatIndex],
]);

interface SuiteSpec {
  id: string;
  file: string;
  category: 'headless-partial' | 'platform-native-ui';
}

const TARGET_SUITES: SuiteSpec[] = [
  // 17 headless-partial suites
  { id: 'FILE-SYSTEM', file: 'file-system/file-system-tests.ts', category: 'headless-partial' },
  { id: 'UTILS', file: 'utils/utils-tests.ts', category: 'headless-partial' },
  { id: 'PLATFORM', file: 'platform/platform-tests.ts', category: 'headless-partial' },
  { id: 'TIMER', file: 'timer/timer-tests.ts', category: 'headless-partial' },
  { id: 'IMAGE-SOURCE', file: 'image-source/image-source-tests.ts', category: 'headless-partial' },
  { id: 'ACTION-BAR', file: 'ui/action-bar/action-bar-tests.android.ts', category: 'headless-partial' },
  { id: 'PAGE', file: 'ui/page/page-tests.android.ts', category: 'headless-partial' },
  { id: 'PROXY-VIEW-CONTAINER', file: 'ui/proxy-view-container/proxy-view-container-tests.ts', category: 'headless-partial' },
  { id: 'SCROLL-VIEW', file: 'ui/scroll-view/scroll-view-tests.ts', category: 'headless-partial' },
  { id: 'LISTVIEW', file: 'ui/list-view/list-view-tests.ts', category: 'headless-partial' },
  { id: 'SLIDER', file: 'ui/slider/slider-tests.ts', category: 'headless-partial' },
  { id: 'SWITCH', file: 'ui/switch/switch-tests.ts', category: 'headless-partial' },
  { id: 'PROGRESS', file: 'ui/progress/progress-tests.ts', category: 'headless-partial' },
  { id: 'ACTIVITY-INDICATOR', file: 'ui/activity-indicator/activity-indicator-tests.ts', category: 'headless-partial' },
  { id: 'ROOT-VIEWS-CSS-CLASSES', file: 'ui/styling/root-views-css-classes-tests.ts', category: 'headless-partial' },
  { id: 'LIFECYCLE', file: 'ui/lifecycle/lifecycle-tests.ts', category: 'headless-partial' },
  { id: 'TAB-VIEW-NAVIGATION', file: 'ui/tab-view/tab-view-navigation-tests.ts', category: 'headless-partial' },
  // 8 Android-applicable platform-native-ui suites
  { id: 'BUTTON', file: 'ui/button/button-tests.ts', category: 'platform-native-ui' },
  { id: 'LABEL', file: 'ui/label/label-tests.ts', category: 'platform-native-ui' },
  { id: 'TEXT-BASE', file: 'ui/text-base/text-base-tests.ts', category: 'platform-native-ui' },
  { id: 'TEXT-FIELD', file: 'ui/text-field/text-field-tests.ts', category: 'platform-native-ui' },
  { id: 'TEXT-VIEW', file: 'ui/text-view/text-view-tests.ts', category: 'platform-native-ui' },
  { id: 'SEARCH-BAR', file: 'ui/search-bar/search-bar-tests.ts', category: 'platform-native-ui' },
  { id: 'SEGMENTED-BAR', file: 'ui/segmented-bar/segmented-bar-tests.ts', category: 'platform-native-ui' },
  { id: 'A11Y-PROPERTIES', file: 'accessibility/accessibility-properties-tests.ts', category: 'platform-native-ui' },
];

const TEXT_FIXTURE_FILES = [
  'ui/action-bar/ActionBar_BetweenTags.xml',
  'ui/action-bar/ActionBar_NumberAsText.xml',
  'ui/action-bar/ActionBar_NumberAsTitle.xml',
  'ui/page/modal-page.xml',
  'ui/page/modal-tab-page.xml',
  'ui/page/modal-tab-root.xml',
  'ui/page/page21.xml',
  'ui/page/test-declarative-css-page.xml',
  'ui/page/test-declarative-css-page.css',
  'ui/page/test-module-css-page.css',
  'ui/lifecycle/pages/page-one.xml',
  'ui/lifecycle/pages/page-one.css',
  'ui/lifecycle/pages/page-two.xml',
  'ui/lifecycle/pages/page-two.css',
  'ui/label/label-tests-page.css',
  'ui/label/label-tests-wrong-page.css',
  'ui/styling/test-page.css',
  'assets/xml.xml',
  'assets/xml-with-namespaces.xml',
];

const CODE_BEHIND_MODULES = [
  'ui/action-bar/ActionBar_NumberAsText',
  'ui/action-bar/ActionBar_NumberAsTitle',
  'ui/page/modal-page',
  'ui/page/modal-tab-page',
  'ui/page/modal-tab-root',
  'ui/page/page21',
  'ui/page/test-module-css-page',
  'ui/page/test-page-module',
  'ui/lifecycle/pages/button-counter',
];

const BINARY_FIXTURE_FILES = [
  'assets/logo.png',
  'assets/small-image.png',
  'assets/splashscreen.png',
  'assets/test-icon.png',
];

function androidLegacyPlugin(): Plugin {
  const virtualSuitesId = 'virtual:pixel-legacy-suites';
  const resolvedVirtualSuitesId = '\0' + virtualSuitesId;
  const nodeShimPrefix = '\0ns-android-node-shim:';

  return {
    name: 'ns-experiment-android-legacy-strict-isolation',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === virtualSuitesId) {
        return resolvedVirtualSuitesId;
      }

      // Shim Node built-ins that are never available on Android V8
      if (source === 'node:module' || source === 'module') {
        return `${nodeShimPrefix}module`;
      }
      if (source.startsWith('node:')) {
        return `${nodeShimPrefix}empty`;
      }

      // Strict @nativescript/core isolation (ZERO upstream fallback!)
      if (source === '@nativescript/core' || source.startsWith('@nativescript/core/')) {
        const mapped = STRICT_CORE_SUBPATHS.get(source);
        if (mapped) {
          return mapped;
        }
        throw new Error(
          `[strict-core-isolation] Unmapped @nativescript/core import "${source}"` +
            (importer ? ` from ${importer}` : '') +
            '. Upstream node_modules/@nativescript/core fallback is forbidden.',
        );
      }

      // Redirect legacy tk-unit & resolve .android.ts platform-split imports inside LEGACY_ROOT
      if (importer) {
        const cleanImporter = importer.replace(/\?.*$/, '');
        const importerNorm = path.resolve(cleanImporter).toLowerCase();
        const inLegacy =
          importerNorm === legacyRootNormalized ||
          importerNorm.startsWith(legacyRootNormalized + path.sep);

        if (inLegacy && (source.startsWith('./') || source.startsWith('../'))) {
          const base = path.resolve(path.dirname(cleanImporter), source);
          const tkUnitLegacy = path.resolve(legacyRoot, 'tk-unit');
          const tkUnitLegacyTs = path.resolve(legacyRoot, 'tk-unit.ts');
          if (
            base.toLowerCase() === tkUnitLegacy.toLowerCase() ||
            base.toLowerCase() === tkUnitLegacyTs.toLowerCase()
          ) {
            return tkUnitAndroid;
          }

          const layoutHelperLegacy = path.resolve(legacyRoot, 'ui/layouts/layout-helper');
          const layoutHelperLegacyAndroid = path.resolve(legacyRoot, 'ui/layouts/layout-helper.android.ts');
          if (
            base.toLowerCase() === layoutHelperLegacy.toLowerCase() ||
            base.toLowerCase() === layoutHelperLegacyAndroid.toLowerCase()
          ) {
            return layoutHelperAndroid;
          }

          // Try exact, .ts, .android.ts, /index.ts, /index.android.ts, -common.ts
          const candidates = [
            base,
            `${base}.ts`,
            `${base}.android.ts`,
            path.join(base, 'index.ts'),
            path.join(base, 'index.android.ts'),
            `${base}-common.ts`,
          ];
          for (const c of candidates) {
            if (existsSync(c) && !c.endsWith('.d.ts')) {
              return c;
            }
          }
        }
      }

      return null;
    },
    load(id) {
      if (id === `${nodeShimPrefix}module`) {
        return 'export function createRequire() { return () => { throw new Error("node:module createRequire is unavailable on Android V8"); }; }\n';
      }
      if (id === `${nodeShimPrefix}empty`) {
        return 'export default {};\n';
      }
      if (id !== resolvedVirtualSuitesId) {
        return null;
      }

      const lines: string[] = [];
      const selectedEnv = process.env.NS_PIXEL_SUITES?.trim();
      const selectedSet = selectedEnv
        ? new Set(selectedEnv.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))
        : null;

      const activeSuites = selectedSet
        ? TARGET_SUITES.filter((s) => selectedSet.has(s.id))
        : TARGET_SUITES;

      const textFixtures: Record<string, string> = {};
      for (const rel of TEXT_FIXTURE_FILES) {
        const absFile = path.resolve(legacyRoot, rel);
        if (existsSync(absFile)) {
          textFixtures[rel] = readFileSync(absFile, 'utf8');
        }
      }

      const binaryFixtures: Record<string, string> = {};
      for (const rel of BINARY_FIXTURE_FILES) {
        const absFile = path.resolve(legacyRoot, rel);
        if (existsSync(absFile)) {
          binaryFixtures[rel] = readFileSync(absFile).toString('base64');
        }
      }

      lines.push('');
      lines.push('export const LEGACY_SUITES = [');
      activeSuites.forEach((suite) => {
        const absFile = toPosix(path.resolve(legacyRoot, suite.file));
        lines.push(
          `  { id: ${JSON.stringify(suite.id)}, file: ${JSON.stringify(suite.file)}, category: ${JSON.stringify(suite.category)}, load: () => import(${JSON.stringify(absFile)}) },`,
        );
      });
      lines.push('];');

      lines.push('');
      lines.push('export const LEGACY_CODE_BEHIND = {');
      CODE_BEHIND_MODULES.forEach((modRel) => {
        const absFile = toPosix(path.resolve(legacyRoot, `${modRel}.ts`));
        if (existsSync(absFile)) {
          lines.push(`  ${JSON.stringify(modRel)}: () => import(${JSON.stringify(absFile)}),`);
        }
      });
      lines.push('};');

      lines.push('');
      lines.push(`export const LEGACY_TEXT_FIXTURES = ${JSON.stringify(textFixtures)};`);
      lines.push(`export const LEGACY_BINARY_FIXTURES_B64 = ${JSON.stringify(binaryFixtures)};`);

      return lines.join('\n') + '\n';
    },
  };
}

export default defineConfig({
  plugins: [androidLegacyPlugin()],
  define: {
    __ANDROID__: 'true',
    __APPLE__: 'false',
    __IOS__: 'false',
    __VISIONOS__: 'false',
    __CI__: 'false',
  },
  resolve: {
    preserveSymlinks: false,
    alias: {
      '@ns-experiment/core': p('packages/runtime/core/core/src/index.ts'),
      '@ns-experiment/compat': p('packages/runtime/compat/core/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: 'src/app.ts',
      formats: ['cjs'],
      fileName: () => 'bundle.js',
    },
    rollupOptions: {
      external: [],
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
