import type { ApplicationSettingsBackend } from '@ns-experiment/core';
import {
  isObjectOrFunction,
  readCoreNamespaceMember,
  readProperty,
  resolveAndroidContext,
  type AndroidCoreGlobalScope,
} from './globals.js';

export const ANDROID_SETTINGS_BRIDGE_CLASS =
  'org.nativescript.experiment.core.NsAndroidSettingsBridge' as const;

/**
 * TypeScript mirror of `org.nativescript.experiment.core.NsAndroidSettingsBridge`
 * backed by Android `SharedPreferences` (`prefs.db`).
 */
export interface AndroidSettingsBridge {
  init?(context: unknown): boolean | void;
  isInitialized?(): boolean;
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

export interface AndroidSettingsOptions {
  bridge?: AndroidSettingsBridge | undefined;
  context?: unknown;
  scope?: AndroidCoreGlobalScope | typeof globalThis | undefined;
}

export function isAndroidSettingsBridge(value: unknown): value is AndroidSettingsBridge {
  if (!isObjectOrFunction(value)) {
    return false;
  }
  return (
    typeof readProperty(value, 'hasKey') === 'function' &&
    typeof readProperty(value, 'getBoolean') === 'function' &&
    typeof readProperty(value, 'setBoolean') === 'function' &&
    typeof readProperty(value, 'getString') === 'function' &&
    typeof readProperty(value, 'setString') === 'function' &&
    typeof readProperty(value, 'getNumber') === 'function' &&
    typeof readProperty(value, 'setNumber') === 'function' &&
    typeof readProperty(value, 'remove') === 'function' &&
    typeof readProperty(value, 'clear') === 'function' &&
    typeof readProperty(value, 'getAllKeysJson') === 'function'
  );
}

export function resolveAndroidSettingsBridge(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
): AndroidSettingsBridge | undefined {
  const overrideCandidate = readProperty(scope, '__nsAndroidSettingsBridge');
  if (isAndroidSettingsBridge(overrideCandidate)) {
    return overrideCandidate;
  }
  const liveBridge = readCoreNamespaceMember(scope, 'NsAndroidSettingsBridge');
  return isAndroidSettingsBridge(liveBridge) ? liveBridge : undefined;
}

export function createAndroidSettingsBackend(
  options: AndroidSettingsOptions = {},
): ApplicationSettingsBackend | undefined {
  const scope = options.scope ?? globalThis;
  const bridge = options.bridge ?? resolveAndroidSettingsBridge(scope);
  if (!bridge) {
    return undefined;
  }

  let initialized = false;
  const ensureInit = (): void => {
    if (initialized) {
      return;
    }
    if (typeof bridge.isInitialized === 'function' && bridge.isInitialized()) {
      initialized = true;
      return;
    }
    if (typeof bridge.init === 'function') {
      const ctx = resolveAndroidContext(scope, options.context);
      if (ctx !== undefined) {
        const res = bridge.init(ctx);
        initialized = res !== false;
        return;
      }
    }
    initialized = true;
  };

  // Eagerly initialize when an Android Context is already present.
  ensureInit();

  return {
    hasKey(key: string): boolean {
      ensureInit();
      return Boolean(bridge.hasKey(key));
    },

    getBoolean(key: string, defaultValue?: boolean): boolean | undefined {
      ensureInit();
      const code = Number(bridge.getBoolean(key));
      if (code === -1 || Number.isNaN(code)) {
        return defaultValue;
      }
      return code === 1;
    },

    setBoolean(key: string, value: boolean): void {
      ensureInit();
      bridge.setBoolean(key, value);
    },

    getString(key: string, defaultValue?: string): string | undefined {
      ensureInit();
      const val = bridge.getString(key, null);
      return val === null || val === undefined ? defaultValue : String(val);
    },

    setString(key: string, value: string): void {
      ensureInit();
      bridge.setString(key, value);
    },

    getNumber(key: string, defaultValue?: number): number | undefined {
      ensureInit();
      const val = bridge.getNumber(key);
      return val === null || val === undefined ? defaultValue : Number(val);
    },

    setNumber(key: string, value: number): void {
      ensureInit();
      bridge.setNumber(key, value);
    },

    remove(key: string): void {
      ensureInit();
      bridge.remove(key);
    },

    clear(): void {
      ensureInit();
      bridge.clear();
    },

    flush(): boolean {
      ensureInit();
      return typeof bridge.flush === 'function' ? Boolean(bridge.flush()) : true;
    },

    getAllKeys(): string[] {
      ensureInit();
      const raw = bridge.getAllKeysJson();
      if (!raw) {
        return [];
      }
      try {
        const parsed: unknown = JSON.parse(String(raw));
        if (!Array.isArray(parsed)) {
          return [];
        }
        return parsed.map((item) => String(item));
      } catch {
        return [];
      }
    },
  };
}
