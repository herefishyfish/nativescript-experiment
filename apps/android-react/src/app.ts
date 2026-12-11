import { runNativeScriptReactApp } from '@ns-experiment/react';
import { App } from './app/App.js';

export { App };
export { VERIFY_TAG, type AndroidRuntimeBridge } from '@ns-experiment/react';

runNativeScriptReactApp(App);
