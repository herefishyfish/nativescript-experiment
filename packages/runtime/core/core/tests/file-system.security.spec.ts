import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AndroidDirectory,
  File,
  Folder,
  createAndroidFileSystemBackend,
  createDefaultFileSystemBackend,
  createMemoryFileSystemBackend,
  createPosixFileSystemBackend,
  createWindowsFileSystemBackend,
  getFileSystemBackend,
  getWindowsBackendUnavailableReason,
  isSubPath,
  knownFolders,
  path as fsPath,
  resetFileSystem,
  setFileSystemBackend,
} from '../src/file-system/index.js';
import { platformNames, resetPlatformInfo, setPlatformInfo } from '../src/platform/index.js';

const g = globalThis as Record<string, unknown>;

describe('file-system security, deadlock elimination, memory invariants, and backend LSP parity', () => {
  let tmpDir: string;

  beforeEach(() => {
    resetPlatformInfo();
    resetFileSystem();
    tmpDir = mkdtempSync(nodePath.join(tmpdir(), 'ns-fs-sec-'));
  });

  afterEach(() => {
    delete g['org'];
    delete g['com'];
    delete g['java'];
    delete g['android'];
    delete g['Windows'];
    delete g['__nsWinFs'];
    delete g['__nsPosixFs'];
    delete g['NativeScript'];
    resetPlatformInfo();
    resetFileSystem();
    vi.restoreAllMocks();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------------
  // 1. Path traversal containment (`isSubPath`, Folder, File.android.createFile)
  // -------------------------------------------------------------------------

  describe('Path traversal protection', () => {
    it('enforces normalized segment boundary containment in isSubPath', () => {
      expect(isSubPath('/docs', '/docs/a.txt', true)).toBe(true);
      expect(isSubPath('/docs', '/docs/sub/b.txt', true)).toBe(true);
      expect(isSubPath('/docs', '/docs', false)).toBe(true);
      expect(isSubPath('/docs', '/docs', true)).toBe(false);
      // Sibling prefix must NEVER match!
      expect(isSubPath('/docs', '/docs-evil/a.txt', false)).toBe(false);
      expect(isSubPath('/docs', '/docs/../secret.txt', false)).toBe(false);
      expect(isSubPath('/', '/child', true)).toBe(true);
      expect(isSubPath('/', '/', true)).toBe(false);
    });

    it('blocks .. and drive-root traversal in Folder.getFile, Folder.getFolder, Folder.contains, and renameSync', () => {
      const docs = knownFolders.documents();

      expect(() => docs.getFile('../secret.txt')).toThrow(/traversal/i);
      expect(() => docs.getFile('sub/../../secret.txt')).toThrow(/traversal/i);
      expect(() => docs.getFile('..\\..\\secret.txt')).toThrow(/traversal/i);
      expect(() => docs.getFile('..')).toThrow(/traversal/i);
      expect(() => docs.getFile('.')).toThrow(/traversal/i);
      expect(() => docs.getFile('')).toThrow(/empty/i);
      expect(() => docs.getFile('C:/Windows/win.ini')).toThrow(/traversal/i);
      expect(() => docs.getFile('bad\0name.txt')).toThrow(/null byte/i);

      expect(() => docs.getFolder('../escape')).toThrow(/traversal/i);
      expect(() => docs.getFolder('a/../../escape')).toThrow(/traversal/i);
      expect(() => docs.getFolder('.')).toThrow(/traversal/i);

      // contains() returns false on traversal rather than probing outside paths
      const tempFile = knownFolders.temp().getFile('outside.txt');
      tempFile.writeTextSync('secret');
      expect(docs.contains('../temp/outside.txt')).toBe(false);

      // Root folder edge case: `../escape` from `/` must also be rejected
      const rootFolder = Folder.fromPath('/');
      expect(() => rootFolder.getFile('../escape.txt')).toThrow(/traversal/i);

      // renameSync rejects `.` and `..`
      const ok = docs.getFile('nested/ok.txt');
      expect(ok.path).toBe(`${docs.path}/nested/ok.txt`);
      expect(() => ok.renameSync('..')).toThrow(/Invalid entity name/);
      expect(() => ok.renameSync('.')).toThrow(/Invalid entity name/);
    });

    it('blocks path traversal in File.android.createFile relativePath and name', () => {
      setPlatformInfo({ device: { os: platformNames.android, sdkVersion: '34' } });

      expect(() =>
        File.android.createFile({
          directory: AndroidDirectory.DOWNLOADS,
          relativePath: '../../etc',
          name: 'passwd',
          mime: 'text/plain',
        }),
      ).toThrow(/traversal/i);

      expect(() =>
        File.android.createFile({
          directory: AndroidDirectory.DOWNLOADS,
          relativePath: 'safe',
          name: '../../escape.txt',
          mime: 'text/plain',
        }),
      ).toThrow(/traversal/i);

      expect(() =>
        File.android.createFile({
          directory: AndroidDirectory.DOWNLOADS,
          relativePath: 'a/../../b',
          name: 'x.txt',
          mime: 'text/plain',
        }),
      ).toThrow(/traversal/i);

      // Valid nested Android path succeeds
      const safeFile = File.android.createFile({
        directory: AndroidDirectory.DOWNLOADS,
        relativePath: 'exports/2026',
        name: 'report.txt',
        mime: 'text/plain',
      });
      safeFile.writeTextSync('ok');
      expect(safeFile.readTextSync()).toBe('ok');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Memory backend invariants (folder appendBytes + deletedHostPaths prefixes)
  // -------------------------------------------------------------------------

  describe('Memory backend correctness', () => {
    it('rejects appendBytes and writeBytes on folder paths without orphaning children', () => {
      const mem = createMemoryFileSystemBackend();
      const dir = fsPath.join(mem.documentsPath, 'folder-target');
      const child = fsPath.join(dir, 'child.txt');
      mem.ensureFolder(dir);
      mem.writeBytes(child, new Uint8Array([1, 2, 3]));

      expect(() => mem.appendBytes(dir, new Uint8Array([4]))).toThrow(/folder/i);
      expect(() => mem.writeBytes(dir, new Uint8Array([4]))).toThrow(/folder/i);

      // Folder and its child must remain intact!
      expect(mem.isFolder(dir)).toBe(true);
      expect(mem.isFile(child)).toBe(true);
      expect(Array.from(mem.readBytes(child))).toEqual([1, 2, 3]);
    });

    it('keeps all descendants of a deleted host directory hidden across exists/isFile/readBytes/listEntries', () => {
      const subDir = nodePath.join(tmpDir, 'sub');
      const deepDir = nodePath.join(subDir, 'deep');
      mkdirSync(deepDir, { recursive: true });
      writeFileSync(nodePath.join(subDir, 'a.txt'), 'alpha', 'utf8');
      writeFileSync(nodePath.join(deepDir, 'b.txt'), 'beta', 'utf8');

      const mem = createMemoryFileSystemBackend({ currentAppDir: tmpDir });
      const normSub = fsPath.join(mem.currentAppPath, 'sub');
      const normA = fsPath.join(normSub, 'a.txt');
      const normB = fsPath.join(normSub, 'deep', 'b.txt');

      expect(mem.exists(normA)).toBe(true);
      expect(mem.exists(normB)).toBe(true);
      expect(new TextDecoder().decode(mem.readBytes(normB))).toBe('beta');

      // Delete host directory
      mem.remove(normSub);

      expect(mem.exists(normSub)).toBe(false);
      expect(mem.exists(normA)).toBe(false);
      expect(mem.exists(normB)).toBe(false);
      expect(mem.isFile(normA)).toBe(false);
      expect(mem.isFile(normB)).toBe(false);
      expect(mem.isFolder(fsPath.join(normSub, 'deep'))).toBe(false);
      expect(() => mem.readBytes(normA)).toThrow(/File not found/);
      expect(() => mem.readBytes(normB)).toThrow(/File not found/);
      expect(mem.listEntries(mem.currentAppPath).map((e) => e.name)).not.toContain('sub');
      expect(mem.listEntries(normSub)).toEqual([]);
      expect(mem.getSize(normA)).toBe(0);

      // Folder appendBytes against read-through host folder also rejected
      const keepDir = nodePath.join(tmpDir, 'keep');
      mkdirSync(keepDir, { recursive: true });
      const normKeep = fsPath.join(mem.currentAppPath, 'keep');
      expect(() => mem.appendBytes(normKeep, new Uint8Array([1]))).toThrow(/folder/i);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Windows deadlock elimination & non-silent default backend contract
  // -------------------------------------------------------------------------

  describe('Windows spin-wait elimination and non-silent default backend', () => {
    it('fails immediately without 30s spin-wait when only WinRT async Storage is present and node:fs is unavailable', () => {
      const proc = globalThis.process as unknown as {
        getBuiltinModule?: (id: string) => unknown;
      };
      const origGetBuiltin = proc.getBuiltinModule;
      proc.getBuiltinModule = () => undefined;

      g['Windows'] = {
        Storage: {
          StorageFolder: { GetFolderFromPathAsync: () => ({ Status: 0 }) },
          StorageFile: {},
          ApplicationData: {
            Current: {
              LocalFolder: { Path: 'C:\\Users\\Test\\LocalState' },
              TemporaryFolder: { Path: 'C:\\Users\\Test\\TempState' },
            },
          },
        },
      };

      try {
        const winBackend = createWindowsFileSystemBackend();
        // LSP: must NOT return a fake FileSystemBackend stub whose 18 I/O methods throw
        expect(winBackend).toBeNull();
        expect(getWindowsBackendUnavailableReason()).toMatch(/deadlock|synchronous/i);

        setFileSystemBackend(undefined);
        const t0 = Date.now();
        expect(() => getFileSystemBackend()).toThrow(/deadlock|synchronous/i);
        expect(() => File.exists('C:/Users/Test/LocalState/a.txt')).toThrow(/deadlock|synchronous/i);
        expect(() => knownFolders.documents()).toThrow(/deadlock|synchronous/i);
        expect(Date.now() - t0).toBeLessThan(500);
      } finally {
        proc.getBuiltinModule = origGetBuiltin;
      }
    });

    it('uses synchronous Win32/C# bridge (__nsWinFs) cleanly when registered', () => {
      const files = new Map<string, Uint8Array>();
      const dirs = new Set<string>(['C:/App/Docs', 'C:/App/Temp', 'C:/App/Current']);

      g['__nsWinFs'] = {
        documentsPath: 'C:\\App\\Docs',
        tempPath: 'C:\\App\\Temp',
        currentAppPath: 'C:\\App\\Current',
        exists: (p: string) => files.has(p) || dirs.has(p),
        isFolder: (p: string) => dirs.has(p),
        isFile: (p: string) => files.has(p),
        ensureFolder: (p: string) => {
          dirs.add(p);
        },
        ensureFile: (p: string) => {
          if (!files.has(p)) files.set(p, new Uint8Array(0));
        },
        readBytes: (p: string) => files.get(p) ?? null,
        writeBytes: (p: string, d: Uint8Array) => {
          files.set(p, d.slice());
        },
        appendBytes: (p: string, d: Uint8Array) => {
          const prev = files.get(p) ?? new Uint8Array(0);
          const merged = new Uint8Array(prev.length + d.length);
          merged.set(prev, 0);
          merged.set(d, prev.length);
          files.set(p, merged);
        },
        copyFile: () => {},
        rename: () => {},
        remove: (p: string) => {
          files.delete(p);
          dirs.delete(p);
        },
        clearFolder: () => {},
        listEntries: () => [],
        getSize: (p: string) => files.get(p)?.byteLength ?? 0,
        getLastModified: () => new Date(0),
      };

      const winBackend = createWindowsFileSystemBackend();
      expect(winBackend).not.toBeNull();
      winBackend!.writeBytes('C:/App/Docs/hello.txt', new Uint8Array([65, 66]));
      expect(Array.from(winBackend!.readBytes('C:/App/Docs/hello.txt'))).toEqual([65, 66]);
      expect(() => winBackend!.readBytes('C:/App/Docs/missing.txt')).toThrow(/File not found/);
      expect(() => winBackend!.appendBytes('C:/App/Docs', new Uint8Array([1]))).toThrow(/folder/i);
    });

    it('refuses silent ephemeral RAM fallback on iOS/macOS/Linux when not in explicit headless/test mode and no native bridge exists', () => {
      setPlatformInfo({ device: { os: platformNames.ios } });

      expect(() =>
        createDefaultFileSystemBackend({
          allowMemoryFallback: false,
          allowNodePosixFallback: false,
        }),
      ).toThrow(/No persistent file-system backend/);
    });

    it('selects native POSIX bridge (__nsPosixFs) when available on iOS/macOS/Linux', () => {
      const files = new Map<string, Uint8Array>();
      const dirs = new Set<string>(['/ios/docs', '/ios/tmp', '/ios/app']);
      g['__nsPosixFs'] = {
        documentsPath: '/ios/docs',
        tempPath: '/ios/tmp',
        currentAppPath: '/ios/app',
        exists: (p: string) => files.has(p) || dirs.has(p),
        isFolder: (p: string) => dirs.has(p),
        isFile: (p: string) => files.has(p),
        ensureFolder: (p: string) => {
          dirs.add(p);
        },
        ensureFile: (p: string) => {
          if (!files.has(p)) files.set(p, new Uint8Array(0));
        },
        readBytes: (p: string) => files.get(p) ?? null,
        writeBytes: (p: string, d: Uint8Array) => {
          files.set(p, d.slice());
        },
        appendBytes: () => {},
        copyFile: () => {},
        rename: () => {},
        remove: () => {},
        clearFolder: () => {},
        listEntries: () => [],
        getSize: () => 0,
        getLastModified: () => new Date(0),
      };

      const backend = createDefaultFileSystemBackend({ allowMemoryFallback: false });
      expect(backend.documentsPath).toBe('/ios/docs');
      backend.writeBytes('/ios/docs/persisted.txt', new Uint8Array([104, 105]));
      expect(Array.from(backend.readBytes('/ios/docs/persisted.txt'))).toEqual([104, 105]);
      expect(() => backend.readBytes('/ios/docs/missing.txt')).toThrow(/File not found/);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Backend LSP parity: missing-file readBytes throws across ALL backends
  // -------------------------------------------------------------------------

  describe('Backend LSP parity for missing-file readBytes', () => {
    it('throws consistently on missing files and folders in Memory, POSIX (node:fs), Android Helper, and Android Java fallback backends', () => {
      // 1. Memory backend
      const mem = createMemoryFileSystemBackend();
      expect(() => mem.readBytes(fsPath.join(mem.documentsPath, 'missing.bin'))).toThrow(
        /File not found/,
      );
      expect(() => mem.readBytes(mem.documentsPath)).toThrow(/File not found/);

      // 2. POSIX node:fs backend
      const posix = createPosixFileSystemBackend({
        documentsPath: nodePath.join(tmpDir, 'docs'),
        tempPath: nodePath.join(tmpDir, 'tmp'),
        currentAppPath: nodePath.join(tmpDir, 'app'),
      });
      expect(posix).not.toBeNull();
      posix!.ensureFolder(posix!.documentsPath);
      expect(() => posix!.readBytes(fsPath.join(posix!.documentsPath, 'missing.bin'))).toThrow(
        /File not found/,
      );
      expect(() => posix!.readBytes(posix!.documentsPath)).toThrow(/File not found/);
      expect(() => posix!.appendBytes(posix!.documentsPath, new Uint8Array([1]))).toThrow(
        /folder/i,
      );
      const posixFile = fsPath.join(posix!.documentsPath, 'real.txt');
      posix!.writeBytes(posixFile, new Uint8Array([65, 66]));
      posix!.appendBytes(posixFile, new Uint8Array([67]));
      expect(Array.from(posix!.readBytes(posixFile))).toEqual([65, 66, 67]);

      // 3. Android NsFileSystemHelper backend (missing throws, empty 0-byte file succeeds!)
      const helperFiles = new Map<string, Uint8Array>([['/ns/docs/empty.bin', new Uint8Array(0)]]);
      const helperDirs = new Set<string>(['/ns/docs', '/ns/ext', '/ns/tmp', '/ns/app']);
      g['com'] = {
        tns: {
          NativeScriptApplication: {
            getInstance: () => ({ getApplicationContext: () => ({ __ctx: true }) }),
          },
        },
      };
      g['org'] = {
        nativescript: {
          experiment: {
            NsFileSystemHelper: {
              initKnownDirsJson: () =>
                JSON.stringify({
                  documents: '/ns/docs',
                  externalDocuments: '/ns/ext',
                  temp: '/ns/tmp',
                  currentApp: '/ns/app',
                }),
              statPacked: (p: string) => {
                const isDir = helperDirs.has(p);
                const data = helperFiles.get(p);
                const isFile = data !== undefined;
                return [isDir || isFile ? 1 : 0, isDir ? 1 : 0, isFile ? 1 : 0, data?.byteLength ?? 0, 0];
              },
              ensureDir: (p: string) => helperDirs.add(p),
              ensureFile: (p: string) => helperFiles.set(p, new Uint8Array(0)),
              readBytesDirect: (p: string) => {
                const d = helperFiles.get(p);
                return d && d.byteLength > 0 ? d : null;
              },
              writeBytesDirect: () => true,
              copyFile: () => true,
              rename: () => true,
              deleteRecursive: () => true,
              listEntriesJson: () => '[]',
            },
          },
        },
      };

      const androidHelperBackend = createAndroidFileSystemBackend();
      expect(androidHelperBackend).not.toBeNull();
      expect(() => androidHelperBackend!.readBytes('/ns/docs/missing.bin')).toThrow(
        /File not found/,
      );
      expect(() => androidHelperBackend!.readBytes('/ns/docs')).toThrow(/File not found/);
      expect(Array.from(androidHelperBackend!.readBytes('/ns/docs/empty.bin'))).toEqual([]);

      // 4. Android java.io.File fallback backend (missing throws instead of returning empty!)
      delete g['org'];
      const javaDirs = new Set<string>(['/j/docs', '/j/ext', '/j/cache', '/j/docs/app']);
      const javaFiles = new Map<string, Uint8Array>();

      class MockJavaFile {
        readonly absPath: string;
        constructor(a: string | MockJavaFile, b?: string) {
          this.absPath = typeof a === 'string' ? a : `${a.absPath}/${b}`;
        }
        exists() {
          return javaDirs.has(this.absPath) || javaFiles.has(this.absPath);
        }
        isDirectory() {
          return javaDirs.has(this.absPath);
        }
        isFile() {
          return javaFiles.has(this.absPath);
        }
        mkdirs() {
          javaDirs.add(this.absPath);
          return true;
        }
        createNewFile() {
          javaFiles.set(this.absPath, new Uint8Array(0));
          return true;
        }
        length() {
          return javaFiles.get(this.absPath)?.byteLength ?? 0;
        }
        lastModified() {
          return 0;
        }
        getAbsolutePath() {
          return this.absPath;
        }
        getName() {
          return this.absPath.split('/').pop() ?? '';
        }
        getParentFile() {
          return null;
        }
        listFiles() {
          return [];
        }
        renameTo() {
          return true;
        }
        delete() {
          return true;
        }
      }

      class MockStream {
        read() {
          return -1;
        }
        write() {}
        close() {}
      }

      g['android'] = {};
      g['java'] = {
        io: {
          File: MockJavaFile,
          FileInputStream: MockStream,
          FileOutputStream: MockStream,
        },
      };
      g['com'] = {
        tns: {
          NativeScriptApplication: {
            getInstance: () => ({
              getApplicationContext: () => ({
                getFilesDir: () => new MockJavaFile('/j/docs'),
                getCacheDir: () => new MockJavaFile('/j/cache'),
                getExternalFilesDir: () => new MockJavaFile('/j/ext'),
              }),
            }),
          },
        },
      };

      const androidJavaBackend = createAndroidFileSystemBackend();
      expect(androidJavaBackend).not.toBeNull();
      expect(() => androidJavaBackend!.readBytes('/j/docs/missing.bin')).toThrow(/File not found/);
      expect(() => androidJavaBackend!.readBytes('/j/docs')).toThrow(/File not found/);
      expect(() => androidJavaBackend!.appendBytes('/j/docs', new Uint8Array([1]))).toThrow(
        /folder/i,
      );

      // Ensure setFileSystemBackend restores cleanly
      setFileSystemBackend(mem);
      expect(knownFolders.documents().path).toBe(mem.documentsPath);
    });

    it('rejects null bytes in renameSync, folder-into-subtree renames, and folder<->file overwrites in memory backend', () => {
      const mem = createMemoryFileSystemBackend();
      setFileSystemBackend(mem);

      const docs = knownFolders.documents();
      const file = docs.getFile('hello.txt');
      file.writeTextSync('hi');
      expect(() => file.renameSync('bad\0name.txt')).toThrow(/Invalid entity name/);

      const dir = docs.getFolder('parent');
      dir.getFile('inner.txt').writeTextSync('inside');
      expect(() => mem.rename(dir.path, fsPath.join(dir.path, 'nested'))).toThrow(/subtree/i);
      expect(() => mem.rename(file.path, dir.path)).toThrow(/overwrite folder with file/i);
      expect(() => mem.rename(dir.path, file.path)).toThrow(/overwrite file with folder/i);
    });
  });
});
