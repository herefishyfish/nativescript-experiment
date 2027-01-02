import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApplicationSettings,
  Connectivity,
  Dialogs,
  File,
  Folder,
  connectionType,
  getApplicationSettingsBackend,
  getConnectivityProvider,
  getDialogAdapter,
  getFileSystemBackend,
  knownFolders,
  resetApplicationSettings,
  resetConnectivity,
  resetFileSystem,
  setDialogAdapter,
  type ConnectionTypeValue,
} from '@ns-experiment/core';
import {
  createAndroidConnectivityProvider,
  createAndroidDialogAdapter,
  createAndroidFileSystemBackend,
  createAndroidSettingsBackend,
  installAndroidCorePlatform,
  toConnectionTypeValue,
  uninstallAndroidCorePlatform,
  type AndroidConnectivityBridge,
  type AndroidConnectivityCallbackImpl,
  type AndroidDialogCallbackImpl,
  type AndroidDialogsBridge,
  type AndroidFileSystemEntry,
  type AndroidPosixDirEntry,
  type AndroidPosixFsBridge,
  type AndroidPosixStat,
  type AndroidSettingsBridge,
  type AndroidSyncFsBridge,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

const GLOBAL_KEYS = [
  '__nsAndroidContext',
  '__nsAndroidActivity',
  '__nsAndroidConnectivityBridge',
  '__nsAndroidSettingsBridge',
  '__nsAndroidDialogsBridge',
  '__nsAndroidPosixFs',
  '__nsAndroidFs',
  'com',
  'org',
] as const;

function clearAndroidGlobals(): void {
  for (const key of GLOBAL_KEYS) {
    delete g[key];
  }
}

function createMockSettingsBridge(): {
  bridge: AndroidSettingsBridge;
  initCalls: unknown[];
  store: Map<string, boolean | string | number>;
  setRawKeysJson: (raw: string | null) => void;
} {
  const store = new Map<string, boolean | string | number>();
  const initCalls: unknown[] = [];
  let initialized = false;
  let overrideKeysJson: string | null = null;

  const bridge: AndroidSettingsBridge = {
    init(context: unknown): boolean {
      initCalls.push(context);
      initialized = context !== null && context !== undefined;
      return initialized;
    },
    isInitialized(): boolean {
      return initialized;
    },
    hasKey(key: string): boolean {
      return store.has(key);
    },
    getBoolean(key: string): number {
      if (!store.has(key)) return -1;
      const v = store.get(key);
      return typeof v === 'boolean' ? (v ? 1 : 0) : -1;
    },
    setBoolean(key: string, value: boolean): void {
      store.set(key, value);
    },
    getString(key: string, defaultValue: string | null): string | null {
      if (!store.has(key)) return defaultValue;
      const v = store.get(key);
      return typeof v === 'string' ? v : defaultValue;
    },
    setString(key: string, value: string): void {
      store.set(key, value);
    },
    getNumber(key: string): number | null {
      if (!store.has(key)) return null;
      const v = store.get(key);
      return typeof v === 'number' ? v : null;
    },
    setNumber(key: string, value: number): void {
      store.set(key, value);
    },
    remove(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    flush(): boolean {
      return true;
    },
    getAllKeysJson(): string {
      return overrideKeysJson !== null ? overrideKeysJson : JSON.stringify(Array.from(store.keys()));
    },
  };

  return {
    bridge,
    initCalls,
    store,
    setRawKeysJson(raw: string | null): void {
      overrideKeysJson = raw;
    },
  };
}

function createMockPosixFsBridge(root = '/data/user/0/app'): AndroidPosixFsBridge {
  const dirs = new Set<string>([
    '/',
    root,
    `${root}/files`,
    `${root}/ext`,
    `${root}/cache`,
    `${root}/files/app`,
  ]);
  const files = new Map<string, { data: Uint8Array; mtimeMs: number }>();
  let clock = 1_700_000_000_000;

  const ensureParent = (p: string): void => {
    const parts = p.split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur += `/${parts[i]!}`;
      dirs.add(cur);
    }
  };

  const removeTree = (target: string): void => {
    files.delete(target);
    dirs.delete(target);
    const prefix = `${target}/`;
    for (const k of Array.from(files.keys())) {
      if (k.startsWith(prefix)) files.delete(k);
    }
    for (const d of Array.from(dirs)) {
      if (d.startsWith(prefix)) dirs.delete(d);
    }
  };

  return {
    documentsPath: `${root}/files`,
    externalDocumentsPath: `${root}/ext`,
    tempPath: `${root}/cache`,
    currentAppPath: `${root}/files/app`,

    stat(targetPath: string): AndroidPosixStat {
      if (dirs.has(targetPath)) {
        return { exists: true, isDir: true, isFile: false, size: 0, mtimeMs: clock };
      }
      const f = files.get(targetPath);
      if (f) {
        return {
          exists: true,
          isDir: false,
          isFile: true,
          size: f.data.byteLength,
          mtimeMs: f.mtimeMs,
        };
      }
      return { exists: false, isDir: false, isFile: false, size: 0, mtimeMs: 0 };
    },

    mkdirP(folderPath: string): void {
      const parts = folderPath.split('/').filter(Boolean);
      let cur = '';
      for (const part of parts) {
        cur += `/${part}`;
        dirs.add(cur);
      }
    },

    ensureFile(filePath: string): void {
      ensureParent(filePath);
      if (!files.has(filePath)) {
        files.set(filePath, { data: new Uint8Array(0), mtimeMs: ++clock });
      }
    },

    readFile(filePath: string): Uint8Array {
      const entry = files.get(filePath);
      if (!entry) {
        throw new Error(`ENOENT: ${filePath}`);
      }
      return entry.data.slice();
    },

    writeFile(filePath: string, data: Uint8Array, append: boolean): void {
      ensureParent(filePath);
      const prev = append ? files.get(filePath)?.data : undefined;
      if (prev) {
        const merged = new Uint8Array(prev.byteLength + data.byteLength);
        merged.set(prev, 0);
        merged.set(data, prev.byteLength);
        files.set(filePath, { data: merged, mtimeMs: ++clock });
      } else {
        files.set(filePath, { data: data.slice(), mtimeMs: ++clock });
      }
    },

    copyFile(srcPath: string, destPath: string): void {
      const src = files.get(srcPath);
      if (!src) {
        throw new Error(`ENOENT: ${srcPath}`);
      }
      ensureParent(destPath);
      files.set(destPath, { data: src.data.slice(), mtimeMs: ++clock });
    },

    rename(oldPath: string, newPath: string): void {
      const src = files.get(oldPath);
      if (src) {
        ensureParent(newPath);
        files.delete(oldPath);
        files.set(newPath, { data: src.data, mtimeMs: ++clock });
        return;
      }
      if (dirs.has(oldPath)) {
        dirs.delete(oldPath);
        dirs.add(newPath);
        return;
      }
      throw new Error(`ENOENT: ${oldPath}`);
    },

    removeRecursive(targetPath: string): void {
      removeTree(targetPath);
    },

    clearDir(folderPath: string): void {
      const prefix = `${folderPath}/`;
      for (const k of Array.from(files.keys())) {
        if (k.startsWith(prefix)) files.delete(k);
      }
      for (const d of Array.from(dirs)) {
        if (d.startsWith(prefix)) dirs.delete(d);
      }
    },

    listDir(folderPath: string): AndroidPosixDirEntry[] {
      const prefix = folderPath === '/' ? '/' : `${folderPath}/`;
      const out: AndroidPosixDirEntry[] = [];
      for (const d of dirs) {
        if (d.startsWith(prefix)) {
          const rest = d.slice(prefix.length);
          if (rest && !rest.includes('/')) {
            out.push({ name: rest, path: d, isDir: true });
          }
        }
      }
      for (const k of files.keys()) {
        if (k.startsWith(prefix)) {
          const rest = k.slice(prefix.length);
          if (rest && !rest.includes('/')) {
            out.push({ name: rest, path: k, isDir: false });
          }
        }
      }
      return out;
    },
  };
}

describe('@ns-experiment/core-android', () => {
  afterEach(() => {
    clearAndroidGlobals();
    uninstallAndroidCorePlatform();
    resetConnectivity();
    resetApplicationSettings();
    setDialogAdapter(null);
    resetFileSystem();
  });

  describe('non-Android fallback behavior', () => {
    it('returns undefined for all factories and false from installAndroidCorePlatform without touching fallbacks', () => {
      const fallbackConn = getConnectivityProvider();
      const fallbackFs = getFileSystemBackend();

      expect(createAndroidConnectivityProvider()).toBeUndefined();
      expect(createAndroidSettingsBackend()).toBeUndefined();
      expect(createAndroidDialogAdapter()).toBeUndefined();
      expect(createAndroidFileSystemBackend()).toBeUndefined();

      expect(installAndroidCorePlatform()).toBe(false);
      expect(getConnectivityProvider()).toBe(fallbackConn);
      expect(getApplicationSettingsBackend()).toBeNull();
      expect(getDialogAdapter()).toBeNull();
      expect(getFileSystemBackend()).toBe(fallbackFs);
    });
  });

  describe('Connectivity adapter (NsAndroidConnectivityBridge)', () => {
    it('maps all Android transport ints 0..5 and clamps invalid values to none', () => {
      expect(toConnectionTypeValue(0)).toBe(connectionType.none);
      expect(toConnectionTypeValue(1)).toBe(connectionType.wifi);
      expect(toConnectionTypeValue(2)).toBe(connectionType.mobile);
      expect(toConnectionTypeValue(3)).toBe(connectionType.ethernet);
      expect(toConnectionTypeValue(4)).toBe(connectionType.bluetooth);
      expect(toConnectionTypeValue(5)).toBe(connectionType.vpn);
      expect(toConnectionTypeValue(-1)).toBe(connectionType.none);
      expect(toConnectionTypeValue(99)).toBe(connectionType.none);
      expect(toConnectionTypeValue(Number.NaN)).toBe(connectionType.none);
    });

    it('discovers org.nativescript.experiment.core.NsAndroidConnectivityBridge, wraps NsConnectivityCallback, and dispatches updates', () => {
      let currentType = 1;
      let capturedContext: unknown;
      let wrappedCallback: { impl: AndroidConnectivityCallbackImpl } | undefined;
      let stopCalls = 0;

      class MockConnectivityCallback {
        readonly impl: AndroidConnectivityCallbackImpl;
        constructor(impl: AndroidConnectivityCallbackImpl) {
          this.impl = impl;
        }
      }

      const mockContext = { tag: 'android-app-ctx' };
      const bridge: AndroidConnectivityBridge = {
        getConnectionType(ctx: unknown): number {
          capturedContext = ctx;
          return currentType;
        },
        startMonitoring(ctx: unknown, cb: unknown): boolean {
          capturedContext = ctx;
          wrappedCallback = cb as MockConnectivityCallback;
          return true;
        },
        stopMonitoring(): void {
          stopCalls++;
          wrappedCallback = undefined;
        },
      };

      g['__nsAndroidContext'] = mockContext;
      g['org'] = {
        nativescript: {
          experiment: {
            core: {
              NsAndroidConnectivityBridge: bridge,
              NsConnectivityCallback: MockConnectivityCallback,
            },
          },
        },
      };

      expect(installAndroidCorePlatform()).toBe(true);
      expect(Connectivity.getConnectionType()).toBe(connectionType.wifi);
      expect(capturedContext).toBe(mockContext);

      currentType = 5;
      expect(Connectivity.getConnectionType()).toBe(connectionType.vpn);

      const received: ConnectionTypeValue[] = [];
      Connectivity.startMonitoring((next) => received.push(next));
      expect(wrappedCallback).toBeInstanceOf(MockConnectivityCallback);

      wrappedCallback?.impl.onConnectionTypeChanged(2);
      wrappedCallback?.impl.onConnectionTypeChanged(3);
      wrappedCallback?.impl.onConnectionTypeChanged(4);
      wrappedCallback?.impl.onConnectionTypeChanged(42);
      expect(received).toEqual([
        connectionType.mobile,
        connectionType.ethernet,
        connectionType.bluetooth,
        connectionType.none,
      ]);

      Connectivity.stopMonitoring();
      expect(stopCalls).toBe(1);
    });

    it('returns connectionType.none if bridge.getConnectionType throws and rejects non-function callbacks', () => {
      const bridge: AndroidConnectivityBridge = {
        getConnectionType(): number {
          throw new Error('SecurityException: ACCESS_NETWORK_STATE');
        },
        startMonitoring(): void {},
        stopMonitoring(): void {},
      };
      const provider = createAndroidConnectivityProvider({ bridge });
      expect(provider).toBeDefined();
      expect(provider?.getConnectionType()).toBe(connectionType.none);
      expect(() =>
        provider?.startMonitoring(undefined as never),
      ).toThrow(TypeError);
    });
  });

  describe('ApplicationSettings adapter (NsAndroidSettingsBridge)', () => {
    it('initializes with NativeScriptApplication context and supports typed CRUD, IEEE-754 numbers, flush, and getAllKeys', () => {
      const mock = createMockSettingsBridge();
      const appContext = { name: 'app-context' };
      g['com'] = {
        tns: {
          NativeScriptApplication: {
            getInstance: () => ({
              getApplicationContext: () => appContext,
            }),
          },
        },
      };
      g['org'] = {
        nativescript: {
          experiment: {
            core: {
              NsAndroidSettingsBridge: mock.bridge,
            },
          },
        },
      };

      expect(installAndroidCorePlatform()).toBe(true);
      expect(mock.initCalls).toEqual([appContext]);

      expect(ApplicationSettings.hasKey('missing')).toBe(false);
      expect(ApplicationSettings.getBoolean('missing', true)).toBe(true);
      expect(ApplicationSettings.getString('missing', 'fallback')).toBe('fallback');
      expect(ApplicationSettings.getNumber('missing', 42)).toBe(42);

      ApplicationSettings.setBoolean('flagTrue', true);
      ApplicationSettings.setBoolean('flagFalse', false);
      ApplicationSettings.setString('greeting', 'hello android');
      ApplicationSettings.setNumber('pi', Math.PI);
      ApplicationSettings.setNumber('nanVal', Number.NaN);
      ApplicationSettings.setNumber('negZero', -0);
      ApplicationSettings.setNumber('infVal', Number.POSITIVE_INFINITY);

      expect(ApplicationSettings.hasKey('flagTrue')).toBe(true);
      expect(ApplicationSettings.getBoolean('flagTrue')).toBe(true);
      expect(ApplicationSettings.getBoolean('flagFalse')).toBe(false);
      expect(ApplicationSettings.getString('greeting')).toBe('hello android');
      expect(ApplicationSettings.getNumber('pi')).toBeCloseTo(Math.PI, 12);
      expect(Number.isNaN(ApplicationSettings.getNumber('nanVal'))).toBe(true);
      expect(Object.is(ApplicationSettings.getNumber('negZero'), -0)).toBe(true);
      expect(ApplicationSettings.getNumber('infVal')).toBe(Number.POSITIVE_INFINITY);
      expect(ApplicationSettings.flush()).toBe(true);

      const keys = ApplicationSettings.getAllKeys();
      expect(keys).toContain('greeting');
      expect(keys).toContain('pi');

      ApplicationSettings.remove('greeting');
      expect(ApplicationSettings.hasKey('greeting')).toBe(false);

      // Handles malformed JSON from native bridge gracefully
      mock.setRawKeysJson('{broken-json');
      expect(ApplicationSettings.getAllKeys()).toEqual([]);
      mock.setRawKeysJson(null);

      ApplicationSettings.clear();
      expect(ApplicationSettings.getAllKeys()).toEqual([]);
    });
  });

  describe('Dialogs adapter (NsAndroidDialogsBridge)', () => {
    it('bridges alert, confirm, prompt, login, and action with NsAndroidDialogCallback and activity lookup', async () => {
      const activity = { name: 'MainActivity' };
      const calls: Array<{ method: string; args: unknown[] }> = [];

      class MockDialogCallback {
        readonly impl: AndroidDialogCallbackImpl;
        constructor(impl: AndroidDialogCallbackImpl) {
          this.impl = impl;
        }
      }

      const deliver = (cb: unknown, payload: string): void => {
        if (cb instanceof MockDialogCallback) {
          cb.impl.onResult(payload);
        } else if (cb && typeof cb === 'object' && 'onResult' in cb) {
          (cb as AndroidDialogCallbackImpl).onResult(payload);
        }
      };

      let promptConfirm = true;
      let loginConfirm = true;
      let confirmPayload = 'true';

      const bridge: AndroidDialogsBridge = {
        alert(ctx, title, message, ok, cancelable, cb) {
          calls.push({ method: 'alert', args: [ctx, title, message, ok, cancelable] });
          deliver(cb, 'ok');
        },
        confirm(ctx, title, message, ok, cancel, neutral, cancelable, cb) {
          calls.push({
            method: 'confirm',
            args: [ctx, title, message, ok, cancel, neutral, cancelable],
          });
          deliver(cb, confirmPayload);
        },
        prompt(ctx, title, message, defaultText, ok, cancel, input, cap, cancelable, cb) {
          calls.push({
            method: 'prompt',
            args: [ctx, title, message, defaultText, ok, cancel, input, cap, cancelable],
          });
          deliver(cb, promptConfirm ? `1:${defaultText}-edited` : '0:');
        },
        login(ctx, title, message, user, pass, userHint, passHint, ok, cancel, cancelable, cb) {
          calls.push({
            method: 'login',
            args: [ctx, title, message, user, pass, userHint, passHint, ok, cancel, cancelable],
          });
          deliver(cb, loginConfirm ? `1:${user || 'alice'}\u001fsecret123` : '0:');
        },
        action(ctx, title, message, cancel, actionsEncoded, cancelable, cb) {
          calls.push({
            method: 'action',
            args: [ctx, title, message, cancel, actionsEncoded, cancelable],
          });
          const items = actionsEncoded.split('\u001f');
          deliver(cb, items[1] ?? cancel);
        },
      };

      g['__nsAndroidActivity'] = activity;
      g['org'] = {
        nativescript: {
          experiment: {
            core: {
              NsAndroidDialogsBridge: bridge,
              NsAndroidDialogCallback: MockDialogCallback,
            },
          },
        },
      };

      expect(installAndroidCorePlatform()).toBe(true);

      await Dialogs.alert({ title: 'Notice', message: 'Saved', okButtonText: 'Got it', cancelable: false });
      expect(calls[0]).toEqual({
        method: 'alert',
        args: [activity, 'Notice', 'Saved', 'Got it', false],
      });

      expect(
        await Dialogs.confirm({
          title: 'Delete',
          message: 'Sure?',
          okButtonText: 'Yes',
          cancelButtonText: 'No',
          neutralButtonText: 'Later',
        }),
      ).toBe(true);
      confirmPayload = 'false';
      expect(await Dialogs.confirm('Proceed?')).toBe(false);

      expect(
        await Dialogs.prompt({
          title: 'Rename',
          message: 'New name',
          defaultText: 'doc',
          inputType: 'email',
          capitalizationType: 'words',
        }),
      ).toEqual({ result: true, text: 'doc-edited' });

      promptConfirm = false;
      expect(await Dialogs.prompt('Canceled prompt')).toEqual({ result: false, text: '' });

      expect(
        await Dialogs.login({
          title: 'Sign in',
          message: 'Enter credentials',
          username: 'bob',
          password: 'old',
          userNameHint: 'Email',
          passwordHint: 'Password',
        }),
      ).toEqual({ result: true, userName: 'bob', password: 'secret123' });

      loginConfirm = false;
      expect(
        await Dialogs.login({ message: 'Sign in', userName: 'bob', password: 'pw' }),
      ).toEqual({ result: false, userName: 'bob', password: 'pw' });

      expect(
        await Dialogs.action({
          title: 'Share',
          message: 'Choose target',
          cancelButtonText: 'Dismiss',
          actions: ['Copy', 'Email', 'Save'],
        }),
      ).toBe('Email');
    });

    it('rejects promises when the native dialog bridge throws synchronously', async () => {
      const bridge: AndroidDialogsBridge = {
        alert() {
          throw new Error('BadTokenException');
        },
        confirm() {
          throw new Error('BadTokenException');
        },
        prompt() {
          throw new Error('BadTokenException');
        },
        login() {
          throw new Error('BadTokenException');
        },
        action() {
          throw new Error('BadTokenException');
        },
      };
      const adapter = createAndroidDialogAdapter({ bridge });
      expect(adapter).toBeDefined();
      await expect(adapter!.alert({ message: 'boom' })).rejects.toThrow('BadTokenException');
      await expect(adapter!.confirm({ message: 'boom' })).rejects.toThrow('BadTokenException');
      await expect(adapter!.prompt({ message: 'boom' })).rejects.toThrow('BadTokenException');
      await expect(adapter!.login!({ message: 'boom' })).rejects.toThrow('BadTokenException');
      await expect(adapter!.action({ message: 'boom' })).rejects.toThrow('BadTokenException');
    });
  });

  describe('FileSystem adapter (NDK POSIX C bridge & sync bridge)', () => {
    it('wraps globalThis.__nsAndroidPosixFs with full CRUD, listing, copy, rename, clear, and LSP error guards', () => {
      const posixBridge = createMockPosixFsBridge('/data/user/0/org.ns.demo');
      g['__nsAndroidPosixFs'] = posixBridge;

      expect(installAndroidCorePlatform()).toBe(true);
      expect(knownFolders.documents().path).toBe('/data/user/0/org.ns.demo/files');
      expect(knownFolders.externalDocuments().path).toBe('/data/user/0/org.ns.demo/ext');
      expect(knownFolders.temp().path).toBe('/data/user/0/org.ns.demo/cache');
      expect(knownFolders.currentApp().path).toBe('/data/user/0/org.ns.demo/files/app');

      const docs = knownFolders.documents();
      const sub = docs.getFolder('notes');
      expect(Folder.exists(sub.path)).toBe(true);

      const note = sub.getFile('hello.txt');
      note.writeTextSync('Hello ');
      note.appendTextSync('NDK POSIX');
      expect(File.fromPath(note.path).readTextSync()).toBe('Hello NDK POSIX');
      expect(note.size).toBe(15);
      expect(note.lastModified.getTime()).toBeGreaterThan(0);

      const copyPath = `${sub.path}/copied.txt`;
      expect(note.copySync(copyPath)).toBe(true);
      expect(File.fromPath(copyPath).readTextSync()).toBe('Hello NDK POSIX');

      note.renameSync('renamed.txt');
      expect(File.exists(`${sub.path}/hello.txt`)).toBe(false);
      expect(File.exists(`${sub.path}/renamed.txt`)).toBe(true);

      const entries = sub.getEntitiesSync();
      expect(entries.map((e) => e.name).sort()).toEqual(['copied.txt', 'renamed.txt']);

      const backend = getFileSystemBackend();
      expect(() => backend.readBytes(`${sub.path}/missing.txt`)).toThrow('File not found');
      expect(() => backend.readBytes(sub.path)).toThrow('File not found');
      expect(() => backend.writeBytes(sub.path, new Uint8Array([1]))).toThrow(
        'Path exists as a folder',
      );
      expect(() => backend.appendBytes(sub.path, new Uint8Array([1]))).toThrow(
        'Path exists as a folder',
      );
      expect(() => backend.ensureFile(sub.path)).toThrow('Path exists as a folder');
      expect(() => backend.ensureFolder(copyPath)).toThrow('Path exists as a file');
      expect(() => backend.copyFile(`${sub.path}/missing.txt`, `${sub.path}/x.txt`)).toThrow(
        'File not found',
      );
      expect(() => backend.rename(`${sub.path}/missing.txt`, `${sub.path}/x.txt`)).toThrow(
        'Entity not found',
      );

      sub.clearSync();
      expect(sub.getEntitiesSync()).toEqual([]);
      expect(Folder.exists(sub.path)).toBe(true);

      sub.removeSync();
      expect(Folder.exists(sub.path)).toBe(false);
    });

    it('wraps globalThis.__nsAndroidFs sync bridge including custom text methods', () => {
      const files = new Map<string, Uint8Array>();
      const dirs = new Set<string>(['/sync/docs', '/sync/tmp', '/sync/app']);
      const readTextSpy = vi.fn((p: string) => new TextDecoder().decode(files.get(p) ?? new Uint8Array(0)));
      const writeTextSpy = vi.fn((p: string, content: string) => {
        files.set(p, new TextEncoder().encode(content));
      });
      const appendTextSpy = vi.fn((p: string, content: string) => {
        const prev = files.get(p) ?? new Uint8Array(0);
        const add = new TextEncoder().encode(content);
        const merged = new Uint8Array(prev.byteLength + add.byteLength);
        merged.set(prev, 0);
        merged.set(add, prev.byteLength);
        files.set(p, merged);
      });

      const syncBridge: AndroidSyncFsBridge = {
        documentsPath: '/sync/docs',
        tempPath: '/sync/tmp',
        currentAppPath: '/sync/app',
        exists: (p) => files.has(p) || dirs.has(p),
        isFolder: (p) => dirs.has(p),
        isFile: (p) => files.has(p),
        ensureFolder: (p) => {
          dirs.add(p);
        },
        ensureFile: (p) => {
          if (!files.has(p)) files.set(p, new Uint8Array(0));
        },
        readBytes: (p) => files.get(p) ?? null,
        writeBytes: (p, data) => {
          files.set(p, data.slice());
        },
        appendBytes: (p, data) => {
          const prev = files.get(p) ?? new Uint8Array(0);
          const merged = new Uint8Array(prev.byteLength + data.byteLength);
          merged.set(prev, 0);
          merged.set(data, prev.byteLength);
          files.set(p, merged);
        },
        readText: readTextSpy,
        writeText: writeTextSpy,
        appendText: appendTextSpy,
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
          dirs.delete(p);
        },
        clearFolder: () => {},
        listEntries: (): AndroidFileSystemEntry[] => [],
        getSize: (p) => files.get(p)?.byteLength ?? 0,
        getLastModified: () => 123456,
      };

      g['__nsAndroidFs'] = syncBridge;
      const backend = createAndroidFileSystemBackend();
      expect(backend).toBeDefined();
      expect(backend!.externalDocumentsPath).toBe('/sync/docs');

      backend!.writeText!('/sync/docs/a.txt', 'alpha');
      backend!.appendText!('/sync/docs/a.txt', '-beta');
      expect(backend!.readText!('/sync/docs/a.txt')).toBe('alpha-beta');
      expect(backend!.getLastModified('/sync/docs/a.txt')).toEqual(new Date(123456));
      expect(readTextSpy).toHaveBeenCalledTimes(1);
      expect(writeTextSpy).toHaveBeenCalledTimes(1);
      expect(appendTextSpy).toHaveBeenCalledTimes(1);

      expect(() => backend!.readText!('/sync/docs/missing.txt')).toThrow('File not found');
      expect(() => backend!.writeText!('/sync/docs', 'nope')).toThrow('Path exists as a folder');
      expect(() => backend!.appendText!('/sync/docs', 'nope')).toThrow('Path exists as a folder');
    });
  });

  describe('partial installation and uninstallation', () => {
    it('installs only available Android backends without clobbering others, and uninstalls cleanly', () => {
      const mockSettings = createMockSettingsBridge();
      g['__nsAndroidSettingsBridge'] = mockSettings.bridge;

      const defaultConn = getConnectivityProvider();
      expect(installAndroidCorePlatform()).toBe(true);
      expect(getApplicationSettingsBackend()).not.toBeNull();
      expect(getConnectivityProvider()).toBe(defaultConn);
      expect(getDialogAdapter()).toBeNull();

      uninstallAndroidCorePlatform();
      expect(getApplicationSettingsBackend()).toBeNull();
    });
  });
});
