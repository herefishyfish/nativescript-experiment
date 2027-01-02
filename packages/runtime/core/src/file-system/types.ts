/**
 * Shared types, enums, and binary/UTF-8 conversion helpers for `@ns-experiment/core` file-system.
 */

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

export interface FileSystemEntry {
  name: string;
  path: string;
  isFolder: boolean;
}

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
  listEntries(folderPath: string): FileSystemEntry[];
  getSize(filePath: string): number;
  getLastModified(targetPath: string): Date;
}

export interface MemoryFileSystemOptions {
  rootPrefix?: string | undefined;
  /** Optional real host directory mounted read-through at `knownFolders.currentApp()`. */
  currentAppDir?: string | undefined;
}

export interface PosixFileSystemOptions {
  documentsPath?: string | undefined;
  externalDocumentsPath?: string | undefined;
  tempPath?: string | undefined;
  currentAppPath?: string | undefined;
  /** When true, only attach if an explicit native POSIX host bridge is present. */
  nativeBridgeOnly?: boolean | undefined;
}

export interface DefaultFileSystemOptions {
  /** Override automatic headless/test detection (useful in tests). */
  allowMemoryFallback?: boolean | undefined;
  /** Override automatic Node.js disk POSIX backend detection (useful in tests). */
  allowNodePosixFallback?: boolean | undefined;
}

export function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { ignoreBOM: false }).decode(bytes);
}

export function toBytes(
  content: Uint8Array | ArrayBuffer | ArrayBufferView | string | unknown,
): Uint8Array {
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

export function byteBufferToUint8Array(buf: unknown): Uint8Array {
  if (!buf) {
    return new Uint8Array(0);
  }
  if (buf instanceof Uint8Array) {
    return buf.slice();
  }
  if (buf instanceof ArrayBuffer) {
    return new Uint8Array(buf).slice();
  }
  if ('from' in ArrayBuffer && typeof (ArrayBuffer as { from?: unknown }).from === 'function') {
    const abFrom = (ArrayBuffer as { from: (src: unknown) => unknown }).from;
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

export function toDirectInputBuffer(data: Uint8Array): Uint8Array | null {
  if (data.byteLength === 0) {
    return null;
  }
  return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data : data.slice();
}
