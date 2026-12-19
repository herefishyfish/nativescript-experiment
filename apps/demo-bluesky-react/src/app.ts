import { installGlobals } from '@ns-experiment/core';
import { runNativeScriptReactApp } from '@ns-experiment/react';
import { App } from './BlueskyApp.js';

installGlobals();

export { App };
export { VERIFY_TAG, type AndroidRuntimeBridge } from '@ns-experiment/react';

runNativeScriptReactApp(App, { backend: 'standard' });
