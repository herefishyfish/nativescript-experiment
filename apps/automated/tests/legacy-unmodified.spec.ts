import { registerLegacyTestSuite } from '@ns-experiment/test-harness';

import * as colorCommonTests from './legacy-unmodified/color-tests-common.js';
import * as connectivityTests from './legacy-unmodified/connectivity-tests.js';
import * as consoleTests from './legacy-unmodified/console-tests.js';
import * as dialogsLegacyTests from './legacy-unmodified/dialogs-legacy-tests.js';
import * as fileSystemAccessTests from './legacy-unmodified/file-system-access-tests.js';
import * as observableArrayLegacyTests from './legacy-unmodified/observable-array-legacy-tests.js';
import * as observableLegacyTests from './legacy-unmodified/observable-legacy-tests.js';
import * as propertiesLegacyTests from './legacy-unmodified/properties-legacy-tests.js';
import * as traceErrorTests from './legacy-unmodified/trace-error-tests.js';
import * as traceTests from './legacy-unmodified/trace-tests.js';
import * as utilsLegacyTests from './legacy-unmodified/utils-legacy-tests.js';

registerLegacyTestSuite('legacy unmodified: color/color-tests-common', colorCommonTests);
registerLegacyTestSuite('legacy unmodified: connectivity/connectivity-tests', connectivityTests);
registerLegacyTestSuite('legacy unmodified: console/console-tests', consoleTests);
registerLegacyTestSuite('legacy unmodified: trace/trace-tests', traceTests);
registerLegacyTestSuite('legacy unmodified: trace/trace-error-tests', traceErrorTests);
registerLegacyTestSuite('legacy compat: data/observable-tests (passing subset)', observableLegacyTests);
registerLegacyTestSuite('legacy compat: data/observable-array-tests (passing subset)', observableArrayLegacyTests);
registerLegacyTestSuite('legacy compat: utils/utils-tests (passing subset)', utilsLegacyTests);
registerLegacyTestSuite('legacy compat: file-system-access-tests (passing subset)', fileSystemAccessTests);
registerLegacyTestSuite('legacy compat: ui/dialogs/dialog-tests (passing subset)', dialogsLegacyTests);
registerLegacyTestSuite('legacy compat: ui/core/properties', propertiesLegacyTests);
