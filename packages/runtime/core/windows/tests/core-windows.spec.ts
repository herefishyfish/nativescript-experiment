import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApplicationSettings,
  Connectivity,
  Dialogs,
  File,
  connectionType,
  getApplicationSettingsBackend,
  getConnectionType,
  getDialogAdapter,
  getFileSystemBackend,
  knownFolders,
  registerPlatformConnectivityProvider,
  registerPlatformDialogAdapter,
  registerPlatformFileSystemBackend,
  registerPlatformSettingsBackend,
  resetApplicationSettings,
  resetConnectivity,
  resetFileSystem,
  setDialogAdapter,
  type ConnectionTypeChangedCallback,
  type ConnectionTypeValue,
} from '@ns-experiment/core';
import {
  createWindowsConnectivityProvider,
  createWindowsDialogAdapter,
  createWindowsFileSystemBackend,
  createWindowsSettingsBackend,
  hasWindowsNativeConnectivityBridge,
  hasWindowsNativeDialogBridge,
  hasWindowsNativeFsBridge,
  hasWindowsNativeSettingsBridge,
  installWindowsCorePlatform,
  isWindowsHeadlessOrNoActivate,
  type WindowsNativeConnectivityBridge,
  type WindowsNativeDialogBridge,
  type WindowsNativeFsBridge,
  type WindowsNativeSettingsBridge,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

function makeMockWinFsBridge(): WindowsNativeFsBridge {
  const files = new Map<string, Uint8Array>();
  const folders = new Set<string>(['C:/Users/Test/Documents', 'C:/Temp', 'C:/App']);
  const mtimes = new Map<string, number>();

  const ensureParent = (p: string): void => {
    const idx = p.lastIndexOf('/');
    if (idx > 2) {
      folders.add(p.slice(0, idx));
    }
  };

  return {
    documentsPath: 'C:\\Users\\Test\\Documents',
    externalDocumentsPath: 'C:\\Users\\Test\\Documents',
    tempPath: 'C:\\Temp',
    currentAppPath: 'C:\\App',
    exists: (p) => files.has(p) || folders.has(p),
    isFolder: (p) => folders.has(p),
    isFile: (p) => files.has(p),
    ensureFolder: (p) => {
      folders.add(p);
    },
    ensureFile: (p) => {
      ensureParent(p);
      if (!files.has(p)) {
        files.set(p, new Uint8Array(0));
        mtimes.set(p, 1700000000000);
      }
    },
    readBytes: (p) => files.get(p) ?? null,
    writeBytes: (p, data) => {
      ensureParent(p);
      files.set(p, data.slice());
      mtimes.set(p, 1700000001000);
    },
    appendBytes: (p, data) => {
      ensureParent(p);
      const prev = files.get(p) ?? new Uint8Array(0);
      const merged = new Uint8Array(prev.length + data.length);
      merged.set(prev, 0);
      merged.set(data, prev.length);
      files.set(p, merged);
      mtimes.set(p, 1700000002000);
    },
    readText: (p) => new TextDecoder().decode(files.get(p) ?? new Uint8Array(0)),
    writeText: (p, content) => {
      ensureParent(p);
      files.set(p, new TextEncoder().encode(content));
      mtimes.set(p, 1700000003000);
    },
    appendText: (p, content) => {
      const enc = new TextEncoder().encode(content);
      const prev = files.get(p) ?? new Uint8Array(0);
      const merged = new Uint8Array(prev.length + enc.length);
      merged.set(prev, 0);
      merged.set(enc, prev.length);
      files.set(p, merged);
      mtimes.set(p, 1700000004000);
    },
    copyFile: (src, dst) => {
      const bytes = files.get(src);
      if (!bytes) throw new Error(`Missing src: ${src}`);
      ensureParent(dst);
      files.set(dst, bytes.slice());
      mtimes.set(dst, 1700000005000);
    },
    rename: (oldP, newP) => {
      const bytes = files.get(oldP);
      if (!bytes) throw new Error(`Missing old: ${oldP}`);
      files.delete(oldP);
      files.set(newP, bytes);
      mtimes.set(newP, 1700000006000);
    },
    remove: (p) => {
      files.delete(p);
      folders.delete(p);
    },
    clearFolder: (p) => {
      const prefix = `${p}/`;
      for (const k of Array.from(files.keys())) {
        if (k.startsWith(prefix)) files.delete(k);
      }
    },
    listEntries: (p) => {
      const prefix = `${p}/`;
      const out: { name: string; path: string; isFolder: boolean }[] = [];
      for (const k of files.keys()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          out.push({ name: k.slice(prefix.length), path: k, isFolder: false });
        }
      }
      return out;
    },
    getSize: (p) => files.get(p)?.byteLength ?? 0,
    getLastModified: (p) => mtimes.get(p) ?? 0,
  };
}

function makeMockWinSettingsBridge(): WindowsNativeSettingsBridge {
  const store = new Map<string, boolean | string | number>();
  return {
    hasKey: (k) => store.has(k),
    getBoolean: (k, def) => (store.has(k) ? Boolean(store.get(k)) : def),
    setBoolean: (k, v) => {
      store.set(k, v);
    },
    getString: (k, def) => (store.has(k) ? String(store.get(k)) : def),
    setString: (k, v) => {
      store.set(k, v);
    },
    getNumber: (k, def) => (store.has(k) ? Number(store.get(k)) : def),
    setNumber: (k, v) => {
      store.set(k, v);
    },
    remove: (k) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    flush: () => true,
    getAllKeys: () => Array.from(store.keys()),
  };
}

describe('@ns-experiment/core-windows', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    savedEnv['NS_NO_ACTIVATE'] = process.env['NS_NO_ACTIVATE'];
    savedEnv['DYAD_SELFTEST_OUT'] = process.env['DYAD_SELFTEST_OUT'];
    savedEnv['NS_HEADLESS_DIALOGS'] = process.env['NS_HEADLESS_DIALOGS'];
    delete process.env['NS_NO_ACTIVATE'];
    delete process.env['DYAD_SELFTEST_OUT'];
    delete process.env['NS_HEADLESS_DIALOGS'];
  });

  afterEach(() => {
    delete g['__nsWinFs'];
    delete g['NativeScript'];
    delete g['__nsConnectivity'];
    delete g['__nsAppSettings'];
    delete g['__nsDialogs'];

    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }

    registerPlatformFileSystemBackend(null);
    registerPlatformConnectivityProvider(null);
    registerPlatformSettingsBackend(null);
    registerPlatformDialogAdapter(null);
    setDialogAdapter(null);
    resetFileSystem();
    resetConnectivity();
    resetApplicationSettings();
  });

  describe('FileSystem adapter', () => {
    it('returns null gracefully when globalThis.__nsWinFs is absent', () => {
      expect(hasWindowsNativeFsBridge()).toBe(false);
      expect(createWindowsFileSystemBackend()).toBeNull();
    });

    it('wraps globalThis.__nsWinFs with normalized paths, binary/text I/O, and folder guards', () => {
      g['__nsWinFs'] = makeMockWinFsBridge();
      expect(hasWindowsNativeFsBridge()).toBe(true);

      const backend = createWindowsFileSystemBackend();
      expect(backend).not.toBeNull();
      expect(backend!.documentsPath).toBe('C:/Users/Test/Documents');
      expect(backend!.tempPath).toBe('C:/Temp');
      expect(backend!.currentAppPath).toBe('C:/App');

      const docPath = 'C:\\Users\\Test\\Documents\\hello.txt';
      backend!.writeText!(docPath, 'hello');
      backend!.appendText!(docPath, ' win32');
      expect(backend!.exists(docPath)).toBe(true);
      expect(backend!.isFile(docPath)).toBe(true);
      expect(backend!.readText!(docPath)).toBe('hello win32');
      expect(backend!.getSize(docPath)).toBe(11);
      expect(backend!.getLastModified(docPath)).toBeInstanceOf(Date);
      expect(backend!.getLastModified(docPath).getTime()).toBe(1700000004000);

      // Binary copy + rename + listing + remove
      const binPath = 'C:/Temp/data.bin';
      backend!.writeBytes(binPath, new Uint8Array([1, 2, 3]));
      backend!.appendBytes(binPath, new Uint8Array([4, 5]));
      expect(Array.from(backend!.readBytes(binPath))).toEqual([1, 2, 3, 4, 5]);

      backend!.copyFile(binPath, 'C:/Temp/copy.bin');
      backend!.rename('C:/Temp/copy.bin', 'C:/Temp/moved.bin');
      expect(backend!.exists('C:/Temp/copy.bin')).toBe(false);
      expect(backend!.exists('C:/Temp/moved.bin')).toBe(true);
      expect(backend!.listEntries('C:/Temp').map((e) => e.name).sort()).toEqual([
        'data.bin',
        'moved.bin',
      ]);

      // Folder/missing invariants
      expect(() => backend!.readBytes('C:/Temp')).toThrow(/File not found/);
      expect(() => backend!.writeBytes('C:/Temp', new Uint8Array([1]))).toThrow(/folder/);
      expect(() => backend!.ensureFile('C:/Temp')).toThrow(/folder/);

      backend!.clearFolder('C:/Temp');
      expect(backend!.listEntries('C:/Temp')).toEqual([]);
    });

    it('also discovers globalThis.NativeScript.FileSystem secondary alias', () => {
      g['NativeScript'] = { FileSystem: makeMockWinFsBridge() };
      expect(hasWindowsNativeFsBridge()).toBe(true);
      const backend = createWindowsFileSystemBackend();
      expect(backend?.documentsPath).toBe('C:/Users/Test/Documents');
    });
  });

  describe('Connectivity adapter', () => {
    it('falls back gracefully when globalThis.__nsConnectivity is absent', () => {
      expect(hasWindowsNativeConnectivityBridge()).toBe(false);
      const provider = createWindowsConnectivityProvider();
      expect(provider.getConnectionType()).toBe(connectionType.none);
      const cb = vi.fn();
      expect(() => provider.startMonitoring(cb)).not.toThrow();
      expect(() => provider.stopMonitoring()).not.toThrow();
    });

    it('delegates to native iphlpapi bridge and normalizes connection types', () => {
      let current: number = connectionType.ethernet;
      let listener: ConnectionTypeChangedCallback | null = null;
      const stopSpy = vi.fn(() => {
        listener = null;
      });
      const bridge: WindowsNativeConnectivityBridge = {
        getConnectionType: () => current,
        startMonitoring: (cb) => {
          listener = cb;
        },
        stopMonitoring: stopSpy,
      };
      g['__nsConnectivity'] = bridge;
      expect(hasWindowsNativeConnectivityBridge()).toBe(true);

      const provider = createWindowsConnectivityProvider();
      expect(provider.getConnectionType()).toBe(connectionType.ethernet);

      const seen: ConnectionTypeValue[] = [];
      provider.startMonitoring((next) => seen.push(next));
      listener?.(connectionType.wifi);
      listener?.(connectionType.vpn);
      // Out-of-range numeric value safely normalizes to connectionType.none
      listener?.(99 as ConnectionTypeValue);
      expect(seen).toEqual([connectionType.wifi, connectionType.vpn, connectionType.none]);

      current = connectionType.mobile;
      expect(provider.getConnectionType()).toBe(connectionType.mobile);

      provider.stopMonitoring();
      expect(stopSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('ApplicationSettings adapter', () => {
    it('falls back gracefully to isolated in-memory storage when globalThis.__nsAppSettings is absent', () => {
      expect(hasWindowsNativeSettingsBridge()).toBe(false);
      const backend = createWindowsSettingsBackend();
      expect(backend.hasKey('k')).toBe(false);
      expect(backend.getBoolean('k', true)).toBe(true);
      expect(backend.getString('k', 'def')).toBe('def');
      expect(backend.getNumber('k', 42)).toBe(42);

      backend.setBoolean('b', true);
      backend.setString('s', 'win');
      backend.setNumber('n', 3.14);
      expect(backend.hasKey('b')).toBe(true);
      expect(backend.getBoolean('b')).toBe(true);
      expect(backend.getString('s')).toBe('win');
      expect(backend.getNumber('n')).toBe(3.14);
      expect(backend.getAllKeys().sort()).toEqual(['b', 'n', 's']);
      expect(backend.flush?.()).toBe(true);

      backend.remove('b');
      expect(backend.hasKey('b')).toBe(false);
      backend.clear();
      expect(backend.getAllKeys()).toEqual([]);
    });

    it('delegates directly to Win32 Registry bridge when globalThis.__nsAppSettings is present', () => {
      const mockBridge = makeMockWinSettingsBridge();
      const setNumSpy = vi.spyOn(mockBridge, 'setNumber');
      g['__nsAppSettings'] = mockBridge;
      expect(hasWindowsNativeSettingsBridge()).toBe(true);

      const backend = createWindowsSettingsBackend();
      backend.setBoolean('dark', true);
      backend.setString('locale', 'en-US');
      backend.setNumber('ratio', 1.61803398875);

      expect(setNumSpy).toHaveBeenCalledWith('ratio', 1.61803398875);
      expect(backend.getBoolean('dark')).toBe(true);
      expect(backend.getString('locale')).toBe('en-US');
      expect(backend.getNumber('ratio')).toBe(1.61803398875);
      expect(backend.getAllKeys().sort()).toEqual(['dark', 'locale', 'ratio']);
    });
  });

  describe('Dialogs adapter + zero-focus-steal guard', () => {
    it('returns non-blocking defaults when globalThis.__nsDialogs is absent', async () => {
      expect(hasWindowsNativeDialogBridge()).toBe(false);
      const adapter = createWindowsDialogAdapter();
      await expect(adapter.alert({ message: 'hi' })).resolves.toBeUndefined();
      await expect(adapter.confirm({ message: 'ok?' })).resolves.toBe(false);
      await expect(adapter.prompt({ message: 'name?', defaultText: 'bob' })).resolves.toEqual({
        result: false,
        text: 'bob',
      });
      await expect(
        adapter.login!({ message: 'auth', userName: 'alice', password: 'pw' }),
      ).resolves.toEqual({
        result: false,
        userName: 'alice',
        password: 'pw',
      });
      await expect(
        adapter.action({ message: 'pick', cancelButtonText: 'Abort', actions: ['A', 'B'] }),
      ).resolves.toBe('Abort');
    });

    it('delegates to native WinUI ContentDialog bridge when interactive', async () => {
      const bridge: WindowsNativeDialogBridge = {
        alert: vi.fn(async () => {}),
        confirm: vi.fn(async () => true),
        prompt: vi.fn(async () => ({ result: true, text: 'typed' })),
        login: vi.fn(async () => ({ result: true, userName: 'u', password: 'p' })),
        action: vi.fn(async () => 'Option B'),
      };
      g['__nsDialogs'] = bridge;
      expect(hasWindowsNativeDialogBridge()).toBe(true);
      expect(isWindowsHeadlessOrNoActivate()).toBe(false);

      const adapter = createWindowsDialogAdapter();
      await adapter.alert({ title: 'T', message: 'M' });
      expect(bridge.alert).toHaveBeenCalledTimes(1);
      expect(await adapter.confirm({ message: 'proceed?' })).toBe(true);
      expect(await adapter.prompt({ message: 'enter' })).toEqual({ result: true, text: 'typed' });
      expect(await adapter.login!({ message: 'sign in' })).toEqual({
        result: true,
        userName: 'u',
        password: 'p',
      });
      expect(await adapter.action({ actions: ['Option A', 'Option B'] })).toBe('Option B');
    });

    it('blocks native dialog invocation when NS_NO_ACTIVATE=1 or DYAD_SELFTEST_OUT is set', async () => {
      const bridge: WindowsNativeDialogBridge = {
        alert: vi.fn(async () => {}),
        confirm: vi.fn(async () => true),
        prompt: vi.fn(async () => ({ result: true, text: 'never' })),
        login: vi.fn(async () => ({ result: true, userName: 'never', password: 'never' })),
        action: vi.fn(async () => 'never'),
      };
      g['__nsDialogs'] = bridge;
      const adapter = createWindowsDialogAdapter();

      process.env['NS_NO_ACTIVATE'] = '1';
      expect(isWindowsHeadlessOrNoActivate()).toBe(true);
      expect(await adapter.confirm({ message: 'should not show' })).toBe(false);
      expect(await adapter.prompt({ defaultText: 'safe' })).toEqual({ result: false, text: 'safe' });
      expect(bridge.confirm).not.toHaveBeenCalled();
      expect(bridge.prompt).not.toHaveBeenCalled();

      delete process.env['NS_NO_ACTIVATE'];
      process.env['DYAD_SELFTEST_OUT'] = 'selftest.json';
      expect(isWindowsHeadlessOrNoActivate()).toBe(true);
      expect(await adapter.action({ cancelButtonText: 'Nope', actions: ['X'] })).toBe('Nope');
      expect(bridge.action).not.toHaveBeenCalled();
    });
  });

  describe('installWindowsCorePlatform()', () => {
    it('leaves @ns-experiment/core defaults untouched when no native bridges are present', () => {
      const status = installWindowsCorePlatform();
      expect(status).toEqual({
        installed: false,
        fileSystem: false,
        connectivity: false,
        settings: false,
        dialogs: false,
      });
      expect(getApplicationSettingsBackend()).toBeNull();
      expect(getDialogAdapter()).toBeNull();
    });

    it('wires all 4 Win32/WinUI backends into @ns-experiment/core when bridges are present', async () => {
      g['__nsWinFs'] = makeMockWinFsBridge();
      g['__nsConnectivity'] = {
        getConnectionType: () => connectionType.wifi,
        startMonitoring: () => {},
        stopMonitoring: () => {},
      } satisfies WindowsNativeConnectivityBridge;
      g['__nsAppSettings'] = makeMockWinSettingsBridge();
      g['__nsDialogs'] = {
        alert: async () => {},
        confirm: async () => true,
        prompt: async () => ({ result: true, text: 'winui' }),
        login: async () => ({ result: true, userName: 'win', password: 'ok' }),
        action: async () => 'Share',
      } satisfies WindowsNativeDialogBridge;

      const status = installWindowsCorePlatform();
      expect(status).toEqual({
        installed: true,
        fileSystem: true,
        connectivity: true,
        settings: true,
        dialogs: true,
      });

      // Verify end-to-end through @ns-experiment/core APIs
      expect(getFileSystemBackend().documentsPath).toBe('C:/Users/Test/Documents');
      const file = knownFolders.documents().getFile('win-wired.txt');
      file.writeTextSync('direct-win32');
      expect(File.fromPath(file.path).readTextSync()).toBe('direct-win32');

      expect(getConnectionType()).toBe(connectionType.wifi);
      expect(Connectivity.getConnectionType()).toBe(connectionType.wifi);

      ApplicationSettings.setString('engine', 'win32-registry');
      expect(ApplicationSettings.getString('engine')).toBe('win32-registry');

      expect(await Dialogs.confirm('Ready?')).toBe(true);
      expect(await Dialogs.prompt('Tag?')).toEqual({ result: true, text: 'winui' });
      expect(await Dialogs.action({ actions: ['Share'] })).toBe('Share');
    });
  });
});
