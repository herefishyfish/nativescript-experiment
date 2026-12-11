import * as TKUnit from '@ns-experiment/test-harness/tk-unit';
import {
  Application,
  Color,
  Device,
  Trace,
  Utils,
  platformNames,
  resetPlatformInfo,
  setPlatformInfo,
  type TraceErrorHandler,
} from '../src/index.js';

// Ported from .ai/research/nativescript/apps/automated/src/application/application-tests-common.ts
const applicationLegacyTests = {
  setUp() {
    Application.reset();
    resetPlatformInfo();
  },
  tearDown() {
    Application.reset();
    resetPlatformInfo();
  },
  testInitialized() {
    setPlatformInfo({ device: { os: platformNames.android } });
    Application.setPlatformHost('android', { platform: 'android', context: {} });
    if (Device.os === platformNames.android) {
      TKUnit.assert(Application.android, 'Application module not properly initialized');
    }

    setPlatformInfo({ device: { os: platformNames.ios } });
    Application.setPlatformHost('ios', { platform: 'ios', nativeApp: {} });
    if (Device.os === platformNames.ios) {
      TKUnit.assert(Application.ios, 'Application module not properly initialized');
    }
  },
  testDisplayedEvent() {
    let isDisplayedEventFired = false;
    Application.on(Application.displayedEvent, () => {
      isDisplayedEventFired = true;
    });
    Application.run({ moduleName: 'app-root' });
    TKUnit.assert(isDisplayedEventFired, 'application.displayedEvent not fired');
  },
  testOrientation() {
    TKUnit.assert(Application.orientation(), 'Orientation not initialized.');
  },
};

// Ported from .ai/research/nativescript/apps/automated/src/utils/utils-tests.ts
const utilsLegacyTests = {
  test_GC_isDefined() {
    TKUnit.assertNotEqual(Utils.GC, undefined, 'Method utils.GC() should be defined!');
  },
  test_releaseNativeObject_isDefined() {
    TKUnit.assertNotEqual(
      Utils.releaseNativeObject,
      undefined,
      'Method utils.releaseNativeObject() should be defined!',
    );
  },
  test_executeOnMainThread_Works(done: TKUnit.DoneCallback) {
    Utils.executeOnMainThread(() => {
      try {
        TKUnit.assertTrue(Utils.isMainThread());
        done();
      } catch (e) {
        done(e);
      }
    });
  },
  test_dispatchToMainThread_Works(done: TKUnit.DoneCallback) {
    Utils.dispatchToMainThread(() => {
      try {
        TKUnit.assertTrue(Utils.isMainThread());
        done();
      } catch (e) {
        done(e);
      }
    });
  },
  test_mainThreadify_PassesArgs(done: TKUnit.DoneCallback) {
    const expectedN = 434;
    const expectedB = true;
    const expectedS = 'string';
    const f = Utils.mainThreadify(function (n: number, b: boolean, s: string) {
      try {
        TKUnit.assertTrue(Utils.isMainThread());
        TKUnit.assertEqual(n, expectedN);
        TKUnit.assertEqual(b, expectedB);
        TKUnit.assertEqual(s, expectedS);
        done();
      } catch (e) {
        done(e);
      }
    });

    f(expectedN, expectedB, expectedS);
  },
};

// Ported from .ai/research/nativescript/apps/automated/src/trace/trace-tests.ts & trace-error-tests.ts
let cachedErrorHandler: TraceErrorHandler;
const traceLegacyTests = {
  setUpModule() {
    cachedErrorHandler = Trace.getErrorHandler();
  },
  tearDown() {
    Trace.disable();
    Trace.clearWriters();
    Trace.setErrorHandler(cachedErrorHandler);
  },
  test_trace_all_categories() {
    Trace.setCategories(Trace.categories.All);
    Trace.enable();
    TKUnit.assertTrue(Trace.isEnabled());
    TKUnit.assertTrue(Trace.isCategorySet(Trace.categories.Debug));
  },
  test_trace_specific_categories() {
    Trace.setCategories(
      Trace.categories.All.split(',')
        .concat(
          Trace.categories.Binding,
          Trace.categories.Debug,
          Trace.categories.Layout,
          Trace.categories.NativeLifecycle,
          Trace.categories.Navigation,
          Trace.categories.Style,
          Trace.categories.ViewHierarchy,
          Trace.categories.VisualTreeEvents,
        )
        .join(','),
    );
    Trace.enable();
    TKUnit.assertTrue(Trace.isCategorySet(Trace.categories.Layout));
  },
  test_trace_message() {
    const logged: string[] = [];
    Trace.clearWriters();
    Trace.addWriter({
      write(msg, cat) {
        logged.push(`${cat}:${String(msg)}`);
      },
    });
    Trace.setCategories(Trace.categories.Debug);
    Trace.enable();
    if (Trace.isEnabled()) {
      Trace.write('My Debug Message', Trace.categories.Debug);
    }
    TKUnit.assertArrayMatches(logged, ['Debug:My Debug Message']);
  },
  test_DefaultErrorHandler_throws() {
    Trace.setErrorHandler(new Trace.DefaultErrorHandler());
    TKUnit.assertThrows(
      () => {
        Trace.error(new Error('TEST'));
      },
      'DefaultErrorHandler should throw.',
      'TEST',
    );
  },
  test_trace_error_should_call_handler() {
    let called = false;
    Trace.setErrorHandler({
      handlerError() {
        called = true;
      },
    });
    Trace.error(new Error('TEST'));
    TKUnit.assert(called, 'Trace.error() should call handler');
  },
  test_trace_error_should_create_error_from_string() {
    let called = false;
    let actualError: Error | undefined;
    Trace.setErrorHandler({
      handlerError(error) {
        called = true;
        actualError = error;
      },
    });
    Trace.error('TEST');
    TKUnit.assert(called, 'Trace.error() should call handler');
    TKUnit.assert(actualError instanceof Error, 'Trace.error() wrap string in error');
  },
  test_trace_error_should_pass_errors() {
    let called = false;
    const testError = new Error('TEST');
    let actualError: Error | undefined;
    Trace.setErrorHandler({
      handlerError(error) {
        called = true;
        actualError = error;
      },
    });
    Trace.error(testError);
    TKUnit.assert(called, 'Trace.error() should call handler');
    TKUnit.assertDeepEqual(actualError, testError);
  },
};

// Ported from .ai/research/nativescript/apps/automated/src/color/color-tests-common.ts
const colorLegacyTests = {
  test_Hex_Color() {
    const color = new Color('#FF0000');
    TKUnit.assertEqual(color.a, 255, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 0, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 0, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF0000', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0xffff0000, 'Color.argb not properly parsed');
  },
  test_Hex_rgba_Color() {
    const color = new Color('#FF0000FF');
    TKUnit.assertEqual(color.a, 255, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 0, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 0, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF0000', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0xffff0000, 'Color.argb not properly parsed');
  },
  test_ShortHex_Color() {
    const color = new Color('#F80');
    TKUnit.assertEqual(color.a, 255, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 136, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 0, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF8800', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0xffff8800, 'Color.argb not properly parsed');
  },
  test_ShortHex_rgba_Color() {
    const color = new Color('#F80F');
    TKUnit.assertEqual(color.a, 255, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 136, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 0, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF8800', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0xffff8800, 'Color.argb not properly parsed');
  },
  test_Argb_Color() {
    const color = new Color(100, 255, 100, 100);
    TKUnit.assertEqual(color.a, 100, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 100, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 100, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF646464', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0x64ff6464, 'Color.argb not properly parsed');
  },
  test_ArgbInt_Color() {
    const color = new Color(0x64646464);
    TKUnit.assertEqual(color.a, 100, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 100, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 100, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 100, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#64646464', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0x64646464, 'Color.argb not properly parsed');
  },
  test_rgb_Color_CSS() {
    const color = new Color('rgb(255, 100, 100)');
    TKUnit.assertEqual(color.a, 255, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 100, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 100, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF6464', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0xffff6464, 'Color.argb not properly parsed');
  },
  test_rgb_Color_CSS_lvl4() {
    const alpha = 0.5;
    const expected = 0x80;
    const color = new Color(`rgb(255 100 100 / ${alpha})`);
    TKUnit.assertEqual(color.a, expected, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 100, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 100, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF646480', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0x80ff6464, 'Color.argb not properly parsed');
  },
  test_rgba_Color_CSS() {
    const alpha = 0.5;
    const expected = 0x80;
    const color = new Color(`rgba(255, 100, 100, ${alpha})`);
    TKUnit.assertEqual(color.a, expected, 'Color.a not properly parsed');
    TKUnit.assertEqual(color.r, 255, 'Color.r not properly parsed');
    TKUnit.assertEqual(color.g, 100, 'Color.g not properly parsed');
    TKUnit.assertEqual(color.b, 100, 'Color.b not properly parsed');
    TKUnit.assertEqual(color.hex, '#FF646480', 'Color.hex not properly parsed');
    TKUnit.assertEqual(color.argb, 0x80ff6464, 'Color.argb not properly parsed');
  },
  test_Color_isValid() {
    const color = new Color('#FF0000');
    TKUnit.assertEqual(Color.isValid(color), true, 'Failed to validate color instance');
    TKUnit.assertEqual(Color.isValid('#FFF'), true, 'Failed to validate 3-digit hex color');
    TKUnit.assertEqual(Color.isValid('#FFF0'), true, 'Failed to validate 4-digit hex color');
    TKUnit.assertEqual(Color.isValid('#FF0000'), true, 'Failed to validate 6-digit hex color');
    TKUnit.assertEqual(Color.isValid('#FF000000'), true, 'Failed to validate 8-digit hex color');
    TKUnit.assertEqual(Color.isValid('rgb(255, 100, 100)'), true, 'Failed to validate rgb color');
    TKUnit.assertEqual(Color.isValid('hsl(50, 50%, 50%)'), true, 'Failed to validate hsl color');
    TKUnit.assertEqual(
      Color.isValid(null) || Color.isValid(undefined),
      false,
      'Failed to invalidate nullish value',
    );
    TKUnit.assertEqual(
      Color.isValid('iamnotaknowncolor'),
      false,
      'Failed to invalidate unknown color',
    );
  },
};

TKUnit.registerLegacyTestSuite('TKUnit: application-tests', applicationLegacyTests);
TKUnit.registerLegacyTestSuite('TKUnit: utils-tests', utilsLegacyTests);
TKUnit.registerLegacyTestSuite('TKUnit: trace-tests', traceLegacyTests);
TKUnit.registerLegacyTestSuite('TKUnit: color-tests', colorLegacyTests);
