import { path, type FileSystemBackend } from '@ns-experiment/core';
import {
  isObjectOrFunction,
  readProperty,
  type AndroidCoreGlobalScope,
} from './globals.js';

export type AndroidFileSystemEntry = ReturnType<FileSystemBackend['listEntries']>[number];

export interface AndroidPosixStat {
  readonly exists: boolean;
  readonly isDir: boolean;
  readonly isFile: boolean;
  readonly size: number;
  readonly mtimeMs: number;
}

export interface AndroidPosixDirEntry {
  readonly name: string;
  readonly path: string;
  readonly isDir: boolean;
}

/**
 * Direct NDK POSIX C bridge (`ns_android_posix_fs.h`) exposed to JS without JNI
 * hops for zero-overhead Android file operations.
 */
export interface AndroidPosixFsBridge {
  readonly documentsPath: string;
  readonly externalDocumentsPath?: string | undefined;
  readonly tempPath: string;
  readonly currentAppPath: string;

  stat(targetPath: string): AndroidPosixStat;
  mkdirP(folderPath: string, mode?: number): void;
  ensureFile(filePath: string): void;
  readFile(filePath: string): Uint8Array | ArrayBuffer;
  writeFile(filePath: string, data: Uint8Array, append: boolean): void;
  copyFile(srcPath: string, destPath: string): void;
  rename(oldPath: string, newPath: string): void;
  removeRecursive(targetPath: string): void;
  clearDir(folderPath: string): void;
  listDir(folderPath: string): readonly AndroidPosixDirEntry[];
}

/**
 * High-level synchronous Android FS host bridge (`globalThis.__nsAndroidFs`).
 */
export interface AndroidSyncFsBridge {
  readonly documentsPath: string;
  readonly externalDocumentsPath?: string | undefined;
  readonly tempPath: string;
  readonly currentAppPath: string;
  exists(targetPath: string): boolean;
  isFolder(targetPath: string): boolean;
  isFile(targetPath: string): boolean;
  ensureFolder(folderPath: string): void;
  ensureFile(filePath: string): void;
  readBytes(filePath: string): Uint8Array | ArrayBuffer | null | undefined;
  writeBytes(filePath: string, data: Uint8Array): void;
  appendBytes(filePath: string, data: Uint8Array): void;
  readText?(filePath: string, encoding?: string): string;
  writeText?(filePath: string, content: string, encoding?: string): void;
  appendText?(filePath: string, content: string, encoding?: string): void;
  copyFile(srcPath: string, destPath: string): void;
  rename(oldPath: string, newPath: string): void;
  remove(targetPath: string): void;
  clearFolder(folderPath: string): void;
  listEntries(folderPath: string): readonly AndroidFileSystemEntry[];
  getSize(filePath: string): number;
  getLastModified(targetPath: string): Date | number;
}

export interface AndroidFileSystemOptions {
  posixBridge?: AndroidPosixFsBridge | undefined;
  syncBridge?: AndroidSyncFsBridge | undefined;
  scope?: AndroidCoreGlobalScope | typeof globalThis | undefined;
}

const utf8Encoder = new TextEncoder();

function decodeText(bytes: Uint8Array, encoding = 'utf-8'): string {
  return new TextDecoder(encoding, { ignoreBOM: false }).decode(bytes);
}

function toCopiedUint8Array(raw: Uint8Array | ArrayBuffer | null | undefined): Uint8Array | null {
  if (raw instanceof Uint8Array) {
    return raw.slice();
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw).slice();
  }
  return null;
}

export function isAndroidPosixFsBridge(value: unknown): value is AndroidPosixFsBridge {
  if (!isObjectOrFunction(value)) {
    return false;
  }
  return (
    typeof readProperty(value, 'documentsPath') === 'string' &&
    typeof readProperty(value, 'tempPath') === 'string' &&
    typeof readProperty(value, 'currentAppPath') === 'string' &&
    typeof readProperty(value, 'stat') === 'function' &&
    typeof readProperty(value, 'mkdirP') === 'function' &&
    typeof readProperty(value, 'ensureFile') === 'function' &&
    typeof readProperty(value, 'readFile') === 'function' &&
    typeof readProperty(value, 'writeFile') === 'function' &&
    typeof readProperty(value, 'copyFile') === 'function' &&
    typeof readProperty(value, 'rename') === 'function' &&
    typeof readProperty(value, 'removeRecursive') === 'function' &&
    typeof readProperty(value, 'clearDir') === 'function' &&
    typeof readProperty(value, 'listDir') === 'function'
  );
}

export function isAndroidSyncFsBridge(value: unknown): value is AndroidSyncFsBridge {
  if (!isObjectOrFunction(value)) {
    return false;
  }
  return (
    typeof readProperty(value, 'documentsPath') === 'string' &&
    typeof readProperty(value, 'tempPath') === 'string' &&
    typeof readProperty(value, 'currentAppPath') === 'string' &&
    typeof readProperty(value, 'exists') === 'function' &&
    typeof readProperty(value, 'isFolder') === 'function' &&
    typeof readProperty(value, 'isFile') === 'function' &&
    typeof readProperty(value, 'ensureFolder') === 'function' &&
    typeof readProperty(value, 'ensureFile') === 'function' &&
    typeof readProperty(value, 'readBytes') === 'function' &&
    typeof readProperty(value, 'writeBytes') === 'function' &&
    typeof readProperty(value, 'appendBytes') === 'function' &&
    typeof readProperty(value, 'copyFile') === 'function' &&
    typeof readProperty(value, 'rename') === 'function' &&
    typeof readProperty(value, 'remove') === 'function' &&
    typeof readProperty(value, 'clearFolder') === 'function' &&
    typeof readProperty(value, 'listEntries') === 'function' &&
    typeof readProperty(value, 'getSize') === 'function' &&
    typeof readProperty(value, 'getLastModified') === 'function'
  );
}

export function resolveAndroidPosixFsBridge(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
): AndroidPosixFsBridge | undefined {
  const candidate = readProperty(scope, '__nsAndroidPosixFs');
  return isAndroidPosixFsBridge(candidate) ? candidate : undefined;
}

export function resolveAndroidSyncFsBridge(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
): AndroidSyncFsBridge | undefined {
  const candidate = readProperty(scope, '__nsAndroidFs');
  return isAndroidSyncFsBridge(candidate) ? candidate : undefined;
}

function wrapPosixBridge(bridge: AndroidPosixFsBridge): FileSystemBackend {
  const documentsPath = path.normalize(bridge.documentsPath);
  const externalDocumentsPath = path.normalize(
    bridge.externalDocumentsPath ?? bridge.documentsPath,
  );
  const tempPath = path.normalize(bridge.tempPath);
  const currentAppPath = path.normalize(bridge.currentAppPath);

  return {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      return Boolean(bridge.stat(path.normalize(targetPath)).exists);
    },

    isFolder(targetPath: string): boolean {
      const st = bridge.stat(path.normalize(targetPath));
      return Boolean(st.exists && st.isDir);
    },

    isFile(targetPath: string): boolean {
      const st = bridge.stat(path.normalize(targetPath));
      return Boolean(st.exists && st.isFile);
    },

    ensureFolder(folderPath: string): void {
      const norm = path.normalize(folderPath);
      const st = bridge.stat(norm);
      if (st.exists && !st.isDir) {
        throw new Error(`Path exists as a file, not a folder: ${norm}`);
      }
      bridge.mkdirP(norm);
    },

    ensureFile(filePath: string): void {
      const norm = path.normalize(filePath);
      const st = bridge.stat(norm);
      if (st.exists && st.isDir) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.ensureFile(norm);
    },

    readBytes(filePath: string): Uint8Array {
      const norm = path.normalize(filePath);
      const st = bridge.stat(norm);
      if (!st.exists || !st.isFile) {
        throw new Error(`File not found: ${norm}`);
      }
      const bytes = toCopiedUint8Array(bridge.readFile(norm));
      if (bytes === null) {
        throw new Error(`File not found: ${norm}`);
      }
      return bytes;
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = path.normalize(filePath);
      const st = bridge.stat(norm);
      if (st.exists && st.isDir) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeFile(norm, data, false);
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = path.normalize(filePath);
      const st = bridge.stat(norm);
      if (st.exists && st.isDir) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeFile(norm, data, true);
    },

    readText(filePath: string, encoding = 'utf-8'): string {
      return decodeText(this.readBytes(filePath), encoding);
    },

    writeText(filePath: string, content: string): void {
      this.writeBytes(filePath, utf8Encoder.encode(content));
    },

    appendText(filePath: string, content: string): void {
      this.appendBytes(filePath, utf8Encoder.encode(content));
    },

    copyFile(srcPath: string, destPath: string): void {
      const src = path.normalize(srcPath);
      const dst = path.normalize(destPath);
      const st = bridge.stat(src);
      if (!st.exists || !st.isFile) {
        throw new Error(`File not found: ${src}`);
      }
      bridge.copyFile(src, dst);
    },

    rename(oldPath: string, newPath: string): void {
      const from = path.normalize(oldPath);
      const to = path.normalize(newPath);
      if (!bridge.stat(from).exists) {
        throw new Error(`Entity not found: ${from}`);
      }
      bridge.rename(from, to);
    },

    remove(targetPath: string): void {
      bridge.removeRecursive(path.normalize(targetPath));
    },

    clearFolder(folderPath: string): void {
      const norm = path.normalize(folderPath);
      if (!bridge.stat(norm).isDir) {
        return;
      }
      bridge.clearDir(norm);
    },

    listEntries(folderPath: string): AndroidFileSystemEntry[] {
      const norm = path.normalize(folderPath);
      if (!bridge.stat(norm).isDir) {
        return [];
      }
      return bridge.listDir(norm).map((entry) => ({
        name: String(entry.name),
        path: path.normalize(entry.path),
        isFolder: Boolean(entry.isDir),
      }));
    },

    getSize(filePath: string): number {
      const st = bridge.stat(path.normalize(filePath));
      return st.exists && st.isFile ? Number(st.size) : 0;
    },

    getLastModified(targetPath: string): Date {
      const st = bridge.stat(path.normalize(targetPath));
      return new Date(st.exists ? Number(st.mtimeMs) : 0);
    },
  };
}

function wrapSyncBridge(bridge: AndroidSyncFsBridge): FileSystemBackend {
  const documentsPath = path.normalize(bridge.documentsPath);
  const externalDocumentsPath = path.normalize(
    bridge.externalDocumentsPath ?? bridge.documentsPath,
  );
  const tempPath = path.normalize(bridge.tempPath);
  const currentAppPath = path.normalize(bridge.currentAppPath);

  const backend: FileSystemBackend = {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      return Boolean(bridge.exists(path.normalize(targetPath)));
    },

    isFolder(targetPath: string): boolean {
      return Boolean(bridge.isFolder(path.normalize(targetPath)));
    },

    isFile(targetPath: string): boolean {
      return Boolean(bridge.isFile(path.normalize(targetPath)));
    },

    ensureFolder(folderPath: string): void {
      bridge.ensureFolder(path.normalize(folderPath));
    },

    ensureFile(filePath: string): void {
      const norm = path.normalize(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.ensureFile(norm);
    },

    readBytes(filePath: string): Uint8Array {
      const norm = path.normalize(filePath);
      if (!bridge.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      const bytes = toCopiedUint8Array(bridge.readBytes(norm));
      if (bytes === null) {
        throw new Error(`File not found: ${norm}`);
      }
      return bytes;
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = path.normalize(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeBytes(norm, data);
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = path.normalize(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.appendBytes(norm, data);
    },

    copyFile(srcPath: string, destPath: string): void {
      bridge.copyFile(path.normalize(srcPath), path.normalize(destPath));
    },

    rename(oldPath: string, newPath: string): void {
      bridge.rename(path.normalize(oldPath), path.normalize(newPath));
    },

    remove(targetPath: string): void {
      bridge.remove(path.normalize(targetPath));
    },

    clearFolder(folderPath: string): void {
      bridge.clearFolder(path.normalize(folderPath));
    },

    listEntries(folderPath: string): AndroidFileSystemEntry[] {
      return bridge.listEntries(path.normalize(folderPath)).map((entry) => ({
        name: String(entry.name),
        path: path.normalize(entry.path),
        isFolder: Boolean(entry.isFolder),
      }));
    },

    getSize(filePath: string): number {
      return Number(bridge.getSize(path.normalize(filePath)));
    },

    getLastModified(targetPath: string): Date {
      const raw = bridge.getLastModified(path.normalize(targetPath));
      return raw instanceof Date ? raw : new Date(Number(raw));
    },
  };

  if (typeof bridge.readText === 'function') {
    backend.readText = (filePath: string, encoding = 'utf-8'): string => {
      const norm = path.normalize(filePath);
      if (!bridge.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      return bridge.readText!(norm, encoding);
    };
  }
  if (typeof bridge.writeText === 'function') {
    backend.writeText = (filePath: string, content: string, encoding = 'utf-8'): void => {
      const norm = path.normalize(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeText!(norm, content, encoding);
    };
  }
  if (typeof bridge.appendText === 'function') {
    backend.appendText = (filePath: string, content: string, encoding = 'utf-8'): void => {
      const norm = path.normalize(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.appendText!(norm, content, encoding);
    };
  }

  return backend;
}

export function createAndroidFileSystemBackend(
  options: AndroidFileSystemOptions = {},
): FileSystemBackend | undefined {
  const scope = options.scope ?? globalThis;
  const posixBridge = options.posixBridge ?? resolveAndroidPosixFsBridge(scope);
  if (posixBridge) {
    return wrapPosixBridge(posixBridge);
  }
  const syncBridge = options.syncBridge ?? resolveAndroidSyncFsBridge(scope);
  if (syncBridge) {
    return wrapSyncBridge(syncBridge);
  }
  return undefined;
}
