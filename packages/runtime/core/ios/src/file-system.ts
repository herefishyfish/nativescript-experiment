/**
 * iOS `FileSystemBackend` wrapping `NsIOSFileSystem` (`Foundation.FileManager`).
 */

import { path as nsPath, type FileSystemBackend } from '@ns-experiment/core';
import {
  getProperty,
  isObjectRecord,
  resolveIOSFileSystemBridge,
  unwrapBoxedBoolean,
  type IOSCoreGlobalScope,
  type IOSFileSystemNativeBridge,
} from './bridges.js';

export type IOSFileSystemEntry = ReturnType<FileSystemBackend['listEntries']>[number];

function decodeBase64ToBytes(base64: string): Uint8Array | null {
  const atobFn = getProperty(globalThis, 'atob');
  if (typeof atobFn !== 'function') {
    return null;
  }
  const binary = String((atobFn as (input: string) => unknown)(base64));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i) & 0xff;
  }
  return out;
}

function toUint8Array(raw: unknown): Uint8Array | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (raw instanceof Uint8Array) {
    return raw.slice();
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw).slice();
  }
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  if (Array.isArray(raw)) {
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = Number(raw[i]) & 0xff;
    }
    return out;
  }
  if (isObjectRecord(raw)) {
    const base64Fn = raw['base64EncodedStringWithOptions'];
    if (typeof base64Fn === 'function') {
      const encoded = String((base64Fn as (opts: number) => unknown).call(raw, 0));
      return decodeBase64ToBytes(encoded);
    }
  }
  return null;
}

function readEntryField(entry: unknown, key: string): unknown {
  if (!isObjectRecord(entry)) {
    return undefined;
  }
  const objectForKey = entry['objectForKey'];
  if (typeof objectForKey === 'function') {
    return (objectForKey as (k: string) => unknown).call(entry, key);
  }
  return entry[key];
}

function normalizeEntries(raw: unknown): IOSFileSystemEntry[] {
  const items: unknown[] = [];
  if (Array.isArray(raw)) {
    items.push(...raw);
  } else if (isObjectRecord(raw)) {
    const count = raw['count'];
    const objectAtIndex = raw['objectAtIndex'];
    if (typeof count === 'number' && typeof objectAtIndex === 'function') {
      for (let i = 0; i < count; i++) {
        items.push((objectAtIndex as (idx: number) => unknown).call(raw, i));
      }
    }
  }

  const out: IOSFileSystemEntry[] = [];
  for (const item of items) {
    const name = readEntryField(item, 'name');
    const entryPath = readEntryField(item, 'path');
    const isFolderVal = readEntryField(item, 'isFolder');
    if (typeof name === 'string' && typeof entryPath === 'string') {
      out.push({
        name,
        path: nsPath.normalize(entryPath),
        isFolder: unwrapBoxedBoolean(isFolderVal) ?? false,
      });
    }
  }
  return out;
}

export function createIOSFileSystemBackend(
  bridge?: IOSFileSystemNativeBridge,
  scope: IOSCoreGlobalScope | typeof globalThis = globalThis,
): FileSystemBackend | null {
  const native = bridge ?? resolveIOSFileSystemBridge(scope);
  if (!native) {
    return null;
  }

  const documentsPath = nsPath.normalize(native.documentsPath);
  const externalDocumentsPath = nsPath.normalize(
    native.externalDocumentsPath ?? native.documentsPath,
  );
  const tempPath = nsPath.normalize(native.tempPath);
  const currentAppPath = nsPath.normalize(native.currentAppPath);

  const readBytes = (filePath: string): Uint8Array => {
    const norm = nsPath.normalize(filePath);
    if (!native.isFile(norm)) {
      throw new Error(`File not found: ${norm}`);
    }
    const bytes = toUint8Array(native.readBytes(norm));
    if (bytes === null) {
      throw new Error(`File not found: ${norm}`);
    }
    return bytes;
  };

  const writeBytes = (filePath: string, data: Uint8Array): void => {
    const norm = nsPath.normalize(filePath);
    if (native.isFolder(norm)) {
      throw new Error(`Path exists as a folder, not a file: ${norm}`);
    }
    const fn = native.writeBytes ?? native.writeBytesData;
    fn?.call(native, norm, data);
  };

  const appendBytes = (filePath: string, data: Uint8Array): void => {
    const norm = nsPath.normalize(filePath);
    if (native.isFolder(norm)) {
      throw new Error(`Path exists as a folder, not a file: ${norm}`);
    }
    const fn = native.appendBytes ?? native.appendBytesData;
    fn?.call(native, norm, data);
  };

  return {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      return Boolean(native.exists(nsPath.normalize(targetPath)));
    },

    isFolder(targetPath: string): boolean {
      return Boolean(native.isFolder(nsPath.normalize(targetPath)));
    },

    isFile(targetPath: string): boolean {
      return Boolean(native.isFile(nsPath.normalize(targetPath)));
    },

    ensureFolder(folderPath: string): void {
      native.ensureFolder(nsPath.normalize(folderPath));
    },

    ensureFile(filePath: string): void {
      const norm = nsPath.normalize(filePath);
      if (native.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      native.ensureFile(norm);
    },

    readBytes,
    writeBytes,
    appendBytes,

    readText(filePath: string, encoding = 'utf-8'): string {
      const norm = nsPath.normalize(filePath);
      if (!native.isFile(norm)) {
        throw new Error(`File not found: ${norm}`);
      }
      const fn = native.readText ?? native.readTextEncoding;
      if (typeof fn === 'function') {
        return String(fn.call(native, norm, encoding));
      }
      return new TextDecoder(encoding).decode(readBytes(norm));
    },

    writeText(filePath: string, content: string, encoding = 'utf-8'): void {
      const norm = nsPath.normalize(filePath);
      if (native.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      const fn = native.writeText ?? native.writeTextContentEncoding;
      if (typeof fn === 'function') {
        fn.call(native, norm, content, encoding);
        return;
      }
      writeBytes(norm, new TextEncoder().encode(content));
    },

    appendText(filePath: string, content: string, encoding = 'utf-8'): void {
      const norm = nsPath.normalize(filePath);
      if (native.isFolder(norm)) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      const fn = native.appendText ?? native.appendTextContentEncoding;
      if (typeof fn === 'function') {
        fn.call(native, norm, content, encoding);
        return;
      }
      appendBytes(norm, new TextEncoder().encode(content));
    },

    copyFile(srcPath: string, destPath: string): void {
      const fn = native.copyFile ?? native.copyFileDestPath;
      fn?.call(native, nsPath.normalize(srcPath), nsPath.normalize(destPath));
    },

    rename(oldPath: string, newPath: string): void {
      const fn = native.rename ?? native.renameNewPath;
      fn?.call(native, nsPath.normalize(oldPath), nsPath.normalize(newPath));
    },

    remove(targetPath: string): void {
      native.remove(nsPath.normalize(targetPath));
    },

    clearFolder(folderPath: string): void {
      native.clearFolder(nsPath.normalize(folderPath));
    },

    listEntries(folderPath: string): IOSFileSystemEntry[] {
      return normalizeEntries(native.listEntries(nsPath.normalize(folderPath)));
    },

    getSize(filePath: string): number {
      return Number(native.getSize(nsPath.normalize(filePath)));
    },

    getLastModified(targetPath: string): Date {
      const norm = nsPath.normalize(targetPath);
      if (typeof native.getLastModified === 'function') {
        const raw = native.getLastModified(norm);
        return raw instanceof Date ? raw : new Date(Number(raw));
      }
      if (typeof native.getLastModifiedMs === 'function') {
        return new Date(Number(native.getLastModifiedMs(norm)));
      }
      return new Date(0);
    },
  };
}
