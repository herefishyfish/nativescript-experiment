#!/usr/bin/env node
/**
 * Builds a single self-contained drop-in `@nativescript/core` replacement tarball (`.tgz`)
 * containing:
 *  - Bundled `@ns-experiment/core` + `@ns-experiment/compat` JS + TypeScript `.d.ts` declarations
 *  - `@nativescript/webpack` required subpath entries (`globals/index`, `bundle-entry-points`,
 *    `ui/frame/activity.android.js`, `inspector_modules`, and deep subpath forwarders)
 *  - Prebuilt `platforms/android/ns-experiment-android-release.aar` (Kotlin host + legacy layouts +
 *    C11 kernel/N-API `libns_experiment_android.so`) + `include.gradle` (zero Mason by default;
 *    pass `--with-mason` to bundle ONLY modular MasonKit batch backends across Android
 *    `platforms/android/{masonkit-release.aar,java/org/nativescript/mason/NsMasonBatchAndroid.kt,include.gradle}`,
 *    Windows `platforms/windows/{plugin.props,plugin.targets,src/NsMasonBatchWinUI.cs,native/x64/NativeScript.Mason.dll,native/x64/NativeScript.Mason.winmd}`,
 *    and Linux `platforms/linux/{include/mason_linux.h,lib/x64/libmasonkit.so,lib/x64/ns_linux_host.node}`)
 *
 * Usage:
 *   node scripts/pack-core-dropin.mjs [--abis=arm64-v8a,x86_64] [--version=9.2.2-experiment.0] [--no-mason | --with-mason] [--skip-aar]
 */

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let abis = 'arm64-v8a,x86_64';
  let version = '9.2.2-experiment.0';
  let skipAar = false;
  let withMason = false;
  let outDir = path.join(repoRoot, 'dist', 'core-dropin');

  for (const arg of argv) {
    if (arg.startsWith('--abis=')) {
      abis = arg.slice('--abis='.length);
    } else if (arg.startsWith('--version=')) {
      version = arg.slice('--version='.length);
    } else if (arg.startsWith('--out-dir=')) {
      outDir = path.resolve(process.cwd(), arg.slice('--out-dir='.length));
    } else if (arg === '--skip-aar') {
      skipAar = true;
    } else if (arg === '--no-mason') {
      withMason = false;
    } else if (arg === '--with-mason') {
      withMason = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { abis, version, skipAar, withMason, outDir };
}

function findJavaHome() {
  if (process.env.JAVA_HOME && existsSync(process.env.JAVA_HOME)) {
    return process.env.JAVA_HOME;
  }
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(cmd, ['java'], { encoding: 'utf8' });
  if (res.status === 0 && res.stdout.trim()) {
    const javaBin = res.stdout.trim().split(/\r?\n/)[0].trim();
    return path.dirname(path.dirname(javaBin));
  }
  return undefined;
}

function copyDtsTree(srcDir, dstDir, rewrites) {
  mkdirSync(dstDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDtsTree(srcPath, dstPath, rewrites);
    } else if (entry.name.endsWith('.d.ts')) {
      let text = readFileSync(srcPath, 'utf8');
      for (const [pattern, replacement] of rewrites) {
        text = text.replace(pattern, replacement);
      }
      writeFileSync(dstPath, text, 'utf8');
    }
  }
}

function buildAndroidAar(abis, { withMason }) {
  const aarProjectDir = path.join(repoRoot, 'tools', 'android-dropin-aar');
  const frameworkDir = path.join(repoRoot, 'node_modules', '@nativescript', 'android', 'framework');
  const runtimeAarSrc = path.join(frameworkDir, 'app', 'libs', 'runtime-libs', 'nativescript-optimized.aar');

  if (!existsSync(frameworkDir)) {
    throw new Error(`@nativescript/android framework missing at ${frameworkDir}`);
  }
  if (withMason) {
    const androidMasonRoot = path.join(repoRoot, 'packages', 'layout', 'mason', 'android', 'platforms', 'android');
    const masonKitAarSrc = path.join(androidMasonRoot, 'libs', 'masonkit-release.aar');
    const masonBatchKtSrc = path.join(
      androidMasonRoot,
      'java',
      'org',
      'nativescript',
      'mason',
      'NsMasonBatchAndroid.kt',
    );
    if (!existsSync(masonKitAarSrc)) {
      throw new Error(
        `Modular Android masonkit-release.aar missing at ${masonKitAarSrc}. Ensure @ns-experiment/layout-mason-android modular prebuilts are staged.`,
      );
    }
    if (!existsSync(masonBatchKtSrc)) {
      throw new Error(`Modular Android NsMasonBatchAndroid.kt missing at ${masonBatchKtSrc}.`);
    }
  }
  if (!existsSync(runtimeAarSrc)) {
    throw new Error(`nativescript-optimized.aar missing at ${runtimeAarSrc}`);
  }

  // Copy Gradle wrapper from @nativescript/android/framework if needed.
  for (const name of ['gradlew', 'gradlew.bat', 'gradle']) {
    const src = path.join(frameworkDir, name);
    const dst = path.join(aarProjectDir, name);
    if (!existsSync(dst)) {
      cpSync(src, dst, { recursive: true });
    }
  }

  // Stage compileOnly runtime AAR (and modular masonkit-release.aar when --with-mason).
  const libsDir = path.join(aarProjectDir, 'library', 'libs');
  mkdirSync(libsDir, { recursive: true });
  cpSync(runtimeAarSrc, path.join(libsDir, 'nativescript-optimized.aar'));
  if (withMason) {
    const masonKitAarSrc = path.join(
      repoRoot,
      'packages', 'layout', 'mason', 'android',
      'platforms',
      'android',
      'libs',
      'masonkit-release.aar',
    );
    cpSync(masonKitAarSrc, path.join(libsDir, 'masonkit-release.aar'));
  } else {
    rmSync(path.join(libsDir, 'masonkit-release.aar'), { force: true });
  }

  const gradlew = path.join(aarProjectDir, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
  const env = { ...process.env };
  const javaHome = findJavaHome();
  if (javaHome) {
    env.JAVA_HOME = javaHome;
  }

  console.log(`[pack-core-dropin] 1. Building Android AAR (abis=${abis}, withMason=${withMason})...`);
  const res = spawnSync(
    gradlew,
    [':library:assembleRelease', `-PnsAbis=${abis}`, `-PnsWithMason=${withMason}`, '--no-daemon'],
    {
      cwd: aarProjectDir,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    },
  );
  if (res.status !== 0) {
    throw new Error(`Gradle AAR build failed with exit code ${res.status}`);
  }

  const builtAar = path.join(aarProjectDir, 'library', 'build', 'outputs', 'aar', 'library-release.aar');
  if (!existsSync(builtAar)) {
    throw new Error(`Expected built AAR not found at ${builtAar}`);
  }
  return builtAar;
}

function buildDtsDeclarations(pkgDir) {
  console.log('[pack-core-dropin] 2. Emitting TypeScript declarations (.d.ts)...');
  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  for (const pkgRel of [
    'runtime/kernel',
    'runtime/core/core',
    'runtime/compat/core',
    'widgets/collection-view/core',
    'runtime/image-cache/core',
  ]) {
    const pkgRoot = path.join(repoRoot, 'packages', ...pkgRel.split('/'));
    execFileSync(process.execPath, [tscBin, '-p', path.join(pkgRoot, 'tsconfig.json')], {
      cwd: pkgRoot,
      stdio: 'inherit',
    });
  }

  const typesDir = path.join(pkgDir, 'types');
  copyDtsTree(path.join(repoRoot, 'packages', 'runtime', 'kernel', 'dist'), path.join(typesDir, 'kernel'), []);
  copyDtsTree(
    path.join(repoRoot, 'packages', 'widgets', 'collection-view', 'core', 'dist'),
    path.join(typesDir, 'widget-collection-view'),
    [[/from ['"]@ns-experiment\/kernel['"]/g, "from '../kernel/index.js'"]],
  );
  copyDtsTree(
    path.join(repoRoot, 'packages', 'runtime', 'image-cache', 'core', 'dist'),
    path.join(typesDir, 'image-cache'),
    [
      [/from ['"]@ns-experiment\/kernel['"]/g, "from '../kernel/index.js'"],
      [/from ['"]@ns-experiment\/core['"]/g, "from '../core/index.js'"],
    ],
  );
  copyDtsTree(path.join(repoRoot, 'packages', 'runtime', 'core', 'core', 'dist'), path.join(typesDir, 'core'), [
    [
      /export interface PlatformHostSlot \{[\s\S]*?\n\}/,
      [
        'export interface PlatformHostSlot {',
        '    readonly platform: PlatformHostKey;',
        '    nativeApp?: any;',
        '    context?: any;',
        '    startActivity?: any;',
        '    foregroundActivity?: any;',
        '    foregroundWindow?: any;',
        '    paused?: boolean;',
        '    init?: (nativeApp: any) => void;',
        '    getNativeApplication?: () => any;',
        '    orientation?: () => DeviceOrientation;',
        '    systemAppearance?: () => SystemAppearance;',
        '    layoutDirection?: () => LayoutDirection;',
        '    on: (eventNames: string, callback: (args: any) => void, thisArg?: any) => void;',
        '    once: (eventNames: string, callback: (args: any) => void, thisArg?: any) => void;',
        '    off: (eventNames: string, callback?: (args: any) => void, thisArg?: any) => void;',
        '    addEventListener: (eventNames: string, callback: (args: any) => void, thisArg?: any) => void;',
        '    removeEventListener: (eventNames: string, callback?: (args: any) => void, thisArg?: any) => void;',
        '    notify: (data: any) => void;',
        '    hasListeners: (eventName: string) => boolean;',
        "    readonly activityCreatedEvent: 'activityCreated';",
        "    readonly activityDestroyedEvent: 'activityDestroyed';",
        "    readonly activityStartedEvent: 'activityStarted';",
        "    readonly activityPausedEvent: 'activityPaused';",
        "    readonly activityResumedEvent: 'activityResumed';",
        "    readonly activityStoppedEvent: 'activityStopped';",
        "    readonly saveActivityStateEvent: 'saveActivityState';",
        "    readonly activityResultEvent: 'activityResult';",
        "    readonly activityBackPressedEvent: 'activityBackPressed';",
        "    readonly activityNewIntentEvent: 'activityNewIntent';",
        "    readonly activityRequestPermissionsEvent: 'activityRequestPermissions';",
        '    [key: string]: any;',
        '}',
      ].join('\n'),
    ],
  ]);
  copyDtsTree(path.join(repoRoot, 'packages', 'runtime', 'compat', 'core', 'dist'), path.join(typesDir, 'compat'), [
    [/from ['"]@ns-experiment\/kernel['"]/g, "from '../kernel/index.js'"],
    [/from ['"]@ns-experiment\/core['"]/g, "from '../core/index.js'"],
    // `[prop.setNative]` / `[prop.getDefault]` symbol-keyed hooks collapse into conflicting
    // `[x: symbol]` index signatures under TypeScript 6; widen to `any` (matching `PropertyHost`).
    [/^(\s*\[[^\]]+\.(?:setNative|getDefault)\]):[\s\S]*?;/gm, '$1: any;'],
  ]);

  writeFileSync(
    path.join(pkgDir, 'index.d.ts'),
    [
      "export * from './types/core/index.js';",
      "export * from './types/compat/index.js';",
      "export * from './types/widget-collection-view/index.js';",
      "export * from './types/image-cache/index.js';",
      "export { getRegisteredModules, registerModule } from './types/compat/index.js';",
      "import type { View, ObservableArray } from './types/compat/index.js';",
      "import type { CollectionViewController, CollectionTemplateDefinition, CollectionTemplateMap, CollectionViewOrientationInput, CollectionPatchOp, CollectionScrollLinkBinding } from './types/widget-collection-view/index.js';",
      'export interface NsCollectionItemTapEventData<TItem = Record<string, unknown>> {',
      "  eventName: 'itemTap';",
      '  object: NsCollectionView<TItem>;',
      '  index: number;',
      '  item: TItem | undefined;',
      '}',
      'export interface NsCollectionItemActionEventData<TItem = Record<string, unknown>> {',
      "  eventName: 'itemAction';",
      '  object: NsCollectionView<TItem>;',
      '  index: number;',
      '  action: string;',
      '  item: TItem | undefined;',
      '}',
      'export interface NsCollectionLoadMoreEventData<TItem = Record<string, unknown>> {',
      "  eventName: 'loadMoreItems';",
      '  object: NsCollectionView<TItem>;',
      '  itemCount: number;',
      '}',
      'export interface NsCollectionScrollEventData<TItem = Record<string, unknown>> {',
      "  eventName: 'scroll';",
      '  object: NsCollectionView<TItem>;',
      '  offsetX: number;',
      '  offsetY: number;',
      '  firstVisible: number;',
      '  lastVisible: number;',
      '}',
      'export declare class NsCollectionView<TItem = Record<string, unknown>> extends View {',
      "  static readonly itemTapEvent: 'itemTap';",
      "  static readonly itemActionEvent: 'itemAction';",
      "  static readonly loadMoreItemsEvent: 'loadMoreItems';",
      "  static readonly scrollEvent: 'scroll';",
      '  readonly controller: CollectionViewController<TItem> | null;',
      '  templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined;',
      '  items: readonly TItem[] | ObservableArray<TItem> | undefined;',
      '  templateKeyField: string;',
      '  orientation: CollectionViewOrientationInput;',
      '  spanCount: number | undefined;',
      '  colWidth: number | undefined;',
      '  rowHeight: number | undefined;',
      '  itemSpacing: number | undefined;',
      '  loadMoreThreshold: number;',
      '  recyclePoolSize: number | undefined;',
      '  contentInsetTop: number | undefined;',
      '  contentInsetBottom: number | undefined;',
      '  scrollEventsEnabled: boolean | undefined;',
      '  scrollThrottleMs: number | undefined;',
      '  scrollLinks: readonly CollectionScrollLinkBinding[] | undefined;',
      '  setCollectionBackgroundColor(color: number | string): void;',
      '  setTemplates(templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap): void;',
      '  setItems(items: readonly TItem[]): void;',
      '  appendItems(items: readonly TItem[]): void;',
      '  updateItem(index: number, item: TItem): void;',
      '  batchPatches(ops: readonly CollectionPatchOp<TItem>[]): void;',
      '  scrollToIndex(index: number, animated?: boolean): void;',
      '}',
      'export { NsCollectionView as CollectionView };',
      'export declare function isLinuxGtkRuntime(): boolean;',
      'export declare function setActivityCallbacks(activity: any): void;',
      'export declare function isEmbedded(): boolean;',
      '',
    ].join('\n'),
    'utf8',
  );

  // Mason subpath `.d.ts` declarations (`@nativescript/core/mason` and `@nativescript/core/mason/web`)
  const masonRootDts = [
    "export * from './types/compat/mason.js';",
    "export * from './types/compat/mason-angular.js';",
    "export * from './types/compat/mason-web.js';",
    "export * from './types/compat/css/css-shorthands.js';",
    "export * from './types/compat/css/ua-styles.js';",
    "export * from './types/compat/css/css-transitions.js';",
    "export * from './types/compat/css/css-colors.js';",
    "export * from './types/compat/css/css-math.js';",
    "export * from './types/compat/css/css-keyframes.js';",
    "export * from './types/compat/css/media-container-queries.js';",
    "export * from './types/compat/css/generated-content.js';",
    "export * from './types/compat/web/observers.js';",
    "export * from './types/compat/web/computed-style.js';",
    "export * from './types/compat/web/aria.js';",
    "export * from './types/compat/web/html-elements.js';",
    '',
  ].join('\n');
  writeFileSync(path.join(pkgDir, 'mason.d.ts'), masonRootDts, 'utf8');
  writeFileSync(path.join(pkgDir, 'mason-v2.d.ts'), masonRootDts, 'utf8');
  mkdirSync(path.join(pkgDir, 'mason', 'web'), { recursive: true });
  writeFileSync(
    path.join(pkgDir, 'mason', 'index.d.ts'),
    "export * from '../mason.js';\n",
    'utf8',
  );
  writeFileSync(
    path.join(pkgDir, 'mason', 'web.d.ts'),
    "export * from '../types/compat/mason-web.js';\n",
    'utf8',
  );
  writeFileSync(
    path.join(pkgDir, 'mason', 'web', 'index.d.ts'),
    "export * from '../web.js';\n",
    'utf8',
  );
}

function buildJsBundle(pkgDir) {
  console.log('[pack-core-dropin] 3. Bundling drop-in JS with Vite...');
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteConfig = path.join(repoRoot, 'tools', 'core-dropin', 'vite.config.ts');
  execFileSync(process.execPath, [viteBin, 'build', '--config', viteConfig], {
    cwd: repoRoot,
    env: { ...process.env, NS_CORE_DROPIN_PKG_DIR: pkgDir },
    stdio: 'inherit',
  });
}

function writeForwarder(pkgDir, relFile, targetRelToRoot = 'index.js') {
  const fullPath = path.join(pkgDir, relFile);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  const relImport = path.relative(path.dirname(fullPath), path.join(pkgDir, targetRelToRoot)).replace(/\\/g, '/');
  const spec = relImport.startsWith('.') ? relImport : `./${relImport}`;
  writeFileSync(fullPath, `export * from '${spec}';\n`, 'utf8');
}

function stagePackageFiles(pkgDir, { version, builtAar, withMason }) {
  console.log('[pack-core-dropin] 4. Staging subpath shims, Android AARs, and package.json...');
  const srcDir = path.join(repoRoot, 'tools', 'core-dropin', 'src');

  // Required `@nativescript/webpack` entries
  writeForwarder(pkgDir, 'globals/index.js');
  writeForwarder(pkgDir, 'globals.js');
  writeForwarder(pkgDir, 'ns-kernel/index.js', 'ns-kernel.js');
  writeFileSync(path.join(pkgDir, 'ns-kernel.d.ts'), "export * from './types/kernel/index.js';\n", 'utf8');
  mkdirSync(path.join(pkgDir, 'ns-kernel'), { recursive: true });
  writeFileSync(path.join(pkgDir, 'ns-kernel', 'index.d.ts'), "export * from '../types/kernel/index.js';\n", 'utf8');

  // Mason subpath entries (`@nativescript/core/mason` + pure browser-safe `@nativescript/core/mason/web`)
  // Vite emits real split chunks at `mason.js` and `mason/web.js`; directory index shims forward directly to them.
  writeForwarder(pkgDir, 'mason/index.js', 'mason.js');
  writeForwarder(pkgDir, 'mason/web/index.js', 'mason/web.js');
  cpSync(path.join(srcDir, 'bundle-entry-points.js'), path.join(pkgDir, 'bundle-entry-points.js'));
  cpSync(path.join(srcDir, 'inspector_modules.js'), path.join(pkgDir, 'inspector_modules.js'));

  // Activity entry (both `.android.js` and `.js` so webpack resolves cleanly on Android)
  mkdirSync(path.join(pkgDir, 'ui', 'frame'), { recursive: true });
  cpSync(path.join(srcDir, 'activity.android.js'), path.join(pkgDir, 'ui', 'frame', 'activity.android.js'));
  cpSync(path.join(srcDir, 'activity.android.js'), path.join(pkgDir, 'ui', 'frame', 'activity.js'));
  writeForwarder(pkgDir, 'ui/frame/index.js', 'ui/navigation.js');

  // Deep subpath shims routed to their dedicated split ESM chunks (instead of `../../index.js`)
  const deepSubpathTargets = [
    ['accessibility/index.js', 'ui/core/view.js'],
    ['accessibility/accessibility-properties/index.js', 'ui/core/view.js'],
    ['accessibility/accessibility-properties.js', 'ui/core/view.js'],
    ['application/index.js', 'application.js'],
    ['application/window-helper/index.js', 'platform-windows.js'],
    ['application/window-helper.js', 'platform-windows.js'],
    ['application/window-helper.windows.js', 'platform-windows.js'],
    ['application-settings/index.js', 'application-settings.js'],
    ['color/index.js', 'color.js'],
    ['config/index.js', 'index.js'],
    ['connectivity/index.js', 'connectivity.js'],
    ['core-types/index.js', 'core-types.js'],
    ['css/cascade-layer/index.js', 'ui/styling.js'],
    ['css/cascade-layer.js', 'ui/styling.js'],
    ['data/observable/index.js', 'observable.js'],
    ['data/observable-array/index.js', 'observable.js'],
    ['data/virtual-array/index.js', 'observable.js'],
    ['dev-api/index.js', 'index.js'],
    ['file-system/index.js', 'file-system.js'],
    ['http/index.js', 'http.js'],
    ['image-asset/index.js', 'image-source.js'],
    ['image-source/index.js', 'image-source.js'],
    ['platform/index.js', 'platform.js'],
    ['profiling/index.js', 'profiling.js'],
    ['timer/index.js', 'timer.js'],
    ['trace/index.js', 'trace.js'],
    ['ui/index.js', 'index.js'],
    ['ui/action-bar/index.js', 'ui/navigation.js'],
    ['ui/activity-indicator/index.js', 'ui/widgets.js'],
    ['ui/animation/index.js', 'ui/animation.js'],
    ['ui/animation/animation-shared/index.js', 'ui/animation.js'],
    ['ui/animation/animation-shared.js', 'ui/animation.js'],
    ['ui/animation/keyframe-animation/index.js', 'ui/styling.js'],
    ['ui/animation/keyframe-animation.js', 'ui/styling.js'],
    ['ui/builder/index.js', 'ui/builder.js'],
    ['ui/button/index.js', 'ui/widgets.js'],
    ['ui/collection-view/index.js', 'index.js'],
    ['ui/collection-view.js', 'index.js'],
    ['ui/content-view/index.js', 'ui/layouts.js'],
    ['ui/core/properties/index.js', 'ui/core/view.js'],
    ['ui/core/view/index.js', 'ui/core/view.js'],
    ['ui/core/view/view-common/index.js', 'ui/core/view.js'],
    ['ui/core/view/view-common.js', 'ui/core/view.js'],
    ['ui/core/view/gtk-layout/index.js', 'platform-windows.js'],
    ['ui/core/view/gtk-layout.js', 'platform-windows.js'],
    ['ui/core/view-base/index.js', 'ui/core/view.js'],
    ['ui/dialogs/index.js', 'dialogs.js'],
    ['ui/editable-text-base/index.js', 'ui/widgets.js'],
    ['ui/editable-text-base.js', 'ui/widgets.js'],
    ['ui/editable-text-base/editable-text-base-common/index.js', 'ui/widgets.js'],
    ['ui/editable-text-base/editable-text-base-common.js', 'ui/widgets.js'],
    ['ui/gestures/index.js', 'ui/gestures.js'],
    ['ui/gestures/touch-manager/index.js', 'ui/gestures.js'],
    ['ui/gestures/touch-manager.js', 'ui/gestures.js'],
    ['ui/image/index.js', 'ui/widgets.js'],
    ['ui/label/index.js', 'ui/widgets.js'],
    ['ui/layouts/absolute-layout/index.js', 'ui/layouts.js'],
    ['ui/layouts/dock-layout/index.js', 'ui/layouts.js'],
    ['ui/layouts/flexbox-layout/index.js', 'ui/layouts.js'],
    ['ui/layouts/grid-layout/index.js', 'ui/layouts.js'],
    ['ui/layouts/layout-base/index.js', 'ui/layouts.js'],
    ['ui/layouts/root-layout/index.js', 'ui/layouts.js'],
    ['ui/layouts/stack-layout/index.js', 'ui/layouts.js'],
    ['ui/layouts/wrap-layout/index.js', 'ui/layouts.js'],
    ['ui/list-view/index.js', 'ui/widgets.js'],
    ['ui/page/index.js', 'ui/navigation.js'],
    ['ui/progress/index.js', 'ui/widgets.js'],
    ['ui/repeater/index.js', 'ui/widgets.js'],
    ['ui/scroll-view/index.js', 'ui/widgets.js'],
    ['ui/search-bar/index.js', 'ui/widgets.js'],
    ['ui/segmented-bar/index.js', 'ui/widgets.js'],
    ['ui/slider/index.js', 'ui/widgets.js'],
    ['ui/split-view/index.js', 'ui/navigation.js'],
    ['ui/split-view.js', 'ui/navigation.js'],
    ['ui/split-view/split-view-common/index.js', 'ui/navigation.js'],
    ['ui/split-view/split-view-common.js', 'ui/navigation.js'],
    ['ui/styling/background/index.js', 'ui/styling.js'],
    ['ui/styling/css-selector/index.js', 'ui/styling.js'],
    ['ui/styling/css-selector.js', 'ui/styling.js'],
    ['ui/styling/css-shadow/index.js', 'ui/styling.js'],
    ['ui/styling/css-shadow.js', 'ui/styling.js'],
    ['ui/styling/css-transform/index.js', 'ui/styling.js'],
    ['ui/styling/css-transform.js', 'ui/styling.js'],
    ['ui/styling/font/index.js', 'ui/styling.js'],
    ['ui/styling/font-common/index.js', 'ui/styling.js'],
    ['ui/styling/font-common.js', 'ui/styling.js'],
    ['ui/styling/style/index.js', 'ui/styling.js'],
    ['ui/styling/style-properties/index.js', 'ui/styling.js'],
    ['ui/styling/style-properties.js', 'ui/styling.js'],
    ['ui/styling/style-scope/index.js', 'ui/styling.js'],
    ['ui/styling/style-scope.js', 'ui/styling.js'],
    ['ui/switch/index.js', 'ui/widgets.js'],
    ['ui/tab-view/index.js', 'ui/navigation.js'],
    ['ui/text-base/index.js', 'ui/widgets.js'],
    ['ui/text-base/formatted-string/index.js', 'ui/widgets.js'],
    ['ui/text-base/span/index.js', 'ui/widgets.js'],
    ['ui/text-field/index.js', 'ui/widgets.js'],
    ['ui/text-view/index.js', 'ui/widgets.js'],
    ['ui/web-view/index.js', 'ui/widgets.js'],
    ['text/formatted-string/index.js', 'ui/widgets.js'],
    ['text/span/index.js', 'ui/widgets.js'],
    ['module-name-resolver/index.js', 'ui/builder.js'],
    ['utils/index.js', 'utils.js'],
    ['utils/android-runtime-version/index.js', 'utils.js'],
    ['utils/android-runtime-version.js', 'utils.js'],
    ['utils/constants/index.js', 'utils.js'],
    ['utils/constants.js', 'utils.js'],
    ['utils/file-path/index.js', 'utils.js'],
    ['utils/file-path.js', 'utils.js'],
    ['utils/file-url/index.js', 'utils.js'],
    ['utils/file-url.js', 'utils.js'],
    ['utils/types/index.js', 'utils.js'],
    ['utils/types.js', 'utils.js'],
  ];
  for (const [rel, target] of deepSubpathTargets) {
    writeForwarder(pkgDir, rel, target);
  }

  // Dedicated `abortcontroller` subpath exporting default `AbortController` + named `{ AbortController, AbortSignal }`
  // (required by `@nativescript/angular/polyfills`).
  const abortCtrlRoot = [
    "import { AbortController, AbortSignal } from './index.js';",
    'export { AbortController, AbortSignal };',
    'export default AbortController;',
    '',
  ].join('\n');
  mkdirSync(path.join(pkgDir, 'abortcontroller'), { recursive: true });
  writeFileSync(path.join(pkgDir, 'abortcontroller.js'), abortCtrlRoot, 'utf8');
  writeFileSync(
    path.join(pkgDir, 'abortcontroller', 'index.js'),
    abortCtrlRoot.replace("'./index.js'", "'../index.js'"),
    'utf8',
  );
  writeFileSync(
    path.join(pkgDir, 'abortcontroller.d.ts'),
    "import { AbortController, AbortSignal } from './index.js';\nexport { AbortController, AbortSignal };\nexport default AbortController;\n",
    'utf8',
  );
  writeFileSync(
    path.join(pkgDir, 'abortcontroller', 'index.d.ts'),
    "import { AbortController, AbortSignal } from '../index.js';\nexport { AbortController, AbortSignal };\nexport default AbortController;\n",
    'utf8',
  );

  // Dedicated `ui/slider/slider-common` subpath required by `@nativescript-community/ui-slider`
  // (maps `valueProperty`, `minValueProperty`, `maxValueProperty` to Slider's properties).
  const sliderCommonContent = [
    "export * from '../widgets.js';",
    'export {',
    '  Slider as SliderBase,',
    '  sliderValueProperty as valueProperty,',
    '  sliderMinValueProperty as minValueProperty,',
    '  sliderMaxValueProperty as maxValueProperty,',
    "} from '../widgets.js';",
    '',
  ].join('\n');
  mkdirSync(path.join(pkgDir, 'ui', 'slider', 'slider-common'), { recursive: true });
  writeFileSync(path.join(pkgDir, 'ui', 'slider', 'slider-common.js'), sliderCommonContent, 'utf8');
  writeFileSync(
    path.join(pkgDir, 'ui', 'slider', 'slider-common', 'index.js'),
    sliderCommonContent.replaceAll("'../widgets.js'", "'../../widgets.js'"),
    'utf8',
  );

  // Dedicated `ui/segmented-bar/segmented-bar-common` subpath required by `@nativescript-community/ui-segmentedbar`
  // (maps `itemsProperty` & `selectedIndexProperty` to SegmentedBar's properties rather than TabView's).
  const segCommonContent = [
    "export * from '../widgets.js';",
    "export {",
    "  SegmentedBar as SegmentedBarBase,",
    "  SegmentedBarItem as SegmentedBarItemBase,",
    "  segmentedBarItemsProperty as itemsProperty,",
    "  segmentedBarSelectedIndexProperty as selectedIndexProperty,",
    "} from '../widgets.js';",
    '',
  ].join('\n');
  mkdirSync(path.join(pkgDir, 'ui', 'segmented-bar', 'segmented-bar-common'), { recursive: true });
  writeFileSync(path.join(pkgDir, 'ui', 'segmented-bar', 'segmented-bar-common.js'), segCommonContent, 'utf8');
  writeFileSync(
    path.join(pkgDir, 'ui', 'segmented-bar', 'segmented-bar-common', 'index.js'),
    segCommonContent.replaceAll("'../widgets.js'", "'../../widgets.js'"),
    'utf8',
  );

  mkdirSync(path.join(pkgDir, 'cli-hooks'), { recursive: true });
  writeFileSync(
    path.join(pkgDir, 'cli-hooks', 'before-checkForChanges.mjs'),
    'export default function beforeCheckForChanges() {}\n',
    'utf8',
  );

  // Android native plugin payload discovered automatically by NativeScript CLI + Gradle.
  // `--no-mason` ships zero Mason C#/Kotlin/DLL/AAR files.
  // `--with-mason` stages modular `masonkit-release.aar` + `NsMasonBatchAndroid.kt` alongside
  // `ns-experiment-android-release.aar`.
  const androidPlatformDir = path.join(pkgDir, 'platforms', 'android');
  mkdirSync(androidPlatformDir, { recursive: true });
  cpSync(builtAar, path.join(androidPlatformDir, 'ns-experiment-android-release.aar'));

  if (withMason) {
    const androidMasonRoot = path.join(repoRoot, 'packages', 'layout', 'mason', 'android', 'platforms', 'android');
    const masonKitAarSrc = path.join(androidMasonRoot, 'libs', 'masonkit-release.aar');
    if (!existsSync(masonKitAarSrc)) {
      throw new Error(
        `Modular Android masonkit-release.aar missing at ${masonKitAarSrc}. Ensure @ns-experiment/layout-mason-android modular prebuilts are staged.`,
      );
    }
    // `NsMasonBatchAndroid` + `NsMasonKitBackend` are pre-compiled inside `ns-experiment-android-release.aar`,
    // so only the runtime `masonkit-release.aar` needs to be staged alongside it (zero tempPlugin Kotlin build).
    cpSync(masonKitAarSrc, path.join(androidPlatformDir, 'masonkit-release.aar'));
  }

  const masonBatchAndroidGradleSnippet = '';

  const includeGradle = `dependencies {
    implementation 'com.google.code.gson:gson:2.10'
    implementation 'com.github.bumptech.glide:glide:4.16.0'
    implementation 'com.squareup.okhttp3:okhttp:4.12.0'
    implementation 'org.nativescript:fontmanager:1.0.20'
    implementation 'androidx.recyclerview:recyclerview:1.3.2'
    implementation 'androidx.fragment:fragment-ktx:1.8.5'
    implementation 'androidx.viewpager2:viewpager2:1.1.0'
    implementation 'androidx.media3:media3-exoplayer:1.5.1'
    implementation 'androidx.media3:media3-exoplayer-hls:1.5.1'
}

android {
    defaultConfig {
        multiDexEnabled true
        minSdkVersion Math.max(24, defaultConfig.minSdkVersion ? defaultConfig.minSdkVersion.apiLevel : 24)
    }
    packagingOptions {
        pickFirst 'lib/armeabi-v7a/libc++_shared.so'
        pickFirst 'lib/arm64-v8a/libc++_shared.so'
        pickFirst 'lib/x86_64/libc++_shared.so'
        pickFirst 'lib/x86/libc++_shared.so'

        pickFirst 'lib/armeabi-v7a/libNativeScript.so'
        pickFirst 'lib/arm64-v8a/libNativeScript.so'
        pickFirst 'lib/x86_64/libNativeScript.so'
        pickFirst 'lib/x86/libNativeScript.so'
    }
}
${masonBatchAndroidGradleSnippet}`;
  writeFileSync(path.join(androidPlatformDir, 'include.gradle'), includeGradle, 'utf8');

  if (withMason) {
    // Windows WinUI 3 Modular Mason Batch native payload (`@nativescript/windows` MSBuild plugin discovery)
    const winSrcDir = path.join(repoRoot, 'packages', 'layout', 'mason', 'windows', 'platforms', 'windows');
    const winDstDir = path.join(pkgDir, 'platforms', 'windows');
    const requiredWinFiles = [
      'plugin.props',
      'plugin.targets',
      path.join('src', 'NsMasonBatchWinUI.cs'),
      path.join('native', 'x64', 'NativeScript.Mason.dll'),
      path.join('native', 'x64', 'NativeScript.Mason.winmd'),
    ];
    for (const rel of requiredWinFiles) {
      const src = path.join(winSrcDir, rel);
      if (!existsSync(src)) {
        throw new Error(
          `Modular Mason Windows payload missing at ${src}. Ensure @ns-experiment/layout-mason-windows prebuilts are built.`,
        );
      }
      const dst = path.join(winDstDir, rel);
      mkdirSync(path.dirname(dst), { recursive: true });
      cpSync(src, dst);
    }
    const winCsDir = path.join(winSrcDir, 'src');
    if (existsSync(winCsDir)) {
      for (const file of readdirSync(winCsDir)) {
        if (!file.endsWith('.cs')) continue;
        const dst = path.join(winDstDir, 'src', file);
        mkdirSync(path.dirname(dst), { recursive: true });
        cpSync(path.join(winCsDir, file), dst);
      }
    }
    const optionalWinArm64Files = [
      path.join('native', 'arm64', 'NativeScript.Mason.dll'),
      path.join('native', 'arm64', 'NativeScript.Mason.winmd'),
    ];
    for (const rel of optionalWinArm64Files) {
      const src = path.join(winSrcDir, rel);
      if (existsSync(src)) {
        const dst = path.join(winDstDir, rel);
        mkdirSync(path.dirname(dst), { recursive: true });
        cpSync(src, dst);
      }
    }

    // Linux GTK4 Modular MasonKit native payload (`libmasonkit.so` + `libfontmanager.so` + `mason_linux.h` + optional `ns_linux_host.node`)
    const linuxSrcDir = path.join(repoRoot, 'packages', 'layout', 'mason', 'linux', 'platforms', 'linux');
    const linuxDstDir = path.join(pkgDir, 'platforms', 'linux');
    const requiredLinuxFiles = [
      path.join('include', 'mason_linux.h'),
      path.join('lib', 'x64', 'libmasonkit.so'),
      path.join('lib', 'x64', 'libfontmanager.so'),
    ];
    for (const rel of requiredLinuxFiles) {
      const src = path.join(linuxSrcDir, rel);
      if (!existsSync(src)) {
        throw new Error(
          `Modular MasonKit Linux payload missing at ${src}. Ensure @ns-experiment/layout-mason-linux modular libmasonkit.so and mason_linux.h are staged.`,
        );
      }
      const dst = path.join(linuxDstDir, rel);
      mkdirSync(path.dirname(dst), { recursive: true });
      cpSync(src, dst);
    }
    const linuxHostNodeSrc = path.join(repoRoot, 'packages', 'hosts', 'linux', 'build', 'ns_linux_host.node');
    if (existsSync(linuxHostNodeSrc)) {
      const linuxHostNodeDst = path.join(linuxDstDir, 'lib', 'x64', 'ns_linux_host.node');
      mkdirSync(path.dirname(linuxHostNodeDst), { recursive: true });
      cpSync(linuxHostNodeSrc, linuxHostNodeDst);
    }
  }

  // iOS UIKit native host + legacy compat + widget plugins (discovered by CocoaPods / NativeScript CLI)
  const iosDstDir = path.join(pkgDir, 'platforms', 'ios');
  const iosSrcDstDir = path.join(iosDstDir, 'src');
  mkdirSync(iosSrcDstDir, { recursive: true });
  const iosSourceDirs = [
    path.join(repoRoot, 'packages', 'hosts', 'ios', 'platforms', 'ios', 'src'),
    path.join(repoRoot, 'packages', 'runtime', 'core', 'ios', 'platforms', 'ios', 'src'),
    path.join(repoRoot, 'packages', 'runtime', 'compat', 'ios', 'platforms', 'ios', 'src'),
    path.join(repoRoot, 'packages', 'runtime', 'image-cache', 'ios', 'platforms', 'ios', 'src'),
    path.join(repoRoot, 'packages', 'widgets', 'collection-view', 'ios', 'platforms', 'ios', 'src'),
    path.join(repoRoot, 'packages', 'widgets', 'media', 'ios', 'platforms', 'ios', 'src'),
    path.join(repoRoot, 'packages', 'widgets', 'navigation', 'ios', 'platforms', 'ios', 'src'),
  ];
  for (const dir of iosSourceDirs) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (file.endsWith('.swift')) {
        const srcText = readFileSync(path.join(dir, file), 'utf8').replace(/^import NsHostIOS\r?\n/gm, '');
        writeFileSync(path.join(iosSrcDstDir, file), srcText, 'utf8');
      }
    }
  }
  if (withMason) {
    const iosMasonSwift = path.join(
      repoRoot,
      'packages',
      'layout',
      'mason',
      'ios',
      'platforms',
      'ios',
      'src',
      'NsMasonBatchIOS.swift',
    );
    if (existsSync(iosMasonSwift)) {
      cpSync(iosMasonSwift, path.join(iosSrcDstDir, 'NsMasonBatchIOS.swift'));
    }
  }
  const iosPodspec = [
    'Pod::Spec.new do |s|',
    "  s.name                  = 'NsExperimentCoreIOS'",
    `  s.version               = '${version}'`,
    "  s.summary               = 'NativeScript Next UIKit host, legacy compat layouts, and native widgets for iOS.'",
    "  s.homepage              = 'https://nativescript.org'",
    "  s.license               = { :type => 'Apache-2.0' }",
    "  s.author                = 'NativeScript'",
    "  s.source                = { :path => '.' }",
    "  s.ios.deployment_target = '14.0'",
    "  s.swift_version         = '5.9'",
    "  s.source_files          = 'src/**/*.swift'",
    "  s.frameworks            = 'UIKit', 'QuartzCore', 'Foundation', 'AVFoundation', 'Network'",
    ...(withMason ? ["  s.dependency            'Mason'"] : []),
    'end',
    '',
  ].join('\n');
  writeFileSync(path.join(iosDstDir, 'NsExperimentCoreIOS.podspec'), iosPodspec, 'utf8');

  // macOS AppKit host payload
  const macosDstDir = path.join(pkgDir, 'platforms', 'macos');
  const macosSrcDstDir = path.join(macosDstDir, 'src');
  mkdirSync(macosSrcDstDir, { recursive: true });
  const macosHostSwift = path.join(
    repoRoot,
    'packages',
    'hosts',
    'macos',
    'platforms',
    'macos',
    'src',
    'NsAppKitHost.swift',
  );
  if (existsSync(macosHostSwift)) {
    cpSync(macosHostSwift, path.join(macosSrcDstDir, 'NsAppKitHost.swift'));
  }
  const macosPodspecSrc = path.join(
    repoRoot,
    'packages',
    'hosts',
    'macos',
    'platforms',
    'macos',
    'NsHostMacOS.podspec',
  );
  if (existsSync(macosPodspecSrc)) {
    cpSync(macosPodspecSrc, path.join(macosDstDir, 'NsHostMacOS.podspec'));
  }

  const pkgJson = {
    name: '@nativescript/core',
    version,
    description:
      'Experimental drop-in @nativescript/core replacement powered by @ns-experiment (Android, iOS UIKit, macOS AppKit, Windows WinUI 3, Linux GTK4, and Web).',
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    sideEffects: [
      './index.js',
      './globals/index.js',
      './globals.js',
      './bundle-entry-points.js',
      './inspector_modules.js',
      './ui/frame/activity.android.js',
      './ui/frame/activity.js',
    ],
    nativescript: {
      platforms: {
        android: '9.0.0',
        ios: '9.0.0',
        macos: '0.1.0-alpha.0',
        windows: '9.1.0',
        linux: '0.1.0-alpha.0',
      },
    },
    license: 'Apache-2.0',
  };
  writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');
}

function packTarball(pkgDir, outDir) {
  console.log('[pack-core-dropin] 5. Packing tarball via npm pack...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['pack', '--pack-destination', outDir], {
    cwd: pkgDir,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`npm pack failed with exit code ${res.status}`);
  }
  const tgzName = res.stdout.trim().split(/\r?\n/).pop().trim();
  const tgzPath = path.join(outDir, tgzName);
  const sizeMb = (statSync(tgzPath).size / (1024 * 1024)).toFixed(2);
  console.log(`[pack-core-dropin] Done! Tarball: ${tgzPath} (${sizeMb} MB)`);
  return tgzPath;
}

const { abis, version, skipAar, withMason, outDir } = parseArgs(process.argv.slice(2));
const pkgDir = path.join(outDir, 'pkg');
rmSync(pkgDir, { recursive: true, force: true });
mkdirSync(pkgDir, { recursive: true });

let builtAar = path.join(repoRoot, 'tools', 'android-dropin-aar', 'library', 'build', 'outputs', 'aar', 'library-release.aar');
if (!skipAar || !existsSync(builtAar)) {
  builtAar = buildAndroidAar(abis, { withMason });
} else {
  console.log(`[pack-core-dropin] 1. Reusing existing Android AAR: ${builtAar}`);
}

buildDtsDeclarations(pkgDir);
buildJsBundle(pkgDir);
stagePackageFiles(pkgDir, { version, builtAar, withMason });
packTarball(pkgDir, outDir);
