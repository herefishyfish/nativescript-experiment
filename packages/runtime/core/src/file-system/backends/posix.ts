/**
 * POSIX / native host file-system backend (iOS, macOS, Linux, and Node.js disk).
 *
 * Supports:
 * 1. Explicit native POSIX host bridge (`globalThis.__nsPosixFs`)
 * 2. Synchronous `node:fs` real-disk operations
 *
 * Enforces LSP parity: `readBytes` throws on missing files or folders, and
 * `appendBytes`/`writeBytes` reject folder targets.
 */

import { getParentPath, normalizeHostPath, path } from '../path.js';
import {
  getNodeFs,
  getNodeOs,
  getPosixFsBridge,
  getProcessCwd,
  type NativeSyncFsBridge,
  type NodeFsModuleLike,
} from '../platform-globals.js';
import {
  decodeUtf8,
  encodeUtf8,
  type FileSystemBackend,
  type FileSystemEntry,
  type PosixFileSystemOptions,
} from '../types.js';

export function wrapNativeSyncFsBridge(bridge: NativeSyncFsBridge): FileSystemBackend {
  const documentsPath = normalizeHostPath(bridge.documentsPath);
  const externalDocumentsPath = normalizeHostPath(
    bridge.externalDocumentsPath ?? bridge.documentsPath,
  );
  const tempPath = normalizeHostPath(bridge.tempPath);
  const currentAppPath = normalizeHostPath(bridge.currentAppPath);

  const backend: FileSystemBackend = {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      return Boolean(bridge.exists(normalizeHostPath(targetPath)));
    },

    isFolder(targetPath: string): boolean {
      return Boolean(bridge.isFolder(normalizeHostPath(targetPath)));
    },

    isFile(targetPath: string): boolean {
      return Boolean(bridge.isFile(normalizeHostPath(targetPath)));
    },

    ensureFolder(folderPath: string): void {
      bridge.ensureFolder(normalizeHostPath(folderPath));
    },

    ensureFile(filePath: string): void {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.ensureFile(norm);
    },

    readBytes(filePath: string): Uint8Array {
      const norm = normalizeHostPath(filePath);
      if (!bridge.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      const raw = bridge.readBytes(norm);
      if (raw === null || raw === undefined) {
        throw new Error(`File not found: ${norm}`);
      }
      if (raw instanceof Uint8Array) {
        return raw.slice();
      }
      if (raw instanceof ArrayBuffer) {
        return new Uint8Array(raw).slice();
      }
      throw new Error(`File not found: ${norm}`);
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeBytes(norm, data);
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.appendBytes(norm, data);
    },

    copyFile(srcPath: string, destPath: string): void {
      bridge.copyFile(normalizeHostPath(srcPath), normalizeHostPath(destPath));
    },

    rename(oldPath: string, newPath: string): void {
      bridge.rename(normalizeHostPath(oldPath), normalizeHostPath(newPath));
    },

    remove(targetPath: string): void {
      bridge.remove(normalizeHostPath(targetPath));
    },

    clearFolder(folderPath: string): void {
      bridge.clearFolder(normalizeHostPath(folderPath));
    },

    listEntries(folderPath: string): FileSystemEntry[] {
      return bridge.listEntries(normalizeHostPath(folderPath)).map((entry) => ({
        name: String(entry.name),
        path: normalizeHostPath(entry.path),
        isFolder: Boolean(entry.isFolder),
      }));
    },

    getSize(filePath: string): number {
      return Number(bridge.getSize(normalizeHostPath(filePath)));
    },

    getLastModified(targetPath: string): Date {
      const raw = bridge.getLastModified(normalizeHostPath(targetPath));
      return raw instanceof Date ? raw : new Date(Number(raw));
    },
  };

  if (typeof bridge.readText === 'function') {
    backend.readText = (filePath: string, encoding = 'utf-8'): string => {
      const norm = normalizeHostPath(filePath);
      if (!bridge.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      return bridge.readText!(norm, encoding);
    };
  }
  if (typeof bridge.writeText === 'function') {
    backend.writeText = (filePath: string, content: string, encoding = 'utf-8'): void => {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.writeText!(norm, content, encoding);
    };
  }
  if (typeof bridge.appendText === 'function') {
    backend.appendText = (filePath: string, content: string, encoding = 'utf-8'): void => {
      const norm = normalizeHostPath(filePath);
      if (bridge.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      bridge.appendText!(norm, content, encoding);
    };
  }

  return backend;
}

export function createNodeFsBackedBackend(
  nodeFs: NodeFsModuleLike,
  dirs: {
    documentsPath: string;
    externalDocumentsPath: string;
    tempPath: string;
    currentAppPath: string;
  },
): FileSystemBackend {
  const documentsPath = normalizeHostPath(dirs.documentsPath);
  const externalDocumentsPath = normalizeHostPath(dirs.externalDocumentsPath);
  const tempPath = normalizeHostPath(dirs.tempPath);
  const currentAppPath = normalizeHostPath(dirs.currentAppPath);

  const safeStat = (norm: string) => {
    try {
      return nodeFs.statSync(norm);
    } catch {
      return null;
    }
  };

  const ensureFolder = (folderPath: string): void => {
    const norm = normalizeHostPath(folderPath);
    const stat = safeStat(norm);
    if (stat) {
      if (!stat.isDirectory()) {
        throw new Error(`Path exists as a file, not a folder: ${norm}`);
      }
      return;
    }
    if (typeof nodeFs.mkdirSync !== 'function') {
      throw new Error(`Synchronous mkdirSync unavailable for "${norm}"`);
    }
    nodeFs.mkdirSync(norm, { recursive: true });
  };

  const ensureFile = (filePath: string): void => {
    const norm = normalizeHostPath(filePath);
    const stat = safeStat(norm);
    if (stat) {
      if (stat.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      return;
    }
    const parent = getParentPath(norm);
    if (parent) {
      ensureFolder(parent);
    }
    if (typeof nodeFs.writeFileSync !== 'function') {
      throw new Error(`Synchronous writeFileSync unavailable for "${norm}"`);
    }
    nodeFs.writeFileSync(norm, new Uint8Array(0));
  };

  return {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      if (typeof nodeFs.existsSync === 'function') {
        return nodeFs.existsSync(norm);
      }
      return safeStat(norm) !== null;
    },

    isFolder(targetPath: string): boolean {
      return safeStat(normalizeHostPath(targetPath))?.isDirectory() ?? false;
    },

    isFile(targetPath: string): boolean {
      return safeStat(normalizeHostPath(targetPath))?.isFile() ?? false;
    },

    ensureFolder,
    ensureFile,

    readBytes(filePath: string): Uint8Array {
      const norm = normalizeHostPath(filePath);
      const stat = safeStat(norm);
      if (!stat || !stat.isFile()) {
        throw new Error(`File not found: ${norm}`);
      }
      const buf = nodeFs.readFileSync(norm);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      const stat = safeStat(norm);
      if (stat?.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      const parent = getParentPath(norm);
      if (parent) {
        ensureFolder(parent);
      }
      if (typeof nodeFs.writeFileSync !== 'function') {
        throw new Error(`Synchronous writeFileSync unavailable for "${norm}"`);
      }
      nodeFs.writeFileSync(norm, data);
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      const stat = safeStat(norm);
      if (stat?.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      const parent = getParentPath(norm);
      if (parent) {
        ensureFolder(parent);
      }
      if (typeof nodeFs.appendFileSync === 'function') {
        nodeFs.appendFileSync(norm, data);
        return;
      }
      const prev = stat?.isFile() ? this.readBytes(norm) : new Uint8Array(0);
      const merged = new Uint8Array(prev.length + data.length);
      merged.set(prev, 0);
      merged.set(data, prev.length);
      this.writeBytes(norm, merged);
    },

    readText(filePath: string): string {
      return decodeUtf8(this.readBytes(filePath));
    },

    writeText(filePath: string, content: string): void {
      this.writeBytes(filePath, encodeUtf8(content));
    },

    appendText(filePath: string, content: string): void {
      this.appendBytes(filePath, encodeUtf8(content));
    },

    copyFile(srcPath: string, destPath: string): void {
      const src = normalizeHostPath(srcPath);
      const dst = normalizeHostPath(destPath);
      const stat = safeStat(src);
      if (!stat || !stat.isFile()) {
        throw new Error(`File not found: ${src}`);
      }
      const parent = getParentPath(dst);
      if (parent) {
        ensureFolder(parent);
      }
      if (typeof nodeFs.copyFileSync === 'function') {
        nodeFs.copyFileSync(src, dst);
        return;
      }
      this.writeBytes(dst, this.readBytes(src));
    },

    rename(oldPath: string, newPath: string): void {
      const from = normalizeHostPath(oldPath);
      const to = normalizeHostPath(newPath);
      if (!safeStat(from)) {
        throw new Error(`Entity not found: ${from}`);
      }
      const parent = getParentPath(to);
      if (parent) {
        ensureFolder(parent);
      }
      if (typeof nodeFs.renameSync !== 'function') {
        throw new Error(`Synchronous renameSync unavailable for "${from}"`);
      }
      nodeFs.renameSync(from, to);
    },

    remove(targetPath: string): void {
      const norm = normalizeHostPath(targetPath);
      if (!safeStat(norm)) {
        return;
      }
      if (typeof nodeFs.rmSync === 'function') {
        nodeFs.rmSync(norm, { recursive: true, force: true });
        return;
      }
      if (typeof nodeFs.unlinkSync === 'function') {
        nodeFs.unlinkSync(norm);
      }
    },

    clearFolder(folderPath: string): void {
      const norm = normalizeHostPath(folderPath);
      if (!safeStat(norm)?.isDirectory()) {
        return;
      }
      for (const entry of this.listEntries(norm)) {
        this.remove(entry.path);
      }
    },

    listEntries(folderPath: string): FileSystemEntry[] {
      const norm = normalizeHostPath(folderPath);
      if (!safeStat(norm)?.isDirectory()) {
        return [];
      }
      const prefix = norm === '/' ? '/' : `${norm}/`;
      return nodeFs.readdirSync(norm, { withFileTypes: true }).map((entry) => ({
        name: entry.name,
        path: normalizeHostPath(`${prefix}${entry.name}`),
        isFolder: entry.isDirectory(),
      }));
    },

    getSize(filePath: string): number {
      const stat = safeStat(normalizeHostPath(filePath));
      return stat?.isFile() ? stat.size : 0;
    },

    getLastModified(targetPath: string): Date {
      return safeStat(normalizeHostPath(targetPath))?.mtime ?? new Date(0);
    },
  };
}

export function createPosixFileSystemBackend(
  options: PosixFileSystemOptions = {},
): FileSystemBackend | null {
  const nativeBridge = getPosixFsBridge();
  if (nativeBridge) {
    return wrapNativeSyncFsBridge(nativeBridge);
  }
  if (options.nativeBridgeOnly) {
    return null;
  }

  const nodeFs = getNodeFs();
  if (!nodeFs) {
    return null;
  }

  const nodeOs = getNodeOs();
  const home = nodeOs?.homedir?.() ?? '/tmp';
  const tmp = nodeOs?.tmpdir?.() ?? '/tmp';
  const cwd = getProcessCwd() ?? home;

  const documentsPath = options.documentsPath ?? path.join(normalizeHostPath(home), '.nativescript', 'documents');
  const externalDocumentsPath = options.externalDocumentsPath ?? documentsPath;
  const tempPath = options.tempPath ?? path.join(normalizeHostPath(tmp), 'nativescript-temp');
  const currentAppPath = options.currentAppPath ?? normalizeHostPath(cwd);

  return createNodeFsBackedBackend(nodeFs, {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,
  });
}
