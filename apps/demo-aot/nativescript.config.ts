import type { NativeScriptConfig } from '@nativescript/core';
import '@nstudio/nativescript-compiler/config';

export default {
  id: 'org.nativescript.experiment.aot',
  appPath: 'src',
  appResourcesPath: 'App_Resources',
  bundler: 'vite',
  bundlerConfigPath: 'vite.config.ts',
  android: {
    v8Flags: '--expose_gc',
    markingMode: 'none',
  },
  release: {
    narrowKitKeeps: true,
  },
} as NativeScriptConfig;
