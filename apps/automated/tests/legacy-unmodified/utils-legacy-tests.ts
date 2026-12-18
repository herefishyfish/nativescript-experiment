// Passing real legacy tests from @nativescript/core: apps/automated/src/utils/utils-tests.ts
// Skipped upstream test: test_releaseNativeObject_canBeCalledWithNativeObject (requires Android java.lang.Object / iOS NSObject).
import * as TKUnit from '../tk-unit';
import { Utils } from '@nativescript/core';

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
