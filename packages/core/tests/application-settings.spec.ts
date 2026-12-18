import { afterEach, describe, expect, it } from 'vitest';
import {
  ApplicationSettings,
  resetApplicationSettings,
  setSharedPreferences,
  type AndroidSharedPreferences,
  type AndroidSharedPreferencesEditor,
} from '../src/application-settings.js';

function createMockSharedPreferences(): {
  prefs: AndroidSharedPreferences;
  backing: Map<string, unknown>;
  commits: number;
  applies: number;
} {
  const backing = new Map<string, unknown>();
  const state = { commits: 0, applies: 0 };

  const prefs: AndroidSharedPreferences = {
    contains: (key) => backing.has(key),
    getBoolean: (key, defValue) => (backing.has(key) ? Boolean(backing.get(key)) : defValue),
    getString: (key, defValue) => (backing.has(key) ? String(backing.get(key)) : defValue),
    getFloat: (key, defValue) => (backing.has(key) ? Number(backing.get(key)) : defValue),
    getLong: (key, defValue) => (backing.has(key) ? backing.get(key) : defValue),
    edit(): AndroidSharedPreferencesEditor {
      const ops: Array<() => void> = [];
      const editor: AndroidSharedPreferencesEditor = {
        putBoolean(key, value) {
          ops.push(() => backing.set(key, value));
          return editor;
        },
        putString(key, value) {
          ops.push(() => backing.set(key, value));
          return editor;
        },
        putLong(key, value) {
          ops.push(() => backing.set(key, value));
          return editor;
        },
        putFloat(key, value) {
          ops.push(() => backing.set(key, value));
          return editor;
        },
        remove(key) {
          ops.push(() => backing.delete(key));
          return editor;
        },
        clear() {
          ops.push(() => backing.clear());
          return editor;
        },
        apply() {
          for (const op of ops) op();
          state.applies++;
        },
        commit() {
          for (const op of ops) op();
          state.commits++;
          return true;
        },
      };
      return editor;
    },
    getAll() {
      const keys = Array.from(backing.keys());
      let idx = 0;
      return {
        keySet() {
          return {
            iterator() {
              return {
                hasNext: () => idx < keys.length,
                next: () => keys[idx++],
              };
            },
          };
        },
      };
    },
  };

  return {
    prefs,
    backing,
    get commits() {
      return state.commits;
    },
    get applies() {
      return state.applies;
    },
  };
}

describe('ApplicationSettings', () => {
  afterEach(() => {
    resetApplicationSettings();
  });

  it('stores and retrieves boolean, string, and number values headlessly', () => {
    ApplicationSettings.setBoolean('boolKey', false);
    expect(ApplicationSettings.getBoolean('boolKey')).toBe(false);
    ApplicationSettings.setBoolean('boolKey', true);
    expect(ApplicationSettings.getBoolean('boolKey', false)).toBe(true);
    expect(ApplicationSettings.getBoolean('boolKey')).toBe(true);

    ApplicationSettings.setString('stringKey', 'String value');
    expect(ApplicationSettings.getString('stringKey')).toBe('String value');

    ApplicationSettings.setNumber('numberKey', 54.321);
    expect(parseFloat(ApplicationSettings.getNumber('numberKey').toFixed(3))).toBe(54.321);
  });

  it('returns defaultValue or undefined when key is absent', () => {
    expect(ApplicationSettings.getString('missingStr', 'fallback')).toBe('fallback');
    expect(ApplicationSettings.getBoolean('missingBool', true)).toBe(true);
    expect(ApplicationSettings.getNumber('missingNum', 123.45)).toBe(123.45);

    expect(ApplicationSettings.getString('missingStr')).toBeUndefined();
    expect(ApplicationSettings.getBoolean('missingBool')).toBeUndefined();
    expect(ApplicationSettings.getNumber('missingNum')).toBeUndefined();
  });

  it('supports hasKey, remove, clear, flush, and getAllKeys', () => {
    expect(ApplicationSettings.hasKey('k1')).toBe(false);

    ApplicationSettings.setString('k1', 'v1');
    ApplicationSettings.setBoolean('k2', true);
    ApplicationSettings.setNumber('k3', 22);

    expect(ApplicationSettings.hasKey('k1')).toBe(true);
    expect(ApplicationSettings.hasKey('k2')).toBe(true);
    expect(ApplicationSettings.hasKey('k3')).toBe(true);
    expect(ApplicationSettings.getAllKeys().sort()).toEqual(['k1', 'k2', 'k3']);
    expect(ApplicationSettings.flush()).toBe(true);

    ApplicationSettings.remove('k2');
    expect(ApplicationSettings.hasKey('k2')).toBe(false);
    expect(ApplicationSettings.getAllKeys().sort()).toEqual(['k1', 'k3']);

    ApplicationSettings.clear();
    expect(ApplicationSettings.hasKey('k1')).toBe(false);
    expect(ApplicationSettings.hasKey('k3')).toBe(false);
    expect(ApplicationSettings.getAllKeys()).toEqual([]);
  });

  it('throws on invalid keys and mismatched value types (matching legacy automated tests)', () => {
    expect(() => ApplicationSettings.hasKey(undefined as unknown as string)).toThrow();
    expect(() => ApplicationSettings.hasKey(null as unknown as string)).toThrow();
    expect(() => ApplicationSettings.hasKey(123 as unknown as string)).toThrow();

    expect(() => ApplicationSettings.setBoolean('b', 'str' as unknown as boolean)).toThrow();
    expect(() => ApplicationSettings.setBoolean('b', 123 as unknown as boolean)).toThrow();
    expect(() => ApplicationSettings.setString('s', true as unknown as string)).toThrow();
    expect(() => ApplicationSettings.setString('s', 123 as unknown as string)).toThrow();
    expect(() => ApplicationSettings.setNumber('n', true as unknown as number)).toThrow();
    expect(() => ApplicationSettings.setNumber('n', '123' as unknown as number)).toThrow();
  });

  it('delegates to Android SharedPreferences when present', () => {
    const mock = createMockSharedPreferences();
    setSharedPreferences(mock.prefs);

    ApplicationSettings.setBoolean('flag', true);
    ApplicationSettings.setString('name', 'ns');
    ApplicationSettings.setNumber('pi', 3.14159);

    expect(ApplicationSettings.hasKey('flag')).toBe(true);
    expect(ApplicationSettings.getBoolean('flag')).toBe(true);
    expect(ApplicationSettings.getString('name')).toBe('ns');
    expect(ApplicationSettings.getNumber('pi')).toBeCloseTo(3.14159, 5);
    expect(ApplicationSettings.getAllKeys().sort()).toEqual(['flag', 'name', 'pi']);
    expect(ApplicationSettings.flush()).toBe(true);
    expect(mock.commits).toBe(1);
    expect(mock.applies).toBe(3);

    ApplicationSettings.remove('flag');
    expect(ApplicationSettings.hasKey('flag')).toBe(false);

    ApplicationSettings.clear();
    expect(ApplicationSettings.getAllKeys()).toEqual([]);
  });
});
