import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ApplicationSettings,
  Connectivity,
  Dialogs,
  File,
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
  CORE_IOS_METADATA,
  createIOSConnectivityProvider,
  createIOSDialogAdapter,
  createIOSFileSystemBackend,
  createIOSSettingsBackend,
  installIOSCorePlatform,
  isIOSCoreAvailable,
  resolveIOSConnectivityBridge,
  resolveIOSDialogsBridge,
  resolveIOSFileSystemBridge,
  resolveIOSSettingsBridge,
  uninstallIOSCorePlatform,
  type IOSConnectivityNativeBridge,
  type IOSDialogsNativeBridge,
  type IOSFileSystemNativeBridge,
  type IOSSettingsNativeBridge,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');
const PLATFORMS_IOS_DIR = path.join(PACKAGE_ROOT, 'platforms', 'ios');

const g = globalThis as Record<string, unknown>;

function makeMockConnectivityBridge(initial: number = connectionType.wifi) {
  let current = initial;
  let listener: ((next: number) => void) | null = null;
  let stopCount = 0;

  const bridge: IOSConnectivityNativeBridge = {
    getConnectionType: () => current,
    startMonitoring: (cb) => {
      listener = cb;
    },
    stopMonitoring: () => {
      stopCount += 1;
      listener = null;
    },
  };

  return {
    bridge,
    emit(next: number) {
      current = next;
      listener?.(next);
    },
    getStopCount: () => stopCount,
  };
}

function makeMockSettingsBridge(objcSelectors = false) {
  const store = new Map<string, boolean | string | number>();
  let flushed = 0;

  const common = {
    hasKey: (key: string) => store.has(key),
    getBoolean: (key: string) => {
      if (!store.has(key)) return null;
      const v = Boolean(store.get(key));
      return objcSelectors ? { boolValue: v } : v;
    },
    getString: (key: string) => (store.has(key) ? String(store.get(key)) : null),
    getNumber: (key: string) => {
      if (!store.has(key)) return null;
      const v = Number(store.get(key));
      return objcSelectors ? { doubleValue: v } : v;
    },
    remove: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    flush: () => {
      flushed += 1;
      return true;
    },
    getAllKeys: () => {
      const keys = Array.from(store.keys());
      if (objcSelectors) {
        return {
          count: keys.length,
          objectAtIndex: (idx: number) => keys[idx],
        };
      }
      return keys;
    },
  };

  const bridge: IOSSettingsNativeBridge = objcSelectors
    ? {
        ...common,
        setBooleanValue: (k, v) => {
          store.set(k, v);
        },
        setStringValue: (k, v) => {
          store.set(k, v);
        },
        setNumberValue: (k, v) => {
          store.set(k, v);
        },
      }
    : {
        ...common,
        setBoolean: (k, v) => {
          store.set(k, v);
        },
        setString: (k, v) => {
          store.set(k, v);
        },
        setNumber: (k, v) => {
          store.set(k, v);
        },
      };

  return { bridge, getFlushCount: () => flushed };
}

function makeMockDialogsBridge(objcSelectors = false) {
  const calls: Array<{ kind: string; args: unknown[] }> = [];

  const showAlert = (
    title: string | null,
    message: string | null,
    okButtonText: string | null,
    completion: () => void,
  ) => {
    calls.push({ kind: 'alert', args: [title, message, okButtonText] });
    completion();
  };

  const showConfirm = (
    title: string | null,
    message: string | null,
    okButtonText: string | null,
    cancelButtonText: string | null,
    neutralButtonText: string | null,
    completion: (confirmed: boolean) => void,
  ) => {
    calls.push({
      kind: 'confirm',
      args: [title, message, okButtonText, cancelButtonText, neutralButtonText],
    });
    completion(okButtonText !== 'Decline');
  };

  const showPrompt = (
    title: string | null,
    message: string | null,
    defaultText: string | null,
    okButtonText: string | null,
    cancelButtonText: string | null,
    inputType: string | null,
    capitalizationType: string | null,
    completion: (confirmed: boolean, text: string) => void,
  ) => {
    calls.push({
      kind: 'prompt',
      args: [title, message, defaultText, okButtonText, cancelButtonText, inputType, capitalizationType],
    });
    completion(true, `${defaultText ?? ''}-edited`);
  };

  const showLogin = (
    title: string | null,
    message: string | null,
    userNameHint: string | null,
    passwordHint: string | null,
    userName: string | null,
    password: string | null,
    okButtonText: string | null,
    cancelButtonText: string | null,
    completion: (confirmed: boolean, user: string, pass: string) => void,
  ) => {
    calls.push({
      kind: 'login',
      args: [title, message, userNameHint, passwordHint, userName, password, okButtonText, cancelButtonText],
    });
    completion(true, userName || 'ios-user', password || 'ios-secret');
  };

  const showAction = (
    title: string | null,
    message: string | null,
    cancelButtonText: string | null,
    actions: readonly string[],
    destructiveIndexes: readonly number[] | null,
    completion: (selected: string) => void,
  ) => {
    calls.push({
      kind: 'action',
      args: [title, message, cancelButtonText, actions, destructiveIndexes],
    });
    completion(actions[0] ?? cancelButtonText ?? 'Cancel');
  };

  const bridge: IOSDialogsNativeBridge = objcSelectors
    ? {
        showAlertMessageOkButtonTextCompletion: showAlert,
        showConfirmMessageOkButtonTextCancelButtonTextNeutralButtonTextCompletion: showConfirm,
        showPromptMessageDefaultTextOkButtonTextCancelButtonTextInputTypeCapitalizationTypeCompletion:
          showPrompt,
        showLoginMessageUserNameHintPasswordHintUserNamePasswordOkButtonTextCancelButtonTextCompletion:
          showLogin,
        showActionMessageCancelButtonTextActionsDestructiveIndexesCompletion: showAction,
      }
    : {
        showAlert,
        showConfirm,
        showPrompt,
        showLogin,
        showAction,
      };

  return { bridge, calls };
}

function makeMockFileSystemBridge(objcSelectors = false) {
  const root = '/var/mobile/Containers/Data/Application/TEST-UUID';
  const folders = new Set<string>([
    root,
    `${root}/Documents`,
    `${root}/Library`,
    `${root}/Library/Caches`,
    `${root}/tmp`,
    `${root}/App.app`,
  ]);
  const files = new Map<string, { bytes: Uint8Array; mtime: number }>();

  const ensureParent = (p: string) => {
    const idx = p.lastIndexOf('/');
    if (idx > 0) {
      const parent = p.slice(0, idx);
      if (!folders.has(parent)) {
        ensureParent(parent);
        folders.add(parent);
      }
    }
  };

  const writeBytesImpl = (p: string, data: Uint8Array) => {
    ensureParent(p);
    files.set(p, { bytes: data.slice(), mtime: 1_700_000_000_000 });
  };

  const appendBytesImpl = (p: string, data: Uint8Array) => {
    const prev = files.get(p)?.bytes ?? new Uint8Array(0);
    const merged = new Uint8Array(prev.length + data.length);
    merged.set(prev);
    merged.set(data, prev.length);
    writeBytesImpl(p, merged);
  };

  const copyFileImpl = (src: string, dest: string) => {
    const entry = files.get(src);
    if (!entry) throw new Error(`Missing src: ${src}`);
    writeBytesImpl(dest, entry.bytes);
  };

  const renameImpl = (oldPath: string, newPath: string) => {
    const entry = files.get(oldPath);
    if (entry) {
      files.delete(oldPath);
      writeBytesImpl(newPath, entry.bytes);
      return;
    }
    if (folders.has(oldPath)) {
      folders.delete(oldPath);
      folders.add(newPath);
    }
  };

  const common = {
    documentsPath: `${root}/Documents`,
    externalDocumentsPath: `${root}/Documents`,
    cachesPath: `${root}/Library/Caches`,
    tempPath: `${root}/tmp`,
    bundlePath: `${root}/App.app`,
    currentAppPath: `${root}/App.app`,

    exists: (p: string) => folders.has(p) || files.has(p),
    isFolder: (p: string) => folders.has(p),
    isFile: (p: string) => files.has(p),
    ensureFolder: (p: string) => {
      ensureParent(p);
      folders.add(p);
    },
    ensureFile: (p: string) => {
      if (!files.has(p)) {
        writeBytesImpl(p, new Uint8Array(0));
      }
    },
    readBytes: (p: string) => {
      const entry = files.get(p);
      if (!entry) return null;
      if (objcSelectors) {
        const b64 = Buffer.from(entry.bytes).toString('base64');
        return { base64EncodedStringWithOptions: () => b64 };
      }
      return entry.bytes.slice();
    },
    remove: (p: string) => {
      files.delete(p);
      folders.delete(p);
      const prefix = `${p}/`;
      for (const key of Array.from(files.keys())) {
        if (key.startsWith(prefix)) files.delete(key);
      }
      for (const dir of Array.from(folders)) {
        if (dir.startsWith(prefix)) folders.delete(dir);
      }
    },
    clearFolder: (p: string) => {
      const prefix = `${p}/`;
      for (const key of Array.from(files.keys())) {
        if (key.startsWith(prefix)) files.delete(key);
      }
      for (const dir of Array.from(folders)) {
        if (dir.startsWith(prefix)) folders.delete(dir);
      }
    },
    listEntries: (p: string) => {
      const prefix = `${p}/`;
      const result: Array<{ name: string; path: string; isFolder: boolean }> = [];
      for (const dir of folders) {
        if (dir.startsWith(prefix) && !dir.slice(prefix.length).includes('/')) {
          result.push({ name: dir.slice(prefix.length), path: dir, isFolder: true });
        }
      }
      for (const key of files.keys()) {
        if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
          result.push({ name: key.slice(prefix.length), path: key, isFolder: false });
        }
      }
      result.sort((a, b) => a.name.localeCompare(b.name));
      if (objcSelectors) {
        return {
          count: result.length,
          objectAtIndex: (idx: number) => ({
            objectForKey: (k: string) => {
              const item = result[idx];
              if (!item) return undefined;
              if (k === 'name') return item.name;
              if (k === 'path') return item.path;
              if (k === 'isFolder') return { boolValue: item.isFolder };
              return undefined;
            },
          }),
        };
      }
      return result;
    },
    getSize: (p: string) => files.get(p)?.bytes.byteLength ?? 0,
    getLastModifiedMs: (p: string) => files.get(p)?.mtime ?? 0,
  };

  const bridge: IOSFileSystemNativeBridge = objcSelectors
    ? {
        ...common,
        writeBytesData: writeBytesImpl,
        appendBytesData: appendBytesImpl,
        copyFileDestPath: copyFileImpl,
        renameNewPath: renameImpl,
      }
    : {
        ...common,
        writeBytes: writeBytesImpl,
        appendBytes: appendBytesImpl,
        copyFile: copyFileImpl,
        rename: renameImpl,
      };

  return { bridge, root };
}

function checkBalancedDelimiters(source: string): boolean {
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') braces += 1;
    else if (ch === '}') braces -= 1;
    else if (ch === '(') parens += 1;
    else if (ch === ')') parens -= 1;
    else if (ch === '[') brackets += 1;
    else if (ch === ']') brackets -= 1;

    if (braces < 0 || parens < 0 || brackets < 0) {
      return false;
    }
  }
  return braces === 0 && parens === 0 && brackets === 0 && !inString && !inBlockComment;
}

afterEach(() => {
  delete g['__nsCoreIOS'];
  delete g['NsIOSConnectivity'];
  delete g['NsIOSSettings'];
  delete g['NsIOSDialogs'];
  delete g['NsIOSFileSystem'];
  uninstallIOSCorePlatform();
  resetConnectivity();
  resetApplicationSettings();
  setDialogAdapter(null);
  resetFileSystem();
});

describe('@ns-experiment/core-ios', () => {
  describe('Podspec, Swift artifacts, and bundle hygiene', () => {
    it('ships NsCoreIOS.podspec referencing src/*.swift and Foundation/UIKit/Network frameworks', () => {
      const podspecPath = path.join(PLATFORMS_IOS_DIR, CORE_IOS_METADATA.podspecName);
      expect(existsSync(podspecPath)).toBe(true);
      const podspec = readFileSync(podspecPath, 'utf8');
      expect(podspec).toContain("s.name                  = 'NsCoreIOS'");
      expect(podspec).toContain("s.source_files          = 'src/*.swift'");
      expect(podspec).toContain("'Foundation'");
      expect(podspec).toContain("'UIKit'");
      expect(podspec).toContain("'Network'");
    });

    it('ships all 4 Apple-framework Swift classes with balanced syntax and expected Obj-C symbols', () => {
      const expectedSwift = [
        {
          file: 'NsIOSConnectivity.swift',
          markers: [
            '@objc(NsIOSConnectivity)',
            'import Network',
            'NWPathMonitor',
            'usesInterfaceType(.wifi)',
            'usesInterfaceType(.cellular)',
            'usesInterfaceType(.wiredEthernet)',
            'usesInterfaceType(.other)',
          ],
        },
        {
          file: 'NsIOSSettings.swift',
          markers: [
            '@objc(NsIOSSettings)',
            'UserDefaults',
            'object(forKey:',
            'removeObject(forKey:',
            'synchronize()',
            'dictionaryRepresentation().keys',
          ],
        },
        {
          file: 'NsIOSDialogs.swift',
          markers: [
            '@objc(NsIOSDialogs)',
            'import UIKit',
            'UIAlertController',
            'DispatchQueue.main',
            'connectedScenes',
            'popoverPresentationController',
            'showAlert',
            'showConfirm',
            'showPrompt',
            'showLogin',
            'showAction',
          ],
        },
        {
          file: 'NsIOSFileSystem.swift',
          markers: [
            '@objc(NsIOSFileSystem)',
            'FileManager',
            'documentDirectory',
            'cachesDirectory',
            'bundlePath',
            'fileExists(atPath:',
            'contents(atPath:',
            'contentsOfDirectory(atPath:',
            'createDirectory(',
            'removeItem(atPath:',
            'moveItem(atPath:',
          ],
        },
      ] as const;

      for (const item of expectedSwift) {
        const swiftPath = path.join(PLATFORMS_IOS_DIR, 'src', item.file);
        expect(existsSync(swiftPath)).toBe(true);
        const source = readFileSync(swiftPath, 'utf8');
        expect(checkBalancedDelimiters(source)).toBe(true);
        for (const marker of item.markers) {
          expect(source).toContain(marker);
        }
      }
    });

    it('keeps all src/*.ts files bundle-safe with zero node:* imports, zero any, zero as unknown as, and < 850 lines', () => {
      for (const file of ['index.ts', 'bridges.ts', 'dialogs.ts', 'file-system.ts']) {
        const srcPath = path.join(PACKAGE_ROOT, 'src', file);
        expect(existsSync(srcPath)).toBe(true);
        const source = readFileSync(srcPath, 'utf8');
        expect(source).not.toMatch(/from\s+['"]node:/);
        expect(source).not.toMatch(/\bas\s+unknown\s+as\b/);
        expect(source).not.toMatch(/:\s*any\b/);
        expect(source.split('\n').length).toBeLessThan(850);
      }
    });
  });

  describe('Non-iOS graceful fallback', () => {
    it('returns null from all factories and performs a safe no-op install when iOS bridges are absent', async () => {
      expect(isIOSCoreAvailable()).toBe(false);
      expect(resolveIOSConnectivityBridge()).toBeNull();
      expect(resolveIOSSettingsBridge()).toBeNull();
      expect(resolveIOSDialogsBridge()).toBeNull();
      expect(resolveIOSFileSystemBridge()).toBeNull();

      expect(createIOSConnectivityProvider()).toBeNull();
      expect(createIOSSettingsBackend()).toBeNull();
      expect(createIOSDialogAdapter()).toBeNull();
      expect(createIOSFileSystemBackend()).toBeNull();

      const result = installIOSCorePlatform();
      expect(result).toEqual({
        installed: false,
        connectivity: null,
        settings: null,
        dialogs: null,
        fileSystem: null,
      });

      // Core defaults remain fully functional on non-iOS hosts
      expect(Connectivity.getConnectionType()).toBe(connectionType.wifi);
      ApplicationSettings.setString('fallback-key', 'works');
      expect(ApplicationSettings.getString('fallback-key')).toBe('works');
      expect(await Dialogs.confirm('headless')).toBe(false);
      expect(knownFolders.documents().path.length).toBeGreaterThan(0);
    });
  });

  describe('Connectivity adapter (NWPathMonitor)', () => {
    it('bridges connectionType 0..5, normalizes unknown values, and delivers live updates', () => {
      const mock = makeMockConnectivityBridge(connectionType.mobile);
      g['NsIOSConnectivity'] = { shared: mock.bridge };

      expect(isIOSCoreAvailable()).toBe(true);
      const provider = createIOSConnectivityProvider();
      expect(provider).not.toBeNull();
      expect(provider!.getConnectionType()).toBe(connectionType.mobile);

      const seen: ConnectionTypeValue[] = [];
      provider!.startMonitoring((next) => seen.push(next));

      mock.emit(connectionType.wifi);
      mock.emit(connectionType.ethernet);
      mock.emit(connectionType.vpn);
      mock.emit(connectionType.bluetooth);
      mock.emit(connectionType.none);
      mock.emit(99);

      expect(seen).toEqual([
        connectionType.wifi,
        connectionType.ethernet,
        connectionType.vpn,
        connectionType.bluetooth,
        connectionType.none,
        connectionType.none,
      ]);

      provider!.stopMonitoring();
      expect(mock.getStopCount()).toBe(1);
    });
  });

  describe('ApplicationSettings adapter (UserDefaults)', () => {
    it('supports JS-style bridge methods and full CRUD + flush + getAllKeys', () => {
      const mock = makeMockSettingsBridge(false);
      g['NsIOSSettings'] = { shared: mock.bridge };

      const backend = createIOSSettingsBackend();
      expect(backend).not.toBeNull();

      expect(backend!.hasKey('flag')).toBe(false);
      expect(backend!.getBoolean('flag', true)).toBe(true);
      expect(backend!.getString('name', 'anon')).toBe('anon');
      expect(backend!.getNumber('score', 42)).toBe(42);

      backend!.setBoolean('flag', false);
      backend!.setString('name', 'NativeScript');
      backend!.setNumber('score', 3.14);

      expect(backend!.hasKey('flag')).toBe(true);
      expect(backend!.getBoolean('flag', true)).toBe(false);
      expect(backend!.getString('name')).toBe('NativeScript');
      expect(backend!.getNumber('score')).toBeCloseTo(3.14);
      expect(backend!.getAllKeys().sort()).toEqual(['flag', 'name', 'score']);
      expect(backend!.flush?.()).toBe(true);
      expect(mock.getFlushCount()).toBe(1);

      backend!.remove('name');
      expect(backend!.hasKey('name')).toBe(false);

      backend!.clear();
      expect(backend!.getAllKeys()).toEqual([]);
    });

    it('supports Objective-C selector names, boxed NSNumber values, and NSArray keys', () => {
      const mock = makeMockSettingsBridge(true);
      const backend = createIOSSettingsBackend(mock.bridge);
      expect(backend).not.toBeNull();

      backend!.setBoolean('dark', true);
      backend!.setString('theme', 'midnight');
      backend!.setNumber('zoom', 1.5);

      expect(backend!.getBoolean('dark')).toBe(true);
      expect(backend!.getString('theme')).toBe('midnight');
      expect(backend!.getNumber('zoom')).toBe(1.5);
      expect(backend!.getAllKeys().sort()).toEqual(['dark', 'theme', 'zoom']);
    });
  });

  describe('Dialogs adapter (UIAlertController)', () => {
    it('supports alert, confirm, prompt, login, and action via JS-style and Obj-C bridges', async () => {
      for (const useObjcSelectors of [false, true]) {
        const mock = makeMockDialogsBridge(useObjcSelectors);
        const adapter = createIOSDialogAdapter(mock.bridge);
        expect(adapter).not.toBeNull();

        await adapter!.alert({ title: 'Notice', message: 'Saved', okButtonText: 'Got it' });
        expect(await adapter!.confirm({ title: 'Sure?', message: 'Proceed?', okButtonText: 'Yes' })).toBe(
          true,
        );
        expect(await adapter!.confirm({ message: 'Decline?', okButtonText: 'Decline' })).toBe(false);

        const promptRes = await adapter!.prompt({
          title: 'Rename',
          message: 'Enter title',
          defaultText: 'hello',
          inputType: 'text',
          capitalizationType: 'words',
        });
        expect(promptRes).toEqual({ result: true, text: 'hello-edited' });

        const loginRes = await adapter!.login!({
          title: 'Sign In',
          message: 'Credentials',
          userNameHint: 'Email',
          passwordHint: 'Password',
          username: 'alice@example.com',
          password: 'pw',
        });
        expect(loginRes).toEqual({
          result: true,
          userName: 'alice@example.com',
          password: 'pw',
        });

        const actionRes = await adapter!.action({
          title: 'Choose',
          cancelButtonText: 'Dismiss',
          actions: ['Archive', 'Delete'],
          destructiveActionsIndexes: [1],
        });
        expect(actionRes).toBe('Archive');
        expect(mock.calls.map((c) => c.kind)).toEqual([
          'alert',
          'confirm',
          'confirm',
          'prompt',
          'login',
          'action',
        ]);
      }
    });
  });

  describe('FileSystem adapter (FileManager)', () => {
    it('supports full file and folder lifecycle and enforces folder/missing-file LSP invariants', () => {
      for (const useObjcSelectors of [false, true]) {
        const mock = makeMockFileSystemBridge(useObjcSelectors);
        const fs = createIOSFileSystemBackend(mock.bridge);
        expect(fs).not.toBeNull();

        expect(fs!.documentsPath).toBe(`${mock.root}/Documents`);
        expect(fs!.externalDocumentsPath).toBe(`${mock.root}/Documents`);
        expect(fs!.tempPath).toBe(`${mock.root}/tmp`);
        expect(fs!.currentAppPath).toBe(`${mock.root}/App.app`);

        const dir = `${fs!.documentsPath}/notes`;
        const fileA = `${dir}/a.txt`;
        const fileB = `${dir}/b.txt`;
        const fileC = `${dir}/c.txt`;

        fs!.ensureFolder(dir);
        expect(fs!.exists(dir)).toBe(true);
        expect(fs!.isFolder(dir)).toBe(true);
        expect(fs!.isFile(dir)).toBe(false);

        expect(() => fs!.readBytes(fileA)).toThrow(/File not found/);
        expect(() => fs!.readBytes(dir)).toThrow(/File not found/);
        expect(() => fs!.writeBytes(dir, new Uint8Array([1]))).toThrow(/folder/);
        expect(() => fs!.appendBytes(dir, new Uint8Array([1]))).toThrow(/folder/);
        expect(() => fs!.ensureFile(dir)).toThrow(/folder/);

        fs!.writeText!(fileA, 'hello');
        fs!.appendText!(fileA, ' ios');
        expect(fs!.isFile(fileA)).toBe(true);
        expect(fs!.readText!(fileA)).toBe('hello ios');
        expect(fs!.getSize(fileA)).toBe(9);
        expect(fs!.getLastModified(fileA).getTime()).toBe(1_700_000_000_000);

        fs!.copyFile(fileA, fileB);
        expect(fs!.readText!(fileB)).toBe('hello ios');

        fs!.rename(fileB, fileC);
        expect(fs!.exists(fileB)).toBe(false);
        expect(fs!.readText!(fileC)).toBe('hello ios');

        const entries = fs!.listEntries(dir);
        expect(entries.map((e) => e.name)).toEqual(['a.txt', 'c.txt']);
        expect(entries.every((e) => !e.isFolder)).toBe(true);

        fs!.clearFolder(dir);
        expect(fs!.listEntries(dir)).toEqual([]);

        fs!.remove(dir);
        expect(fs!.exists(dir)).toBe(false);
      }
    });
  });

  describe('installIOSCorePlatform() integration with @ns-experiment/core', () => {
    it('registers all 4 platform backends via globalThis.__nsCoreIOS and cleanly uninstalls', async () => {
      const conn = makeMockConnectivityBridge(connectionType.ethernet);
      const settings = makeMockSettingsBridge(false);
      const dialogs = makeMockDialogsBridge(false);
      const fs = makeMockFileSystemBridge(false);

      g['__nsCoreIOS'] = {
        connectivity: conn.bridge,
        settings: settings.bridge,
        dialogs: dialogs.bridge,
        fileSystem: fs.bridge,
      };

      const installed = installIOSCorePlatform();
      expect(installed.installed).toBe(true);
      expect(installed.connectivity).not.toBeNull();
      expect(installed.settings).not.toBeNull();
      expect(installed.dialogs).not.toBeNull();
      expect(installed.fileSystem).not.toBeNull();

      expect(getConnectivityProvider()).toBe(installed.connectivity);
      expect(Connectivity.getConnectionType()).toBe(connectionType.ethernet);

      expect(getApplicationSettingsBackend()).toBe(installed.settings);
      ApplicationSettings.setString('ios-key', 'ios-val');
      expect(ApplicationSettings.getString('ios-key')).toBe('ios-val');

      expect(getDialogAdapter()).toBe(installed.dialogs);
      expect(await Dialogs.confirm('Continue?')).toBe(true);

      expect(getFileSystemBackend()).toBe(installed.fileSystem);
      const docFile = knownFolders.documents().getFile('greeting.txt');
      docFile.writeTextSync('hi from iOS');
      expect(File.fromPath(docFile.path).readTextSync()).toBe('hi from iOS');

      uninstallIOSCorePlatform();
      expect(getApplicationSettingsBackend()).toBeNull();
      expect(getDialogAdapter()).toBeNull();
      expect(Connectivity.getConnectionType()).toBe(connectionType.wifi);
    });
  });
});
