import { isAndroid, isIOS } from '../platform/index.js';

interface NodeFsStatsLike {
  isDirectory(): boolean;
  isFile(): boolean;
  size: number;
  mtime: Date;
}

interface NodeFsDirentLike {
  name: string;
  isDirectory(): boolean;
}

interface NodeFsModuleLike {
  statSync(p: string): NodeFsStatsLike;
  readFileSync(p: string): Uint8Array;
  readdirSync(p: string, opts: { withFileTypes: true }): NodeFsDirentLike[];
}

function getNodeFs(): NodeFsModuleLike | null {
  const proc = (
    globalThis as {
      process?: { getBuiltinModule?: (id: string) => unknown };
    }
  ).process;
  if (typeof proc?.getBuiltinModule === 'function') {
    const mod = proc.getBuiltinModule('node:fs');
    if (mod) {
      return mod as NodeFsModuleLike;
    }
  }
  return null;
}

export enum AndroidDirectory {
  ALARMS = 'alarms',
  AUDIOBOOKS = 'audiobooks',
  DCIM = 'dcim',
  DOCUMENTS = 'documents',
  DOWNLOADS = 'downloads',
  MOVIES = 'movies',
  MUSIC = 'music',
  NOTIFICATIONS = 'notifications',
  PICTURES = 'pictures',
  PODCASTS = 'podcasts',
  RINGTONES = 'ringtones',
  SCREENSHOTS = 'screenshots',
}

export interface AndroidCreateFileOptions {
  relativePath?: string | undefined;
  name: string;
  mime: string;
  directory: AndroidDirectory;
}

export const path = {
  separator: '/' as const,

  normalize(rawPath: string): string {
    const unified = String(rawPath).replace(/\\/g, '/');
    const isAbsolute = unified.startsWith('/');
    const parts = unified.split('/');
    const stack: string[] = [];

    for (const part of parts) {
      if (part === '' || part === '.') {
        continue;
      }
      if (part === '..') {
        if (stack.length > 0 && stack[stack.length - 1] !== '..') {
          stack.pop();
        } else if (!isAbsolute) {
          stack.push('..');
        }
      } else {
        stack.push(part);
      }
    }

    const joined = stack.join('/');
    if (isAbsolute) {
      return `/${joined}`;
    }
    return joined || '.';
  },

  join(...paths: string[]): string {
    const nonEmpty = paths.filter((segment) => segment !== undefined && segment !== '');
    if (nonEmpty.length === 0) {
      return '.';
    }
    return path.normalize(nonEmpty.join('/'));
  },
} as const;

export interface FileSystemBackend {
  readonly documentsPath: string;
  readonly externalDocumentsPath: string;
  readonly tempPath: string;
  readonly currentAppPath: string;

  exists(targetPath: string): boolean;
  isFolder(targetPath: string): boolean;
  isFile(targetPath: string): boolean;
  ensureFolder(folderPath: string): void;
  ensureFile(filePath: string): void;
  readBytes(filePath: string): Uint8Array;
  writeBytes(filePath: string, data: Uint8Array): void;
  appendBytes(filePath: string, data: Uint8Array): void;
  readText?(filePath: string, encoding?: string): string;
  writeText?(filePath: string, content: string, encoding?: string): void;
  appendText?(filePath: string, content: string, encoding?: string): void;
  copyFile(srcPath: string, destPath: string): void;
  rename(oldPath: string, newPath: string): void;
  remove(targetPath: string): void;
  clearFolder(folderPath: string): void;
  listEntries(folderPath: string): Array<{ name: string; path: string; isFolder: boolean }>;
  getSize(filePath: string): number;
  getLastModified(targetPath: string): Date;
}

interface MemoryNode {
  kind: 'file' | 'folder';
  data: Uint8Array;
  lastModified: Date;
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { ignoreBOM: false }).decode(bytes);
}

function toBytes(content: Uint8Array | ArrayBuffer | ArrayBufferView | string | unknown): Uint8Array {
  if (content instanceof Uint8Array) {
    return content.slice();
  }
  if (content instanceof ArrayBuffer) {
    return new Uint8Array(content.slice(0));
  }
  if (ArrayBuffer.isView(content)) {
    return new Uint8Array(
      content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength),
    );
  }
  if (
    content !== null &&
    typeof content === 'object' &&
    typeof (content as { length?: unknown }).length === 'number' &&
    typeof (content as Record<number, unknown>)[0] !== 'undefined'
  ) {
    const arrLike = content as ArrayLike<number>;
    const out = new Uint8Array(arrLike.length);
    for (let i = 0; i < arrLike.length; i++) {
      out[i] = arrLike[i]! & 0xff;
    }
    return out;
  }
  return encodeUtf8(String(content));
}

function getParentPath(targetPath: string): string | null {
  const norm = path.normalize(targetPath);
  if (norm === '/' || norm === '.') {
    return null;
  }
  const idx = norm.lastIndexOf('/');
  if (idx <= 0) {
    return norm.startsWith('/') ? '/' : null;
  }
  return norm.slice(0, idx);
}

function getBaseName(targetPath: string): string {
  const norm = path.normalize(targetPath);
  if (norm === '/') return '';
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? norm : norm.slice(idx + 1);
}

function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) {
    return '';
  }
  return name.slice(dot + 1);
}

export interface MemoryFileSystemOptions {
  rootPrefix?: string | undefined;
  /** Optional real host directory mounted read-through at `knownFolders.currentApp()`. */
  currentAppDir?: string | undefined;
}

function isWindowsDrivePath(p: string): boolean {
  return /^[A-Za-z]:\//.test(p);
}

function normalizeHostPath(rawPath: string): string {
  const unified = String(rawPath).replace(/\\/g, '/');
  if (isWindowsDrivePath(unified)) {
    const drive = unified.slice(0, 2);
    const rest = path.normalize(unified.slice(2));
    return `${drive}${rest.startsWith('/') ? rest : `/${rest}`}`;
  }
  return path.normalize(unified);
}

export function createMemoryFileSystemBackend(
  rootPrefixOrOptions: string | MemoryFileSystemOptions = '/app-sandbox',
): FileSystemBackend {
  const opts: MemoryFileSystemOptions =
    typeof rootPrefixOrOptions === 'string'
      ? { rootPrefix: rootPrefixOrOptions }
      : rootPrefixOrOptions;
  const root = path.normalize(opts.rootPrefix ?? '/app-sandbox');
  const documentsPath = path.join(root, 'documents');
  const externalDocumentsPath = path.join(root, 'external-documents');
  const tempPath = path.join(root, 'temp');
  const hostAppRoot = opts.currentAppDir ? normalizeHostPath(opts.currentAppDir) : null;
  const currentAppPath = hostAppRoot ?? path.join(root, 'app');

  const nodes = new Map<string, MemoryNode>();
  const deletedHostPaths = new Set<string>();

  const isUnderHostApp = (norm: string): boolean => {
    if (!hostAppRoot) return false;
    return norm === hostAppRoot || norm.startsWith(`${hostAppRoot}/`);
  };

  const hostStat = (norm: string): NodeFsStatsLike | null => {
    if (!hostAppRoot || !isUnderHostApp(norm) || deletedHostPaths.has(norm)) {
      return null;
    }
    const nodeFs = getNodeFs();
    if (!nodeFs) {
      return null;
    }
    try {
      return nodeFs.statSync(norm);
    } catch {
      return null;
    }
  };

  const ensureFolder = (folderPath: string): void => {
    const norm = normalizeHostPath(folderPath);
    if (isUnderHostApp(norm) && hostStat(norm)?.isDirectory()) {
      return;
    }
    const segments = norm.split('/').filter(Boolean);
    let current = norm.startsWith('/') ? '/' : '';
    if (norm.startsWith('/') && !nodes.has('/')) {
      nodes.set('/', { kind: 'folder', data: new Uint8Array(0), lastModified: new Date() });
    }
    for (const seg of segments) {
      current = current === '/' ? `/${seg}` : current ? `${current}/${seg}` : seg;
      const existing = nodes.get(current);
      if (!existing) {
        nodes.set(current, { kind: 'folder', data: new Uint8Array(0), lastModified: new Date() });
      } else if (existing.kind !== 'folder') {
        throw new Error(`Path exists as a file, not a folder: ${current}`);
      }
    }
  };

  ensureFolder(documentsPath);
  ensureFolder(externalDocumentsPath);
  ensureFolder(tempPath);
  if (!hostAppRoot) {
    ensureFolder(currentAppPath);
  }

  const ensureFile = (filePath: string): void => {
    const norm = normalizeHostPath(filePath);
    if (isUnderHostApp(norm) && hostStat(norm)?.isFile()) {
      return;
    }
    const parent = getParentPath(norm);
    if (parent) {
      ensureFolder(parent);
    }
    const existing = nodes.get(norm);
    if (!existing) {
      nodes.set(norm, { kind: 'file', data: new Uint8Array(0), lastModified: new Date() });
    } else if (existing.kind !== 'file') {
      throw new Error(`Path exists as a folder, not a file: ${norm}`);
    }
  };

  return {
    documentsPath,
    externalDocumentsPath,
    tempPath,
    currentAppPath,

    exists(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      if (nodes.has(norm)) return true;
      return hostStat(norm) !== null;
    },

    isFolder(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      const mem = nodes.get(norm);
      if (mem) return mem.kind === 'folder';
      return hostStat(norm)?.isDirectory() ?? false;
    },

    isFile(targetPath: string): boolean {
      const norm = normalizeHostPath(targetPath);
      const mem = nodes.get(norm);
      if (mem) return mem.kind === 'file';
      return hostStat(norm)?.isFile() ?? false;
    },

    ensureFolder,
    ensureFile,

    readBytes(filePath: string): Uint8Array {
      const norm = normalizeHostPath(filePath);
      const node = nodes.get(norm);
      if (node) {
        if (node.kind !== 'file') {
          throw new Error(`File not found: ${norm}`);
        }
        return node.data.slice();
      }
      const nodeFs = getNodeFs();
      if (nodeFs && hostStat(norm)?.isFile()) {
        const buf = nodeFs.readFileSync(norm);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
      }
      throw new Error(`File not found: ${norm}`);
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      deletedHostPaths.delete(norm);
      const parent = getParentPath(norm);
      if (parent && !isUnderHostApp(parent)) {
        ensureFolder(parent);
      }
      nodes.set(norm, {
        kind: 'file',
        data: data.slice(),
        lastModified: new Date(),
      });
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = normalizeHostPath(filePath);
      let existingData: Uint8Array;
      const nodeFs = getNodeFs();
      if (nodes.has(norm)) {
        existingData = nodes.get(norm)!.data;
      } else if (nodeFs && hostStat(norm)?.isFile()) {
        const buf = nodeFs.readFileSync(norm);
        existingData = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } else {
        ensureFile(norm);
        existingData = nodes.get(norm)?.data ?? new Uint8Array(0);
      }
      const merged = new Uint8Array(existingData.length + data.length);
      merged.set(existingData, 0);
      merged.set(data, existingData.length);
      nodes.set(norm, {
        kind: 'file',
        data: merged,
        lastModified: new Date(),
      });
    },

    copyFile(srcPath: string, destPath: string): void {
      const bytes = this.readBytes(srcPath);
      this.writeBytes(destPath, bytes);
    },

    rename(oldPath: string, newPath: string): void {
      const from = normalizeHostPath(oldPath);
      const to = normalizeHostPath(newPath);
      const existing = nodes.get(from);
      if (!existing) {
        throw new Error(`Entity not found: ${from}`);
      }
      if (from === to) return;

      const toParent = getParentPath(to);
      if (toParent) {
        ensureFolder(toParent);
      }

      if (existing.kind === 'file') {
        nodes.set(to, { ...existing, lastModified: new Date() });
        nodes.delete(from);
        return;
      }

      const prefix = `${from}/`;
      const toMove: Array<[string, MemoryNode]> = [];
      for (const [k, v] of nodes.entries()) {
        if (k === from || k.startsWith(prefix)) {
          toMove.push([k, v]);
        }
      }
      for (const [k] of toMove) {
        nodes.delete(k);
      }
      for (const [k, v] of toMove) {
        const suffix = k.slice(from.length);
        nodes.set(`${to}${suffix}`, { ...v, lastModified: new Date() });
      }
    },

    remove(targetPath: string): void {
      const norm = normalizeHostPath(targetPath);
      const prefix = `${norm}/`;
      for (const key of Array.from(nodes.keys())) {
        if (key === norm || key.startsWith(prefix)) {
          nodes.delete(key);
        }
      }
      if (isUnderHostApp(norm)) {
        deletedHostPaths.add(norm);
      }
    },

    clearFolder(folderPath: string): void {
      const norm = normalizeHostPath(folderPath);
      const prefix = `${norm}/`;
      for (const key of Array.from(nodes.keys())) {
        if (key.startsWith(prefix)) {
          nodes.delete(key);
        }
      }
    },

    listEntries(folderPath: string): Array<{ name: string; path: string; isFolder: boolean }> {
      const norm = normalizeHostPath(folderPath);
      const prefix = norm === '/' ? '/' : `${norm}/`;
      const byName = new Map<string, { name: string; path: string; isFolder: boolean }>();

      const nodeFs = getNodeFs();
      if (nodeFs && hostStat(norm)?.isDirectory()) {
        for (const entry of nodeFs.readdirSync(norm, { withFileTypes: true })) {
          const entryPath = `${prefix}${entry.name}`;
          if (!deletedHostPaths.has(entryPath)) {
            byName.set(entry.name, {
              name: entry.name,
              path: entryPath,
              isFolder: entry.isDirectory(),
            });
          }
        }
      }

      for (const [key, node] of nodes.entries()) {
        if (key === norm || !key.startsWith(prefix)) continue;
        const remainder = key.slice(prefix.length);
        if (!remainder.includes('/')) {
          byName.set(remainder, {
            name: remainder,
            path: key,
            isFolder: node.kind === 'folder',
          });
        }
      }
      return Array.from(byName.values());
    },

    getSize(filePath: string): number {
      const norm = normalizeHostPath(filePath);
      const node = nodes.get(norm);
      if (node) {
        return node.kind === 'file' ? node.data.byteLength : 0;
      }
      const stat = hostStat(norm);
      return stat?.isFile() ? stat.size : 0;
    },

    getLastModified(targetPath: string): Date {
      const norm = normalizeHostPath(targetPath);
      const node = nodes.get(norm);
      if (node) return node.lastModified;
      return hostStat(norm)?.mtime ?? new Date(0);
    },
  };
}

function byteBufferToUint8Array(buf: unknown): Uint8Array {
  if (!buf) {
    return new Uint8Array(0);
  }
  if (buf instanceof Uint8Array) {
    return buf.slice();
  }
  if (buf instanceof ArrayBuffer) {
    return new Uint8Array(buf).slice();
  }
  const abFrom = (ArrayBuffer as unknown as { from?: (src: unknown) => ArrayBuffer }).from;
  if (typeof abFrom === 'function') {
    try {
      const ab = abFrom(buf);
      if (ab instanceof ArrayBuffer) {
        return new Uint8Array(ab).slice();
      }
    } catch {
      // Fall through to element-copy fallback
    }
  }
  const bb = buf as {
    remaining?: () => number;
    limit?: () => number;
    get?: (idx: number) => number;
  };
  const len =
    typeof bb.remaining === 'function'
      ? Number(bb.remaining())
      : typeof bb.limit === 'function'
        ? Number(bb.limit())
        : 0;
  const out = new Uint8Array(len);
  if (typeof bb.get === 'function') {
    for (let i = 0; i < len; i++) {
      out[i] = Number(bb.get(i)) & 0xff;
    }
  }
  return out;
}

function toDirectInputBuffer(data: Uint8Array): Uint8Array | null {
  if (data.byteLength === 0) {
    return null;
  }
  return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data : data.slice();
}

function createAndroidFileSystemBackend(): FileSystemBackend | null {
  const g = globalThis as Record<string, any>;
  const fsHelper = g.org?.nativescript?.experiment?.NsFileSystemHelper;
  const hasJavaFallback = Boolean(g.java?.io?.File && g.android);
  if (!fsHelper && !hasJavaFallback) {
    return null;
  }
  try {
    const app = g.com?.tns?.NativeScriptApplication?.getInstance?.();
    const ctx = app?.getApplicationContext?.() ?? app;

    // Fast 1-call single-API Kotlin NsFileSystemHelper backend (DirectByteBuffer + bulk ops)
    if (fsHelper && typeof fsHelper.readBytesDirect === 'function') {
      let documentsPath: string;
      let externalDocumentsPath: string;
      let tempPath: string;
      let currentAppPath: string;

      if (ctx && typeof fsHelper.initKnownDirsJson === 'function') {
        const dirs = JSON.parse(String(fsHelper.initKnownDirsJson(ctx))) as {
          documents: string;
          externalDocuments: string;
          temp: string;
          currentApp: string;
        };
        documentsPath = path.normalize(dirs.documents);
        externalDocumentsPath = path.normalize(dirs.externalDocuments);
        tempPath = path.normalize(dirs.temp);
        currentAppPath = path.normalize(dirs.currentApp);
      } else if (ctx && typeof ctx.getFilesDir === 'function') {
        const JavaFile = g.java?.io?.File;
        const filesDir = ctx.getFilesDir();
        const cacheDir = ctx.getCacheDir?.() ?? (JavaFile ? new JavaFile(filesDir, 'cache') : null);
        const extDir = ctx.getExternalFilesDir?.(null) ?? filesDir;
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
          fsHelper.ensureDir(path.normalize(folderPath));
        },

        ensureFile(filePath: string): void {
          fsHelper.ensureFile(path.normalize(filePath));
        },

        readBytes(filePath: string): Uint8Array {
          const buf = fsHelper.readBytesDirect(path.normalize(filePath));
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
          const text = fsHelper.readText(path.normalize(filePath), encoding);
          return text === null || text === undefined ? '' : String(text);
        },

        writeText(filePath: string, content: string, encoding = 'utf-8'): void {
          const norm = path.normalize(filePath);
          const ok = fsHelper.writeText(norm, content, encoding);
          if (ok === false) {
            throw new Error(`Failed to write text file: ${norm}`);
          }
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
          const ok = fsHelper.writeBytesDirect(norm, toDirectInputBuffer(bytes), bytes.byteLength, true);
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

        listEntries(folderPath: string): Array<{ name: string; path: string; isFolder: boolean }> {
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

    if (!hasJavaFallback || !ctx || typeof ctx.getFilesDir !== 'function') {
      return null;
    }

    const JavaFile = g.java.io.File;
    const FileInputStream = g.java.io.FileInputStream;
    const FileOutputStream = g.java.io.FileOutputStream;

    const filesDir = ctx.getFilesDir();
    const cacheDir = ctx.getCacheDir?.() ?? new JavaFile(filesDir, 'cache');
    const extDir = ctx.getExternalFilesDir?.(null) ?? filesDir;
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

    const uint8ToJavaBytes = (data: Uint8Array): any => {
      const jBytes = (Array as unknown as { create(type: string, len: number): any }).create(
        'byte',
        data.byteLength,
      );
      for (let i = 0; i < data.byteLength; i++) {
        const b = data[i]!;
        jBytes[i] = b > 127 ? b - 256 : b;
      }
      return jBytes;
    };

    const deleteRecursive = (f: any): void => {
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
      const f = new JavaFile(path.normalize(targetPath));
      if (!f.exists() || !f.isFile()) {
        return new Uint8Array(0);
      }
      const len = Number(f.length());
      if (len <= 0) {
        return new Uint8Array(0);
      }
      const jBytes = (Array as unknown as { create(type: string, len: number): any }).create(
        'byte',
        len,
      );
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
          out[i] = jBytes[i] & 0xff;
        }
        return out;
      } finally {
        fis.close();
      }
    };

    const writeJavaFileBytes = (targetPath: string, data: Uint8Array, append: boolean): void => {
      const norm = path.normalize(targetPath);
      const f = new JavaFile(norm);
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
        const f = new JavaFile(path.normalize(filePath));
        if (!f.exists()) {
          const parent = f.getParentFile();
          if (parent && !parent.exists()) {
            parent.mkdirs();
          }
          f.createNewFile();
        }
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

      listEntries(folderPath: string): Array<{ name: string; path: string; isFolder: boolean }> {
        const dir = new JavaFile(path.normalize(folderPath));
        if (!dir.exists() || !dir.isDirectory()) return [];
        const children = dir.listFiles();
        if (!children) return [];
        const entries: Array<{ name: string; path: string; isFolder: boolean }> = [];
        for (let i = 0; i < children.length; i++) {
          const c = children[i];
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

function createWindowsFileSystemBackend(): FileSystemBackend | null {
  try {
    const g = globalThis as Record<string, any>;
    const Storage = g.Windows?.Storage;
    if (!Storage?.StorageFolder || !Storage?.StorageFile) {
      return null;
    }

    const SYNC_TIMEOUT_MS = 30000;
    const toWinPath = (p: string): string => {
      const normalized = String(p).replace(/\//g, '\\');
      return normalized.length > 3 && normalized.endsWith('\\')
        ? normalized.slice(0, -1)
        : normalized;
    };
    const getWinParent = (p: string): string => {
      const wp = toWinPath(p);
      const idx = wp.lastIndexOf('\\');
      if (idx < 0) return '';
      return idx === 2 && wp[1] === ':' ? wp.substring(0, 3) : wp.substring(0, idx);
    };
    const getWinName = (p: string): string => {
      const wp = toWinPath(p);
      const idx = wp.lastIndexOf('\\');
      return idx < 0 ? wp : wp.substring(idx + 1);
    };
    const awaitSync = <T = any>(op: any): T => {
      const deadline = Date.now() + SYNC_TIMEOUT_MS;
      while (Number(op.Status) === 0 && Date.now() < deadline) {
        // spin until thread-pool storage op completes
      }
      const status = Number(op.Status);
      if (status === 1) {
        return op.GetResults() as T;
      }
      if (status === 2) {
        throw new Error('WinRT async storage operation was canceled');
      }
      if (status === 3) {
        const code = op.ErrorCode;
        const hr = typeof code === 'number' ? code : Number(code?.Value);
        throw new Error(
          Number.isNaN(hr)
            ? 'WinRT async storage operation failed'
            : `WinRT async storage operation failed (HRESULT 0x${(hr >>> 0).toString(16).padStart(8, '0')})`,
        );
      }
      throw new Error(`WinRT async storage operation timed out after ${SYNC_TIMEOUT_MS}ms`);
    };

    const toIBuffer = (data: Uint8Array): any => {
      const writer = new Storage.Streams.DataWriter();
      writer.WriteBytes(data);
      return writer.DetachBuffer();
    };
    const fromIBuffer = (buf: any): Uint8Array => {
      const len = Number(buf?.Length ?? 0);
      if (len <= 0) return new Uint8Array(0);
      const out = new Uint8Array(len);
      Storage.Streams.DataReader.FromBuffer(buf).ReadBytes(out);
      return out;
    };
    const isFolderItem = (item: any): boolean =>
      Boolean(item?.IsOfType?.(Storage.StorageItemTypes.Folder));

    const getItem = (targetPath: string): any => {
      if (!targetPath) return null;
      const wp = toWinPath(targetPath);
      const parent = getWinParent(wp);
      try {
        if (!parent || parent === wp) {
          return awaitSync(Storage.StorageFolder.GetFolderFromPathAsync(wp));
        }
        const folder = awaitSync(Storage.StorageFolder.GetFolderFromPathAsync(parent));
        return awaitSync(folder.TryGetItemAsync(getWinName(wp)));
      } catch {
        return null;
      }
    };

    const ensureFolderRec = (folderPath: string): any => {
      const wp = toWinPath(folderPath);
      const existing = getItem(wp);
      if (existing && isFolderItem(existing)) {
        return existing;
      }
      const parent = getWinParent(wp);
      if (!parent || parent === wp) {
        throw new Error(`Cannot create folder '${folderPath}'`);
      }
      return awaitSync(
        ensureFolderRec(parent).CreateFolderAsync(
          getWinName(wp),
          Storage.CreationCollisionOption.OpenIfExists,
        ),
      );
    };

    const openOrCreateFile = (filePath: string): any => {
      const wp = toWinPath(filePath);
      const parent = ensureFolderRec(getWinParent(wp));
      return awaitSync(
        parent.CreateFileAsync(getWinName(wp), Storage.CreationCollisionOption.OpenIfExists),
      );
    };

    const resolveDocumentsPath = (): string => {
      try {
        const p = Storage.ApplicationData?.Current?.LocalFolder?.Path;
        if (p) return normalizeHostPath(String(p));
      } catch {
        // Unpackaged WinUI fallback
      }
      try {
        const exe = String(
          g.Windows?.System?.Diagnostics?.ProcessDiagnosticInfo?.GetForCurrentProcess?.()
            ?.ExecutableFileName ?? 'NativeScriptApp',
        ).replace(/\.exe$/i, '');
        const localAppData = String(Storage.UserDataPaths?.GetDefault?.()?.LocalAppData ?? '');
        if (localAppData) {
          return normalizeHostPath(`${localAppData}\\${exe}`);
        }
      } catch {
        // ignore
      }
      return '/documents';
    };

    const resolveTempPath = (): string => {
      try {
        const p = Storage.ApplicationData?.Current?.TemporaryFolder?.Path;
        if (p) return normalizeHostPath(String(p));
      } catch {
        // Unpackaged WinUI fallback
      }
      try {
        const localAppData = String(Storage.UserDataPaths?.GetDefault?.()?.LocalAppData ?? '');
        if (localAppData) {
          return normalizeHostPath(`${localAppData}\\Temp`);
        }
      } catch {
        // ignore
      }
      return '/temp';
    };

    const resolveCurrentAppPath = (): string => {
      try {
        const p = g.Windows?.ApplicationModel?.Package?.Current?.InstalledLocation?.Path;
        if (p) return normalizeHostPath(`${String(p)}\\app`);
      } catch {
        // Unpackaged WinUI fallback
      }
      if (typeof g.__dirname === 'string' && g.__dirname.length > 0) {
        return normalizeHostPath(g.__dirname);
      }
      return '/app';
    };

    const documentsPath = resolveDocumentsPath();
    const externalDocumentsPath = documentsPath;
    const tempPath = resolveTempPath();
    const currentAppPath = resolveCurrentAppPath();

    return {
      documentsPath,
      externalDocumentsPath,
      tempPath,
      currentAppPath,

      exists(targetPath: string): boolean {
        return Boolean(getItem(targetPath));
      },

      isFolder(targetPath: string): boolean {
        const item = getItem(targetPath);
        return Boolean(item && isFolderItem(item));
      },

      isFile(targetPath: string): boolean {
        const item = getItem(targetPath);
        return Boolean(item && !isFolderItem(item));
      },

      ensureFolder(folderPath: string): void {
        ensureFolderRec(folderPath);
      },

      ensureFile(filePath: string): void {
        if (!getItem(filePath)) {
          openOrCreateFile(filePath);
        }
      },

      readBytes(filePath: string): Uint8Array {
        return fromIBuffer(awaitSync(Storage.PathIO.ReadBufferAsync(toWinPath(filePath))));
      },

      writeBytes(filePath: string, data: Uint8Array): void {
        awaitSync(Storage.FileIO.WriteBufferAsync(openOrCreateFile(filePath), toIBuffer(data)));
      },

      appendBytes(filePath: string, data: Uint8Array): void {
        const stream = awaitSync(openOrCreateFile(filePath).OpenAsync(Storage.FileAccessMode.ReadWrite));
        try {
          stream.Seek(stream.Size);
          awaitSync(stream.WriteAsync(toIBuffer(data)));
          awaitSync(stream.FlushAsync());
        } finally {
          stream.Close();
        }
      },

      readText(filePath: string): string {
        return String(awaitSync(Storage.PathIO.ReadTextAsync(toWinPath(filePath))));
      },

      writeText(filePath: string, content: string): void {
        awaitSync(Storage.FileIO.WriteTextAsync(openOrCreateFile(filePath), content));
      },

      appendText(filePath: string, content: string): void {
        awaitSync(Storage.FileIO.AppendTextAsync(openOrCreateFile(filePath), content));
      },

      copyFile(srcPath: string, destPath: string): void {
        const src = awaitSync(Storage.StorageFile.GetFileFromPathAsync(toWinPath(srcPath)));
        const dstFolder = ensureFolderRec(getWinParent(destPath));
        awaitSync(
          src.CopyAsync(
            dstFolder,
            getWinName(destPath),
            Storage.NameCollisionOption.ReplaceExisting,
          ),
        );
      },

      rename(oldPath: string, newPath: string): void {
        const item = getItem(oldPath);
        if (!item) {
          throw new Error(`No file or folder at '${oldPath}'`);
        }
        const newName = getWinName(newPath);
        const oldParent = getWinParent(oldPath).toLowerCase();
        const newParent = getWinParent(newPath);
        const fail = Storage.NameCollisionOption.FailIfExists;
        if (newParent.toLowerCase() === oldParent) {
          awaitSync(item.RenameAsync(newName, fail));
        } else if (!isFolderItem(item)) {
          const dstFolder = ensureFolderRec(newParent);
          awaitSync(item.MoveAsync(dstFolder, newName, fail));
        } else {
          throw new Error('Moving a folder to another folder is not supported on Windows');
        }
      },

      remove(targetPath: string): void {
        const item = getItem(targetPath);
        if (item) {
          awaitSync(item.DeleteAsync(Storage.StorageDeleteOption.PermanentDelete));
        }
      },

      clearFolder(folderPath: string): void {
        const folder = awaitSync(Storage.StorageFolder.GetFolderFromPathAsync(toWinPath(folderPath)));
        const items = awaitSync(folder.GetItemsAsync());
        const size = Number(items?.Size ?? 0);
        for (let i = 0; i < size; i++) {
          awaitSync(items.GetAt(i).DeleteAsync(Storage.StorageDeleteOption.PermanentDelete));
        }
      },

      listEntries(folderPath: string): Array<{ name: string; path: string; isFolder: boolean }> {
        const folder = awaitSync(Storage.StorageFolder.GetFolderFromPathAsync(toWinPath(folderPath)));
        const items = awaitSync(folder.GetItemsAsync());
        const size = Number(items?.Size ?? 0);
        const result: Array<{ name: string; path: string; isFolder: boolean }> = [];
        for (let i = 0; i < size; i++) {
          const item = items.GetAt(i);
          result.push({
            name: String(item.Name),
            path: normalizeHostPath(String(item.Path)),
            isFolder: isFolderItem(item),
          });
        }
        return result;
      },

      getSize(filePath: string): number {
        const item = getItem(filePath);
        if (!item || isFolderItem(item)) return 0;
        return Number(awaitSync(item.GetBasicPropertiesAsync()).Size);
      },

      getLastModified(targetPath: string): Date {
        const item = getItem(targetPath);
        if (!item) return new Date();
        const raw = awaitSync(item.GetBasicPropertiesAsync()).DateModified;
        if (raw instanceof Date) return raw;
        const ticks = Number(raw?.UniversalTime ?? raw);
        return Number.isFinite(ticks) ? new Date(ticks / 10000 - 11644473600000) : new Date();
      },
    };
  } catch {
    return null;
  }
}

function createDefaultBackend(): FileSystemBackend {
  return (
    createAndroidFileSystemBackend() ??
    createWindowsFileSystemBackend() ??
    createMemoryFileSystemBackend()
  );
}

let activeBackend: FileSystemBackend = createDefaultBackend();
const folderCache = new Map<string, Folder>();

export function setFileSystemBackend(backend: FileSystemBackend | undefined): void {
  folderCache.clear();
  activeBackend = backend ?? createDefaultBackend();
}

export function getFileSystemBackend(): FileSystemBackend {
  return activeBackend;
}

export function resetFileSystem(): void {
  folderCache.clear();
  activeBackend = createDefaultBackend();
}

function getOrCreateCachedFolder(folderPath: string, isKnown = false): Folder {
  const norm = path.normalize(folderPath);
  let cached = folderCache.get(norm);
  if (cached) {
    if (isKnown) {
      cached._markKnown();
    }
    return cached;
  }
  activeBackend.ensureFolder(norm);
  cached = new Folder(norm, isKnown);
  folderCache.set(norm, cached);
  return cached;
}

export abstract class FileSystemEntity {
  protected _path: string;
  protected _isKnown = false;

  constructor(entityPath: string) {
    this._path = path.normalize(entityPath);
  }

  get path(): string {
    return this._path;
  }

  get name(): string {
    return getBaseName(this._path);
  }

  get lastModified(): Date {
    return activeBackend.getLastModified(this._path);
  }

  get parent(): Folder | null {
    if (this._isKnown) {
      return null;
    }
    const parentPath = getParentPath(this._path);
    if (!parentPath) {
      return null;
    }
    return getOrCreateCachedFolder(parentPath);
  }

  removeSync(onError?: (error: unknown) => void): void {
    try {
      if (this._isKnown) {
        throw new Error('Cannot remove a known folder.');
      }
      activeBackend.remove(this._path);
      folderCache.delete(this._path);
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async remove(): Promise<void> {
    if (this._isKnown) {
      throw new Error('Cannot remove a known folder.');
    }
    activeBackend.remove(this._path);
    folderCache.delete(this._path);
  }

  renameSync(newName: string, onError?: (error: unknown) => void): void {
    try {
      if (this._isKnown) {
        throw new Error('Cannot rename a known folder.');
      }
      const trimmed = String(newName).trim();
      if (!trimmed || trimmed.includes('/') || trimmed.includes('\\')) {
        throw new Error(`Invalid entity name: "${newName}"`);
      }
      const parentPath = getParentPath(this._path);
      const nextPath = parentPath ? path.join(parentPath, trimmed) : trimmed;
      const prevPath = this._path;
      activeBackend.rename(prevPath, nextPath);
      this._path = nextPath;
      if (folderCache.has(prevPath)) {
        const entry = folderCache.get(prevPath)!;
        folderCache.delete(prevPath);
        folderCache.set(nextPath, entry);
      }
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async rename(newName: string): Promise<void> {
    this.renameSync(newName);
  }
}

const fileAndroidHelper = {
  createFile(options: AndroidCreateFileOptions): File {
    if (!isAndroid) {
      throw new Error('createFile is available on Android only!');
    }
    const dirName = String(options.directory || AndroidDirectory.DOWNLOADS);
    const rel = options.relativePath ? options.relativePath.replace(/^\/+|\/+$/g, '') : '';
    const segments = [knownFolders.externalDocuments().path, dirName];
    if (rel) {
      segments.push(rel);
    }
    segments.push(options.name);
    return File.fromPath(path.join(...segments));
  },
};

const fileIosHelper = {};

export class File extends FileSystemEntity {
  public static get android(): typeof fileAndroidHelper {
    return fileAndroidHelper;
  }

  public static get ios(): typeof fileIosHelper {
    return fileIosHelper;
  }

  private _isLocked = false;

  constructor(filePath: string) {
    super(filePath);
  }

  get extension(): string {
    return getExtension(this.name);
  }

  get size(): number {
    return activeBackend.getSize(this._path);
  }

  get isLocked(): boolean {
    return this._isLocked;
  }

  static exists(filePath: string): boolean {
    return activeBackend.exists(filePath);
  }

  static fromPath(filePath: string): File {
    const norm = path.normalize(filePath);
    activeBackend.ensureFile(norm);
    return new File(norm);
  }

  readTextSync(onError?: (error: unknown) => void): string {
    try {
      if (typeof activeBackend.readText === 'function') {
        return activeBackend.readText(this._path, 'utf-8');
      }
      return decodeUtf8(activeBackend.readBytes(this._path));
    } catch (err) {
      if (onError) {
        onError(err);
        return '';
      }
      throw err;
    }
  }

  async readText(): Promise<string> {
    this._isLocked = true;
    try {
      if (typeof activeBackend.readText === 'function') {
        return activeBackend.readText(this._path, 'utf-8');
      }
      return decodeUtf8(activeBackend.readBytes(this._path));
    } finally {
      this._isLocked = false;
    }
  }

  writeTextSync(content: string, onError?: (error: unknown) => void): void {
    try {
      if (typeof activeBackend.writeText === 'function') {
        activeBackend.writeText(this._path, content, 'utf-8');
        return;
      }
      activeBackend.writeBytes(this._path, encodeUtf8(content));
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async writeText(content: string): Promise<void> {
    this._isLocked = true;
    try {
      if (typeof activeBackend.writeText === 'function') {
        activeBackend.writeText(this._path, content, 'utf-8');
        return;
      }
      activeBackend.writeBytes(this._path, encodeUtf8(content));
    } finally {
      this._isLocked = false;
    }
  }

  appendTextSync(content: string, onError?: (error: unknown) => void): void {
    try {
      if (typeof activeBackend.appendText === 'function') {
        activeBackend.appendText(this._path, content, 'utf-8');
        return;
      }
      activeBackend.appendBytes(this._path, encodeUtf8(content));
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async appendText(content: string): Promise<void> {
    this._isLocked = true;
    try {
      if (typeof activeBackend.appendText === 'function') {
        activeBackend.appendText(this._path, content, 'utf-8');
        return;
      }
      activeBackend.appendBytes(this._path, encodeUtf8(content));
    } finally {
      this._isLocked = false;
    }
  }

  readSync(onError?: (error: any) => any): any {
    try {
      return activeBackend.readBytes(this._path);
    } catch (err) {
      if (onError) {
        onError(err);
        return new Uint8Array(0);
      }
      throw err;
    }
  }

  async read(): Promise<any> {
    this._isLocked = true;
    try {
      return activeBackend.readBytes(this._path);
    } finally {
      this._isLocked = false;
    }
  }

  writeSync(
    content: any,
    onError?: (error: any) => any,
  ): void {
    try {
      activeBackend.writeBytes(this._path, toBytes(content));
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async write(content: any): Promise<void> {
    this._isLocked = true;
    try {
      activeBackend.writeBytes(this._path, toBytes(content));
    } finally {
      this._isLocked = false;
    }
  }

  appendSync(
    content: any,
    onError?: (error: any) => any,
  ): void {
    try {
      activeBackend.appendBytes(this._path, toBytes(content));
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async append(content: any): Promise<void> {
    this._isLocked = true;
    try {
      activeBackend.appendBytes(this._path, toBytes(content));
    } finally {
      this._isLocked = false;
    }
  }

  copySync(dest: string, onError?: (error: unknown) => void): boolean {
    try {
      activeBackend.copyFile(this._path, path.normalize(dest));
      return true;
    } catch (err) {
      if (onError) {
        onError(err);
        return false;
      }
      throw err;
    }
  }

  async copy(dest: string): Promise<boolean> {
    this._isLocked = true;
    try {
      activeBackend.copyFile(this._path, path.normalize(dest));
      return true;
    } finally {
      this._isLocked = false;
    }
  }
}

export class Folder extends FileSystemEntity {
  constructor(folderPath: string, isKnown = false) {
    super(folderPath);
    this._isKnown = isKnown;
  }

  get isKnown(): boolean {
    return this._isKnown;
  }

  /** @internal */
  _markKnown(): void {
    this._isKnown = true;
  }

  static exists(folderPath: string): boolean {
    return activeBackend.isFolder(folderPath);
  }

  static fromPath(folderPath: string): Folder {
    return getOrCreateCachedFolder(folderPath, false);
  }

  contains(name: string): boolean {
    return activeBackend.exists(path.join(this._path, name));
  }

  getFile(name: string): File {
    return File.fromPath(path.join(this._path, name));
  }

  getFolder(name: string): Folder {
    return getOrCreateCachedFolder(path.join(this._path, name), false);
  }

  clearSync(onError?: (error: unknown) => void): void {
    try {
      activeBackend.clearFolder(this._path);
      const prefix = `${this._path}/`;
      for (const key of Array.from(folderCache.keys())) {
        if (key.startsWith(prefix)) {
          folderCache.delete(key);
        }
      }
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async clear(): Promise<void> {
    this.clearSync();
  }

  getEntitiesSync(onError?: (error: unknown) => void): FileSystemEntity[] {
    try {
      return activeBackend.listEntries(this._path).map((entry) =>
        entry.isFolder
          ? getOrCreateCachedFolder(entry.path, false)
          : new File(entry.path),
      );
    } catch (err) {
      if (onError) {
        onError(err);
        return [];
      }
      throw err;
    }
  }

  async getEntities(): Promise<FileSystemEntity[]> {
    return this.getEntitiesSync();
  }

  eachEntity(onEntity: (entity: FileSystemEntity) => boolean): void {
    const entities = this.getEntitiesSync();
    for (const entity of entities) {
      if (onEntity(entity) === false) {
        break;
      }
    }
  }
}

function getIosKnownFolder(name: string): Folder {
  if (!isIOS) {
    throw new Error(`The "${name}" known folder is available on iOS only!`);
  }
  return getOrCreateCachedFolder(path.join(activeBackend.documentsPath, '..', name), true);
}

export const knownFolders = {
  documents(): Folder {
    return getOrCreateCachedFolder(activeBackend.documentsPath, true);
  },
  externalDocuments(): Folder {
    return getOrCreateCachedFolder(activeBackend.externalDocumentsPath, true);
  },
  temp(): Folder {
    return getOrCreateCachedFolder(activeBackend.tempPath, true);
  },
  currentApp(): Folder {
    return getOrCreateCachedFolder(activeBackend.currentAppPath, true);
  },
  ios: {
    library(): Folder {
      return getIosKnownFolder('library');
    },
    developer(): Folder {
      return getIosKnownFolder('developer');
    },
    desktop(): Folder {
      return getIosKnownFolder('desktop');
    },
    downloads(): Folder {
      return getIosKnownFolder('downloads');
    },
    movies(): Folder {
      return getIosKnownFolder('movies');
    },
    music(): Folder {
      return getIosKnownFolder('music');
    },
    pictures(): Folder {
      return getIosKnownFolder('pictures');
    },
    sharedPublic(): Folder {
      return getIosKnownFolder('sharedPublic');
    },
  },
} as const;
