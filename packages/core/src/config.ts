/**
 * `@nativescript/core` configuration types (`nativescript.config.ts`).
 */

export type BundlerType = 'webpack' | 'vite';

export type UncaughtErrorPolicy = 'report' | 'throw';

export interface IConfigEmbed {
  [key: string]: unknown;
}

export interface IAndroidConfig {
  v8Flags?: string | undefined;
  markingMode?: string | undefined;
  codeCache?: boolean | undefined;
  maxLogcatObjectSize?: number | undefined;
  forceLog?: boolean | undefined;
  discardUncaughtJsExceptions?: boolean | undefined;
  suppressCallJSMethodExceptions?: boolean | undefined;
  enableLineBreakpoints?: boolean | undefined;
  handleTimeZoneChanges?: boolean | undefined;
  requireModules?: string[] | undefined;
  [key: string]: unknown;
}

export interface IIOSConfig {
  discardUncaughtJsExceptions?: boolean | undefined;
  SPMPackages?: unknown[] | undefined;
  NativeSource?: unknown[] | undefined;
  [key: string]: unknown;
}

export interface IWindowsConfig {
  window?: {
    title?: string | undefined;
    width?: number | undefined;
    height?: number | undefined;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface ILinuxConfig {
  window?: {
    title?: string | undefined;
    width?: number | undefined;
    height?: number | undefined;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface NativeScriptConfig {
  id?: string | undefined;
  main?: string | undefined;
  appPath?: string | undefined;
  appResourcesPath?: string | undefined;
  shared?: boolean | undefined;
  previewAppSchema?: string | undefined;
  overridePods?: string | undefined;
  projectName?: string | undefined;
  embed?: IConfigEmbed | undefined;
  webpackConfigPath?: string | undefined;
  bundlerConfigPath?: string | undefined;
  bundler?: BundlerType | undefined;
  logScriptLoading?: boolean | undefined;
  showErrorDisplay?: boolean | undefined;
  uncaughtErrorPolicy?: UncaughtErrorPolicy | undefined;
  discardUncaughtJsExceptions?: boolean | undefined;
  profiling?: string | undefined;
  cssParser?: string | undefined;
  ios?: IIOSConfig | undefined;
  android?: IAndroidConfig | undefined;
  windows?: IWindowsConfig | undefined;
  linux?: ILinuxConfig | undefined;
  cli?: Record<string, unknown> | undefined;
  useLegacyWorkflow?: boolean | undefined;
  [key: string]: unknown;
}
