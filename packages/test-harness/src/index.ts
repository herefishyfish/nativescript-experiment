export * as TKUnit from './tk-unit.js';
export {
  registerLegacyTestSuite,
  type LegacyLifecycleHook,
  type LegacyTestFn,
  type LegacyTestModule,
} from './tk-unit.js';
export {
  createNsVitestConfig,
  type NsVitestConfigOptions,
} from './vitest-preset.js';
export {
  createUnitTestRunnerConfig,
  type NativeScriptUnitTestRunnerConfig,
  type TestPlatformTarget,
} from './unit-test-runner.js';
