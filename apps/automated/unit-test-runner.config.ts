import { createUnitTestRunnerConfig } from '@ns-experiment/test-harness/unit-test-runner';

export default createUnitTestRunnerConfig({
  testDir: 'apps/automated/tests',
  suites: [
    'legacy-smoke-tests',
    'application-tests',
    'utils-tests',
    'platform-tests',
    'trace-tests',
    'color-tests',
    'file-system-tests',
    'connectivity-tests',
    'observable-tests',
    'observable-array-tests',
    'view-lifecycle-tests',
    'builder-register-element-tests',
    'label-image-layout-tests',
  ],
});
