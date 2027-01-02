import { afterEach, describe, expect, it } from 'vitest';
import {
  ApplicationSettings,
  Connectivity,
  Dialogs,
  File,
  connectionType,
  knownFolders,
  registerPlatformConnectivityProvider,
  registerPlatformDialogAdapter,
  registerPlatformFileSystemBackend,
  registerPlatformSettingsBackend,
  resetApplicationSettings,
  resetConnectivity,
  resetFileSystem,
  setDialogAdapter,
  type ConnectionTypeValue,
} from '@ns-experiment/core';
import {
  createLinuxConnectivityProvider,
  createLinuxDialogAdapter,
  createLinuxFileSystemBackend,
  createLinuxSettingsBackend,
  installLinuxCorePlatform,
  resolveLinuxConnectivityBridge,
  resolveLinuxDialogsBridge,
  resolveLinuxPosixFsBridge,
  resolveLinuxSettingsBridge,
  type LinuxNativeConnectivityBridge,
  type LinuxNativeDialogBridge,
  type LinuxNativePosixFsBridge,
  type LinuxNativeSettingsBridge,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;
const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');

function makeMockNativeFs(root = '/xdg-linux'): LinuxNativePosixFsBridge {
  const dirs = new Set<string>([root, `${root}/docs`, `${root}/tmp`, `${root}/app`]);
  const files = new Map<string, Uint8Array>();
  const mtimes = new Map<string, number>();

  const ensureParent = (p: string) => {
    const idx = p.lastIndexOf('/');
    if (idx > 0) {
      const parent = p.slice(0, idx);
      ensureParent(parent);
      dirs.add(parent);
    }
  };

  return {
    documentsPath: `${root}/docs`,
    externalDocumentsPath: `${root}/docs`,
    tempPath: `${root}/tmp`,
    currentAppPath: `${root}/app`,
    exists: (p) => dirs.has(p) || files.has(p),
    isFolder: (p) => dirs.has(p),
    isFile: (p) => files.has(p),
    ensureFolder: (p) => {
      ensureParent(p);
      dirs.add(p);
      mtimes.set(p, Date.now());
    },
    ensureFile: (p) => {
      ensureParent(p);
      if (!files.has(p)) {
        files.set(p, new Uint8Array(0));
        mtimes.set(p, Date.now());
      }
    },
    readBytes: (p) => files.get(p) ?? null,
    writeBytes: (p, data) => {
      ensureParent(p);
      files.set(p, data.slice());
      mtimes.set(p, Date.now());
    },
    appendBytes: (p, data) => {
      ensureParent(p);
      const prev = files.get(p) ?? new Uint8Array(0);
      const merged = new Uint8Array(prev.length + data.length);
      merged.set(prev, 0);
      merged.set(data, prev.length);
      files.set(p, merged);
      mtimes.set(p, Date.now());
    },
    readText: (p) => new TextDecoder().decode(files.get(p) ?? new Uint8Array(0)),
    writeText: (p, content) => {
      ensureParent(p);
      files.set(p, new TextEncoder().encode(content));
      mtimes.set(p, Date.now());
    },
    appendText: (p, content) => {
      const chunk = new TextEncoder().encode(content);
      const prev = files.get(p) ?? new Uint8Array(0);
      const merged = new Uint8Array(prev.length + chunk.length);
      merged.set(prev, 0);
      merged.set(chunk, prev.length);
      files.set(p, merged);
      mtimes.set(p, Date.now());
    },
    copyFile: (src, dst) => {
      const bytes = files.get(src);
      if (!bytes) throw new Error(`Missing source: ${src}`);
      ensureParent(dst);
      files.set(dst, bytes.slice());
      mtimes.set(dst, Date.now());
    },
    rename: (oldPath, newPath) => {
      const bytes = files.get(oldPath);
      if (!bytes) throw new Error(`Missing entity: ${oldPath}`);
      ensureParent(newPath);
      files.delete(oldPath);
      files.set(newPath, bytes);
      mtimes.set(newPath, Date.now());
    },
    remove: (p) => {
      files.delete(p);
      dirs.delete(p);
    },
    clearFolder: (folderPath) => {
      const prefix = `${folderPath}/`;
      for (const k of Array.from(files.keys())) {
        if (k.startsWith(prefix)) files.delete(k);
      }
    },
    listEntries: (folderPath) => {
      const prefix = `${folderPath}/`;
      const out: Array<{ name: string; path: string; isFolder: boolean }> = [];
      for (const k of files.keys()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          out.push({ name: k.slice(prefix.length), path: k, isFolder: false });
        }
      }
      return out;
    },
    getSize: (p) => files.get(p)?.byteLength ?? 0,
    getLastModified: (p) => mtimes.get(p) ?? 1700000000000,
  };
}

function makeMockNativeSettings(): LinuxNativeSettingsBridge & { flushCount: number } {
  const store = new Map<string, boolean | string | number>();
  const mock: LinuxNativeSettingsBridge & { flushCount: number } = {
    flushCount: 0,
    hasKey: (k) => store.has(k),
    getBoolean: (k) => (store.has(k) ? Boolean(store.get(k)) : undefined),
    setBoolean: (k, v) => {
      store.set(k, v);
    },
    getString: (k) => (store.has(k) ? String(store.get(k)) : undefined),
    setString: (k, v) => {
      store.set(k, v);
    },
    getNumber: (k) => (store.has(k) ? Number(store.get(k)) : undefined),
    setNumber: (k, v) => {
      store.set(k, v);
    },
    remove: (k) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    flush: () => {
      mock.flushCount++;
      return true;
    },
    getAllKeys: () => Array.from(store.keys()),
  };
  return mock;
}

describe('@ns-experiment/core-linux', () => {
  afterEach(() => {
    delete g['__nsConnectivity'];
    delete g['__nsAppSettings'];
    delete g['__nsDialogs'];
    delete g['__nsPosixFs'];
    Reflect.deleteProperty(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL);
    registerPlatformConnectivityProvider(null);
    registerPlatformSettingsBackend(null);
    registerPlatformDialogAdapter(null);
    registerPlatformFileSystemBackend(null);
    setDialogAdapter(null);
    resetConnectivity();
    resetApplicationSettings();
    resetFileSystem();
  });

  describe('Connectivity adapter', () => {
    it('delegates to native globalThis.__nsConnectivity and normalizes netlink updates', () => {
      let current = connectionType.ethernet as number;
      let listener: ((next: number) => void) | null = null;
      let stopped = 0;

      const nativeBridge: LinuxNativeConnectivityBridge = {
        getConnectionType: () => current,
        startMonitoring: (cb) => {
          listener = cb;
        },
        stopMonitoring: () => {
          stopped++;
          listener = null;
        },
      };
      g['__nsConnectivity'] = nativeBridge;

      expect(resolveLinuxConnectivityBridge()).toBe(nativeBridge);

      const provider = createLinuxConnectivityProvider();
      expect(provider.getConnectionType()).toBe(connectionType.ethernet);

      const seen: ConnectionTypeValue[] = [];
      provider.startMonitoring((next) => seen.push(next));
      listener?.(connectionType.wifi);
      listener?.(connectionType.vpn);
      listener?.(999); // unknown -> normalized to none
      expect(seen).toEqual([connectionType.wifi, connectionType.vpn, connectionType.none]);

      current = connectionType.mobile;
      expect(provider.getConnectionType()).toBe(connectionType.mobile);

      provider.stopMonitoring();
      expect(stopped).toBe(1);
    });

    it('falls back gracefully when native connectivity bridge is absent', () => {
      expect(resolveLinuxConnectivityBridge()).toBeNull();
      const provider = createLinuxConnectivityProvider();
      expect(provider.getConnectionType()).toBe(connectionType.none);
      expect(() => provider.startMonitoring(() => {})).not.toThrow();
      expect(() => provider.stopMonitoring()).not.toThrow();

      const customFallback = createLinuxConnectivityProvider({
        fallbackConnectionType: connectionType.ethernet,
      });
      expect(customFallback.getConnectionType()).toBe(connectionType.ethernet);
    });
  });

  describe('ApplicationSettings adapter', () => {
    it('delegates typed reads, writes, defaults, flush, remove, clear, and keys to native XDG bridge', () => {
      const nativeBridge = makeMockNativeSettings();
      g['__nsAppSettings'] = nativeBridge;

      expect(resolveLinuxSettingsBridge()).toBe(nativeBridge);
      const backend = createLinuxSettingsBackend();

      expect(backend.hasKey('theme')).toBe(false);
      expect(backend.getString('theme', 'dark')).toBe('dark');
      expect(backend.getBoolean('sync', true)).toBe(true);
      expect(backend.getNumber('retries', 3)).toBe(3);

      backend.setString('theme', 'adwaita-dark');
      backend.setBoolean('sync', false);
      backend.setNumber('retries', 7.5);

      expect(backend.hasKey('theme')).toBe(true);
      expect(backend.getString('theme')).toBe('adwaita-dark');
      expect(backend.getBoolean('sync')).toBe(false);
      expect(backend.getNumber('retries')).toBe(7.5);
      expect(backend.flush?.()).toBe(true);
      expect(nativeBridge.flushCount).toBe(1);
      expect(backend.getAllKeys().sort()).toEqual(['retries', 'sync', 'theme']);

      backend.remove('sync');
      expect(backend.hasKey('sync')).toBe(false);
      backend.clear();
      expect(backend.getAllKeys()).toEqual([]);
    });

    it('falls back gracefully to isolated in-memory storage when native settings bridge is absent', () => {
      expect(resolveLinuxSettingsBridge()).toBeNull();
      const backend = createLinuxSettingsBackend();

      backend.setString('k', 'v');
      backend.setBoolean('b', true);
      backend.setNumber('n', 42);
      expect(backend.getString('k')).toBe('v');
      expect(backend.getBoolean('b')).toBe(true);
      expect(backend.getNumber('n')).toBe(42);
      expect(backend.flush?.()).toBe(true);
      backend.remove('b');
      expect(backend.hasKey('b')).toBe(false);
      backend.clear();
      expect(backend.getAllKeys()).toEqual([]);
    });
  });

  describe('Dialogs adapter', () => {
    it('delegates alert, confirm, prompt, login, and action to native GTK4 bridge with normalized defaults', async () => {
      const recorded: string[] = [];
      const nativeBridge: LinuxNativeDialogBridge = {
        alert: (opts) => {
          recorded.push(`alert:${opts.title}:${opts.okButtonText}`);
        },
        confirm: (opts) => {
          recorded.push(`confirm:${opts.title}:${opts.okButtonText}:${opts.cancelButtonText}`);
          return true;
        },
        prompt: (opts) => {
          recorded.push(`prompt:${opts.defaultText}`);
          return { result: true, text: 'linux-user' };
        },
        login: (opts) => {
          recorded.push(`login:${opts.userName}`);
          return { result: true, userName: opts.userName ?? '', password: 'secret' };
        },
        action: (opts) => {
          recorded.push(`action:${(opts.actions ?? []).join(',')}`);
          return 'Share';
        },
      };
      g['__nsDialogs'] = nativeBridge;

      expect(resolveLinuxDialogsBridge()).toBe(nativeBridge);
      const adapter = createLinuxDialogAdapter();

      await adapter.alert({ message: 'Saved' });
      expect(await adapter.confirm({ message: 'Delete?' })).toBe(true);
      expect(await adapter.prompt({ message: 'Name', defaultText: 'init' })).toEqual({
        result: true,
        text: 'linux-user',
      });
      expect(
        await adapter.login?.({ message: 'Sign in', username: 'alice', password: 'pw' }),
      ).toEqual({
        result: true,
        userName: 'alice',
        password: 'secret',
      });
      expect(await adapter.action({ message: 'Pick', actions: ['Copy', 'Share'] })).toBe('Share');

      expect(recorded).toEqual([
        'alert:Alert:OK',
        'confirm:Confirm:OK:Cancel',
        'prompt:init',
        'login:alice',
        'action:Copy,Share',
      ]);
    });

    it('falls back gracefully in headless environments and uses desktop host bridge when present', async () => {
      expect(resolveLinuxDialogsBridge()).toBeNull();
      const adapter = createLinuxDialogAdapter();

      await expect(adapter.alert({ message: 'Quiet' })).resolves.toBeUndefined();
      expect(await adapter.confirm({ message: 'Sure?' })).toBe(false);
      expect(await adapter.prompt({ message: 'Input', defaultText: 'abc' })).toEqual({
        result: false,
        text: 'abc',
      });
      expect(await adapter.login?.({ message: 'Auth', userName: 'bob' })).toEqual({
        result: false,
        userName: 'bob',
        password: '',
      });
      expect(await adapter.action({ message: 'Menu', cancelButtonText: 'Dismiss' })).toBe(
        'Dismiss',
      );

      Reflect.set(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL, {
        showDialog: () => ({ confirmed: true, nativeShown: false, backend: 'gtk4-alert-dialog' }),
      });
      expect(await adapter.confirm({ message: 'Desktop confirm' })).toBe(true);
    });
  });

  describe('FileSystem adapter', () => {
    it('wraps native globalThis.__nsPosixFs with full LSP parity', () => {
      const nativeFs = makeMockNativeFs('/xdg-test');
      g['__nsPosixFs'] = nativeFs;

      expect(resolveLinuxPosixFsBridge()).toBe(nativeFs);
      const fs = createLinuxFileSystemBackend();

      expect(fs.documentsPath).toBe('/xdg-test/docs');
      expect(fs.tempPath).toBe('/xdg-test/tmp');
      expect(fs.currentAppPath).toBe('/xdg-test/app');

      const f = '/xdg-test/docs/note.txt';
      fs.writeText?.(f, 'hello ');
      fs.appendText?.(f, 'linux');
      expect(fs.isFile(f)).toBe(true);
      expect(fs.readText?.(f)).toBe('hello linux');
      expect(fs.getSize(f)).toBe(11);
      expect(fs.getLastModified(f)).toBeInstanceOf(Date);

      // LSP parity: reject reading missing files or writing to folders
      expect(() => fs.readBytes('/xdg-test/docs/missing.bin')).toThrow('File not found');
      expect(() => fs.readBytes('/xdg-test/docs')).toThrow('File not found');
      expect(() => fs.writeBytes('/xdg-test/docs', new Uint8Array([1]))).toThrow(
        'Path exists as a folder',
      );
      expect(() => fs.ensureFile('/xdg-test/docs')).toThrow('Path exists as a folder');

      fs.copyFile(f, '/xdg-test/docs/copy.txt');
      fs.rename('/xdg-test/docs/copy.txt', '/xdg-test/docs/moved.txt');
      expect(fs.listEntries('/xdg-test/docs').map((e) => e.name).sort()).toEqual([
        'moved.txt',
        'note.txt',
      ]);
      fs.clearFolder('/xdg-test/docs');
      expect(fs.listEntries('/xdg-test/docs')).toEqual([]);
    });

    it('falls back gracefully when native __nsPosixFs is absent', () => {
      expect(resolveLinuxPosixFsBridge()).toBeNull();
      const memFallback = createLinuxFileSystemBackend({ nativeBridgeOnly: true });
      const filePath = `${memFallback.documentsPath}/fallback.txt`;
      memFallback.writeBytes(filePath, new TextEncoder().encode('ok'));
      expect(new TextDecoder().decode(memFallback.readBytes(filePath))).toBe('ok');
    });
  });

  describe('installLinuxCorePlatform()', () => {
    it('registers all 4 Linux backends platform-first into @ns-experiment/core and cleanly uninstalls', async () => {
      g['__nsConnectivity'] = {
        getConnectionType: () => connectionType.vpn,
        startMonitoring: () => {},
        stopMonitoring: () => {},
      } satisfies LinuxNativeConnectivityBridge;
      g['__nsAppSettings'] = makeMockNativeSettings();
      g['__nsDialogs'] = {
        alert: async () => {},
        confirm: async () => true,
        prompt: async () => ({ result: true, text: 'gtk4' }),
        action: async () => 'Open',
        login: async () => ({ result: true, userName: 'u', password: 'p' }),
      } satisfies LinuxNativeDialogBridge;
      g['__nsPosixFs'] = makeMockNativeFs('/linux-core-install');

      const installed = installLinuxCorePlatform();
      expect(installed.nativeBridges).toEqual({
        connectivity: true,
        settings: true,
        dialogs: true,
        fileSystem: true,
      });

      expect(Connectivity.getConnectionType()).toBe(connectionType.vpn);

      ApplicationSettings.setString('os', 'linux');
      expect(ApplicationSettings.getString('os')).toBe('linux');

      expect(await Dialogs.prompt('Enter')).toEqual({ result: true, text: 'gtk4' });

      expect(knownFolders.documents().path).toBe('/linux-core-install/docs');
      const docFile = knownFolders.documents().getFile('test.txt');
      docFile.writeTextSync('posix');
      expect(File.fromPath(docFile.path).readTextSync()).toBe('posix');

      installed.uninstall();
    });
  });
});
