/**
 * Linux native platform backends for `@ns-experiment/core`:
 * - FileSystem (`globalThis.__nsPosixFs` -> POSIX / XDG -> memory fallback)
 * - Connectivity (`globalThis.__nsConnectivity` -> `/proc/net/route` + `/sys/class/net` + `AF_NETLINK`)
 * - ApplicationSettings (`globalThis.__nsAppSettings` -> XDG atomic `mkstemp`+`fsync`+`rename` store)
 * - Dialogs (`globalThis.__nsDialogs` -> GTK4 `GtkAlertDialog` & modal `GtkWindow`)
 *
 * ZERO top-level `node:*` imports; safe in Node, Linux desktop host, and headless runtimes.
 */

import {
  DialogStrings,
  connectionType,
  createMemoryFileSystemBackend,
  registerPlatformConnectivityProvider,
  registerPlatformDialogAdapter,
  registerPlatformFileSystemBackend,
  registerPlatformSettingsBackend,
  type ActionOptions,
  type AlertOptions,
  type ApplicationSettingsBackend,
  type ConfirmOptions,
  type ConnectionTypeChangedCallback,
  type ConnectionTypeValue,
  type ConnectivityProvider,
  type DialogAdapter,
  type FileSystemBackend,
  type LoginOptions,
  type LoginResult,
  type PromptOptions,
  type PromptResult,
} from '@ns-experiment/core';
import {
  createPosixFileSystemBackend,
  normalizeHostPath,
  type FileSystemEntry,
  type PosixFileSystemOptions,
} from '@ns-experiment/core/file-system';

export interface LinuxNativeConnectivityBridge {
  getConnectionType(): number;
  startMonitoring(callback: (nextType: number) => void): void;
  stopMonitoring(): void;
}

export interface LinuxNativeSettingsBridge {
  hasKey(key: string): boolean;
  getBoolean(key: string, defaultValue?: boolean): boolean | null | undefined;
  setBoolean(key: string, value: boolean): void;
  getString(key: string, defaultValue?: string): string | null | undefined;
  setString(key: string, value: string): void;
  getNumber(key: string, defaultValue?: number): number | null | undefined;
  setNumber(key: string, value: number): void;
  remove(key: string): void;
  clear(): void;
  flush?(): boolean;
  getAllKeys(): readonly string[];
}

export interface LinuxNativeDialogBridge {
  alert(options: AlertOptions): Promise<void> | void;
  confirm(options: ConfirmOptions): Promise<boolean> | boolean;
  prompt(options: PromptOptions): Promise<PromptResult> | PromptResult;
  action(options: ActionOptions): Promise<string> | string;
  login?(options: LoginOptions): Promise<LoginResult> | LoginResult;
}

export interface LinuxNativePosixFsBridge {
  readonly documentsPath: string;
  readonly externalDocumentsPath?: string | undefined;
  readonly tempPath: string;
  readonly currentAppPath: string;
  exists(targetPath: string): boolean;
  isFolder(targetPath: string): boolean;
  isFile(targetPath: string): boolean;
  ensureFolder(folderPath: string): void;
  ensureFile(filePath: string): void;
  readBytes(filePath: string): Uint8Array | ArrayBuffer | null | undefined;
  writeBytes(filePath: string, data: Uint8Array): void;
  appendBytes(filePath: string, data: Uint8Array): void;
  readText?(filePath: string, encoding?: string): string;
  writeText?(filePath: string, content: string, encoding?: string): void;
  appendText?(filePath: string, content: string, encoding?: string): void;
  copyFile(srcPath: string, destPath: string): void;
  rename(oldPath: string, newPath: string): void;
  remove(targetPath: string): void;
  clearFolder(folderPath: string): void;
  listEntries(folderPath: string): readonly FileSystemEntry[];
  getSize(filePath: string): number;
  getLastModified(targetPath: string): Date | number;
}

export interface LinuxConnectivityOptions {
  bridge?: LinuxNativeConnectivityBridge | null | undefined;
  fallbackConnectionType?: ConnectionTypeValue | undefined;
}

export interface LinuxSettingsOptions {
  bridge?: LinuxNativeSettingsBridge | null | undefined;
}

export interface LinuxDialogOptions {
  bridge?: LinuxNativeDialogBridge | null | undefined;
}

export interface LinuxFileSystemOptions extends PosixFileSystemOptions {
  bridge?: LinuxNativePosixFsBridge | null | undefined;
}

export interface LinuxCorePlatformOptions {
  connectivity?: LinuxConnectivityOptions | undefined;
  settings?: LinuxSettingsOptions | undefined;
  dialogs?: LinuxDialogOptions | undefined;
  fileSystem?: LinuxFileSystemOptions | undefined;
}

export interface LinuxCorePlatformInstallation {
  readonly connectivity: ConnectivityProvider;
  readonly settings: ApplicationSettingsBackend;
  readonly dialogs: DialogAdapter;
  readonly fileSystem: FileSystemBackend;
  readonly nativeBridges: {
    readonly connectivity: boolean;
    readonly settings: boolean;
    readonly dialogs: boolean;
    readonly fileSystem: boolean;
  };
  uninstall(): void;
}

interface DesktopDialogHostBridge {
  showDialog(options: {
    kind?: 'alert' | 'confirm';
    title?: string;
    message?: string;
    okButtonText?: string;
    cancelButtonText?: string;
  }): { confirmed: boolean; nativeShown: boolean; backend: string };
}

const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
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

function isLinuxNativeConnectivityBridge(value: unknown): value is LinuxNativeConnectivityBridge {
  if (!isObjectRecord(value)) return false;
  return (
    typeof value['getConnectionType'] === 'function' &&
    typeof value['startMonitoring'] === 'function' &&
    typeof value['stopMonitoring'] === 'function'
  );
}

function isLinuxNativeSettingsBridge(value: unknown): value is LinuxNativeSettingsBridge {
  if (!isObjectRecord(value)) return false;
  return (
    typeof value['hasKey'] === 'function' &&
    typeof value['getBoolean'] === 'function' &&
    typeof value['setBoolean'] === 'function' &&
    typeof value['getString'] === 'function' &&
    typeof value['setString'] === 'function' &&
    typeof value['getNumber'] === 'function' &&
    typeof value['setNumber'] === 'function' &&
    typeof value['remove'] === 'function' &&
    typeof value['clear'] === 'function' &&
    typeof value['getAllKeys'] === 'function'
  );
}

function isLinuxNativeDialogBridge(value: unknown): value is LinuxNativeDialogBridge {
  if (!isObjectRecord(value)) return false;
  return (
    typeof value['alert'] === 'function' &&
    typeof value['confirm'] === 'function' &&
    typeof value['prompt'] === 'function' &&
    typeof value['action'] === 'function' &&
    (value['login'] === undefined || typeof value['login'] === 'function')
  );
}

function isLinuxNativePosixFsBridge(value: unknown): value is LinuxNativePosixFsBridge {
  if (!isObjectRecord(value)) return false;
  return (
    typeof value['documentsPath'] === 'string' &&
    typeof value['tempPath'] === 'string' &&
    typeof value['currentAppPath'] === 'string' &&
    typeof value['exists'] === 'function' &&
    typeof value['isFolder'] === 'function' &&
    typeof value['isFile'] === 'function' &&
    typeof value['ensureFolder'] === 'function' &&
    typeof value['ensureFile'] === 'function' &&
    typeof value['readBytes'] === 'function' &&
    typeof value['writeBytes'] === 'function' &&
    typeof value['appendBytes'] === 'function' &&
    typeof value['copyFile'] === 'function' &&
    typeof value['rename'] === 'function' &&
    typeof value['remove'] === 'function' &&
    typeof value['clearFolder'] === 'function' &&
    typeof value['listEntries'] === 'function' &&
    typeof value['getSize'] === 'function' &&
    typeof value['getLastModified'] === 'function'
  );
}

function isDesktopDialogHostBridge(value: unknown): value is DesktopDialogHostBridge {
  return isObjectRecord(value) && typeof value['showDialog'] === 'function';
}

export function resolveLinuxConnectivityBridge(
  scope: object = globalThis,
): LinuxNativeConnectivityBridge | null {
  const raw: unknown = Reflect.get(scope, '__nsConnectivity');
  return isLinuxNativeConnectivityBridge(raw) ? raw : null;
}

export function resolveLinuxSettingsBridge(
  scope: object = globalThis,
): LinuxNativeSettingsBridge | null {
  const raw: unknown = Reflect.get(scope, '__nsAppSettings');
  return isLinuxNativeSettingsBridge(raw) ? raw : null;
}

export function resolveLinuxDialogsBridge(
  scope: object = globalThis,
): LinuxNativeDialogBridge | null {
  const raw: unknown = Reflect.get(scope, '__nsDialogs');
  return isLinuxNativeDialogBridge(raw) ? raw : null;
}

export function resolveLinuxPosixFsBridge(
  scope: object = globalThis,
): LinuxNativePosixFsBridge | null {
  const raw: unknown = Reflect.get(scope, '__nsPosixFs');
  return isLinuxNativePosixFsBridge(raw) ? raw : null;
}

export function createLinuxConnectivityProvider(
  options: LinuxConnectivityOptions = {},
): ConnectivityProvider {
  const bridge =
    options.bridge !== undefined ? options.bridge : resolveLinuxConnectivityBridge();

  if (bridge !== null) {
    return {
      getConnectionType(): ConnectionTypeValue {
        return normalizeConnectionType(bridge.getConnectionType());
      },
      startMonitoring(callback: ConnectionTypeChangedCallback): void {
        bridge.startMonitoring((nextRaw) => {
          callback(normalizeConnectionType(nextRaw));
        });
      },
      stopMonitoring(): void {
        bridge.stopMonitoring();
      },
    };
  }

  const fallbackType: ConnectionTypeValue =
    options.fallbackConnectionType ?? connectionType.none;
  let activeCallback: ConnectionTypeChangedCallback | null = null;

  return {
    getConnectionType(): ConnectionTypeValue {
      return fallbackType;
    },
    startMonitoring(callback: ConnectionTypeChangedCallback): void {
      activeCallback = callback;
    },
    stopMonitoring(): void {
      activeCallback = null;
      void activeCallback;
    },
  };
}

export function createLinuxSettingsBackend(
  options: LinuxSettingsOptions = {},
): ApplicationSettingsBackend {
  const bridge = options.bridge !== undefined ? options.bridge : resolveLinuxSettingsBridge();

  if (bridge !== null) {
    return {
      hasKey(key: string): boolean {
        return Boolean(bridge.hasKey(key));
      },
      getBoolean(key: string, defaultValue?: boolean): boolean | undefined {
        const val = bridge.getBoolean(key, defaultValue);
        return val === null || val === undefined ? defaultValue : Boolean(val);
      },
      setBoolean(key: string, value: boolean): void {
        bridge.setBoolean(key, value);
      },
      getString(key: string, defaultValue?: string): string | undefined {
        const val = bridge.getString(key, defaultValue);
        return val === null || val === undefined ? defaultValue : String(val);
      },
      setString(key: string, value: string): void {
        bridge.setString(key, value);
      },
      getNumber(key: string, defaultValue?: number): number | undefined {
        const val = bridge.getNumber(key, defaultValue);
        return val === null || val === undefined ? defaultValue : Number(val);
      },
      setNumber(key: string, value: number): void {
        bridge.setNumber(key, value);
      },
      remove(key: string): void {
        bridge.remove(key);
      },
      clear(): void {
        bridge.clear();
      },
      flush(): boolean {
        return typeof bridge.flush === 'function' ? Boolean(bridge.flush()) : true;
      },
      getAllKeys(): string[] {
        return Array.from(bridge.getAllKeys(), (k) => String(k));
      },
    };
  }

  const fallbackStore = new Map<string, boolean | string | number>();

  return {
    hasKey(key: string): boolean {
      return fallbackStore.has(key);
    },
    getBoolean(key: string, defaultValue?: boolean): boolean | undefined {
      return fallbackStore.has(key) ? Boolean(fallbackStore.get(key)) : defaultValue;
    },
    setBoolean(key: string, value: boolean): void {
      fallbackStore.set(key, value);
    },
    getString(key: string, defaultValue?: string): string | undefined {
      return fallbackStore.has(key) ? String(fallbackStore.get(key)) : defaultValue;
    },
    setString(key: string, value: string): void {
      fallbackStore.set(key, value);
    },
    getNumber(key: string, defaultValue?: number): number | undefined {
      return fallbackStore.has(key) ? Number(fallbackStore.get(key)) : defaultValue;
    },
    setNumber(key: string, value: number): void {
      fallbackStore.set(key, value);
    },
    remove(key: string): void {
      fallbackStore.delete(key);
    },
    clear(): void {
      fallbackStore.clear();
    },
    flush(): boolean {
      return true;
    },
    getAllKeys(): string[] {
      return Array.from(fallbackStore.keys());
    },
  };
}

export function createLinuxDialogAdapter(options: LinuxDialogOptions = {}): DialogAdapter {
  const bridge = options.bridge !== undefined ? options.bridge : resolveLinuxDialogsBridge();

  if (bridge !== null) {
    return {
      async alert(opts: AlertOptions): Promise<void> {
        await bridge.alert({
          ...opts,
          title: opts.title ?? DialogStrings.ALERT,
          message: opts.message ?? '',
          okButtonText: opts.okButtonText ?? DialogStrings.OK,
        });
      },
      async confirm(opts: ConfirmOptions): Promise<boolean> {
        const res = await bridge.confirm({
          ...opts,
          title: opts.title ?? DialogStrings.CONFIRM,
          message: opts.message ?? '',
          okButtonText: opts.okButtonText ?? DialogStrings.OK,
          cancelButtonText: opts.cancelButtonText ?? DialogStrings.CANCEL,
        });
        return Boolean(res);
      },
      async prompt(opts: PromptOptions): Promise<PromptResult> {
        const res = await bridge.prompt({
          ...opts,
          title: opts.title ?? DialogStrings.PROMPT,
          message: opts.message ?? '',
          defaultText: opts.defaultText ?? '',
          okButtonText: opts.okButtonText ?? DialogStrings.OK,
          cancelButtonText: opts.cancelButtonText ?? DialogStrings.CANCEL,
        });
        return {
          result: Boolean(res.result),
          text: String(res.text ?? ''),
        };
      },
      async login(opts: LoginOptions): Promise<LoginResult> {
        const normalizedUser = opts.userName ?? opts.username ?? '';
        const normalizedPass = opts.password ?? '';
        if (typeof bridge.login !== 'function') {
          return { result: false, userName: normalizedUser, password: normalizedPass };
        }
        const res = await bridge.login({
          ...opts,
          title: opts.title ?? DialogStrings.LOGIN,
          message: opts.message ?? '',
          userName: normalizedUser,
          password: normalizedPass,
          okButtonText: opts.okButtonText ?? DialogStrings.OK,
          cancelButtonText: opts.cancelButtonText ?? DialogStrings.CANCEL,
        });
        return {
          result: Boolean(res.result),
          userName: String(res.userName ?? ''),
          password: String(res.password ?? ''),
        };
      },
      async action(opts: ActionOptions): Promise<string> {
        const cancelText = opts.cancelButtonText ?? DialogStrings.CANCEL;
        const selected = await bridge.action({
          ...opts,
          title: opts.title ?? '',
          message: opts.message ?? '',
          cancelButtonText: cancelText,
          actions: opts.actions ?? [],
        });
        return typeof selected === 'string' && selected.length > 0 ? selected : cancelText;
      },
    };
  }

  return {
    async alert(opts: AlertOptions): Promise<void> {
      const desktop: unknown = Reflect.get(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL);
      if (isDesktopDialogHostBridge(desktop)) {
        desktop.showDialog({
          kind: 'alert',
          title: opts.title ?? DialogStrings.ALERT,
          message: opts.message ?? '',
          okButtonText: opts.okButtonText ?? DialogStrings.OK,
        });
      }
    },
    async confirm(opts: ConfirmOptions): Promise<boolean> {
      const desktop: unknown = Reflect.get(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL);
      if (isDesktopDialogHostBridge(desktop)) {
        const res = desktop.showDialog({
          kind: 'confirm',
          title: opts.title ?? DialogStrings.CONFIRM,
          message: opts.message ?? '',
          okButtonText: opts.okButtonText ?? DialogStrings.OK,
          cancelButtonText: opts.cancelButtonText ?? DialogStrings.CANCEL,
        });
        return Boolean(res.confirmed);
      }
      return false;
    },
    async prompt(opts: PromptOptions): Promise<PromptResult> {
      return { result: false, text: opts.defaultText ?? '' };
    },
    async login(opts: LoginOptions): Promise<LoginResult> {
      return {
        result: false,
        userName: opts.userName ?? opts.username ?? '',
        password: opts.password ?? '',
      };
    },
    async action(opts: ActionOptions): Promise<string> {
      return opts.cancelButtonText ?? DialogStrings.CANCEL;
    },
  };
}

function wrapLinuxPosixFsBridge(bridge: LinuxNativePosixFsBridge): FileSystemBackend {
  const documentsPath = normalizeHostPath(bridge.documentsPath);
  const externalDocumentsPath = normalizeHostPath(
    bridge.externalDocumentsPath ?? bridge.documentsPath,
  );
  const tempPath = normalizeHostPath(bridge.tempPath);
  const currentAppPath = normalizeHostPath(bridge.currentAppPath);

  const backend: FileSystemBackend = {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      return Boolean(bridge.exists(normalizeHostPath(targetPath)));
    },
    isFolder(targetPath: string): boolean {
      return Boolean(bridge.isFolder(normalizeHostPath(targetPath)));
    },
    isFile(targetPath: string): boolean {
      return Boolean(bridge.isFile(normalizeHostPath(targetPath)));
    },
    ensureFolder(folderPath: string): void {
      bridge.ensureFolder(normalizeHostPath(folderPath));
    },
    ensureFile(filePath: string): void {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.ensureFile(norm);
    },
    readBytes(filePath: string): Uint8Array {
      const norm = normalizeHostPath(filePath);
      if (!bridge.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      const raw = bridge.readBytes(norm);
      if (raw instanceof Uint8Array) {
        return raw.slice();
      }
      if (raw instanceof ArrayBuffer) {
        return new Uint8Array(raw).slice();
      }
      throw new Error(`File not found: ${norm}`);
    },
    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeBytes(norm, data);
    },
    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.appendBytes(norm, data);
    },
    copyFile(srcPath: string, destPath: string): void {
      bridge.copyFile(normalizeHostPath(srcPath), normalizeHostPath(destPath));
    },
    rename(oldPath: string, newPath: string): void {
      bridge.rename(normalizeHostPath(oldPath), normalizeHostPath(newPath));
    },
    remove(targetPath: string): void {
      bridge.remove(normalizeHostPath(targetPath));
    },
    clearFolder(folderPath: string): void {
      bridge.clearFolder(normalizeHostPath(folderPath));
    },
    listEntries(folderPath: string): FileSystemEntry[] {
      return Array.from(bridge.listEntries(normalizeHostPath(folderPath)), (entry) => ({
        name: String(entry.name),
        path: normalizeHostPath(entry.path),
        isFolder: Boolean(entry.isFolder),
      }));
    },
    getSize(filePath: string): number {
      return Number(bridge.getSize(normalizeHostPath(filePath)));
    },
    getLastModified(targetPath: string): Date {
      const raw = bridge.getLastModified(normalizeHostPath(targetPath));
      return raw instanceof Date ? raw : new Date(Number(raw));
    },
  };

  if (typeof bridge.readText === 'function') {
    const readTextFn = bridge.readText.bind(bridge);
    backend.readText = (filePath: string, encoding = 'utf-8'): string => {
      const norm = normalizeHostPath(filePath);
      if (!bridge.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      return readTextFn(norm, encoding);
    };
  }
  if (typeof bridge.writeText === 'function') {
    const writeTextFn = bridge.writeText.bind(bridge);
    backend.writeText = (filePath: string, content: string, encoding = 'utf-8'): void => {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      writeTextFn(norm, content, encoding);
    };
  }
  if (typeof bridge.appendText === 'function') {
    const appendTextFn = bridge.appendText.bind(bridge);
    backend.appendText = (filePath: string, content: string, encoding = 'utf-8'): void => {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      appendTextFn(norm, content, encoding);
    };
  }

  return backend;
}

export function createLinuxFileSystemBackend(
  options: LinuxFileSystemOptions = {},
): FileSystemBackend {
  const bridge = options.bridge !== undefined ? options.bridge : resolveLinuxPosixFsBridge();
  if (bridge !== null) {
    return wrapLinuxPosixFsBridge(bridge);
  }

  const posixFallback = createPosixFileSystemBackend(options);
  if (posixFallback !== null) {
    return posixFallback;
  }

  return createMemoryFileSystemBackend();
}

export function installLinuxCorePlatform(
  options: LinuxCorePlatformOptions = {},
): LinuxCorePlatformInstallation {
  const hasNativeConn =
    options.connectivity?.bridge !== undefined
      ? options.connectivity.bridge !== null
      : resolveLinuxConnectivityBridge() !== null;
  const hasNativeSettings =
    options.settings?.bridge !== undefined
      ? options.settings.bridge !== null
      : resolveLinuxSettingsBridge() !== null;
  const hasNativeDialogs =
    options.dialogs?.bridge !== undefined
      ? options.dialogs.bridge !== null
      : resolveLinuxDialogsBridge() !== null;
  const hasNativeFs =
    options.fileSystem?.bridge !== undefined
      ? options.fileSystem.bridge !== null
      : resolveLinuxPosixFsBridge() !== null;

  const connectivity = createLinuxConnectivityProvider(options.connectivity);
  const settings = createLinuxSettingsBackend(options.settings);
  const dialogs = createLinuxDialogAdapter(options.dialogs);
  const fileSystem = createLinuxFileSystemBackend(options.fileSystem);

  registerPlatformConnectivityProvider(connectivity);
  registerPlatformSettingsBackend(settings);
  registerPlatformDialogAdapter(dialogs);
  registerPlatformFileSystemBackend(fileSystem);

  return {
    connectivity,
    settings,
    dialogs,
    fileSystem,
    nativeBridges: {
      connectivity: hasNativeConn,
      settings: hasNativeSettings,
      dialogs: hasNativeDialogs,
      fileSystem: hasNativeFs,
    },
    uninstall(): void {
      registerPlatformConnectivityProvider(null);
      registerPlatformSettingsBackend(null);
      registerPlatformDialogAdapter(null);
      registerPlatformFileSystemBackend(null);
    },
  };
}
