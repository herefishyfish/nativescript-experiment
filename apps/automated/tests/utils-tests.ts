import * as TKUnit from '../tk-unit';
import { Utils, resetPlatformInfo, setPlatformInfo } from '@ns-experiment/core';

export function tearDown() {
  resetPlatformInfo();
}

export function test_GC_isDefined() {
  TKUnit.assertNotEqual(Utils.GC, undefined, 'Method utils.GC() should be defined!');
}

export function test_releaseNativeObject_isDefined() {
  TKUnit.assertNotEqual(
    Utils.releaseNativeObject,
    undefined,
    'Method utils.releaseNativeObject() should be defined!',
  );
}

export function test_executeOnMainThread_Works(done: TKUnit.DoneCallback) {
  Utils.executeOnMainThread(() => {
    try {
      TKUnit.assertTrue(Utils.isMainThread());
      done();
    } catch (e) {
      done(e);
    }
  });
}

export function test_dispatchToMainThread_Works(done: TKUnit.DoneCallback) {
  Utils.dispatchToMainThread(() => {
    try {
      TKUnit.assertTrue(Utils.isMainThread());
      done();
    } catch (e) {
      done(e);
    }
  });
}

export function test_mainThreadify_PassesArgs(done: TKUnit.DoneCallback) {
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
}

export function test_layout_DPI_and_MeasureSpec() {
  setPlatformInfo({ screen: { scale: 2 } });
  TKUnit.assertEqual(Utils.layout.toDevicePixels(50), 100);
  TKUnit.assertEqual(Utils.layout.toDeviceIndependentPixels(100), 50);
  const spec = Utils.layout.makeMeasureSpec(240, Utils.layout.AT_MOST);
  TKUnit.assertEqual(Utils.layout.getMeasureSpecMode(spec), Utils.layout.AT_MOST);
  TKUnit.assertEqual(Utils.layout.getMeasureSpecSize(spec), 240);
}

export function test_string_and_uri_helpers() {
  TKUnit.assertTrue(Utils.isFileOrResourcePath('~/images/icon.png'));
  TKUnit.assertTrue(Utils.isFileOrResourcePath('res://logo'));
  TKUnit.assertTrue(Utils.isDataURI('data:image/png;base64,AAAA'));
  TKUnit.assertEqual(Utils.convertString('42'), 42);
  TKUnit.assertEqual(Utils.convertString('true'), true);
  TKUnit.assertEqual(Utils.escapeRegexSymbols('a.b*c?'), 'a\\.b\\*c\\?');
}
