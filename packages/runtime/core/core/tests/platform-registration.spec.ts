import { afterEach, describe, expect, it } from 'vitest';
import {
  ApplicationSettings,
  Connectivity,
  Dialogs,
  File,
  connectionType,
  getApplicationSettingsBackend,
  getConnectionType,
  getConnectivityProvider,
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
  setApplicationSettingsBackend,
  setConnectivityProvider,
  setDialogAdapter,
  setFileSystemBackend,
  startMonitoring,
  stopMonitoring,
  type ApplicationSettingsBackend,
  type ConnectionTypeChangedCallback,
  type ConnectionTypeValue,
  type ConnectivityProvider,
  type DialogAdapter,
  type FileSystemBackend,
} from '../src/index.js';
import { createAndroidFileSystemBackend } from '../src/file-system/index.js';

const g = globalThis as Record<string, unknown>;

function makeMemorySettingsBackend(prefix = ''): ApplicationSettingsBackend {
  const store = new Map<string, boolean | string | number>();
  return {
    hasKey: (key) => store.has(prefix + key),
    getBoolean: (key) => {
      const k = prefix + key;
      return store.has(k) ? Boolean(store.get(k)) : undefined;
    },
    setBoolean: (key, value) => {
      store.set(prefix + key, value);
    },
    getString: (key) => {
      const k = prefix + key;
      return store.has(k) ? String(store.get(k)) : undefined;
    },
    setString: (key, value) => {
      store.set(prefix + key, value);
    },
    getNumber: (key) => {
      const k = prefix + key;
      return store.has(k) ? Number(store.get(k)) : undefined;
    },
    setNumber: (key, value) => {
      store.set(prefix + key, value);
    },
    remove: (key) => {
      store.delete(prefix + key);
    },
    clear: () => {
      store.clear();
    },
    flush: () => true,
    getAllKeys: () =>
      Array.from(store.keys()).map((k) => (prefix && k.startsWith(prefix) ? k.slice(prefix.length) : k)),
  };
}

function makeStubDialogAdapter(tag: string): DialogAdapter {
  return {
    async alert() {},
    async confirm() {
      return tag === 'global' || tag === 'override';
    },
    async prompt() {
      return { result: true, text: tag };
    },
    async action() {
      return tag;
    },
    async login() {
      return { result: true, userName: tag, password: 'pw' };
    },
  };
}

function makeStubFsBackend(root: string): FileSystemBackend {
  const files = new Map<string, Uint8Array>();
  return {
    documentsPath: `${root}/docs`,
    externalDocumentsPath: `${root}/ext`,
    tempPath: `${root}/tmp`,
    currentAppPath: `${root}/app`,
    exists: (p) => files.has(p),
    isFolder: () => false,
    isFile: (p) => files.has(p),
    ensureFolder: () => {},
    ensureFile: (p) => {
      if (!files.has(p)) files.set(p, new Uint8Array(0));
    },
    readBytes: (p) => files.get(p) ?? new Uint8Array(0),
    writeBytes: (p, data) => {
      files.set(p, data.slice());
    },
    appendBytes: (p, data) => {
      const prev = files.get(p) ?? new Uint8Array(0);
      const merged = new Uint8Array(prev.length + data.length);
      merged.set(prev);
      merged.set(data, prev.length);
      files.set(p, merged);
    },
    copyFile: (src, dst) => {
      files.set(dst, (files.get(src) ?? new Uint8Array(0)).slice());
    },
    rename: (o, n) => {
      const v = files.get(o);
      if (v) {
        files.delete(o);
        files.set(n, v);
      }
    },
    remove: (p) => {
      files.delete(p);
    },
    clearFolder: () => {},
    listEntries: () => [],
    getSize: (p) => files.get(p)?.byteLength ?? 0,
    getLastModified: () => new Date(0),
  };
}

describe('Platform-first registration hooks (@ns-experiment/core)', () => {
  afterEach(() => {
    delete g['__nsConnectivity'];
    delete g['__nsAppSettings'];
    delete g['__nsDialogs'];
    delete g['__nsAndroidFs'];
    resetConnectivity();
    resetApplicationSettings();
    setDialogAdapter(null);
    registerPlatformDialogAdapter(null);
    resetFileSystem();
  });

  describe('Connectivity platform-first resolution', () => {
    it('auto-discovers globalThis.__nsConnectivity and respects precedence: override > registered > global > default', () => {
      let globalStopped = 0;
      let globalCb: ConnectionTypeChangedCallback | undefined;
      const globalProvider: ConnectivityProvider = {
        getConnectionType: () => connectionType.ethernet,
        startMonitoring: (cb) => {
          globalCb = cb;
        },
        stopMonitoring: () => {
          globalStopped++;
          globalCb = undefined;
        },
      };
      g['__nsConnectivity'] = globalProvider;

      expect(getConnectivityProvider()).toBe(globalProvider);
      expect(getConnectionType()).toBe(connectionType.ethernet);

      const events: ConnectionTypeValue[] = [];
      startMonitoring((next) => events.push(next));
      globalCb?.(connectionType.mobile);
      expect(events).toEqual([connectionType.mobile]);

      const platformProvider: ConnectivityProvider = {
        getConnectionType: () => connectionType.vpn,
        startMonitoring: () => {},
        stopMonitoring: () => {},
      };
      registerPlatformConnectivityProvider(platformProvider);
      expect(globalStopped).toBe(1);
      expect(Connectivity.getConnectivityProvider()).toBe(platformProvider);
      expect(getConnectionType()).toBe(connectionType.vpn);

      const overrideProvider: ConnectivityProvider = {
        getConnectionType: () => connectionType.bluetooth,
        startMonitoring: () => {},
        stopMonitoring: () => {},
      };
      setConnectivityProvider(overrideProvider);
      expect(getConnectionType()).toBe(connectionType.bluetooth);

      setConnectivityProvider(undefined);
      expect(getConnectionType()).toBe(connectionType.vpn);

      stopMonitoring();
      resetConnectivity();
      delete g['__nsConnectivity'];
      expect(getConnectionType()).toBe(connectionType.wifi);
    });
  });

  describe('ApplicationSettings platform-first resolution', () => {
    it('resolves override > registered platform backend > globalThis.__nsAppSettings > fallback', () => {
      const globalBackend = makeMemorySettingsBackend('global:');
      globalBackend.setString('source', 'global');
      g['__nsAppSettings'] = globalBackend;

      expect(getApplicationSettingsBackend()).toBe(globalBackend);
      expect(ApplicationSettings.getString('source')).toBe('global');
      expect(ApplicationSettings.getBoolean('missing', true)).toBe(true);
      expect(ApplicationSettings.getNumber('missing')).toBeUndefined();

      const platformBackend = makeMemorySettingsBackend('platform:');
      platformBackend.setString('source', 'platform');
      platformBackend.setNumber('count', 7);
      registerPlatformSettingsBackend(platformBackend);

      expect(getApplicationSettingsBackend()).toBe(platformBackend);
      expect(ApplicationSettings.getString('source')).toBe('platform');
      expect(ApplicationSettings.getNumber('count')).toBe(7);

      const overrideBackend = makeMemorySettingsBackend('override:');
      overrideBackend.setString('source', 'override');
      setApplicationSettingsBackend(overrideBackend);

      expect(getApplicationSettingsBackend()).toBe(overrideBackend);
      expect(ApplicationSettings.getString('source')).toBe('override');

      setApplicationSettingsBackend(null);
      expect(ApplicationSettings.getString('source')).toBe('platform');

      registerPlatformSettingsBackend(null);
      expect(ApplicationSettings.getString('source')).toBe('global');
    });
  });

  describe('Dialogs platform-first resolution', () => {
    it('resolves override > registered platform adapter > globalThis.__nsDialogs > fallback', async () => {
      const globalAdapter = makeStubDialogAdapter('global');
      g['__nsDialogs'] = globalAdapter;

      expect(getDialogAdapter()).toBe(globalAdapter);
      expect(await Dialogs.confirm('ok?')).toBe(true);
      expect(await Dialogs.prompt('name?')).toEqual({ result: true, text: 'global' });
      expect(await Dialogs.action('pick')).toBe('global');
      expect(await Dialogs.login('creds')).toEqual({
        result: true,
        userName: 'global',
        password: 'pw',
      });

      const platformAdapter = makeStubDialogAdapter('platform');
      registerPlatformDialogAdapter(platformAdapter);
      expect(getDialogAdapter()).toBe(platformAdapter);
      expect(await Dialogs.prompt('name?')).toEqual({ result: true, text: 'platform' });

      const overrideAdapter = makeStubDialogAdapter('override');
      setDialogAdapter(overrideAdapter);
      expect(getDialogAdapter()).toBe(overrideAdapter);
      expect(await Dialogs.prompt('name?')).toEqual({ result: true, text: 'override' });

      setDialogAdapter(null);
      expect(await Dialogs.prompt('name?')).toEqual({ result: true, text: 'platform' });
    });
  });

  describe('FileSystem platform-first resolution', () => {
    it('auto-discovers globalThis.__nsAndroidFs in createAndroidFileSystemBackend and supports registerPlatformFileSystemBackend', () => {
      const androidBridge = makeStubFsBackend('/android-ndk');
      g['__nsAndroidFs'] = androidBridge;

      const detected = createAndroidFileSystemBackend();
      expect(detected).not.toBeNull();
      expect(detected?.documentsPath).toBe('/android-ndk/docs');

      resetFileSystem();
      expect(knownFolders.documents().path).toBe('/android-ndk/docs');
      const f = knownFolders.documents().getFile('hello.txt');
      f.writeTextSync('ndk');
      expect(File.fromPath(f.path).readTextSync()).toBe('ndk');

      const registered = makeStubFsBackend('/registered-os');
      registerPlatformFileSystemBackend(registered);
      expect(getFileSystemBackend()).toBe(registered);
      expect(knownFolders.documents().path).toBe('/registered-os/docs');

      const override = makeStubFsBackend('/override');
      setFileSystemBackend(override);
      expect(getFileSystemBackend()).toBe(override);
      expect(knownFolders.documents().path).toBe('/override/docs');

      setFileSystemBackend(undefined);
      expect(getFileSystemBackend()).toBe(registered);
    });
  });
});
