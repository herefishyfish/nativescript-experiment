/**
 * `@ns-experiment/core-ios`
 *
 * iOS native backends for `@ns-experiment/core`:
 * - Connectivity (`Network.NWPathMonitor` via `NsIOSConnectivity`)
 * - ApplicationSettings (`Foundation.UserDefaults` via `NsIOSSettings`)
 * - Dialogs (`UIKit.UIAlertController` via `NsIOSDialogs`)
 * - FileSystem (`Foundation.FileManager` via `NsIOSFileSystem`)
 *
 * Bundle-safe: zero `node:*` imports. On non-iOS hosts where native Swift
 * bridges are absent, factory functions return `null` and
 * `installIOSCorePlatform()` leaves `@ns-experiment/core` fallbacks intact.
 */

import {
  connectionType,
  registerPlatformConnectivityProvider,
  registerPlatformDialogAdapter,
  registerPlatformFileSystemBackend,
  registerPlatformSettingsBackend,
  type ApplicationSettingsBackend,
  type ConnectionTypeChangedCallback,
  type ConnectionTypeValue,
  type ConnectivityProvider,
  type DialogAdapter,
  type FileSystemBackend,
} from '@ns-experiment/core';
import {
  isIOSCoreAvailable,
  resolveIOSConnectivityBridge,
  resolveIOSDialogsBridge,
  resolveIOSFileSystemBridge,
  resolveIOSSettingsBridge,
  toStringArray,
  unwrapBoxedBoolean,
  unwrapBoxedNumber,
  type IOSConnectivityNativeBridge,
  type IOSCoreGlobalScope,
  type IOSCoreNativeBindings,
  type IOSDialogsNativeBridge,
  type IOSFileSystemNativeBridge,
  type IOSSettingsNativeBridge,
} from './bridges.js';
import { createIOSDialogAdapter } from './dialogs.js';
import { createIOSFileSystemBackend, type IOSFileSystemEntry } from './file-system.js';

export {
  createIOSDialogAdapter,
  createIOSFileSystemBackend,
  isIOSCoreAvailable,
  resolveIOSConnectivityBridge,
  resolveIOSDialogsBridge,
  resolveIOSFileSystemBridge,
  resolveIOSSettingsBridge,
  type IOSConnectivityNativeBridge,
  type IOSCoreGlobalScope,
  type IOSCoreNativeBindings,
  type IOSDialogsNativeBridge,
  type IOSFileSystemEntry,
  type IOSFileSystemNativeBridge,
  type IOSSettingsNativeBridge,
};

export interface CoreIOSMetadata {
  readonly packageName: '@ns-experiment/core-ios';
  readonly platform: 'ios';
  readonly podName: 'NsCoreIOS';
  readonly podspecName: 'NsCoreIOS.podspec';
  readonly frameworks: readonly ['Foundation', 'UIKit', 'Network'];
  readonly nativeClasses: {
    readonly connectivity: 'NsIOSConnectivity';
    readonly settings: 'NsIOSSettings';
    readonly dialogs: 'NsIOSDialogs';
    readonly fileSystem: 'NsIOSFileSystem';
  };
}

export const CORE_IOS_METADATA: CoreIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/core-ios',
  platform: 'ios',
  podName: 'NsCoreIOS',
  podspecName: 'NsCoreIOS.podspec',
  frameworks: Object.freeze(['Foundation', 'UIKit', 'Network'] as const),
  nativeClasses: Object.freeze({
    connectivity: 'NsIOSConnectivity',
    settings: 'NsIOSSettings',
    dialogs: 'NsIOSDialogs',
    fileSystem: 'NsIOSFileSystem',
  } as const),
});

export interface InstallIOSCorePlatformOptions {
  readonly bindings?: IOSCoreNativeBindings | undefined;
  readonly scope?: IOSCoreGlobalScope | typeof globalThis | undefined;
}

export interface InstallIOSCorePlatformResult {
  readonly installed: boolean;
  readonly connectivity: ConnectivityProvider | null;
  readonly settings: ApplicationSettingsBackend | null;
  readonly dialogs: DialogAdapter | null;
  readonly fileSystem: FileSystemBackend | null;
}

function normalizeConnectionType(raw: unknown): ConnectionTypeValue {
  switch (Number(raw)) {
    case connectionType.wifi:
      return connectionType.wifi;
    case connectionType.mobile:
      return connectionType.mobile;
    case connectionType.ethernet:
      return connectionType.ethernet;
    case connectionType.bluetooth:
      return connectionType.bluetooth;
    case connectionType.vpn:
      return connectionType.vpn;
    default:
      return connectionType.none;
  }
}

export function createIOSConnectivityProvider(
  bridge?: IOSConnectivityNativeBridge,
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): ConnectivityProvider | null {
  const native = bridge ?? resolveIOSConnectivityBridge(scope);
  if (!native) {
    return null;
  }

  return {
    getConnectionType(): ConnectionTypeValue {
      return normalizeConnectionType(native.getConnectionType());
    },
    startMonitoring(callback: ConnectionTypeChangedCallback): void {
      native.startMonitoring((nextRaw: number) => {
        callback(normalizeConnectionType(nextRaw));
      });
    },
    stopMonitoring(): void {
      native.stopMonitoring();
    },
  };
}

export function createIOSSettingsBackend(
  bridge?: IOSSettingsNativeBridge,
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): ApplicationSettingsBackend | null {
  const native = bridge ?? resolveIOSSettingsBridge(scope);
  if (!native) {
    return null;
  }

  return {
    hasKey(key: string): boolean {
      return Boolean(native.hasKey(key));
    },
    getBoolean(key: string, defaultValue?: boolean): boolean | undefined {
      if (!native.hasKey(key)) {
        return defaultValue;
      }
      const val = unwrapBoxedBoolean(native.getBoolean(key));
      return val === undefined ? defaultValue : val;
    },
    setBoolean(key: string, value: boolean): void {
      const fn = native.setBoolean ?? native.setBooleanValue;
      fn?.call(native, key, value);
    },
    getString(key: string, defaultValue?: string): string | undefined {
      if (!native.hasKey(key)) {
        return defaultValue;
      }
      const val = native.getString(key);
      return val === null || val === undefined ? defaultValue : String(val);
    },
    setString(key: string, value: string): void {
      const fn = native.setString ?? native.setStringValue;
      fn?.call(native, key, value);
    },
    getNumber(key: string, defaultValue?: number): number | undefined {
      if (!native.hasKey(key)) {
        return defaultValue;
      }
      const val = unwrapBoxedNumber(native.getNumber(key));
      return val === undefined ? defaultValue : val;
    },
    setNumber(key: string, value: number): void {
      const fn = native.setNumber ?? native.setNumberValue;
      fn?.call(native, key, value);
    },
    remove(key: string): void {
      native.remove(key);
    },
    clear(): void {
      native.clear();
    },
    flush(): boolean {
      return typeof native.flush === 'function' ? Boolean(native.flush()) : true;
    },
    getAllKeys(): string[] {
      return toStringArray(native.getAllKeys());
    },
  };
}

/**
 * Installs all available iOS core backends (`Connectivity`, `ApplicationSettings`,
 * `Dialogs`, `FileSystem`) into `@ns-experiment/core` using its platform-first
 * registration hooks. On non-iOS hosts where no native bridges are present,
 * this is a graceful no-op leaving `@ns-experiment/core` fallbacks intact.
 */
export function installIOSCorePlatform(
  options: InstallIOSCorePlatformOptions = {},
): InstallIOSCorePlatformResult {
  const scope = options.scope ?? globalThis;
  const bindings = options.bindings;

  const connectivity = createIOSConnectivityProvider(bindings?.connectivity, scope);
  if (connectivity !== null) {
    registerPlatformConnectivityProvider(connectivity);
  }

  const settings = createIOSSettingsBackend(bindings?.settings, scope);
  if (settings !== null) {
    registerPlatformSettingsBackend(settings);
  }

  const dialogs = createIOSDialogAdapter(bindings?.dialogs, scope);
  if (dialogs !== null) {
    registerPlatformDialogAdapter(dialogs);
  }

  const fileSystem = createIOSFileSystemBackend(bindings?.fileSystem, scope);
  if (fileSystem !== null) {
    registerPlatformFileSystemBackend(fileSystem);
  }

  return {
    installed:
      connectivity !== null || settings !== null || dialogs !== null || fileSystem !== null,
    connectivity,
    settings,
    dialogs,
    fileSystem,
  };
}

/**
 * Unregisters all platform core backends registered by `installIOSCorePlatform()`.
 */
export function uninstallIOSCorePlatform(): void {
  registerPlatformConnectivityProvider(null);
  registerPlatformSettingsBackend(null);
  registerPlatformDialogAdapter(null);
  registerPlatformFileSystemBackend(null);
}
