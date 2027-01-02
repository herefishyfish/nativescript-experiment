export type TestPlatformTarget = 'ios' | 'android' | 'macos' | 'windows' | 'linux';

export interface NativeScriptUnitTestRunnerConfig {
  readonly framework: 'jasmine' | 'mocha' | 'vitest-compat';
  readonly runnerPackage: '@nativescript/unit-test-runner';
  readonly testDir: string;
  readonly platforms: readonly TestPlatformTarget[];
  readonly headlessVitestShim: '@ns-experiment/test-harness/tk-unit';
  readonly suites: readonly string[];
}

export function createUnitTestRunnerConfig(options: {
  readonly testDir: string;
  readonly suites: readonly string[];
  readonly platforms?: readonly TestPlatformTarget[];
}): NativeScriptUnitTestRunnerConfig {
  return {
    framework: 'vitest-compat',
    runnerPackage: '@nativescript/unit-test-runner',
    testDir: options.testDir,
    platforms: options.platforms ?? ['ios', 'android', 'macos', 'windows', 'linux'],
    headlessVitestShim: '@ns-experiment/test-harness/tk-unit',
    suites: options.suites,
  };
}
