import { registerLegacyTestSuite } from '@ns-experiment/test-harness';
import * as legacySmokeTests from './legacy-smoke-tests.js';

registerLegacyTestSuite('apps/automated: legacy TKUnit smoke', legacySmokeTests);
