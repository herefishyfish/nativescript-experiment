/**
 * On-device Pixel 7 Android runner for unmodified legacy `@nativescript/core`
 * automated test suites (`apps/automated/src/`).
 *
 * Boots exclusively via zero-MasonKit `mountAndroidLegacyRoot()` +
 * `NsAndroidRuntime.setLegacyRootView()` with strict `@nativescript/core`
 * isolation (aliased 100% to `@ns-experiment/core` + `@ns-experiment/compat`).
 */
import {
  Application,
  DeviceType,
  Frame,
  Label,
  Page,
  StackLayout,
  createAndroidNativeViewBridge,
  getActiveStandardSabSession,
  installNativeViewBridge,
  knownFolders,
  mountAndroidStandardRoot,
  platformNames,
  registerModule,
  setPlatformInfo,
  type AndroidHostedViewRuntime,
} from '@nativescript/core';
import {
  LEGACY_BINARY_FIXTURES_B64,
  LEGACY_CODE_BEHIND,
  LEGACY_SUITES,
  LEGACY_TEXT_FIXTURES,
} from 'virtual:pixel-legacy-suites';
import * as TKUnit from './tk-unit-android';

declare const android: any;
declare const java: any;
declare const com: any;
declare const org: any;

const TAG = 'NS_PIXEL_TESTS';

function logTag(kind: string, payload: Record<string, unknown>): void {
  const line = `${kind} ${JSON.stringify(payload)}`;
  android.util.Log.i(TAG, line);
}

interface Runtime extends AndroidHostedViewRuntime {
  getViewportWidthDp(): number;
  getViewportHeightDp(): number;
  getDensity(): number;
  afterNextFrame(done: unknown): void;
}

function isMasonInitializedOnRuntime(runtime: any): boolean {
  try {
    if (typeof runtime.hasBackend === 'function') {
      // BACKEND_MASON = 2; when Mason is not bundled via SPI, MasonKit is absent from the APK.
      if (!runtime.hasBackend(2)) {
        return false;
      }
    }
    const field = runtime.getClass().getDeclaredField('masonInitialized');
    field.setAccessible(true);
    return Boolean(field.getBoolean(runtime));
  } catch {
    return false;
  }
}

function getAllProperties(obj: any): string[] {
  const properties = new Set<string>();
  let currentObj = obj;
  do {
    for (const item of Object.getOwnPropertyNames(currentObj)) {
      properties.add(item);
    }
    currentObj = Object.getPrototypeOf(currentObj);
  } while (currentObj && currentObj !== Object.prototype);
  return Array.from(properties);
}

async function ensureAppFixtureFilesAndModules(_appContext: any): Promise<void> {
  // 1. Register code-behind TS modules and XML/CSS modules in global module registry
  for (const [modName, loadMod] of Object.entries(LEGACY_CODE_BEHIND)) {
    try {
      const modExports = await (loadMod as () => Promise<unknown>)();
      registerModule(modName, () => modExports);
      registerModule(`./${modName}`, () => modExports);
      registerModule(`${modName}.js`, () => modExports);
      registerModule(`${modName}.ts`, () => modExports);
    } catch {
      // ignore individual code-behind load error
    }
  }

  for (const [relPath, text] of Object.entries(LEGACY_TEXT_FIXTURES)) {
    registerModule(relPath, () => text);
    registerModule(`./${relPath}`, () => text);
    if (relPath.endsWith('.xml')) {
      const noExt = relPath.slice(0, -4);
      registerModule(noExt + '.xml', () => text);
    }
  }

  // 2. Write text & binary fixtures into knownFolders.currentApp() so File.fromPath / ImageSource.fromFile work
  try {
    const appDirPath = knownFolders.currentApp().path;
    const ensureParent = (filePath: string) => {
      const f = new java.io.File(filePath);
      const parent = f.getParentFile();
      if (parent && !parent.exists()) {
        parent.mkdirs();
      }
      return f;
    };

    for (const [relPath, text] of Object.entries(LEGACY_TEXT_FIXTURES)) {
      const fullPath = `${appDirPath}/${relPath}`;
      try {
        const f = ensureParent(fullPath);
        const fos = new java.io.FileOutputStream(f);
        try {
          const bytes = new java.lang.String(text).getBytes('UTF-8');
          fos.write(bytes);
        } finally {
          fos.close();
        }
      } catch {
        // Ignore if appDirPath is virtual in-memory on baseline before Android FS backend
      }
      try {
        const fileObj = knownFolders.currentApp().getFile(relPath);
        fileObj.writeTextSync(text);
      } catch {
        // ignore
      }
    }

    for (const [relPath, b64] of Object.entries(LEGACY_BINARY_FIXTURES_B64)) {
      const fullPath = `${appDirPath}/${relPath}`;
      try {
        const f = ensureParent(fullPath);
        const decoded = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
        const fos = new java.io.FileOutputStream(f);
        try {
          fos.write(decoded);
        } finally {
          fos.close();
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

function createHostFrame(runtime: Runtime): { frame: Frame; statusLabel: Label } {
  const frame = new Frame();
  const statusLabel = new Label();
  statusLabel.text = 'Booting Pixel 7 Legacy Suite Runner...';
  statusLabel.color = '#f8fafc';
  statusLabel.backgroundColor = '#1e293b';
  statusLabel.fontSize = 13;
  statusLabel.padding = 12;

  const rootPage = new Page();
  const stack = new StackLayout();
  stack.addChild(statusLabel);
  rootPage.content = stack;

  frame.navigate({ create: () => rootPage, animated: false, clearHistory: true });
  const nativeRoot = mountAndroidStandardRoot(frame, runtime) ?? frame.nativeViewProtected;
  const sabSession = getActiveStandardSabSession();
  logTag('BOOT_FRAME', {
    hasNativeRoot: Boolean(nativeRoot),
    rootClass: nativeRoot ? String((nativeRoot as any).getClass?.().getName?.() ?? typeof nativeRoot) : null,
    sabActive: sabSession !== null,
    sabFlushes: sabSession?.flushCount ?? 0,
    sabOps: sabSession?.totalFlushedOps ?? 0,
  });
  Application.setRootView(frame);
  return { frame, statusLabel };
}

function resetTestHostFrame(runtime: Runtime): Frame {
  // Cleanly tear down previous suite's root view & stale frames so Frame._stack() has exactly 1 frame
  try {
    const prev = Application.getRootView() as any;
    if (prev && typeof prev._tearDownUI === 'function') {
      prev._tearDownUI(true);
    }
    while (Frame._stack().length > 0) {
      const top = Frame._stack()[Frame._stack().length - 1] as any;
      if (top && typeof top._removeFromFrameStack === 'function') {
        top._removeFromFrameStack();
      } else {
        Frame._stack().pop();
      }
    }
  } catch {
    // ignore cleanup error
  }
  const frame = new Frame();
  const page = new Page();
  page.id = 'pixel-runner-host-page';
  frame.navigate({ create: () => page, animated: false, clearHistory: true });
  mountAndroidStandardRoot(frame, runtime);
  Application.setRootView(frame);
  return frame;
}

/**
 * Legacy `org.nativescript.widgets.*` (widgets-release.aar) class-identity tests
 * intentionally excluded because `widgets-release.aar` was replaced by standard
 * Android widgets + pure-Kotlin `NsLegacyLayouts`.
 */
const EXCLUDED_WIDGETS_AAR_TESTS: Record<string, Record<string, string>> = {
  'SCROLL-VIEW': {
    test_vertical_oriantation_creates_correct_native_view:
      'Asserts instanceof org.nativescript.widgets.VerticalScrollView (legacy widgets-release.aar replaced by standard android.widget.ScrollView)',
    test_horizontal_oriantation_creates_correct_native_view:
      'Asserts instanceof org.nativescript.widgets.HorizontalScrollView (legacy widgets-release.aar replaced by standard android.widget.HorizontalScrollView)',
  },
};

interface QueuedItem {
  kind: 'suiteStart' | 'hook' | 'test' | 'suiteEnd' | 'finish';
  suiteId: string;
  suiteFile?: string;
  suiteCategory?: string;
  name?: string;
  fn?: (...args: any[]) => any;
  instance?: any;
  timeoutMs?: number;
}

function formatError(err: unknown): string {
  if (!err) return 'Unknown error';
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`;
  }
  return String(err);
}

function bootstrap(): void {
  try {
    // Set standard NativeScript runtime globals on Android
    const g = globalThis as Record<string, unknown>;
    g.__ANDROID__ = true;
    g.__APPLE__ = false;
    g.__IOS__ = false;
    g.__VISIONOS__ = false;
    g.__CI__ = false;
    g.isAndroid = true;
    g.isIOS = false;

    const appInstance = com.tns.NativeScriptApplication.getInstance();
    const runtime: Runtime = org.nativescript.experiment.NsAndroidRuntime.getInstance(appInstance);
    logTag('BOOT', { step: 'runtime_acquired' });

    // Zero-MasonKit legacy bridge
    installNativeViewBridge(createAndroidNativeViewBridge(runtime));

    // Wire Application.setRootView / resetRootView integration with zero-MasonKit host
    const origResetRootView = Application.resetRootView.bind(Application);
    (Application as any).resetRootView = (entry: any) => {
      const res = origResetRootView(entry);
      const rv = Application.getRootView() as any;
      if (rv && typeof runtime.setLegacyRootView === 'function') {
        if (!rv.nativeViewProtected && typeof rv._setupUI === 'function') {
          rv._setupUI(runtime.getHostContext());
        }
        if (rv.nativeViewProtected) {
          runtime.setLegacyRootView(rv.nativeViewProtected);
        }
      }
      return res;
    };

    // Seed initial root frame so Activity attaches immediately
    const { statusLabel } = createHostFrame(runtime);

    // Wait for Activity layout so getHostContext() is the Activity and viewport/density are live
    runtime.afterNextFrame(
      new java.lang.Runnable({
        run() {
          try {
            logTag('BOOT', { step: 'afterNextFrame_entered' });
            const hostContext = runtime.getHostContext();
            const metrics = hostContext.getResources().getDisplayMetrics();
            const density = Number(metrics.density) || runtime.getDensity() || 1;
            const widthPx = Number(metrics.widthPixels) || 1080;
            const heightPx = Number(metrics.heightPixels) || 2400;

            // Populate Android platform info if Device.os wasn't already detected as Android
            try {
              const androidApi = String(android.os.Build.VERSION.SDK_INT);
              const androidRel = String(android.os.Build.VERSION.RELEASE);
              const manufacturer = String(android.os.Build.MANUFACTURER || 'Google');
              const model = String(android.os.Build.MODEL || 'Pixel 7');
              const locale = java.util.Locale.getDefault();
              const langTag = locale?.toLanguageTag ? String(locale.toLanguageTag()) : 'en-US';
              const country = locale?.getCountry ? String(locale.getCountry()) : 'US';
              setPlatformInfo({
                device: {
                  manufacturer,
                  model,
                  os: platformNames.android,
                  osVersion: androidRel,
                  sdkVersion: androidApi,
                  deviceType: DeviceType.Phone,
                  language: langTag,
                  region: country || 'US',
                },
                screen: {
                  widthPixels: widthPx,
                  heightPixels: heightPx,
                  scale: density,
                },
              });
            } catch {
              // keep defaults if unavailable
            }

            // Bind Application.android host context so legacy tests accessing Application.android work
            if (Application.android) {
              Application.android.nativeApp = appInstance;
              Application.android.context = appInstance.getApplicationContext();
              (Application.android as any).startActivity = hostContext;
              (Application.android as any).foregroundActivity = hostContext;
            }

            Promise.resolve(ensureAppFixtureFilesAndModules(appInstance.getApplicationContext()))
              .then(() => {
                Frame.defaultAnimatedNavigation = false;

                const masonInitialized = isMasonInitializedOnRuntime(runtime);
                logTag('START', {
                  device: String(android.os.Build.MODEL || 'unknown'),
                  manufacturer: String(android.os.Build.MANUFACTURER || 'unknown'),
                  sdk: Number(android.os.Build.VERSION.SDK_INT),
                  release: String(android.os.Build.VERSION.RELEASE),
                  density,
                  widthPx,
                  heightPx,
                  masonInitialized,
                  suiteCount: LEGACY_SUITES.length,
                });

                return runSuites(runtime, statusLabel);
              })
              .catch((err) => {
                logTag('FATAL', { error: formatError(err), stack: String((err as Error)?.stack ?? '') });
              });
          } catch (err) {
            logTag('FATAL', { error: formatError(err), stack: String((err as Error)?.stack ?? '') });
          }
        },
      }),
    );
  } catch (err) {
    logTag('FATAL', { error: formatError(err), stack: String((err as Error)?.stack ?? '') });
  }
}

async function runSuites(runtime: Runtime, statusLabel: Label): Promise<void> {
  const queue: QueuedItem[] = [];

  for (const suite of LEGACY_SUITES) {
    queue.push({
      kind: 'suiteStart',
      suiteId: suite.id,
      suiteFile: suite.file,
      suiteCategory: suite.category,
    });

    let testObj: any;
    try {
      const mod: any = await suite.load();
      testObj = typeof mod.createTestCase === 'function' ? mod.createTestCase() : { ...mod };
      testObj.name = suite.id;
    } catch (err) {
      queue.push({
        kind: 'test',
        suiteId: suite.id,
        name: '<moduleLoad>',
        fn: () => {
          throw err;
        },
        instance: null,
      });
      queue.push({
        kind: 'suiteEnd',
        suiteId: suite.id,
        suiteFile: suite.file,
        suiteCategory: suite.category,
      });
      continue;
    }

    if (typeof testObj.setUpModule === 'function') {
      queue.push({
        kind: 'hook',
        suiteId: suite.id,
        name: 'setUpModule',
        fn: testObj.setUpModule,
        instance: testObj,
      });
    }

    const props = getAllProperties(testObj);
    const excludedMap = EXCLUDED_WIDGETS_AAR_TESTS[suite.id];
    for (const prop of props) {
      if (prop.startsWith('test') && typeof testObj[prop] === 'function') {
        if (excludedMap && excludedMap[prop]) {
          logTag('EXCLUDED', {
            suite: suite.id,
            name: prop,
            reason: excludedMap[prop],
          });
          continue;
        }
        if (typeof testObj.setUp === 'function') {
          queue.push({
            kind: 'hook',
            suiteId: suite.id,
            name: 'setUp',
            fn: testObj.setUp,
            instance: testObj,
          });
        }
        queue.push({
          kind: 'test',
          suiteId: suite.id,
          name: prop,
          fn: testObj[prop],
          instance: testObj,
          timeoutMs: 6000,
        });
        if (typeof testObj.tearDown === 'function') {
          queue.push({
            kind: 'hook',
            suiteId: suite.id,
            name: 'tearDown',
            fn: testObj.tearDown,
            instance: testObj,
          });
        }
      }
    }

    if (typeof testObj.tearDownModule === 'function') {
      queue.push({
        kind: 'hook',
        suiteId: suite.id,
        name: 'tearDownModule',
        fn: testObj.tearDownModule,
        instance: testObj,
      });
    }

    queue.push({
      kind: 'suiteEnd',
      suiteId: suite.id,
      suiteFile: suite.file,
      suiteCategory: suite.category,
    });
  }

  queue.push({ kind: 'finish', suiteId: '__ALL__' });

  let totalPassed = 0;
  let totalFailed = 0;
  let passingSuites = 0;
  let partialSuites = 0;
  let failingSuites = 0;

  let curSuiteStart = 0;
  let curSuitePassed = 0;
  let curSuiteFailed = 0;
  let curSuiteHookError: string | null = null;
  let index = 0;

  const step = () => {
    if (index >= queue.length) {
      return;
    }
    const item = queue[index++]!;

    if (item.kind === 'suiteStart') {
      curSuiteStart = TKUnit.time();
      curSuitePassed = 0;
      curSuiteFailed = 0;
      curSuiteHookError = null;
      // Ensure every suite starts on a clean attached Frame + Page
      try {
        resetTestHostFrame(runtime);
      } catch {
        // ignore
      }
      logTag('SUITE_START', {
        suite: item.suiteId,
        file: item.suiteFile,
        category: item.suiteCategory,
      });
      TKUnit.scheduleRunnerStep(step, 5);
      return;
    }

    if (item.kind === 'suiteEnd') {
      const durationMs = Math.round((TKUnit.time() - curSuiteStart) * 100) / 100;
      const total = curSuitePassed + curSuiteFailed;
      if (total > 0 && curSuiteFailed === 0) {
        passingSuites++;
      } else if (curSuitePassed > 0) {
        partialSuites++;
      } else {
        failingSuites++;
      }
      logTag('SUITE', {
        suite: item.suiteId,
        file: item.suiteFile,
        category: item.suiteCategory,
        passed: curSuitePassed,
        failed: curSuiteFailed,
        total,
        durationMs,
        hookError: curSuiteHookError,
      });
      TKUnit.scheduleRunnerStep(step, 10);
      return;
    }

    if (item.kind === 'finish') {
      const masonInitialized = isMasonInitializedOnRuntime(runtime);
      const sabSession = getActiveStandardSabSession();
      const summary = {
        totalSuites: LEGACY_SUITES.length,
        passingSuites,
        partialSuites,
        failingSuites,
        totalTests: totalPassed + totalFailed,
        passedTests: totalPassed,
        failedTests: totalFailed,
        masonInitialized,
        sabActive: sabSession !== null,
        sabFlushes: sabSession?.flushCount ?? 0,
        sabOps: sabSession?.totalFlushedOps ?? 0,
      };
      try {
        const frame = resetTestHostFrame(runtime);
        const lbl = new Label();
        lbl.text = `Pixel 7 Legacy Tests Done\nSuites 100% green: ${passingSuites}/${LEGACY_SUITES.length}\nTests passed: ${totalPassed}/${totalPassed + totalFailed}\nMasonKit initialized: ${String(masonInitialized)}`;
        lbl.color = '#f8fafc';
        lbl.backgroundColor = '#0f172a';
        lbl.fontSize = 14;
        lbl.padding = 16;
        if (frame.currentPage) {
          frame.currentPage.content = lbl;
        }
      } catch {
        statusLabel.text = `Done: ${totalPassed}/${totalPassed + totalFailed}`;
      }
      logTag('DONE', summary);
      return;
    }

    if (item.kind === 'hook') {
      try {
        if (!Frame.topmost() || !Frame.topmost()?.currentPage) {
          resetTestHostFrame(runtime);
        }
        const res = item.fn!.call(item.instance);
        if (res && typeof res.then === 'function') {
          let settled = false;
          const finishHook = (err?: unknown) => {
            if (settled) return;
            settled = true;
            if (err && item.name === 'setUpModule') {
              curSuiteHookError = formatError(err);
            }
            TKUnit.scheduleRunnerStep(step, 0);
          };
          res.then(() => finishHook(), (e: unknown) => finishHook(e));
          TKUnit.scheduleRunnerStep(() => finishHook(new Error(`${item.name} timeout`)), 5000);
          return;
        }
      } catch (err) {
        if (item.name === 'setUpModule') {
          curSuiteHookError = formatError(err);
        }
      }
      TKUnit.scheduleRunnerStep(step, 0);
      return;
    }

    // item.kind === 'test'
    const testStart = TKUnit.time();
    const isCallbackAsync = (item.fn?.length ?? 0) > 0;
    const timeoutMs = item.timeoutMs ?? 6000;

    let settled = false;
    const completeTest = (err?: unknown) => {
      if (settled) return;
      settled = true;
      const durationMs = Math.round((TKUnit.time() - testStart) * 100) / 100;
      const passed = !err;
      if (passed) {
        curSuitePassed++;
        totalPassed++;
      } else {
        curSuiteFailed++;
        totalFailed++;
      }
      logTag('TEST', {
        suite: item.suiteId,
        name: item.name,
        passed,
        durationMs,
        ...(err ? { error: formatError(err) } : {}),
      });
      TKUnit.scheduleRunnerStep(step, 0);
    };

    try {
      if (!Frame.topmost() || !Frame.topmost()?.currentPage) {
        resetTestHostFrame(runtime);
      }

      if (isCallbackAsync) {
        TKUnit.scheduleRunnerStep(() => {
          if (!settled) {
            completeTest(new Error(`Test timeout after ${timeoutMs}ms`));
          }
        }, timeoutMs);
        const maybePromise = item.fn!.call(item.instance, (err?: unknown) => {
          completeTest(err);
        });
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(
            () => {
              // Wait for done() if callback-based; don't prematurely complete unless already done
            },
            (err: unknown) => completeTest(err),
          );
        }
        return;
      }

      const ret = item.fn!.call(item.instance);
      if (ret && typeof ret.then === 'function') {
        TKUnit.scheduleRunnerStep(() => {
          if (!settled) {
            completeTest(new Error(`Async promise test timeout after ${timeoutMs}ms`));
          }
        }, timeoutMs);
        ret.then(
          () => completeTest(),
          (err: unknown) => completeTest(err),
        );
        return;
      }

      completeTest();
    } catch (err) {
      completeTest(err);
    }
  };

  TKUnit.scheduleRunnerStep(step, 50);
}

bootstrap();
