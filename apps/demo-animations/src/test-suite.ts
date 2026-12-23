/**
 * Live 50-Test Android Choreographer Harness Runner.
 * Aggregates modular test suites under `./tests/` and emits structured `NS_ANIMATIONS_DEMO` logs.
 */
import type { AnimationTestEnv, TestCaseResult } from './android-helpers.js';
import { COMPAT_TESTS } from './tests/compat-tests.js';
import { CORE_TESTS } from './tests/core-tests.js';
import { REALWORLD_TESTS } from './tests/realworld-tests.js';
import type { TestDef } from './tests/types.js';

declare const android: any;

export const ANIM_DEMO_TAG = 'NS_ANIMATIONS_DEMO';

const ALL_TESTS: readonly TestDef[] = [...CORE_TESTS, ...COMPAT_TESTS, ...REALWORLD_TESTS];

export const TOTAL_ANIMATION_TESTS = ALL_TESTS.length;

export async function runFullAnimationTestSuite(
  env: AnimationTestEnv,
  onProgress?: (result: TestCaseResult, completed: number, total: number) => void,
): Promise<{ passed: number; failed: number; totalMs: number; results: TestCaseResult[] }> {
  const log = (msg: string) => android.util.Log.i(ANIM_DEMO_TAG, msg);
  const suiteStart = Date.now();
  const results: TestCaseResult[] = [];
  let passed = 0;
  let failed = 0;

  for (let i = 0; i < ALL_TESTS.length; i++) {
    const def = ALL_TESTS[i]!;
    const t0 = Date.now();
    try {
      const detail = await def.run(env);
      const res: TestCaseResult = {
        index: i + 1,
        suite: def.suite,
        name: def.name,
        passed: true,
        durationMs: Date.now() - t0,
        detail,
      };
      passed++;
      results.push(res);
      log(
        `TEST_PASS [${res.index}/${ALL_TESTS.length}] (${res.suite}) ${res.name} (${res.durationMs}ms): ${res.detail}`,
      );
      onProgress?.(res, i + 1, ALL_TESTS.length);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const res: TestCaseResult = {
        index: i + 1,
        suite: def.suite,
        name: def.name,
        passed: false,
        durationMs: Date.now() - t0,
        detail: msg,
      };
      failed++;
      results.push(res);
      log(`TEST_FAIL [${res.index}/${ALL_TESTS.length}] (${res.suite}) ${res.name}: ${msg}`);
      onProgress?.(res, i + 1, ALL_TESTS.length);
    }
  }

  const totalMs = Date.now() - suiteStart;
  log(
    `SUMMARY passed=${passed} failed=${failed} total=${ALL_TESTS.length} elapsedMs=${totalMs} nativeEvents=${env.getNativeEventCount()} density=${env.density}`,
  );
  if (failed === 0) {
    log(`PASS ALL_CHECKS_COMPLETE (${passed}/${ALL_TESTS.length} in ${totalMs}ms)`);
  } else {
    const failedNames = results.filter((r) => !r.passed).map((r) => `${r.name}: ${r.detail}`);
    log(`FAIL failed=${failed} details=${JSON.stringify(failedNames)}`);
  }

  return { passed, failed, totalMs, results };
}
