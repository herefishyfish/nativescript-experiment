import { describe, expect, it } from 'vitest';
import * as TKUnit from '../src/tk-unit.js';
import { createUnitTestRunnerConfig } from '../src/unit-test-runner.js';

describe('TKUnit assertion shim', () => {
  it('verifies truthy, boolean, equality, and nullability assertions', () => {
    TKUnit.assert(1);
    TKUnit.assertTrue(true);
    TKUnit.assertFalse(false);
    TKUnit.assertEqual(42, 42);
    TKUnit.assertNotEqual(42, 43);
    TKUnit.assertNull(null);
    TKUnit.assertNotNull('ok');
    TKUnit.assertUndefined(undefined);
    TKUnit.assertNotUndefined(0);
    TKUnit.assertDeepEqual({ a: [1, 2] }, { a: [1, 2] });
    TKUnit.assertArrayMatches([1, 2, 3], [1, 2, 3]);
    TKUnit.assertMatches('ns-experiment-0.1', /^ns-experiment-\d+\.\d+$/);
  });

  it('throws clear errors when assertions fail', () => {
    expect(() => TKUnit.assert(false, 'custom fail')).toThrow('custom fail');
    expect(() => TKUnit.assertTrue(1)).toThrow(/Expected true/);
    expect(() => TKUnit.assertFalse(0)).toThrow(/Expected false/);
    expect(() => TKUnit.assertEqual('a', 'b')).toThrow(/to equal/);
    expect(() => TKUnit.assertNotEqual('a', 'a')).toThrow(/not to equal/);
    expect(() => TKUnit.assertNull(undefined)).toThrow(/Expected null/);
    expect(() => TKUnit.assertNotNull(null)).toThrow(/Expected non-null/);
    expect(() => TKUnit.assertArrayMatches([1, 2], [1, 3])).toThrow(/index 1/);
  });

  it('validates assertThrows with exact string and RegExp error matchers', () => {
    TKUnit.assertThrows(
      () => {
        throw new Error('boom:42');
      },
      undefined,
      'boom:42',
    );
    TKUnit.assertThrows(
      () => {
        throw new Error('boom:42');
      },
      undefined,
      /^boom:\d+$/,
    );

    expect(() =>
      TKUnit.assertThrows(() => {
        return 'no error';
      }),
    ).toThrow(/Expected function to throw/);
  });

  it('polls waitUntilReady until condition becomes true or times out', async () => {
    let ready = false;
    setTimeout(() => {
      ready = true;
    }, 25);

    await TKUnit.waitUntilReady(() => ready, 1);
    expect(ready).toBe(true);

    await expect(
      TKUnit.waitUntilReady(() => false, 0.03, true),
    ).rejects.toThrow(/timed out/);
  });

  it('builds typed @nativescript/unit-test-runner config', () => {
    const config = createUnitTestRunnerConfig({
      testDir: 'apps/automated/tests',
      suites: ['legacy-smoke-tests'],
    });
    expect(config.runnerPackage).toBe('@nativescript/unit-test-runner');
    expect(config.platforms).toEqual([
      'ios',
      'android',
      'macos',
      'windows',
      'linux',
    ]);
  });
});

const lifecycleEvents: string[] = [];

TKUnit.registerLegacyTestSuite('TKUnit registerLegacyTestSuite bridge', {
  setUpModule() {
    lifecycleEvents.push('setUpModule');
  },
  setUp() {
    lifecycleEvents.push('setUp');
  },
  tearDown() {
    lifecycleEvents.push('tearDown');
  },
  tearDownModule() {
    lifecycleEvents.push('tearDownModule');
    expect(lifecycleEvents[0]).toBe('setUpModule');
    expect(lifecycleEvents.at(-1)).toBe('tearDownModule');
  },
  test_sync_case() {
    TKUnit.assertEqual(2 + 2, 4);
  },
  async test_promise_case() {
    await TKUnit.wait(0.005);
    TKUnit.assertTrue(TKUnit.time() >= 0);
  },
  test_callback_done_case(done: TKUnit.DoneCallback) {
    setTimeout(() => {
      TKUnit.assertNotNull('done-ok');
      done();
    }, 5);
  },
});
