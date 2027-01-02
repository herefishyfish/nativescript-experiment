/**
 * Android file-system backend supporting:
 * 1. Fast 1-call `NsFileSystemHelper` (DirectByteBuffer + bulk ops)
 * 2. Legacy `java.io.File` / `FileInputStream` / `FileOutputStream` fallback
 *
 * Enforces LSP parity: `readBytes` throws on missing files or directories on
 * both paths, and `appendBytes` rejects directory targets.
 */

import { path } from '../path.js';
import {
  createJavaByteArray,
  getAndroidFsBridge,
  getAndroidFsGlobals,
  type AndroidJavaFileInstance,
} from '../platform-globals.js';
import {
  byteBufferToUint8Array,
  encodeUtf8,
  toDirectInputBuffer,
  type FileSystemBackend,
  type FileSystemEntry,
} from '../types.js';
import { wrapNativeSyncFsBridge } from './posix.js';

export function createAndroidFileSystemBackend(): FileSystemBackend | null {
  const nativeBridge = getAndroidFsBridge();
  if (nativeBridge) {
    return wrapNativeSyncFsBridge(nativeBridge);
  }

  const {
    fsHelper,
    appContext,
    javaFileCtor,
    fileInputStreamCtor,
    fileOutputStreamCtor,
    hasAndroidNamespace,
  } = getAndroidFsGlobals();

  const hasJavaFallback = Boolean(
    javaFileCtor && fileInputStreamCtor && fileOutputStreamCtor && hasAndroidNamespace,
  );
  if (!fsHelper && !hasJavaFallback) {
    return null;
  }

  try {
    // Fast 1-call single-API Kotlin NsFileSystemHelper backend
    if (fsHelper) {
      let documentsPath: string;
      let externalDocumentsPath: string;
      let tempPath: string;
      let currentAppPath: string;

      if (appContext && typeof fsHelper.initKnownDirsJson === 'function') {
        const dirs = JSON.parse(String(fsHelper.initKnownDirsJson(appContext))) as {
          documents: string;
          externalDocuments: string;
          temp: string;
          currentApp: string;
        };
        documentsPath = path.normalize(dirs.documents);
        externalDocumentsPath = path.normalize(dirs.externalDocuments);
        tempPath = path.normalize(dirs.temp);
        currentAppPath = path.normalize(dirs.currentApp);
      } else if (appContext && typeof appContext.getFilesDir === 'function') {
        const filesDir = appContext.getFilesDir();
        const cacheDir =
          appContext.getCacheDir?.() ?? (javaFileCtor ? new javaFileCtor(filesDir, 'cache') : null);
        const extDir = appContext.getExternalFilesDir?.(null) ?? filesDir;
        documentsPath = path.normalize(String(filesDir.getAbsolutePath()));
        externalDocumentsPath = path.normalize(String(extDir.getAbsolutePath()));
        tempPath = cacheDir
          ? path.normalize(String(cacheDir.getAbsolutePath()))
          : path.join(documentsPath, 'cache');
        currentAppPath = path.join(documentsPath, 'app');
        fsHelper.ensureDir?.(documentsPath);
        fsHelper.ensureDir?.(externalDocumentsPath);
        fsHelper.ensureDir?.(tempPath);
        fsHelper.ensureDir?.(currentAppPath);
      } else {
        return null;
      }

      const readStat = (targetPath: string): ArrayLike<number | bigint> =>
        fsHelper.statPacked(path.normalize(targetPath));

      return {
        documentsPath,
        externalDocumentsPath,
        tempPath,
        currentAppPath,

        exists(targetPath: string): boolean {
          return Number(readStat(targetPath)[0]) === 1;
        },

        isFolder(targetPath: string): boolean {
          return Number(readStat(targetPath)[1]) === 1;
        },

        isFile(targetPath: string): boolean {
          return Number(readStat(targetPath)[2]) === 1;
        },

        ensureFolder(folderPath: string): void {
          fsHelper.ensureDir?.(path.normalize(folderPath));
        },

        ensureFile(filePath: string): void {
          fsHelper.ensureFile(path.normalize(filePath));
        },

        readBytes(filePath: string): Uint8Array {
          const norm = path.normalize(filePath);
          const buf = fsHelper.readBytesDirect(norm);
          if (buf === null || buf === undefined) {
            const stat = readStat(norm);
            if (Number(stat[2]) !== 1) {
              throw new Error(`File not found: ${norm}`);
            }
            return new Uint8Array(0);
          }
          return byteBufferToUint8Array(buf);
        },

        writeBytes(filePath: string, data: Uint8Array): void {
          const norm = path.normalize(filePath);
          const ok = fsHelper.writeBytesDirect(norm, toDirectInputBuffer(data), data.byteLength);
          if (ok === false) {
            throw new Error(`Failed to write file: ${norm}`);
          }
        },

        appendBytes(filePath: string, data: Uint8Array): void {
          const norm = path.normalize(filePath);
          const ok = fsHelper.writeBytesDirect(
            norm,
            toDirectInputBuffer(data),
            data.byteLength,
            true,
          );
          if (ok === false) {
            throw new Error(`Failed to append file: ${norm}`);
          }
        },

        readText(filePath: string, encoding = 'utf-8'): string {
          const norm = path.normalize(filePath);
          if (typeof fsHelper.readText === 'function') {
            const text = fsHelper.readText(norm, encoding);
            if (text === null || text === undefined) {
              const stat = readStat(norm);
              if (Number(stat[2]) !== 1) {
                throw new Error(`File not found: ${norm}`);
              }
              return '';
            }
            return String(text);
          }
          return new TextDecoder(encoding).decode(this.readBytes(norm));
        },

        writeText(filePath: string, content: string, encoding = 'utf-8'): void {
          const norm = path.normalize(filePath);
          if (typeof fsHelper.writeText === 'function') {
            const ok = fsHelper.writeText(norm, content, encoding);
            if (ok === false) {
              throw new Error(`Failed to write text file: ${norm}`);
            }
            return;
          }
          this.writeBytes(norm, encodeUtf8(content));
        },

        appendText(filePath: string, content: string, encoding = 'utf-8'): void {
          const norm = path.normalize(filePath);
          if (typeof fsHelper.appendText === 'function') {
            const ok = fsHelper.appendText(norm, content, encoding);
            if (ok === false) {
              throw new Error(`Failed to append text file: ${norm}`);
            }
            return;
          }
          const bytes = encodeUtf8(content);
          const ok = fsHelper.writeBytesDirect(
            norm,
            toDirectInputBuffer(bytes),
            bytes.byteLength,
            true,
          );
          if (ok === false) {
            throw new Error(`Failed to append text file: ${norm}`);
          }
        },

        copyFile(srcPath: string, destPath: string): void {
          const ok = fsHelper.copyFile(path.normalize(srcPath), path.normalize(destPath));
          if (!ok) {
            throw new Error(`Failed to copy "${srcPath}" to "${destPath}"`);
          }
        },

        rename(oldPath: string, newPath: string): void {
          const ok = fsHelper.rename(path.normalize(oldPath), path.normalize(newPath));
          if (!ok) {
            throw new Error(`Failed to rename "${oldPath}" to "${newPath}"`);
          }
        },

        remove(targetPath: string): void {
          fsHelper.deleteRecursive(path.normalize(targetPath));
        },

        clearFolder(folderPath: string): void {
          const norm = path.normalize(folderPath);
          if (typeof fsHelper.clearFolder === 'function') {
            fsHelper.clearFolder(norm);
            return;
          }
          const entries = this.listEntries(norm);
          for (const entry of entries) {
            fsHelper.deleteRecursive(entry.path);
          }
        },

        listEntries(folderPath: string): FileSystemEntry[] {
          const json = fsHelper.listEntriesJson(path.normalize(folderPath));
          if (!json) return [];
          const parsed = JSON.parse(String(json)) as Array<{
            name: string;
            path: string;
            isDirectory: boolean;
          }>;
          return parsed.map((entry) => ({
            name: entry.name,
            path: path.normalize(entry.path),
            isFolder: Boolean(entry.isDirectory),
          }));
        },

        getSize(filePath: string): number {
          return Number(readStat(filePath)[3]);
        },

        getLastModified(targetPath: string): Date {
          return new Date(Number(readStat(targetPath)[4]));
        },
      };
    }

    if (
      !hasJavaFallback ||
      !javaFileCtor ||
      !fileInputStreamCtor ||
      !fileOutputStreamCtor ||
      !appContext ||
      typeof appContext.getFilesDir !== 'function'
    ) {
      return null;
    }

    const JavaFile = javaFileCtor;
    const FileInputStream = fileInputStreamCtor;
    const FileOutputStream = fileOutputStreamCtor;

    const filesDir = appContext.getFilesDir();
    const cacheDir = appContext.getCacheDir?.() ?? new JavaFile(filesDir, 'cache');
    const extDir = appContext.getExternalFilesDir?.(null) ?? filesDir;
    const appDir = new JavaFile(filesDir, 'app');

    const documentsPath = path.normalize(String(filesDir.getAbsolutePath()));
    const externalDocumentsPath = path.normalize(String(extDir.getAbsolutePath()));
    const tempPath = path.normalize(String(cacheDir.getAbsolutePath()));
    const currentAppPath = path.normalize(String(appDir.getAbsolutePath()));

    const ensureDir = (dirPath: string): void => {
      const f = new JavaFile(path.normalize(dirPath));
      if (!f.exists()) {
        f.mkdirs();
      }
    };
    ensureDir(documentsPath);
    ensureDir(externalDocumentsPath);
    ensureDir(tempPath);
    ensureDir(currentAppPath);

    const uint8ToJavaBytes = (data: Uint8Array): Int8Array | Record<number, number> => {
      const jBytes = createJavaByteArray(data.byteLength);
      for (let i = 0; i < data.byteLength; i++) {
        const b = data[i]!;
        jBytes[i] = b > 127 ? b - 256 : b;
      }
      return jBytes;
    };

    const deleteRecursive = (f: AndroidJavaFileInstance | null | undefined): void => {
      if (!f || !f.exists()) return;
      if (f.isDirectory()) {
        const children = f.listFiles();
        if (children) {
          for (let i = 0; i < children.length; i++) {
            deleteRecursive(children[i]);
          }
        }
      }
      f.delete();
    };

    const readJavaFileBytes = (targetPath: string): Uint8Array => {
      const norm = path.normalize(targetPath);
      const f = new JavaFile(norm);
      if (!f.exists() || !f.isFile()) {
        throw new Error(`File not found: ${norm}`);
      }
      const len = Number(f.length());
      if (len <= 0) {
        return new Uint8Array(0);
      }
      const jBytes = createJavaByteArray(len);
      const fis = new FileInputStream(f);
      try {
        let offset = 0;
        while (offset < len) {
          const read = Number(fis.read(jBytes, offset, len - offset));
          if (read <= 0) break;
          offset += read;
        }
        const out = new Uint8Array(offset);
        for (let i = 0; i < offset; i++) {
          out[i] = (jBytes[i] ?? 0) & 0xff;
        }
        return out;
      } finally {
        fis.close();
      }
    };

    const writeJavaFileBytes = (targetPath: string, data: Uint8Array, append: boolean): void => {
      const norm = path.normalize(targetPath);
      const f = new JavaFile(norm);
      if (f.exists() && f.isDirectory()) {
        throw new Error(`Path exists as a folder, not a file: ${norm}`);
      }
      const parent = f.getParentFile();
      if (parent && !parent.exists()) {
        parent.mkdirs();
      }
      const fos = new FileOutputStream(f, append);
      try {
        if (data.byteLength > 0) {
          fos.write(uint8ToJavaBytes(data));
        }
      } finally {
        fos.close();
      }
    };

    return {
      documentsPath,
      externalDocumentsPath,
      tempPath,
      currentAppPath,

      exists(targetPath: string): boolean {
        return Boolean(new JavaFile(path.normalize(targetPath)).exists());
      },

      isFolder(targetPath: string): boolean {
        const f = new JavaFile(path.normalize(targetPath));
        return Boolean(f.exists() && f.isDirectory());
      },

      isFile(targetPath: string): boolean {
        const f = new JavaFile(path.normalize(targetPath));
        return Boolean(f.exists() && f.isFile());
      },

      ensureFolder(folderPath: string): void {
        ensureDir(folderPath);
      },

      ensureFile(filePath: string): void {
        const norm = path.normalize(filePath);
        const f = new JavaFile(norm);
        if (f.exists()) {
          if (f.isDirectory()) {
            throw new Error(`Path exists as a folder, not a file: ${norm}`);
          }
          return;
        }
        const parent = f.getParentFile();
        if (parent && !parent.exists()) {
          parent.mkdirs();
        }
        f.createNewFile();
      },

      readBytes(filePath: string): Uint8Array {
        return readJavaFileBytes(filePath);
      },

      writeBytes(filePath: string, data: Uint8Array): void {
        writeJavaFileBytes(filePath, data, false);
      },

      appendBytes(filePath: string, data: Uint8Array): void {
        writeJavaFileBytes(filePath, data, true);
      },

      copyFile(srcPath: string, destPath: string): void {
        const bytes = readJavaFileBytes(srcPath);
        writeJavaFileBytes(destPath, bytes, false);
      },

      rename(oldPath: string, newPath: string): void {
        const src = new JavaFile(path.normalize(oldPath));
        const dst = new JavaFile(path.normalize(newPath));
        const parent = dst.getParentFile();
        if (parent && !parent.exists()) {
          parent.mkdirs();
        }
        if (!src.renameTo(dst)) {
          throw new Error(`Failed to rename "${oldPath}" to "${newPath}"`);
        }
      },

      remove(targetPath: string): void {
        deleteRecursive(new JavaFile(path.normalize(targetPath)));
      },

      clearFolder(folderPath: string): void {
        const dir = new JavaFile(path.normalize(folderPath));
        if (!dir.exists() || !dir.isDirectory()) return;
        const children = dir.listFiles();
        if (children) {
          for (let i = 0; i < children.length; i++) {
            deleteRecursive(children[i]);
          }
        }
      },

      listEntries(folderPath: string): FileSystemEntry[] {
        const dir = new JavaFile(path.normalize(folderPath));
        if (!dir.exists() || !dir.isDirectory()) return [];
        const children = dir.listFiles();
        if (!children) return [];
        const entries: FileSystemEntry[] = [];
        for (let i = 0; i < children.length; i++) {
          const c = children[i]!;
          entries.push({
            name: String(c.getName()),
            path: path.normalize(String(c.getAbsolutePath())),
            isFolder: Boolean(c.isDirectory()),
          });
        }
        return entries;
      },

      getSize(filePath: string): number {
        const f = new JavaFile(path.normalize(filePath));
        return f.exists() && f.isFile() ? Number(f.length()) : 0;
      },

      getLastModified(targetPath: string): Date {
        const f = new JavaFile(path.normalize(targetPath));
        const ms = f.exists() ? Number(f.lastModified()) : 0;
        return new Date(ms);
      },
    };
  } catch {
    return null;
  }
}
