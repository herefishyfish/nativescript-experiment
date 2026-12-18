/**
 * `@nativescript/core`-compatible `ApplicationSettings` key-value store.
 *
 * - On Android: backs onto `android.content.SharedPreferences` (`prefs.db`) via
 *   `Application.android.context` or `com.tns.NativeScriptApplication.getInstance()`.
 * - Headless / Node / Vitest: backs onto an in-memory `Map`.
 */

import { Application } from './application/index.js';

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

interface AndroidSettingsGlobals {
  com?: {
    tns?: {
      NativeScriptApplication?: {
        getInstance(): {
          getApplicationContext?(): {
            getSharedPreferences?(name: string, mode: number): AndroidSharedPreferences;
          };
          getSharedPreferences?(name: string, mode: number): AndroidSharedPreferences;
        } | null;
      };
    };
  };
  java?: {
    lang?: {
      Double?: {
        doubleToRawLongBits(value: unknown): unknown;
        longBitsToDouble(bits: unknown): number;
      };
    };
  };
  long?: (value: number) => unknown;
  float?: (value: number) => unknown;
  double?: (value: number) => unknown;
}

const PREFS_NAME = 'prefs.db';
const memoryStore = new Map<string, boolean | string | number>();

let customSharedPreferences: AndroidSharedPreferences | null = null;
let cachedSharedPreferences: AndroidSharedPreferences | null = null;

/**
 * Override the Android `SharedPreferences` handle (useful for testing or custom hosts).
 * Pass `null` to restore automatic detection (Android SharedPreferences or in-memory Map).
 */
export function setSharedPreferences(prefs: AndroidSharedPreferences | null): void {
  customSharedPreferences = prefs;
  cachedSharedPreferences = null;
}

/** Reset cached handles and clear the headless in-memory store. */
export function resetApplicationSettings(): void {
  customSharedPreferences = null;
  cachedSharedPreferences = null;
  memoryStore.clear();
}

function resolveSharedPreferences(): AndroidSharedPreferences | null {
  if (customSharedPreferences) {
    return customSharedPreferences;
  }
  if (cachedSharedPreferences) {
    return cachedSharedPreferences;
  }

  const appCtx = Application.android?.context as
    | {
        getApplicationContext?: () => {
          getSharedPreferences?: (name: string, mode: number) => AndroidSharedPreferences;
        };
        getSharedPreferences?: (name: string, mode: number) => AndroidSharedPreferences;
      }
    | undefined;

  if (appCtx) {
    const target = appCtx.getApplicationContext?.() ?? appCtx;
    if (typeof target.getSharedPreferences === 'function') {
      cachedSharedPreferences = target.getSharedPreferences(PREFS_NAME, 0);
      return cachedSharedPreferences;
    }
  }

  const g = globalThis as unknown as AndroidSettingsGlobals;
  const nativeApp = g.com?.tns?.NativeScriptApplication?.getInstance?.();
  if (nativeApp) {
    const target = nativeApp.getApplicationContext?.() ?? nativeApp;
    if (typeof target.getSharedPreferences === 'function') {
      cachedSharedPreferences = target.getSharedPreferences(PREFS_NAME, 0);
      return cachedSharedPreferences;
    }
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
  const prefs = resolveSharedPreferences();
  if (prefs) {
    return prefs.contains(key);
  }
  return memoryStore.has(key);
}

export function getBoolean(key: string, defaultValue?: boolean): boolean {
  assertValidKey(key);
  const prefs = resolveSharedPreferences();
  if (prefs) {
    if (prefs.contains(key)) {
      return prefs.getBoolean(key, false);
    }
    return defaultValue as boolean;
  }
  if (memoryStore.has(key)) {
    return Boolean(memoryStore.get(key));
  }
  return defaultValue as boolean;
}

export function setBoolean(key: string, value: boolean): void {
  assertValidKey(key);
  assertValidValue(value, 'boolean');
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    editor.putBoolean(key, value);
    editor.apply();
    return;
  }
  memoryStore.set(key, value);
}

export function getString(key: string, defaultValue?: string): string {
  assertValidKey(key);
  const prefs = resolveSharedPreferences();
  if (prefs) {
    if (prefs.contains(key)) {
      return prefs.getString(key, '');
    }
    return defaultValue as string;
  }
  if (memoryStore.has(key)) {
    return String(memoryStore.get(key));
  }
  return defaultValue as string;
}

export function setString(key: string, value: string): void {
  assertValidKey(key);
  assertValidValue(value, 'string');
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    editor.putString(key, value);
    editor.apply();
    return;
  }
  memoryStore.set(key, value);
}

export function getNumber(key: string, defaultValue?: number): number {
  assertValidKey(key);
  const prefs = resolveSharedPreferences();
  if (prefs) {
    if (!prefs.contains(key)) {
      return defaultValue as number;
    }
    const g = globalThis as unknown as AndroidSettingsGlobals;
    const javaDouble = g.java?.lang?.Double;
    if (javaDouble && typeof prefs.getLong === 'function') {
      const zeroLong = typeof g.long === 'function' ? g.long(0) : 0;
      let bits: unknown;
      try {
        bits = prefs.getLong(key, zeroLong);
      } catch {
        // Legacy migration fallback if previously stored as float
        const zeroFloat = typeof g.float === 'function' ? g.float(0.0) : 0.0;
        const oldVal = typeof prefs.getFloat === 'function' ? prefs.getFloat(key, zeroFloat as number) : 0;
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
  if (memoryStore.has(key)) {
    return Number(memoryStore.get(key));
  }
  return defaultValue as number;
}

export function setNumber(key: string, value: number): void {
  assertValidKey(key);
  assertValidValue(value, 'number');
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    const g = globalThis as unknown as AndroidSettingsGlobals;
    const javaDouble = g.java?.lang?.Double;
    if (javaDouble && typeof editor.putLong === 'function') {
      const doubleVal = typeof g.double === 'function' ? g.double(value) : value;
      editor.putLong(key, javaDouble.doubleToRawLongBits(doubleVal));
    } else if (typeof editor.putFloat === 'function') {
      editor.putFloat(key, value);
    } else if (typeof editor.putLong === 'function') {
      editor.putLong(key, value);
    }
    editor.apply();
    return;
  }
  memoryStore.set(key, value);
}

export function remove(key: string): void {
  assertValidKey(key);
  const prefs = resolveSharedPreferences();
  if (prefs) {
    const editor = prefs.edit();
    editor.remove(key);
    editor.apply();
    return;
  }
  memoryStore.delete(key);
}

export function clear(): void {
  const prefs = resolveSharedPreferences();
  if (prefs) {
    prefs.edit().clear().apply();
    return;
  }
  memoryStore.clear();
}

export function flush(): boolean {
  const prefs = resolveSharedPreferences();
  if (prefs) {
    return Boolean(prefs.edit().commit());
  }
  return true;
}

export function getAllKeys(): string[] {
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
} as const;
