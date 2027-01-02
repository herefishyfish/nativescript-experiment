/**
 * `@ns-experiment/core-windows` — Windows native platform adapters for
 * `@ns-experiment/core` (`FileSystem`, `Connectivity`, `ApplicationSettings`, `Dialogs`).
 *
 * Bridges directly to the C++20 Win32 / WinUI 3 native services registered on
 * `globalThis` (`__nsWinFs`, `__nsConnectivity`, `__nsAppSettings`, `__nsDialogs`)
 * with ZERO top-level `node:*` imports, ZERO WinRT UI-thread spin deadlocks, and
 * strict zero-focus-steal guards for headless / automated runs.
 */

import {
  DialogStrings,
  connectionType,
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
  normalizeHostPath,
  type FileSystemEntry,
} from '@ns-experiment/core/file-system';

export const WINDOWS_CORE_PACKAGE_NAME = '@ns-experiment/core-windows' as const;

export interface WindowsNativeFsBridge {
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
  listEntries(folderPath: string): FileSystemEntry[];
  getSize(filePath: string): number;
  getLastModified(targetPath: string): Date | number;
}

export interface WindowsNativeConnectivityBridge {
  getConnectionType(): number;
  startMonitoring(callback: ConnectionTypeChangedCallback): void;
  stopMonitoring(): void;
}

export interface WindowsNativeSettingsBridge {
  hasKey(key: string): boolean;
  getBoolean(key: string, defaultValue?: boolean): boolean | undefined;
  setBoolean(key: string, value: boolean): void;
  getString(key: string, defaultValue?: string): string | undefined;
  setString(key: string, value: string): void;
  getNumber(key: string, defaultValue?: number): number | undefined;
  setNumber(key: string, value: number): void;
  remove(key: string): void;
  clear(): void;
  flush?(): boolean;
  getAllKeys(): string[];
}

export interface WindowsNativeDialogBridge {
  alert(options: AlertOptions): Promise<void> | void;
  confirm(options: ConfirmOptions): Promise<boolean> | boolean;
  prompt(options: PromptOptions): Promise<PromptResult> | PromptResult;
  action(options: ActionOptions): Promise<string> | string;
  login?(options: LoginOptions): Promise<LoginResult> | LoginResult;
}

export interface InstallWindowsCorePlatformOptions {
  /**
   * When true, registers connectivity/settings/dialog adapters even if their
   * native Win32/WinUI bridges are absent (using safe fallbacks).
   * Defaults to false so missing bridges leave `@ns-experiment/core` defaults intact.
   */
  readonly includeFallbacks?: boolean | undefined;
}

export interface InstallWindowsCorePlatformResult {
  readonly installed: boolean;
  readonly fileSystem: boolean;
  readonly connectivity: boolean;
  readonly settings: boolean;
  readonly dialogs: boolean;
}

// -----------------------------------------------------------------------------
// Strictly Typed Global Discovery & Environment Guards (Zero `any` / `node:*`)
// -----------------------------------------------------------------------------

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function readGlobalProp(key: string): unknown {
  return Reflect.get(globalThis, key);
}

function readProp(obj: unknown, key: string): unknown {
  return isObjectRecord(obj) ? obj[key] : undefined;
}

function readEnvVar(name: string): string | undefined {
  const proc = readGlobalProp('process');
  const env = readProp(proc, 'env');
  const raw = readProp(env, name);
  return typeof raw === 'string' ? raw : undefined;
}

function isTruthyFlag(val: string | undefined): boolean {
  if (val === undefined) {
    return false;
  }
  const normalized = val.trim().toLowerCase();
  if (normalized.length === 0) {
    return false;
  }
  return normalized !== '0' && normalized !== 'false' && normalized !== 'off' && normalized !== 'no';
}

/**
 * Returns true when running in non-activating / headless / selftest mode on Windows
 * (`NS_NO_ACTIVATE=1`, `DYAD_SELFTEST_OUT` set, or `NS_HEADLESS_DIALOGS=1`).
 */
export function isWindowsHeadlessOrNoActivate(): boolean {
  if (isTruthyFlag(readEnvVar('NS_NO_ACTIVATE'))) {
    return true;
  }
  const selftestOut = readEnvVar('DYAD_SELFTEST_OUT');
  if (selftestOut !== undefined && selftestOut.trim().length > 0) {
    return true;
  }
  if (isTruthyFlag(readEnvVar('NS_HEADLESS_DIALOGS'))) {
    return true;
  }
  return false;
}

function isWindowsNativeFsBridge(value: unknown): value is WindowsNativeFsBridge {
  if (!isObjectRecord(value)) {
    return false;
  }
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

function isWindowsNativeConnectivityBridge(
  value: unknown,
): value is WindowsNativeConnectivityBridge {
  if (!isObjectRecord(value)) {
    return false;
  }
  return (
    typeof value['getConnectionType'] === 'function' &&
    typeof value['startMonitoring'] === 'function' &&
    typeof value['stopMonitoring'] === 'function'
  );
}

function isWindowsNativeSettingsBridge(value: unknown): value is WindowsNativeSettingsBridge {
  if (!isObjectRecord(value)) {
    return false;
  }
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

function isWindowsNativeDialogBridge(value: unknown): value is WindowsNativeDialogBridge {
  if (!isObjectRecord(value)) {
    return false;
  }
  return (
    typeof value['alert'] === 'function' &&
    typeof value['confirm'] === 'function' &&
    typeof value['prompt'] === 'function' &&
    typeof value['action'] === 'function' &&
    (value['login'] === undefined || typeof value['login'] === 'function')
  );
}

function resolveWinFsBridge(): WindowsNativeFsBridge | null {
  const direct = readGlobalProp('__nsWinFs');
  if (isWindowsNativeFsBridge(direct)) {
    return direct;
  }
  const nsObj = readGlobalProp('NativeScript');
  const nsFs = readProp(nsObj, 'FileSystem');
  return isWindowsNativeFsBridge(nsFs) ? nsFs : null;
}

function resolveWinConnectivityBridge(): WindowsNativeConnectivityBridge | null {
  const raw = readGlobalProp('__nsConnectivity');
  return isWindowsNativeConnectivityBridge(raw) ? raw : null;
}

function resolveWinSettingsBridge(): WindowsNativeSettingsBridge | null {
  const raw = readGlobalProp('__nsAppSettings');
  return isWindowsNativeSettingsBridge(raw) ? raw : null;
}

function resolveWinDialogBridge(): WindowsNativeDialogBridge | null {
  const raw = readGlobalProp('__nsDialogs');
  return isWindowsNativeDialogBridge(raw) ? raw : null;
}

export function hasWindowsNativeFsBridge(): boolean {
  return resolveWinFsBridge() !== null;
}

export function hasWindowsNativeConnectivityBridge(): boolean {
  return resolveWinConnectivityBridge() !== null;
}

export function hasWindowsNativeSettingsBridge(): boolean {
  return resolveWinSettingsBridge() !== null;
}

export function hasWindowsNativeDialogBridge(): boolean {
  return resolveWinDialogBridge() !== null;
}

function toConnectionTypeValue(raw: number): ConnectionTypeValue {
  switch (raw) {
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

// -----------------------------------------------------------------------------
// 1. Connectivity Provider (Win32 IP Helper API via globalThis.__nsConnectivity)
// -----------------------------------------------------------------------------

export function createWindowsConnectivityProvider(): ConnectivityProvider {
  let activeBridge: WindowsNativeConnectivityBridge | null = null;
  let fallbackCallback: ConnectionTypeChangedCallback | null = null;

  return {
    getConnectionType(): ConnectionTypeValue {
      const bridge = resolveWinConnectivityBridge();
      if (!bridge) {
        return connectionType.none;
      }
      return toConnectionTypeValue(Number(bridge.getConnectionType()));
    },

    startMonitoring(callback: ConnectionTypeChangedCallback): void {
      if (typeof callback !== 'function') {
        throw new TypeError('startMonitoring requires a callback function.');
      }
      this.stopMonitoring();
      const bridge = resolveWinConnectivityBridge();
      if (bridge) {
        activeBridge = bridge;
        bridge.startMonitoring((next) => {
          callback(toConnectionTypeValue(Number(next)));
        });
        return;
      }
      fallbackCallback = callback;
    },

    stopMonitoring(): void {
      if (activeBridge !== null) {
        const bridge = activeBridge;
        activeBridge = null;
        bridge.stopMonitoring();
      }
      fallbackCallback = null;
      void fallbackCallback;
    },
  };
}

// -----------------------------------------------------------------------------
// 2. ApplicationSettings Backend (Win32 Registry via globalThis.__nsAppSettings)
// -----------------------------------------------------------------------------

export function createWindowsSettingsBackend(): ApplicationSettingsBackend {
  const fallbackStore = new Map<string, boolean | string | number>();

  return {
    hasKey(key: string): boolean {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        return Boolean(bridge.hasKey(key));
      }
      return fallbackStore.has(key);
    },

    getBoolean(key: string, defaultValue?: boolean): boolean | undefined {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        const val = bridge.getBoolean(key, defaultValue);
        return val === undefined || val === null ? defaultValue : Boolean(val);
      }
      if (fallbackStore.has(key)) {
        return Boolean(fallbackStore.get(key));
      }
      return defaultValue;
    },

    setBoolean(key: string, value: boolean): void {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        bridge.setBoolean(key, value);
        return;
      }
      fallbackStore.set(key, value);
    },

    getString(key: string, defaultValue?: string): string | undefined {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        const val = bridge.getString(key, defaultValue);
        return val === undefined || val === null ? defaultValue : String(val);
      }
      if (fallbackStore.has(key)) {
        return String(fallbackStore.get(key));
      }
      return defaultValue;
    },

    setString(key: string, value: string): void {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        bridge.setString(key, value);
        return;
      }
      fallbackStore.set(key, value);
    },

    getNumber(key: string, defaultValue?: number): number | undefined {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        const val = bridge.getNumber(key, defaultValue);
        return val === undefined || val === null ? defaultValue : Number(val);
      }
      if (fallbackStore.has(key)) {
        return Number(fallbackStore.get(key));
      }
      return defaultValue;
    },

    setNumber(key: string, value: number): void {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        bridge.setNumber(key, value);
        return;
      }
      fallbackStore.set(key, value);
    },

    remove(key: string): void {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        bridge.remove(key);
        return;
      }
      fallbackStore.delete(key);
    },

    clear(): void {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        bridge.clear();
        return;
      }
      fallbackStore.clear();
    },

    flush(): boolean {
      const bridge = resolveWinSettingsBridge();
      if (bridge && typeof bridge.flush === 'function') {
        return Boolean(bridge.flush());
      }
      return true;
    },

    getAllKeys(): string[] {
      const bridge = resolveWinSettingsBridge();
      if (bridge) {
        return Array.from(bridge.getAllKeys(), (k) => String(k));
      }
      return Array.from(fallbackStore.keys());
    },
  };
}

// -----------------------------------------------------------------------------
// 3. Dialog Adapter (WinUI 3 ContentDialog via globalThis.__nsDialogs)
// -----------------------------------------------------------------------------

export function createWindowsDialogAdapter(): DialogAdapter {
  return {
    async alert(options: AlertOptions): Promise<void> {
      if (isWindowsHeadlessOrNoActivate()) {
        return;
      }
      const bridge = resolveWinDialogBridge();
      if (!bridge) {
        return;
      }
      await bridge.alert(options);
    },

    async confirm(options: ConfirmOptions): Promise<boolean> {
      if (isWindowsHeadlessOrNoActivate()) {
        return false;
      }
      const bridge = resolveWinDialogBridge();
      if (!bridge) {
        return false;
      }
      return Boolean(await bridge.confirm(options));
    },

    async prompt(options: PromptOptions): Promise<PromptResult> {
      if (isWindowsHeadlessOrNoActivate()) {
        return { result: false, text: options.defaultText ?? '' };
      }
      const bridge = resolveWinDialogBridge();
      if (!bridge) {
        return { result: false, text: options.defaultText ?? '' };
      }
      const res = await bridge.prompt(options);
      return {
        result: Boolean(res?.result),
        text: typeof res?.text === 'string' ? res.text : (options.defaultText ?? ''),
      };
    },

    async login(options: LoginOptions): Promise<LoginResult> {
      const fallbackUser = options.userName ?? options.username ?? '';
      const fallbackPassword = options.password ?? '';
      if (isWindowsHeadlessOrNoActivate()) {
        return {
          result: false,
          userName: fallbackUser,
          password: fallbackPassword,
        };
      }
      const bridge = resolveWinDialogBridge();
      if (!bridge || typeof bridge.login !== 'function') {
        return {
          result: false,
          userName: fallbackUser,
          password: fallbackPassword,
        };
      }
      const res = await bridge.login(options);
      return {
        result: Boolean(res?.result),
        userName: typeof res?.userName === 'string' ? res.userName : fallbackUser,
        password: typeof res?.password === 'string' ? res.password : fallbackPassword,
      };
    },

    async action(options: ActionOptions): Promise<string> {
      const cancelText = options.cancelButtonText ?? DialogStrings.CANCEL;
      if (isWindowsHeadlessOrNoActivate()) {
        return cancelText;
      }
      const bridge = resolveWinDialogBridge();
      if (!bridge) {
        return cancelText;
      }
      const chosen = await bridge.action(options);
      return typeof chosen === 'string' ? chosen : cancelText;
    },
  };
}

// -----------------------------------------------------------------------------
// 4. FileSystem Backend (Direct Synchronous Win32 via globalThis.__nsWinFs)
// -----------------------------------------------------------------------------

export function createWindowsFileSystemBackend(): FileSystemBackend | null {
  const bridge = resolveWinFsBridge();
  if (!bridge) {
    return null;
  }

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
      return bridge.listEntries(normalizeHostPath(folderPath)).map((entry) => ({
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

// -----------------------------------------------------------------------------
// Platform Registration Entrypoint
// -----------------------------------------------------------------------------

export function installWindowsCorePlatform(
  options: InstallWindowsCorePlatformOptions = {},
): InstallWindowsCorePlatformResult {
  const includeFallbacks = options.includeFallbacks === true;

  let fileSystem = false;
  const fsBackend = createWindowsFileSystemBackend();
  if (fsBackend !== null) {
    registerPlatformFileSystemBackend(fsBackend);
    fileSystem = true;
  }

  let connectivity = false;
  if (includeFallbacks || hasWindowsNativeConnectivityBridge()) {
    registerPlatformConnectivityProvider(createWindowsConnectivityProvider());
    connectivity = true;
  }

  let settings = false;
  if (includeFallbacks || hasWindowsNativeSettingsBridge()) {
    registerPlatformSettingsBackend(createWindowsSettingsBackend());
    settings = true;
  }

  let dialogs = false;
  if (includeFallbacks || hasWindowsNativeDialogBridge()) {
    registerPlatformDialogAdapter(createWindowsDialogAdapter());
    dialogs = true;
  }

  return {
    installed: fileSystem || connectivity || settings || dialogs,
    fileSystem,
    connectivity,
    settings,
    dialogs,
  };
}
