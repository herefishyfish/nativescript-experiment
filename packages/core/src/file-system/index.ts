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

function toBytes(content: Uint8Array | ArrayBuffer | ArrayBufferView | string): Uint8Array {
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

export function createMemoryFileSystemBackend(rootPrefix = '/app-sandbox'): FileSystemBackend {
  const root = path.normalize(rootPrefix);
  const documentsPath = path.join(root, 'documents');
  const externalDocumentsPath = path.join(root, 'external-documents');
  const tempPath = path.join(root, 'temp');
  const currentAppPath = path.join(root, 'app');

  const nodes = new Map<string, MemoryNode>();

  const ensureFolder = (folderPath: string): void => {
    const norm = path.normalize(folderPath);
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
  ensureFolder(currentAppPath);

  const ensureFile = (filePath: string): void => {
    const norm = path.normalize(filePath);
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
      return nodes.has(path.normalize(targetPath));
    },

    isFolder(targetPath: string): boolean {
      return nodes.get(path.normalize(targetPath))?.kind === 'folder';
    },

    isFile(targetPath: string): boolean {
      return nodes.get(path.normalize(targetPath))?.kind === 'file';
    },

    ensureFolder,
    ensureFile,

    readBytes(filePath: string): Uint8Array {
      const norm = path.normalize(filePath);
      const node = nodes.get(norm);
      if (!node || node.kind !== 'file') {
        throw new Error(`File not found: ${norm}`);
      }
      return node.data.slice();
    },

    writeBytes(filePath: string, data: Uint8Array): void {
      const norm = path.normalize(filePath);
      ensureFile(norm);
      nodes.set(norm, {
        kind: 'file',
        data: data.slice(),
        lastModified: new Date(),
      });
    },

    appendBytes(filePath: string, data: Uint8Array): void {
      const norm = path.normalize(filePath);
      ensureFile(norm);
      const existing = nodes.get(norm)!;
      const merged = new Uint8Array(existing.data.length + data.length);
      merged.set(existing.data, 0);
      merged.set(data, existing.data.length);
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
      const from = path.normalize(oldPath);
      const to = path.normalize(newPath);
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
      const norm = path.normalize(targetPath);
      const prefix = `${norm}/`;
      for (const key of Array.from(nodes.keys())) {
        if (key === norm || key.startsWith(prefix)) {
          nodes.delete(key);
        }
      }
    },

    clearFolder(folderPath: string): void {
      const norm = path.normalize(folderPath);
      const prefix = `${norm}/`;
      for (const key of Array.from(nodes.keys())) {
        if (key.startsWith(prefix)) {
          nodes.delete(key);
        }
      }
    },

    listEntries(folderPath: string): Array<{ name: string; path: string; isFolder: boolean }> {
      const norm = path.normalize(folderPath);
      const prefix = norm === '/' ? '/' : `${norm}/`;
      const result: Array<{ name: string; path: string; isFolder: boolean }> = [];
      for (const [key, node] of nodes.entries()) {
        if (key === norm || !key.startsWith(prefix)) continue;
        const remainder = key.slice(prefix.length);
        if (!remainder.includes('/')) {
          result.push({
            name: remainder,
            path: key,
            isFolder: node.kind === 'folder',
          });
        }
      }
      return result;
    },

    getSize(filePath: string): number {
      const norm = path.normalize(filePath);
      const node = nodes.get(norm);
      if (!node || node.kind !== 'file') {
        return 0;
      }
      return node.data.byteLength;
    },

    getLastModified(targetPath: string): Date {
      const norm = path.normalize(targetPath);
      return nodes.get(norm)?.lastModified ?? new Date(0);
    },
  };
}

let activeBackend: FileSystemBackend = createMemoryFileSystemBackend();
const folderCache = new Map<string, Folder>();

export function setFileSystemBackend(backend: FileSystemBackend | undefined): void {
  folderCache.clear();
  activeBackend = backend ?? createMemoryFileSystemBackend();
}

export function getFileSystemBackend(): FileSystemBackend {
  return activeBackend;
}

export function resetFileSystem(): void {
  folderCache.clear();
  activeBackend = createMemoryFileSystemBackend();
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

export class File extends FileSystemEntity {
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
      return decodeUtf8(activeBackend.readBytes(this._path));
    } finally {
      this._isLocked = false;
    }
  }

  writeTextSync(content: string, onError?: (error: unknown) => void): void {
    try {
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
      activeBackend.writeBytes(this._path, encodeUtf8(content));
    } finally {
      this._isLocked = false;
    }
  }

  appendTextSync(content: string, onError?: (error: unknown) => void): void {
    try {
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
      activeBackend.appendBytes(this._path, encodeUtf8(content));
    } finally {
      this._isLocked = false;
    }
  }

  readSync(onError?: (error: unknown) => void): Uint8Array {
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

  async read(): Promise<Uint8Array> {
    this._isLocked = true;
    try {
      return activeBackend.readBytes(this._path);
    } finally {
      this._isLocked = false;
    }
  }

  writeSync(
    content: Uint8Array | ArrayBuffer | ArrayBufferView | string,
    onError?: (error: unknown) => void,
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

  async write(content: Uint8Array | ArrayBuffer | ArrayBufferView | string): Promise<void> {
    this._isLocked = true;
    try {
      activeBackend.writeBytes(this._path, toBytes(content));
    } finally {
      this._isLocked = false;
    }
  }

  appendSync(
    content: Uint8Array | ArrayBuffer | ArrayBufferView | string,
    onError?: (error: unknown) => void,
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

  async append(content: Uint8Array | ArrayBuffer | ArrayBufferView | string): Promise<void> {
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
} as const;
