import { registerLegacyTestSuite } from '@ns-experiment/test-harness';

import * as applicationTests from './application-tests.js';
import * as builderRegisterElementTests from './builder-register-element-tests.js';
import * as colorTests from './color-tests.js';
import * as connectivityTests from './connectivity-tests.js';
import * as fileSystemTests from './file-system-tests.js';
import * as labelImageLayoutTests from './label-image-layout-tests.js';
import * as ns92ParityTests from './ns-9-2-parity-tests.js';
import * as observableArrayTests from './observable-array-tests.js';
import * as observableTests from './observable-tests.js';
import * as platformTests from './platform-tests.js';
import * as traceTests from './trace-tests.js';
import * as utilsTests from './utils-tests.js';
import * as viewLifecycleTests from './view-lifecycle-tests.js';

registerLegacyTestSuite('apps/automated: application-tests', applicationTests);
registerLegacyTestSuite('apps/automated: utils-tests', utilsTests);
registerLegacyTestSuite('apps/automated: platform-tests', platformTests);
registerLegacyTestSuite('apps/automated: trace-tests', traceTests);
registerLegacyTestSuite('apps/automated: color-tests', colorTests);
registerLegacyTestSuite('apps/automated: file-system-tests', fileSystemTests);
registerLegacyTestSuite('apps/automated: connectivity-tests', connectivityTests);
registerLegacyTestSuite('apps/automated: observable-tests', observableTests);
registerLegacyTestSuite('apps/automated: observable-array-tests', observableArrayTests);
registerLegacyTestSuite('apps/automated: view-lifecycle-tests', viewLifecycleTests);
registerLegacyTestSuite(
  'apps/automated: builder-register-element-tests',
  builderRegisterElementTests,
);
registerLegacyTestSuite('apps/automated: label-image-layout-tests', labelImageLayoutTests);
registerLegacyTestSuite('apps/automated: ns-9-2-parity-tests', ns92ParityTests);
