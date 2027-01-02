import {
  registerPlatformConnectivityProvider,
  registerPlatformDialogAdapter,
  registerPlatformFileSystemBackend,
  registerPlatformSettingsBackend,
} from '@ns-experiment/core';
import {
  ANDROID_CONNECTIVITY_BRIDGE_CLASS,
  createAndroidConnectivityProvider,
  isAndroidConnectivityBridge,
  resolveAndroidConnectivityBridge,
  toConnectionTypeValue,
  type AndroidConnectivityBridge,
  type AndroidConnectivityCallbackCtor,
  type AndroidConnectivityCallbackImpl,
  type AndroidConnectivityOptions,
} from './connectivity.js';
import {
  ANDROID_DIALOGS_BRIDGE_CLASS,
  createAndroidDialogAdapter,
  isAndroidDialogsBridge,
  resolveAndroidDialogsBridge,
  type AndroidDialogCallbackCtor,
  type AndroidDialogCallbackImpl,
  type AndroidDialogOptions,
  type AndroidDialogsBridge,
} from './dialogs.js';
import {
  createAndroidFileSystemBackend,
  isAndroidPosixFsBridge,
  isAndroidSyncFsBridge,
  resolveAndroidPosixFsBridge,
  resolveAndroidSyncFsBridge,
  type AndroidFileSystemEntry,
  type AndroidFileSystemOptions,
  type AndroidPosixDirEntry,
  type AndroidPosixFsBridge,
  type AndroidPosixStat,
  type AndroidSyncFsBridge,
} from './file-system.js';
import {
  resolveAndroidActivity,
  resolveAndroidContext,
  type AndroidCoreGlobalScope,
} from './globals.js';
import {
  ANDROID_SETTINGS_BRIDGE_CLASS,
  createAndroidSettingsBackend,
  isAndroidSettingsBridge,
  resolveAndroidSettingsBridge,
  type AndroidSettingsBridge,
  type AndroidSettingsOptions,
} from './settings.js';

export {
  ANDROID_CONNECTIVITY_BRIDGE_CLASS,
  ANDROID_DIALOGS_BRIDGE_CLASS,
  ANDROID_SETTINGS_BRIDGE_CLASS,
  createAndroidConnectivityProvider,
  createAndroidDialogAdapter,
  createAndroidFileSystemBackend,
  createAndroidSettingsBackend,
  isAndroidConnectivityBridge,
  isAndroidDialogsBridge,
  isAndroidPosixFsBridge,
  isAndroidSettingsBridge,
  isAndroidSyncFsBridge,
  resolveAndroidActivity,
  resolveAndroidConnectivityBridge,
  resolveAndroidContext,
  resolveAndroidDialogsBridge,
  resolveAndroidPosixFsBridge,
  resolveAndroidSettingsBridge,
  resolveAndroidSyncFsBridge,
  toConnectionTypeValue,
  type AndroidConnectivityBridge,
  type AndroidConnectivityCallbackCtor,
  type AndroidConnectivityCallbackImpl,
  type AndroidConnectivityOptions,
  type AndroidCoreGlobalScope,
  type AndroidDialogCallbackCtor,
  type AndroidDialogCallbackImpl,
  type AndroidDialogOptions,
  type AndroidDialogsBridge,
  type AndroidFileSystemEntry,
  type AndroidFileSystemOptions,
  type AndroidPosixDirEntry,
  type AndroidPosixFsBridge,
  type AndroidPosixStat,
  type AndroidSettingsBridge,
  type AndroidSettingsOptions,
  type AndroidSyncFsBridge,
};

export interface InstallAndroidCorePlatformOptions {
  scope?: AndroidCoreGlobalScope | typeof globalThis | undefined;
  context?: unknown;
  activity?: unknown;
  connectivityBridge?: AndroidConnectivityBridge | undefined;
  settingsBridge?: AndroidSettingsBridge | undefined;
  dialogsBridge?: AndroidDialogsBridge | undefined;
  posixFsBridge?: AndroidPosixFsBridge | undefined;
  syncFsBridge?: AndroidSyncFsBridge | undefined;
}

/**
 * Installs all available Android native platform backends (`Connectivity`,
 * `ApplicationSettings`, `Dialogs`, and `FileSystem`) into `@ns-experiment/core`.
 *
 * Returns `true` if at least one Android native backend was detected and
 * registered, or `false` when running outside Android (leaving all core
 * fallbacks completely untouched).
 */
export function installAndroidCorePlatform(
  options: InstallAndroidCorePlatformOptions = {},
): boolean {
  let installedAny = false;

  const connectivity = createAndroidConnectivityProvider({
    scope: options.scope,
    context: options.context,
    bridge: options.connectivityBridge,
  });
  if (connectivity !== undefined) {
    registerPlatformConnectivityProvider(connectivity);
    installedAny = true;
  }

  const settings = createAndroidSettingsBackend({
    scope: options.scope,
    context: options.context,
    bridge: options.settingsBridge,
  });
  if (settings !== undefined) {
    registerPlatformSettingsBackend(settings);
    installedAny = true;
  }

  const dialogs = createAndroidDialogAdapter({
    scope: options.scope,
    activity: options.activity,
    bridge: options.dialogsBridge,
  });
  if (dialogs !== undefined) {
    registerPlatformDialogAdapter(dialogs);
    installedAny = true;
  }

  const fileSystem = createAndroidFileSystemBackend({
    scope: options.scope,
    posixBridge: options.posixFsBridge,
    syncBridge: options.syncFsBridge,
  });
  if (fileSystem !== undefined) {
    registerPlatformFileSystemBackend(fileSystem);
    installedAny = true;
  }

  return installedAny;
}

/**
 * Clears platform backend registrations installed by {@link installAndroidCorePlatform}.
 */
export function uninstallAndroidCorePlatform(): void {
  registerPlatformConnectivityProvider(null);
  registerPlatformSettingsBackend(null);
  registerPlatformDialogAdapter(null);
  registerPlatformFileSystemBackend(null);
}
