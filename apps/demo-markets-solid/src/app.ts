import { installGlobals } from '@ns-experiment/core';
import { runNativeScriptSolidApp } from '@ns-experiment/solid';
import { MarketsApp } from './MarketsApp.js';

installGlobals();

export { MarketsApp };
export { VERIFY_TAG, type AndroidRuntimeBridge } from '@ns-experiment/solid';

runNativeScriptSolidApp(MarketsApp, { backend: 'standard' });
