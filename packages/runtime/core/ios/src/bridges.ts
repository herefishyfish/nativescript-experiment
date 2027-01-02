/**
 * Strictly typed native bridge interfaces, runtime type guards, and global
 * discovery helpers for `@ns-experiment/core-ios`.
 */

export interface IOSConnectivityNativeBridge {
  getConnectionType(): number;
  startMonitoring(callback: (newConnectionType: number) => void): void;
  stopMonitoring(): void;
}

export interface IOSSettingsNativeBridge {
  hasKey(key: string): boolean;
  getBoolean(key: string): unknown;
  setBoolean?(key: string, value: boolean): void;
  setBooleanValue?(key: string, value: boolean): void;
  getString(key: string): string | null | undefined;
  setString?(key: string, value: string): void;
  setStringValue?(key: string, value: string): void;
  getNumber(key: string): unknown;
  setNumber?(key: string, value: number): void;
  setNumberValue?(key: string, value: number): void;
  remove(key: string): void;
  clear(): void;
  flush?(): boolean;
  getAllKeys(): unknown;
}

type AlertShowFn = (
  title: string | null,
  message: string | null,
  okButtonText: string | null,
  completion: () => void,
) => void;

type ConfirmShowFn = (
  title: string | null,
  message: string | null,
  okButtonText: string | null,
  cancelButtonText: string | null,
  neutralButtonText: string | null,
  completion: (confirmed: boolean) => void,
) => void;

type PromptShowFn = (
  title: string | null,
  message: string | null,
  defaultText: string | null,
  okButtonText: string | null,
  cancelButtonText: string | null,
  inputType: string | null,
  capitalizationType: string | null,
  completion: (confirmed: boolean, text: string) => void,
) => void;

type LoginShowFn = (
  title: string | null,
  message: string | null,
  userNameHint: string | null,
  passwordHint: string | null,
  userName: string | null,
  password: string | null,
  okButtonText: string | null,
  cancelButtonText: string | null,
  completion: (confirmed: boolean, userName: string, password: string) => void,
) => void;

type ActionShowFn = (
  title: string | null,
  message: string | null,
  cancelButtonText: string | null,
  actions: readonly string[],
  destructiveIndexes: readonly number[] | null,
  completion: (selected: string) => void,
) => void;

export interface IOSDialogsNativeBridge {
  showAlert?: AlertShowFn | undefined;
  showAlertMessageOkButtonTextCompletion?: AlertShowFn | undefined;
  showConfirm?: ConfirmShowFn | undefined;
  showConfirmMessageOkButtonTextCancelButtonTextNeutralButtonTextCompletion?:
    | ConfirmShowFn
    | undefined;
  showPrompt?: PromptShowFn | undefined;
  showPromptMessageDefaultTextOkButtonTextCancelButtonTextInputTypeCapitalizationTypeCompletion?:
    | PromptShowFn
    | undefined;
  showLogin?: LoginShowFn | undefined;
  showLoginMessageUserNameHintPasswordHintUserNamePasswordOkButtonTextCancelButtonTextCompletion?:
    | LoginShowFn
    | undefined;
  showAction?: ActionShowFn | undefined;
  showActionMessageCancelButtonTextActionsDestructiveIndexesCompletion?:
    | ActionShowFn
    | undefined;
}

export interface IOSFileSystemNativeBridge {
  readonly documentsPath: string;
  readonly externalDocumentsPath?: string | undefined;
  readonly cachesPath?: string | undefined;
  readonly tempPath: string;
  readonly bundlePath?: string | undefined;
  readonly currentAppPath: string;

  exists(targetPath: string): boolean;
  isFolder(targetPath: string): boolean;
  isFile(targetPath: string): boolean;
  ensureFolder(folderPath: string): void;
  ensureFile(filePath: string): void;
  readBytes(filePath: string): unknown;
  writeBytes?(filePath: string, data: Uint8Array): void;
  writeBytesData?(filePath: string, data: Uint8Array): void;
  appendBytes?(filePath: string, data: Uint8Array): void;
  appendBytesData?(filePath: string, data: Uint8Array): void;
  readText?(filePath: string, encoding: string): string;
  readTextEncoding?(filePath: string, encoding: string): string;
  writeText?(filePath: string, content: string, encoding: string): void;
  writeTextContentEncoding?(filePath: string, content: string, encoding: string): void;
  appendText?(filePath: string, content: string, encoding: string): void;
  appendTextContentEncoding?(filePath: string, content: string, encoding: string): void;
  copyFile?(srcPath: string, destPath: string): void;
  copyFileDestPath?(srcPath: string, destPath: string): void;
  rename?(oldPath: string, newPath: string): void;
  renameNewPath?(oldPath: string, newPath: string): void;
  remove(targetPath: string): void;
  clearFolder(folderPath: string): void;
  listEntries(folderPath: string): unknown;
  getSize(filePath: string): number;
  getLastModified?(targetPath: string): Date | number;
  getLastModifiedMs?(targetPath: string): number;
}

export interface IOSCoreNativeBindings {
  readonly connectivity?: IOSConnectivityNativeBridge | undefined;
  readonly settings?: IOSSettingsNativeBridge | undefined;
  readonly dialogs?: IOSDialogsNativeBridge | undefined;
  readonly fileSystem?: IOSFileSystemNativeBridge | undefined;
}

export interface IOSCoreGlobalScope {
  readonly __nsCoreIOS?: unknown;
  readonly NsIOSConnectivity?: unknown;
  readonly NsIOSSettings?: unknown;
  readonly NsIOSDialogs?: unknown;
  readonly NsIOSFileSystem?: unknown;
}

export function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

export function getProperty(target: unknown, key: string): unknown {
  return isObjectRecord(target) ? target[key] : undefined;
}

function unwrapSharedInstance(candidate: unknown): unknown {
  if (!isObjectRecord(candidate)) {
    return undefined;
  }
  const shared = candidate['shared'];
  return isObjectRecord(shared) ? shared : candidate;
}

function isIOSConnectivityBridge(value: unknown): value is IOSConnectivityNativeBridge {
  return (
    isObjectRecord(value) &&
    typeof value['getConnectionType'] === 'function' &&
    typeof value['startMonitoring'] === 'function' &&
    typeof value['stopMonitoring'] === 'function'
  );
}

function isIOSSettingsBridge(value: unknown): value is IOSSettingsNativeBridge {
  return (
    isObjectRecord(value) &&
    typeof value['hasKey'] === 'function' &&
    typeof value['getBoolean'] === 'function' &&
    (typeof value['setBoolean'] === 'function' || typeof value['setBooleanValue'] === 'function') &&
    typeof value['getString'] === 'function' &&
    (typeof value['setString'] === 'function' || typeof value['setStringValue'] === 'function') &&
    typeof value['getNumber'] === 'function' &&
    (typeof value['setNumber'] === 'function' || typeof value['setNumberValue'] === 'function') &&
    typeof value['remove'] === 'function' &&
    typeof value['clear'] === 'function' &&
    typeof value['getAllKeys'] === 'function'
  );
}

function isIOSDialogsBridge(value: unknown): value is IOSDialogsNativeBridge {
  if (!isObjectRecord(value)) {
    return false;
  }
  const hasAlert =
    typeof value['showAlert'] === 'function' ||
    typeof value['showAlertMessageOkButtonTextCompletion'] === 'function';
  const hasConfirm =
    typeof value['showConfirm'] === 'function' ||
    typeof value['showConfirmMessageOkButtonTextCancelButtonTextNeutralButtonTextCompletion'] ===
      'function';
  const hasPrompt =
    typeof value['showPrompt'] === 'function' ||
    typeof value[
      'showPromptMessageDefaultTextOkButtonTextCancelButtonTextInputTypeCapitalizationTypeCompletion'
    ] === 'function';
  const hasAction =
    typeof value['showAction'] === 'function' ||
    typeof value['showActionMessageCancelButtonTextActionsDestructiveIndexesCompletion'] ===
      'function';
  return hasAlert && hasConfirm && hasPrompt && hasAction;
}

function isIOSFileSystemBridge(value: unknown): value is IOSFileSystemNativeBridge {
  return (
    isObjectRecord(value) &&
    typeof value['documentsPath'] === 'string' &&
    typeof value['tempPath'] === 'string' &&
    typeof value['currentAppPath'] === 'string' &&
    typeof value['exists'] === 'function' &&
    typeof value['isFolder'] === 'function' &&
    typeof value['isFile'] === 'function' &&
    typeof value['ensureFolder'] === 'function' &&
    typeof value['ensureFile'] === 'function' &&
    typeof value['readBytes'] === 'function' &&
    (typeof value['writeBytes'] === 'function' ||
      typeof value['writeBytesData'] === 'function') &&
    (typeof value['appendBytes'] === 'function' ||
      typeof value['appendBytesData'] === 'function') &&
    (typeof value['copyFile'] === 'function' ||
      typeof value['copyFileDestPath'] === 'function') &&
    (typeof value['rename'] === 'function' || typeof value['renameNewPath'] === 'function') &&
    typeof value['remove'] === 'function' &&
    typeof value['clearFolder'] === 'function' &&
    typeof value['listEntries'] === 'function' &&
    typeof value['getSize'] === 'function'
  );
}

export function resolveIOSConnectivityBridge(
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): IOSConnectivityNativeBridge | null {
  const container = getProperty(scope, '__nsCoreIOS');
  const fromContainer = unwrapSharedInstance(getProperty(container, 'connectivity'));
  if (isIOSConnectivityBridge(fromContainer)) {
    return fromContainer;
  }
  const fromClass = unwrapSharedInstance(getProperty(scope, 'NsIOSConnectivity'));
  return isIOSConnectivityBridge(fromClass) ? fromClass : null;
}

export function resolveIOSSettingsBridge(
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): IOSSettingsNativeBridge | null {
  const container = getProperty(scope, '__nsCoreIOS');
  const fromContainer = unwrapSharedInstance(getProperty(container, 'settings'));
  if (isIOSSettingsBridge(fromContainer)) {
    return fromContainer;
  }
  const fromClass = unwrapSharedInstance(getProperty(scope, 'NsIOSSettings'));
  return isIOSSettingsBridge(fromClass) ? fromClass : null;
}

export function resolveIOSDialogsBridge(
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): IOSDialogsNativeBridge | null {
  const container = getProperty(scope, '__nsCoreIOS');
  const fromContainer = unwrapSharedInstance(getProperty(container, 'dialogs'));
  if (isIOSDialogsBridge(fromContainer)) {
    return fromContainer;
  }
  const fromClass = unwrapSharedInstance(getProperty(scope, 'NsIOSDialogs'));
  return isIOSDialogsBridge(fromClass) ? fromClass : null;
}

export function resolveIOSFileSystemBridge(
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): IOSFileSystemNativeBridge | null {
  const container = getProperty(scope, '__nsCoreIOS');
  const fromContainer = unwrapSharedInstance(getProperty(container, 'fileSystem'));
  if (isIOSFileSystemBridge(fromContainer)) {
    return fromContainer;
  }
  const fromClass = unwrapSharedInstance(getProperty(scope, 'NsIOSFileSystem'));
  return isIOSFileSystemBridge(fromClass) ? fromClass : null;
}

export function isIOSCoreAvailable(
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): boolean {
  return (
    resolveIOSConnectivityBridge(scope) !== null ||
    resolveIOSSettingsBridge(scope) !== null ||
    resolveIOSDialogsBridge(scope) !== null ||
    resolveIOSFileSystemBridge(scope) !== null
  );
}

export function unwrapBoxedBoolean(raw: unknown): boolean | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  if (typeof raw === 'boolean') {
    return raw;
  }
  if (typeof raw === 'number') {
    return raw !== 0;
  }
  if (isObjectRecord(raw)) {
    if (typeof raw['boolValue'] === 'boolean') {
      return raw['boolValue'];
    }
    if (typeof raw['valueOf'] === 'function') {
      const primitive = (raw['valueOf'] as () => unknown).call(raw);
      if (typeof primitive === 'boolean') {
        return primitive;
      }
      if (typeof primitive === 'number') {
        return primitive !== 0;
      }
    }
  }
  return Boolean(raw);
}

export function unwrapBoxedNumber(raw: unknown): number | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  if (typeof raw === 'number') {
    return raw;
  }
  if (isObjectRecord(raw)) {
    if (typeof raw['doubleValue'] === 'number') {
      return raw['doubleValue'];
    }
    if (typeof raw['valueOf'] === 'function') {
      const primitive = (raw['valueOf'] as () => unknown).call(raw);
      if (typeof primitive === 'number') {
        return primitive;
      }
    }
  }
  const num = Number(raw);
  return Number.isNaN(num) ? undefined : num;
}

function isIterable(value: unknown): value is Iterable<unknown> {
  return isObjectRecord(value) && typeof Reflect.get(value, Symbol.iterator) === 'function';
}

export function toStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item));
  }
  if (isObjectRecord(raw)) {
    const count = raw['count'];
    const objectAtIndex = raw['objectAtIndex'];
    if (typeof count === 'number' && typeof objectAtIndex === 'function') {
      const result: string[] = [];
      for (let i = 0; i < count; i++) {
        result.push(String((objectAtIndex as (idx: number) => unknown).call(raw, i)));
      }
      return result;
    }
  }
  if (isIterable(raw)) {
    const result: string[] = [];
    for (const item of raw) {
      result.push(String(item));
    }
    return result;
  }
  return [];
}
