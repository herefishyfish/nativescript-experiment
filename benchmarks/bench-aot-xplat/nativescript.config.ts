import type { NativeScriptConfig } from '@nativescript/core';
import '@nstudio/nativescript-compiler/config';

export default {
  id: 'org.nativescript.benchaotxplat',
  appPath: 'app',
  appResourcesPath: 'App_Resources',
  bundler: 'vite',
  bundlerConfigPath: 'vite.config.mjs',
  release: {
    narrowKitKeeps: true,
  },
} as NativeScriptConfig;
