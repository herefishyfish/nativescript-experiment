import { afterEach, describe, expect, it } from 'vitest';
import {
  Connectivity,
  File,
  Folder,
  connectionType,
  getConnectionType,
  knownFolders,
  path,
  resetConnectivity,
  resetFileSystem,
  setConnectionType,
  setConnectivityProvider,
  setFileSystemBackend,
  startMonitoring,
  stopMonitoring,
  type ConnectionTypeValue,
  type FileSystemBackend,
} from '../src/index.js';

describe('@ns-experiment/core: file-system', () => {
  afterEach(() => {
    resetFileSystem();
  });

  it('normalizes and joins paths with POSIX separator', () => {
    expect(path.separator).toBe('/');
    const docs = knownFolders.documents();
    expect(path.normalize(`${docs.path}///test.txt`)).toBe(`${docs.path}/test.txt`);
    expect(path.join(docs.path, 'myFiles', '..', 'assets', 'logo.png')).toBe(
      `${docs.path}/assets/logo.png`,
    );
  });

  it('supports File and Folder CRUD, binary read/write, copy, rename, clear, and knownFolder guards', async () => {
    const docs = knownFolders.documents();
    expect(docs.isKnown).toBe(true);
    expect(docs.parent).toBeNull();

    const file = docs.getFile('hello.txt');
    expect(File.exists(file.path)).toBe(true);
    expect(file.name).toBe('hello.txt');
    expect(file.extension).toBe('txt');
    expect(file.parent).toBe(docs);

    await file.writeText('Hello');
    await file.appendText(' World');
    expect(await file.readText()).toBe('Hello World');
    expect(file.size).toBe(11);
    expect(file.isLocked).toBe(false);

    const copyPath = path.join(knownFolders.temp().path, 'copy.txt');
    expect(await file.copy(copyPath)).toBe(true);
    expect(File.fromPath(copyPath).readTextSync()).toBe('Hello World');

    await file.rename('renamed.txt');
    expect(file.name).toBe('renamed.txt');
    expect(docs.contains('renamed.txt')).toBe(true);

    // Binary write/read
    const bin = docs.getFile('data.bin');
    await bin.write(new Uint8Array([1, 2, 3, 255]));
    expect(Array.from(await bin.read())).toEqual([1, 2, 3, 255]);

    // Folder nesting & clear
    const sub = docs.getFolder('sub');
    sub.getFile('nested.txt');
    const emptyChild = sub.getFolder('empty');
    expect(Folder.exists(emptyChild.path)).toBe(true);

    const visited: string[] = [];
    docs.eachEntity((entity) => {
      visited.push(entity.name);
      return true;
    });
    expect(visited).toContain('renamed.txt');
    expect(visited).toContain('sub');
    expect(visited).not.toContain('nested.txt');

    await sub.clear();
    expect(Folder.exists(emptyChild.path)).toBe(false);
    expect(await sub.getEntities()).toEqual([]);

    // Known folders cannot be removed or renamed
    await expect(docs.remove()).rejects.toThrow();
    await expect(docs.rename('nope')).rejects.toThrow();
  });

  it('supports plugging a custom FileSystemBackend', () => {
    let customExistsCalls = 0;
    const mockBackend: FileSystemBackend = {
      documentsPath: '/custom/docs',
      externalDocumentsPath: '/custom/ext',
      tempPath: '/custom/tmp',
      currentAppPath: '/custom/app',
      exists: () => {
        customExistsCalls++;
        return true;
      },
      isFolder: () => true,
      isFile: () => {
        customExistsCalls++;
        return true;
      },
      ensureFolder: () => {},
      ensureFile: () => {},
      readBytes: () => new Uint8Array([65]),
      writeBytes: () => {},
      appendBytes: () => {},
      copyFile: () => {},
      rename: () => {},
      remove: () => {},
      clearFolder: () => {},
      listEntries: () => [],
      getSize: () => 1,
      getLastModified: () => new Date(0),
    };

    setFileSystemBackend(mockBackend);
    expect(knownFolders.documents().path).toBe('/custom/docs');
    expect(File.exists('/custom/docs/a.txt')).toBe(true);
    expect(customExistsCalls).toBe(1);
  });
});

describe('@ns-experiment/core: connectivity', () => {
  afterEach(() => {
    resetConnectivity();
  });

  it('reports connectionType and notifies monitoring listeners until stopMonitoring()', () => {
    expect(connectionType.none).toBe(0);
    expect(connectionType.wifi).toBe(1);
    expect(connectionType.mobile).toBe(2);
    expect(connectionType.ethernet).toBe(3);
    expect(connectionType.bluetooth).toBe(4);
    expect(connectionType.vpn).toBe(5);
    expect(getConnectionType()).toBe(connectionType.wifi);

    const changes: ConnectionTypeValue[] = [];
    startMonitoring((next) => changes.push(next));

    setConnectionType(connectionType.mobile);
    setConnectionType(connectionType.none);
    stopMonitoring();
    setConnectionType(connectionType.ethernet);

    expect(changes).toEqual([connectionType.mobile, connectionType.none]);
    expect(Connectivity.getConnectionType()).toBe(connectionType.ethernet);
  });

  it('supports custom ConnectivityProvider injection', () => {
    let monitoredCb: ((t: ConnectionTypeValue) => void) | undefined;
    setConnectivityProvider({
      getConnectionType: () => connectionType.vpn,
      startMonitoring: (cb) => {
        monitoredCb = cb;
      },
      stopMonitoring: () => {
        monitoredCb = undefined;
      },
    });

    const received: ConnectionTypeValue[] = [];
    startMonitoring((t) => received.push(t));
    expect(getConnectionType()).toBe(connectionType.vpn);
    monitoredCb?.(connectionType.bluetooth);
    stopMonitoring();
    expect(monitoredCb).toBeUndefined();
    expect(received).toEqual([connectionType.bluetooth]);
  });
});
