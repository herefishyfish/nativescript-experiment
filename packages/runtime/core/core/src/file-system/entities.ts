/**
 * `FileSystemEntity`, `File`, `Folder`, `knownFolders`, and backend registry.
 *
 * Enforces normalized prefix containment (`resolveContainedPath` / `assertSubPath`)
 * in `File.android.createFile`, `Folder.getFile`, `Folder.getFolder`, and
 * `Folder.contains` to prevent `..` path traversal escapes.
 */

import { Device, isAndroid, isIOS } from '../platform/index.js';
import { createAndroidFileSystemBackend } from './backends/android.js';
import { createMemoryFileSystemBackend } from './backends/memory.js';
import { createPosixFileSystemBackend } from './backends/posix.js';
import {
  createWindowsFileSystemBackend,
  getWindowsBackendUnavailableReason,
} from './backends/windows.js';
import {
  assertSubPath,
  getBaseName,
  getExtension,
  getParentPath,
  isSubPath,
  normalizeHostPath,
  path,
  resolveContainedPath,
} from './path.js';
import { isExplicitHeadlessOrTestRuntime } from './platform-globals.js';
import {
  AndroidDirectory,
  decodeUtf8,
  encodeUtf8,
  toBytes,
  type AndroidCreateFileOptions,
  type DefaultFileSystemOptions,
  type FileSystemBackend,
} from './types.js';

function createUnavailableFileSystemError(platformLabel: string): Error {
  return new Error(
    `No persistent file-system backend is available on platform "${platformLabel}". ` +
      'Register a native bridge (e.g. globalThis.__nsPosixFs / globalThis.__nsWinFs) or explicitly call ' +
      'setFileSystemBackend(createMemoryFileSystemBackend()) for ephemeral in-memory storage.',
  );
}

export function createDefaultFileSystemBackend(
  options: DefaultFileSystemOptions = {},
): FileSystemBackend {
  const androidBackend = createAndroidFileSystemBackend();
  if (androidBackend) {
    return androidBackend;
  }

  const windowsBackend = createWindowsFileSystemBackend();
  if (windowsBackend) {
    return windowsBackend;
  }
  const windowsUnavailableReason = getWindowsBackendUnavailableReason();
  if (windowsUnavailableReason !== null) {
    throw new Error(windowsUnavailableReason);
  }

  const nativePosixBackend = createPosixFileSystemBackend({ nativeBridgeOnly: true });
  if (nativePosixBackend) {
    return nativePosixBackend;
  }

  const allowMemoryFallback =
    options.allowMemoryFallback ?? isExplicitHeadlessOrTestRuntime();
  if (allowMemoryFallback) {
    return createMemoryFileSystemBackend();
  }

  const allowNodePosixFallback = options.allowNodePosixFallback ?? true;
  if (allowNodePosixFallback) {
    const nodePosixBackend = createPosixFileSystemBackend();
    if (nodePosixBackend) {
      return nodePosixBackend;
    }
  }

  throw createUnavailableFileSystemError(Device.os || 'unknown');
}

let customBackend: FileSystemBackend | null = null;
let platformBackend: FileSystemBackend | null = null;
let cachedDefaultBackend: FileSystemBackend | null = null;
const folderCache = new Map<string, Folder>();

export function registerPlatformFileSystemBackend(backend: FileSystemBackend | null): void {
  folderCache.clear();
  platformBackend = backend;
  cachedDefaultBackend = null;
}

export function getPlatformFileSystemBackend(): FileSystemBackend | null {
  return platformBackend;
}

export function setFileSystemBackend(backend: FileSystemBackend | undefined): void {
  folderCache.clear();
  customBackend = backend ?? null;
  cachedDefaultBackend = null;
}

export function getFileSystemBackend(): FileSystemBackend {
  if (customBackend !== null) {
    return customBackend;
  }
  if (platformBackend !== null) {
    return platformBackend;
  }
  if (cachedDefaultBackend === null) {
    cachedDefaultBackend = createDefaultFileSystemBackend();
  }
  return cachedDefaultBackend;
}

export function resetFileSystem(): void {
  folderCache.clear();
  customBackend = null;
  platformBackend = null;
  cachedDefaultBackend = createDefaultFileSystemBackend();
}

function getOrCreateCachedFolder(folderPath: string, isKnown = false): Folder {
  const norm = normalizeHostPath(folderPath);
  let cached = folderCache.get(norm);
  if (cached) {
    if (isKnown) {
      cached._markKnown();
    }
    return cached;
  }
  getFileSystemBackend().ensureFolder(norm);
  cached = new Folder(norm, isKnown);
  folderCache.set(norm, cached);
  return cached;
}

export abstract class FileSystemEntity {
  protected _path: string;
  protected _isKnown = false;

  constructor(entityPath: string) {
    this._path = normalizeHostPath(entityPath);
  }

  get path(): string {
    return this._path;
  }

  get name(): string {
    return getBaseName(this._path);
  }

  get lastModified(): Date {
    return getFileSystemBackend().getLastModified(this._path);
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
      getFileSystemBackend().remove(this._path);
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
    getFileSystemBackend().remove(this._path);
    folderCache.delete(this._path);
  }

  renameSync(newName: string, onError?: (error: unknown) => void): void {
    try {
      if (this._isKnown) {
        throw new Error('Cannot rename a known folder.');
      }
      const rawName = String(newName);
      const trimmed = rawName.trim();
      if (
        !trimmed ||
        trimmed === '.' ||
        trimmed === '..' ||
        rawName.includes('\0') ||
        trimmed.includes('/') ||
        trimmed.includes('\\')
      ) {
        throw new Error(`Invalid entity name: "${newName}"`);
      }
      const parentPath = getParentPath(this._path);
      const nextPath = parentPath ? path.join(parentPath, trimmed) : trimmed;
      const prevPath = this._path;
      getFileSystemBackend().rename(prevPath, nextPath);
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
    const externalRoot = knownFolders.externalDocuments().path;
    const dirName = String(options.directory || AndroidDirectory.DOWNLOADS);
    const baseDir = resolveContainedPath(
      externalRoot,
      dirName,
      'File.android.createFile directory',
      true,
    );
    const rel = options.relativePath ? options.relativePath.replace(/^\/+|\/+$/g, '') : '';
    const parentDir = rel
      ? resolveContainedPath(baseDir, rel, 'File.android.createFile relativePath', false)
      : baseDir;
    const targetPath = resolveContainedPath(
      parentDir,
      options.name,
      'File.android.createFile name',
      true,
    );
    assertSubPath(baseDir, targetPath, 'File.android.createFile', true);
    return File.fromPath(targetPath);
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
    return getFileSystemBackend().getSize(this._path);
  }

  get isLocked(): boolean {
    return this._isLocked;
  }

  static exists(filePath: string): boolean {
    return getFileSystemBackend().exists(filePath);
  }

  static fromPath(filePath: string): File {
    const norm = normalizeHostPath(filePath);
    getFileSystemBackend().ensureFile(norm);
    return new File(norm);
  }

  readTextSync(onError?: (error: unknown) => void): string {
    try {
      const backend = getFileSystemBackend();
      if (typeof backend.readText === 'function') {
        return backend.readText(this._path, 'utf-8');
      }
      return decodeUtf8(backend.readBytes(this._path));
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
      const backend = getFileSystemBackend();
      if (typeof backend.readText === 'function') {
        return backend.readText(this._path, 'utf-8');
      }
      return decodeUtf8(backend.readBytes(this._path));
    } finally {
      this._isLocked = false;
    }
  }

  writeTextSync(content: string, onError?: (error: unknown) => void): void {
    try {
      const backend = getFileSystemBackend();
      if (typeof backend.writeText === 'function') {
        backend.writeText(this._path, content, 'utf-8');
        return;
      }
      backend.writeBytes(this._path, encodeUtf8(content));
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
      const backend = getFileSystemBackend();
      if (typeof backend.writeText === 'function') {
        backend.writeText(this._path, content, 'utf-8');
        return;
      }
      backend.writeBytes(this._path, encodeUtf8(content));
    } finally {
      this._isLocked = false;
    }
  }

  appendTextSync(content: string, onError?: (error: unknown) => void): void {
    try {
      const backend = getFileSystemBackend();
      if (typeof backend.appendText === 'function') {
        backend.appendText(this._path, content, 'utf-8');
        return;
      }
      backend.appendBytes(this._path, encodeUtf8(content));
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
      const backend = getFileSystemBackend();
      if (typeof backend.appendText === 'function') {
        backend.appendText(this._path, content, 'utf-8');
        return;
      }
      backend.appendBytes(this._path, encodeUtf8(content));
    } finally {
      this._isLocked = false;
    }
  }

  readSync(onError?: (error: unknown) => unknown): Uint8Array {
    try {
      return getFileSystemBackend().readBytes(this._path);
    } catch (err) {
      if (onError) {
        onError(err);
        return new Uint8Array(0);
      }
      throw err;
    }
  }

  async read(): Promise<Uint8Array> {
    this._isLocked = true;
    try {
      return getFileSystemBackend().readBytes(this._path);
    } finally {
      this._isLocked = false;
    }
  }

  writeSync(content: unknown, onError?: (error: unknown) => unknown): void {
    try {
      getFileSystemBackend().writeBytes(this._path, toBytes(content));
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async write(content: unknown): Promise<void> {
    this._isLocked = true;
    try {
      getFileSystemBackend().writeBytes(this._path, toBytes(content));
    } finally {
      this._isLocked = false;
    }
  }

  appendSync(content: unknown, onError?: (error: unknown) => unknown): void {
    try {
      getFileSystemBackend().appendBytes(this._path, toBytes(content));
    } catch (err) {
      if (onError) {
        onError(err);
      } else {
        throw err;
      }
    }
  }

  async append(content: unknown): Promise<void> {
    this._isLocked = true;
    try {
      getFileSystemBackend().appendBytes(this._path, toBytes(content));
    } finally {
      this._isLocked = false;
    }
  }

  copySync(dest: string, onError?: (error: unknown) => void): boolean {
    try {
      getFileSystemBackend().copyFile(this._path, normalizeHostPath(dest));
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
      getFileSystemBackend().copyFile(this._path, normalizeHostPath(dest));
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
    return getFileSystemBackend().isFolder(folderPath);
  }

  static fromPath(folderPath: string): Folder {
    return getOrCreateCachedFolder(folderPath, false);
  }

  contains(name: string): boolean {
    let targetPath: string;
    try {
      targetPath = resolveContainedPath(this._path, name, 'Folder.contains', true);
    } catch {
      return false;
    }
    if (!isSubPath(this._path, targetPath, true)) {
      return false;
    }
    return getFileSystemBackend().exists(targetPath);
  }

  getFile(name: string): File {
    const targetPath = resolveContainedPath(this._path, name, 'Folder.getFile', true);
    return File.fromPath(targetPath);
  }

  getFolder(name: string): Folder {
    const targetPath = resolveContainedPath(this._path, name, 'Folder.getFolder', true);
    return getOrCreateCachedFolder(targetPath, false);
  }

  clearSync(onError?: (error: unknown) => void): void {
    try {
      getFileSystemBackend().clearFolder(this._path);
      const prefix = this._path === '/' ? '/' : `${this._path}/`;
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
      return getFileSystemBackend()
        .listEntries(this._path)
        .map((entry) =>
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
  return getOrCreateCachedFolder(path.join(getFileSystemBackend().documentsPath, '..', name), true);
}

export const knownFolders = {
  documents(): Folder {
    return getOrCreateCachedFolder(getFileSystemBackend().documentsPath, true);
  },
  externalDocuments(): Folder {
    return getOrCreateCachedFolder(getFileSystemBackend().externalDocumentsPath, true);
  },
  temp(): Folder {
    return getOrCreateCachedFolder(getFileSystemBackend().tempPath, true);
  },
  currentApp(): Folder {
    return getOrCreateCachedFolder(getFileSystemBackend().currentAppPath, true);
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
