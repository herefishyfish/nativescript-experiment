/**
 * `@nativescript/core`-compatible `ApplicationSettings` key-value store.
 *
 * Platform-first backend resolution order:
 * 1. Explicit override (`setApplicationSettingsBackend(backend)`).
 * 2. Explicit Android override (`setSharedPreferences(prefs)`).
 * 3. Registered platform backend (`registerPlatformSettingsBackend(backend)`).
 * 4. Auto-discovered native host bridge (`globalThis.__nsAppSettings`).
 * 5. Android `NsAppSettingsHelper` / `SharedPreferences` (`prefs.db`).
 * 6. Windows `Windows.Storage.ApplicationData.Current.LocalSettings.Values`.
 * 7. Headless / Node / Vitest in-memory `Map` fallback.
 */

import { Application } from './application/index.js';

export interface ApplicationSettingsBackend {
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

export interface AndroidSharedPreferencesEditor {
  putBoolean(key: string, value: boolean): AndroidSharedPreferencesEditor;
  putString(key: string, value: string): AndroidSharedPreferencesEditor;
  putLong?(key: string, value: unknown): AndroidSharedPreferencesEditor;
  putFloat?(key: string, value: number): AndroidSharedPreferencesEditor;
  remove(key: string): AndroidSharedPreferencesEditor;
  clear(): AndroidSharedPreferencesEditor;
  apply(): void;
  commit(): boolean;
}

export interface AndroidSharedPreferences {
  contains(key: string): boolean;
  getBoolean(key: string, defValue: boolean): boolean;
  getString(key: string, defValue: string): string;
  getLong?(key: string, defValue: unknown): unknown;
  getFloat?(key: string, defValue: number): number;
  edit(): AndroidSharedPreferencesEditor;
  getAll(): {
    keySet(): {
      iterator(): {
        hasNext(): boolean;
        next(): unknown;
      };
    };
  };
}

interface NsAppSettingsHelperLike {
  init?(ctx: unknown): void;
  hasKey(key: string): boolean;
  getBoolean(key: string): number;
  setBoolean(key: string, value: boolean): void;
  getString(key: string, defaultValue: string | null): string | null;
  setString(key: string, value: string): void;
  getNumber(key: string): number | null;
  setNumber(key: string, value: number): void;
  remove(key: string): void;
  clear(): void;
  flush?(): boolean;
  getAllKeysJson(): string;
}

interface WindowsPropertySetLike {
  HasKey(key: string): boolean;
  Lookup(key: string): unknown;
  Insert(key: string, value: unknown): boolean;
  Remove(key: string): void;
  Clear(): void;
  First(): { HasCurrent: boolean; Current: { Key: string }; MoveNext(): boolean } | null;
}

interface JavaDoubleLike {
  doubleToRawLongBits(value: unknown): unknown;
  longBitsToDouble(bits: unknown): number;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function getProp(obj: unknown, key: string): unknown {
  return isObjectRecord(obj) ? obj[key] : undefined;
}

function isApplicationSettingsBackend(value: unknown): value is ApplicationSettingsBackend {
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

const PREFS_NAME = 'prefs.db';
const memoryStore = new Map<string, boolean | string | number>();

let customSettingsBackend: ApplicationSettingsBackend | null = null;
let platformSettingsBackend: ApplicationSettingsBackend | null = null;
let customSharedPreferences: AndroidSharedPreferences | null = null;
let cachedSharedPreferences: AndroidSharedPreferences | null = null;
let initializedAppSettingsHelper: NsAppSettingsHelperLike | null = null;

/**
 * Registers a native OS settings backend (called by platform packages such as
 * `@ns-experiment/core-{android,ios,windows,linux}`). Checked platform-first unless
 * an explicit override is installed via `setApplicationSettingsBackend(...)` or
 * `setSharedPreferences(...)`.
 */
export function registerPlatformSettingsBackend(
  backend: ApplicationSettingsBackend | null,
): void {
  platformSettingsBackend = backend;
}

/**
 * Installs or clears an explicit `ApplicationSettingsBackend` override (highest
 * precedence, useful for unit tests or custom storage hosts).
 */
export function setApplicationSettingsBackend(
  backend: ApplicationSettingsBackend | null,
): void {
  customSettingsBackend = backend;
}

/**
 * Returns the active `ApplicationSettingsBackend` if one is set, registered, or
 * auto-discovered on `globalThis.__nsAppSettings`, or `null` when falling back
 * to legacy Android/WinRT/in-memory storage.
 */
export function getApplicationSettingsBackend(): ApplicationSettingsBackend | null {
  if (customSettingsBackend !== null) {
    return customSettingsBackend;
  }
  if (customSharedPreferences !== null) {
    return null;
  }
  if (platformSettingsBackend !== null) {
    return platformSettingsBackend;
  }
  const raw: unknown = Reflect.get(globalThis, '__nsAppSettings');
  return isApplicationSettingsBackend(raw) ? raw : null;
}

/**
 * Override the Android `SharedPreferences` handle (useful for testing or custom hosts).
 * Pass `null` to restore automatic detection (platform backend, Android SharedPreferences, or in-memory Map).
 */
export function setSharedPreferences(prefs: AndroidSharedPreferences | null): void {
  customSharedPreferences = prefs;
  cachedSharedPreferences = null;
  initializedAppSettingsHelper = null;
}

/** Reset cached handles, backend overrides, and clear the headless in-memory store. */
export function resetApplicationSettings(): void {
  customSettingsBackend = null;
  platformSettingsBackend = null;
  customSharedPreferences = null;
  cachedSharedPreferences = null;
  initializedAppSettingsHelper = null;
  memoryStore.clear();
}

function getNativeScriptAppInstance(): Record<string, unknown> | null {
  const com = getProp(globalThis, 'com');
  const tns = getProp(com, 'tns');
  const nsApp = getProp(tns, 'NativeScriptApplication');
  const getInstance = getProp(nsApp, 'getInstance');
  if (typeof getInstance !== 'function') {
    return null;
  }
  const instance = (getInstance as () => unknown).call(nsApp);
  return isObjectRecord(instance) ? instance : null;
}

function isJavaDouble(value: unknown): value is JavaDoubleLike {
  return (
    isObjectRecord(value) &&
    typeof value['doubleToRawLongBits'] === 'function' &&
    typeof value['longBitsToDouble'] === 'function'
  );
}

function getJavaDouble(): JavaDoubleLike | null {
  const java = getProp(globalThis, 'java');
  const lang = getProp(java, 'lang');
  const dbl = getProp(lang, 'Double');
  return isJavaDouble(dbl) ? dbl : null;
}

function getGlobalPrimitiveCaster(name: 'long' | 'float' | 'double'): ((value: number) => unknown) | null {
  const fn = getProp(globalThis, name);
  return typeof fn === 'function' ? (fn as (value: number) => unknown) : null;
}

function resolveAndroidContext(): unknown {
  const appCtx = Application.android?.context;
  if (isObjectRecord(appCtx)) {
    const getAppCtx = appCtx['getApplicationContext'];
    if (typeof getAppCtx === 'function') {
      return (getAppCtx as () => unknown).call(appCtx) ?? appCtx;
    }
    return appCtx;
  }
  const nativeApp = getNativeScriptAppInstance();
  if (nativeApp) {
    const getAppCtx = nativeApp['getApplicationContext'];
    if (typeof getAppCtx === 'function') {
      return (getAppCtx as () => unknown).call(nativeApp) ?? nativeApp;
    }
    return nativeApp;
  }
  return null;
}

function isNsAppSettingsHelper(value: unknown): value is NsAppSettingsHelperLike {
  return (
    isObjectRecord(value) &&
    typeof value['hasKey'] === 'function' &&
    typeof value['getBoolean'] === 'function' &&
    typeof value['setBoolean'] === 'function' &&
    typeof value['getString'] === 'function' &&
    typeof value['setString'] === 'function' &&
    typeof value['getNumber'] === 'function' &&
    typeof value['setNumber'] === 'function' &&
    typeof value['remove'] === 'function' &&
    typeof value['clear'] === 'function' &&
    typeof value['getAllKeysJson'] === 'function'
  );
}

function resolveNsAppSettingsHelper(): NsAppSettingsHelperLike | null {
  if (customSharedPreferences) {
    return null;
  }
  const org = getProp(globalThis, 'org');
  const ns = getProp(org, 'nativescript');
  const exp = getProp(ns, 'experiment');
  const helper = getProp(exp, 'NsAppSettingsHelper');
  if (!isNsAppSettingsHelper(helper)) {
    initializedAppSettingsHelper = null;
    return null;
  }
  if (initializedAppSettingsHelper !== helper) {
    if (typeof helper.init === 'function') {
      const ctx = resolveAndroidContext();
      if (ctx) {
        helper.init(ctx);
      }
    }
    initializedAppSettingsHelper = helper;
  }
  return helper;
}

function isAndroidSharedPreferences(value: unknown): value is AndroidSharedPreferences {
  return (
    isObjectRecord(value) &&
    typeof value['contains'] === 'function' &&
    typeof value['getBoolean'] === 'function' &&
    typeof value['getString'] === 'function' &&
    typeof value['edit'] === 'function'
  );
}

function extractSharedPreferences(target: unknown): AndroidSharedPreferences | null {
  if (!isObjectRecord(target)) {
    return null;
  }
  const getAppCtx = target['getApplicationContext'];
  const ctx =
    typeof getAppCtx === 'function' ? (getAppCtx as () => unknown).call(target) ?? target : target;
  if (!isObjectRecord(ctx)) {
    return null;
  }
  const getPrefs = ctx['getSharedPreferences'];
  if (typeof getPrefs !== 'function') {
    return null;
  }
  const prefs = (getPrefs as (name: string, mode: number) => unknown).call(ctx, PREFS_NAME, 0);
  return isAndroidSharedPreferences(prefs) ? prefs : null;
}

function resolveSharedPreferences(): AndroidSharedPreferences | null {
  if (customSharedPreferences) {
    return customSharedPreferences;
  }
  if (cachedSharedPreferences) {
    return cachedSharedPreferences;
  }

  const fromAppCtx = extractSharedPreferences(Application.android?.context);
  if (fromAppCtx) {
    cachedSharedPreferences = fromAppCtx;
    return cachedSharedPreferences;
  }

  const fromNativeApp = extractSharedPreferences(getNativeScriptAppInstance());
  if (fromNativeApp) {
    cachedSharedPreferences = fromNativeApp;
    return cachedSharedPreferences;
  }

  return null;
}

function isWindowsPropertySet(value: unknown): value is WindowsPropertySetLike {
  return (
    isObjectRecord(value) &&
    typeof value['HasKey'] === 'function' &&
    typeof value['Lookup'] === 'function' &&
    typeof value['Insert'] === 'function' &&
    typeof value['Remove'] === 'function' &&
    typeof value['Clear'] === 'function' &&
    typeof value['First'] === 'function'
  );
}

function resolveWindowsLocalSettings(): WindowsPropertySetLike | null {
  if (customSharedPreferences) {
    return null;
  }
  try {
    const win = getProp(globalThis, 'Windows');
    const storage = getProp(win, 'Storage');
    const appData = getProp(storage, 'ApplicationData');
    const current = getProp(appData, 'Current');
    const localSettings = getProp(current, 'LocalSettings');
    const values = getProp(localSettings, 'Values');
    if (isWindowsPropertySet(values)) {
      return values;
    }
  } catch {
    // Unpackaged WinUI apps may throw when accessing ApplicationData.Current; fall back cleanly.
  }
  return null;
}

function assertValidKey(key: string): void {
  if (typeof key !== 'string') {
    throw new TypeError(`key: '${String(key)}' must be a string`);
  }
}

function assertValidValue(value: unknown, expectedType: 'boolean' | 'string' | 'number'): void {
  if (typeof value !== expectedType) {
    throw new TypeError(`value: '${String(value)}' must be a ${expectedType}`);
  }
}

export function hasKey(key: string): boolean {
  assertValidKey(key);
  const backend = getApplicationSettingsBackend();
  if (backend) {
    return Boolean(backend.hasKey(key));
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    return Boolean(helper.hasKey(key));
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    return prefs.contains(key);
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    return Boolean(winValues.HasKey(key));
  }
  return memoryStore.has(key);
}

export function getBoolean(key: string, defaultValue?: boolean): boolean {
  assertValidKey(key);
  const backend = getApplicationSettingsBackend();
  if (backend) {
    const val = backend.getBoolean(key, defaultValue);
    return val === undefined || val === null ? (defaultValue as boolean) : Boolean(val);
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    const code = Number(helper.getBoolean(key));
    if (code === -1) {
      return defaultValue as boolean;
    }
    return code === 1;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    if (prefs.contains(key)) {
      return prefs.getBoolean(key, false);
    }
    return defaultValue as boolean;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    return winValues.HasKey(key) ? Boolean(winValues.Lookup(key)) : (defaultValue as boolean);
  }
  if (memoryStore.has(key)) {
    return Boolean(memoryStore.get(key));
  }
  return defaultValue as boolean;
}

export function setBoolean(key: string, value: boolean): void {
  assertValidKey(key);
  assertValidValue(value, 'boolean');
  const backend = getApplicationSettingsBackend();
  if (backend) {
    backend.setBoolean(key, value);
    return;
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    helper.setBoolean(key, value);
    return;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    editor.putBoolean(key, value);
    editor.apply();
    return;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    winValues.Insert(key, value);
    return;
  }
  memoryStore.set(key, value);
}

export function getString(key: string, defaultValue?: string): string {
  assertValidKey(key);
  const backend = getApplicationSettingsBackend();
  if (backend) {
    const val = backend.getString(key, defaultValue);
    return val === undefined || val === null ? (defaultValue as string) : String(val);
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    const val = helper.getString(key, null);
    return val === null || val === undefined ? (defaultValue as string) : String(val);
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    if (prefs.contains(key)) {
      return prefs.getString(key, '');
    }
    return defaultValue as string;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    return winValues.HasKey(key) ? String(winValues.Lookup(key)) : (defaultValue as string);
  }
  if (memoryStore.has(key)) {
    return String(memoryStore.get(key));
  }
  return defaultValue as string;
}

export function setString(key: string, value: string): void {
  assertValidKey(key);
  assertValidValue(value, 'string');
  const backend = getApplicationSettingsBackend();
  if (backend) {
    backend.setString(key, value);
    return;
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    helper.setString(key, value);
    return;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    editor.putString(key, value);
    editor.apply();
    return;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    winValues.Insert(key, value);
    return;
  }
  memoryStore.set(key, value);
}

export function getNumber(key: string, defaultValue?: number): number {
  assertValidKey(key);
  const backend = getApplicationSettingsBackend();
  if (backend) {
    const val = backend.getNumber(key, defaultValue);
    return val === undefined || val === null ? (defaultValue as number) : Number(val);
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    const val = helper.getNumber(key);
    return val === null || val === undefined ? (defaultValue as number) : Number(val);
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    if (!prefs.contains(key)) {
      return defaultValue as number;
    }
    const javaDouble = getJavaDouble();
    if (javaDouble && typeof prefs.getLong === 'function') {
      const castLong = getGlobalPrimitiveCaster('long');
      const zeroLong = castLong ? castLong(0) : 0;
      let bits: unknown;
      try {
        bits = prefs.getLong(key, zeroLong);
      } catch {
        // Legacy migration fallback if previously stored as float
        const castFloat = getGlobalPrimitiveCaster('float');
        const zeroFloat = castFloat ? castFloat(0.0) : 0.0;
        const oldVal =
          typeof prefs.getFloat === 'function' ? prefs.getFloat(key, zeroFloat as number) : 0;
        setNumber(key, oldVal);
        bits = prefs.getLong(key, zeroLong);
      }
      return javaDouble.longBitsToDouble(bits);
    }
    if (typeof prefs.getFloat === 'function') {
      return prefs.getFloat(key, 0);
    }
    if (typeof prefs.getLong === 'function') {
      return Number(prefs.getLong(key, 0));
    }
    return defaultValue as number;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    return winValues.HasKey(key) ? Number(winValues.Lookup(key)) : (defaultValue as number);
  }
  if (memoryStore.has(key)) {
    return Number(memoryStore.get(key));
  }
  return defaultValue as number;
}

export function setNumber(key: string, value: number): void {
  assertValidKey(key);
  assertValidValue(value, 'number');
  const backend = getApplicationSettingsBackend();
  if (backend) {
    backend.setNumber(key, value);
    return;
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    helper.setNumber(key, value);
    return;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    const javaDouble = getJavaDouble();
    if (javaDouble && typeof editor.putLong === 'function') {
      const castDouble = getGlobalPrimitiveCaster('double');
      const doubleVal = castDouble ? castDouble(value) : value;
      editor.putLong(key, javaDouble.doubleToRawLongBits(doubleVal));
    } else if (typeof editor.putFloat === 'function') {
      editor.putFloat(key, value);
    } else if (typeof editor.putLong === 'function') {
      editor.putLong(key, value);
    }
    editor.apply();
    return;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    winValues.Insert(key, value);
    return;
  }
  memoryStore.set(key, value);
}

export function remove(key: string): void {
  assertValidKey(key);
  const backend = getApplicationSettingsBackend();
  if (backend) {
    backend.remove(key);
    return;
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    helper.remove(key);
    return;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    editor.remove(key);
    editor.apply();
    return;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    if (winValues.HasKey(key)) {
      winValues.Remove(key);
    }
    return;
  }
  memoryStore.delete(key);
}

export function clear(): void {
  const backend = getApplicationSettingsBackend();
  if (backend) {
    backend.clear();
    return;
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    helper.clear();
    return;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    prefs.edit().clear().apply();
    return;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    winValues.Clear();
    return;
  }
  memoryStore.clear();
}

export function flush(): boolean {
  const backend = getApplicationSettingsBackend();
  if (backend) {
    return typeof backend.flush === 'function' ? Boolean(backend.flush()) : true;
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    return typeof helper.flush === 'function' ? Boolean(helper.flush()) : true;
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    return Boolean(prefs.edit().commit());
  }
  if (resolveWindowsLocalSettings()) {
    return true;
  }
  return true;
}

export function getAllKeys(): string[] {
  const backend = getApplicationSettingsBackend();
  if (backend) {
    return Array.from(backend.getAllKeys(), (k) => String(k));
  }
  const helper = resolveNsAppSettingsHelper();
  if (helper) {
    const raw = helper.getAllKeysJson();
    return raw ? (JSON.parse(String(raw)) as string[]) : [];
  }
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const all = prefs.getAll();
    const result: string[] = [];
    const iterator = all?.keySet?.()?.iterator?.();
    if (iterator) {
      while (iterator.hasNext()) {
        result.push(String(iterator.next()));
      }
    }
    return result;
  }
  const winValues = resolveWindowsLocalSettings();
  if (winValues) {
    const iterator = winValues.First();
    const result: string[] = [];
    while (iterator && iterator.HasCurrent) {
      result.push(String(iterator.Current.Key));
      iterator.MoveNext();
    }
    return result;
  }
  return Array.from(memoryStore.keys());
}

export const ApplicationSettings = {
  hasKey,
  getBoolean,
  setBoolean,
  getString,
  setString,
  getNumber,
  setNumber,
  remove,
  clear,
  flush,
  getAllKeys,
  registerPlatformSettingsBackend,
  setApplicationSettingsBackend,
  getApplicationSettingsBackend,
} as const;
