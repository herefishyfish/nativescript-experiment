/**
 * `@nativescript/core/image-source`-compatible `ImageSource` with zero UI
 * dependencies.
 *
 * - On Android: uses `android.graphics.BitmapFactory` / `android.graphics.Bitmap`
 *   when the Android runtime globals are available.
 * - Headless / Node / Vitest: parses real PNG, JPEG, GIF, and WebP dimensions
 *   directly from binary headers and supports base64, file read/write, and
 *   resizing cleanly via `packages/runtime/core`'s `File` abstraction.
 */

import { Application } from './application/index.js';
import type { Color } from './color/index.js';
import { File, Folder, knownFolders, path as fsPath } from './file-system/index.js';
import {
  FILE_PREFIX,
  RESOURCE_PREFIX,
  isFileOrResourcePath,
} from './utils/index.js';

export { isFileOrResourcePath };

export type ImageFormat = 'png' | 'jpeg' | 'jpg';
export type DetectedImageFormat = 'png' | 'jpeg' | 'gif' | 'webp';
export type iosSymbolScaleType = 'default' | 'small' | 'medium' | 'large';

export interface ImageDimensions {
  width: number;
  height: number;
  format: DetectedImageFormat;
}

export interface ImageAssetLike {
  getImageAsync(callback: (image: unknown, error: Error | null) => void): void;
}

export interface ResizeOptions {
  filter?: boolean | undefined;
}

export interface AndroidBitmapLike {
  getWidth(): number;
  getHeight(): number;
  getPixel(x: number, y: number): number;
  compress?(format: unknown, quality: number, stream: unknown): boolean;
  recycle?(): void;
  isRecycled?(): boolean;
  [key: string]: any;
}

interface NsImageHelperLike {
  loadResourceInto?(view: unknown, resName: string): boolean;
  setTint?(view: unknown, argb: number): void;
  clearTint?(view: unknown): void;
  loadResourceBitmap?(ctx: unknown, resName: string): AndroidBitmapLike | null;
  decodeFileWithExif?(path: string): AndroidBitmapLike | null;
  decodeBytesDirect?(buf: Uint8Array | null, len: number): AndroidBitmapLike | null;
  decodeBase64?(source: string): AndroidBitmapLike | null;
  renderFontIcon?(
    text: string,
    typeface: unknown,
    fontSizePx: number,
    colorArgb: number,
  ): AndroidBitmapLike;
  saveBitmap?(bmp: AndroidBitmapLike, path: string, format: string, quality: number): boolean;
  bitmapToBase64?(bmp: AndroidBitmapLike, format: string, quality: number): string;
}

interface AndroidImageGlobals {
  android?: {
    graphics?: {
      Bitmap?: {
        new (...args: unknown[]): AndroidBitmapLike;
        createBitmap?(width: number, height: number, config: unknown): AndroidBitmapLike;
        createScaledBitmap?(
          src: AndroidBitmapLike,
          dstWidth: number,
          dstHeight: number,
          filter: boolean,
        ): AndroidBitmapLike;
        CompressFormat?: {
          PNG: unknown;
          JPEG: unknown;
        };
        Config?: {
          ARGB_8888: unknown;
        };
      };
      BitmapFactory?: {
        decodeFile(filePath: string, opts: unknown): AndroidBitmapLike | null;
        decodeByteArray(
          bytes: unknown,
          offset: number,
          length: number,
        ): AndroidBitmapLike | null;
        decodeStream(stream: unknown): AndroidBitmapLike | null;
      };
      drawable?: {
        Drawable?: new (...args: unknown[]) => unknown;
        BitmapDrawable?: new (...args: unknown[]) => { getBitmap?(): AndroidBitmapLike };
      };
    };
    media?: {
      ExifInterface?: {
        new (filename: string): {
          getAttributeInt(tag: string, defaultValue: number): number;
        };
        TAG_ORIENTATION: string;
        ORIENTATION_NORMAL: number;
        ORIENTATION_ROTATE_90: number;
        ORIENTATION_ROTATE_180: number;
        ORIENTATION_ROTATE_270: number;
      };
    };
    util?: {
      Base64?: {
        DEFAULT: number;
        NO_WRAP: number;
        decode(str: string, flags: number): unknown & { length: number };
      };
      Base64OutputStream?: new (stream: unknown, flags: number) => { close(): void };
    };
  };
  java?: {
    io?: {
      ByteArrayOutputStream?: new () => { close(): void; toString(): string };
      BufferedOutputStream?: new (stream: unknown) => { close(): void };
      FileOutputStream?: new (filePath: string) => { close(): void };
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsImageHelper?: NsImageHelperLike;
      };
      widgets?: {
        Utils?: {
          getBitmapFromDrawable?(drawable: unknown): AndroidBitmapLike;
        };
      };
    };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: {
        getInstance(): {
          getResources?(): {
            getIdentifier(name: string, defType: string, defPackage: string): number;
            getDrawable(id: number): { getBitmap?(): AndroidBitmapLike } | null;
          };
          getPackageName?(): string;
        } | null;
      };
    };
  };
}

// ---------------------------------------------------------------------------
// Path resolution
// ---------------------------------------------------------------------------

export function resolveImageFilePath(rawPath: string): string {
  const trimmed = typeof rawPath === 'string' ? rawPath.trim() : '';
  if (!trimmed) {
    return '';
  }
  if (trimmed.startsWith('~/')) {
    return fsPath.join(knownFolders.currentApp().path, trimmed.slice(2));
  }
  if (trimmed.startsWith(FILE_PREFIX)) {
    const rest = trimmed.slice(FILE_PREFIX.length);
    // Preserve Windows drive letter paths like file:///C:/path/img.png -> C:/path/img.png
    if (/^[A-Za-z]:\//.test(rest)) {
      return rest;
    }
    if (/^\/[A-Za-z]:\//.test(rest)) {
      return rest.slice(1);
    }
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return trimmed;
}

// ---------------------------------------------------------------------------
// Base64 helpers (Node, browser, and pure-JS fallback)
// ---------------------------------------------------------------------------

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

export function encodeBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  if (typeof globalThis.btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]!);
    }
    return globalThis.btoa(binary);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >>> 18) & 63];
    out += BASE64_CHARS[(triple >>> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >>> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : '=';
  }
  return out;
}

export function decodeBase64(source: string): Uint8Array | null {
  if (typeof source !== 'string') {
    return null;
  }
  let cleaned = source.trim();
  if (!cleaned) {
    return null;
  }
  // Strip optional data URI prefix (e.g. data:image/png;base64,...)
  const commaIdx = cleaned.indexOf(',');
  if (cleaned.startsWith('data:') && commaIdx !== -1) {
    cleaned = cleaned.slice(commaIdx + 1);
  }
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return null;
  }

  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(cleaned, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
  }
  if (typeof globalThis.atob === 'function') {
    try {
      const binary = globalThis.atob(cleaned);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    } catch {
      return null;
    }
  }

  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const outLen = Math.floor((cleaned.length * 3) / 4) - padding;
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64_LOOKUP[cleaned.charCodeAt(i)] ?? 0;
    const c1 = BASE64_LOOKUP[cleaned.charCodeAt(i + 1)] ?? 0;
    const c2 = i + 2 < cleaned.length && cleaned[i + 2] !== '=' ? (BASE64_LOOKUP[cleaned.charCodeAt(i + 2)] ?? 0) : 0;
    const c3 = i + 3 < cleaned.length && cleaned[i + 3] !== '=' ? (BASE64_LOOKUP[cleaned.charCodeAt(i + 3)] ?? 0) : 0;
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (p < outLen) out[p++] = (triple >>> 16) & 0xff;
    if (p < outLen) out[p++] = (triple >>> 8) & 0xff;
    if (p < outLen) out[p++] = triple & 0xff;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Binary image header dimension parsers (PNG, JPEG, GIF, WebP)
// ---------------------------------------------------------------------------

function readUInt16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset]! << 8) | bytes[offset + 1]!) >>> 0;
}

function readUInt16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! | (bytes[offset + 1]! << 8)) >>> 0;
}

function readUInt32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function parsePngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24) {
    return null;
  }
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }
  // IHDR chunk marker at bytes 12..15
  if (
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return null;
  }
  const width = readUInt32BE(bytes, 16);
  const height = readUInt32BE(bytes, 20);
  if (width === 0 || height === 0) {
    return null;
  }
  return { width, height, format: 'png' };
}

function parseGifDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) {
    return null;
  }
  // GIF87a or GIF89a
  if (
    bytes[0] !== 0x47 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x38 ||
    (bytes[4] !== 0x37 && bytes[4] !== 0x39) ||
    bytes[5] !== 0x61
  ) {
    return null;
  }
  const width = readUInt16LE(bytes, 6);
  const height = readUInt16LE(bytes, 8);
  if (width === 0 || height === 0) {
    return null;
  }
  return { width, height, format: 'gif' };
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function parseJpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    // Skip padding 0xFF bytes
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.length) {
      break;
    }
    const marker = bytes[offset]!;
    offset++;

    // Standalone markers without length field
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    // EOI or SOS (image scan data follows)
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    if (offset + 1 >= bytes.length) {
      break;
    }
    const segmentLength = readUInt16BE(bytes, offset);
    if (segmentLength < 2) {
      break;
    }

    if (isJpegSofMarker(marker)) {
      if (offset + 7 > bytes.length) {
        break;
      }
      const height = readUInt16BE(bytes, offset + 3);
      const width = readUInt16BE(bytes, offset + 5);
      if (width > 0 && height > 0) {
        return { width, height, format: 'jpeg' };
      }
      return null;
    }

    offset += segmentLength;
  }

  return null;
}

function parseWebpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 16) {
    return null;
  }
  // RIFF....WEBP
  if (
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x45 ||
    bytes[10] !== 0x42 ||
    bytes[11] !== 0x50
  ) {
    return null;
  }

  const c0 = bytes[12];
  const c1 = bytes[13];
  const c2 = bytes[14];
  const c3 = bytes[15];

  // VP8  (lossy)
  if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x20) {
    if (bytes.length < 30) {
      return null;
    }
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return null;
    }
    const width = readUInt16LE(bytes, 26) & 0x3fff;
    const height = readUInt16LE(bytes, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height, format: 'webp' } : null;
  }

  // VP8L (lossless)
  if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x4c) {
    if (bytes.length < 25 || bytes[20] !== 0x2f) {
      return null;
    }
    const bits =
      (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>> 0;
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width, height, format: 'webp' } : null;
  }

  // VP8X (extended)
  if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x58) {
    if (bytes.length < 30) {
      return null;
    }
    const width = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
    const height = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
    return width > 0 && height > 0 ? { width, height, format: 'webp' } : null;
  }

  return null;
}

export function parseImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  return (
    parsePngDimensions(bytes) ??
    parseJpegDimensions(bytes) ??
    parseGifDimensions(bytes) ??
    parseWebpDimensions(bytes)
  );
}

// ---------------------------------------------------------------------------
// Minimal valid PNG / JPEG encoders for headless resize & format conversion
// ---------------------------------------------------------------------------

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUInt32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeUInt32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeUInt32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function encodeMinimalPng(width: number, height: number): Uint8Array {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = new Uint8Array(13);
  writeUInt32BE(ihdrData, 0, w);
  writeUInt32BE(ihdrData, 4, h);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  const ihdr = makePngChunk('IHDR', ihdrData);
  const iend = makePngChunk('IEND', new Uint8Array(0));
  const out = new Uint8Array(signature.length + ihdr.length + iend.length);
  out.set(signature, 0);
  out.set(ihdr, signature.length);
  out.set(iend, signature.length + ihdr.length);
  return out;
}

function encodeMinimalJpeg(width: number, height: number): Uint8Array {
  const w = Math.max(1, Math.min(0xffff, Math.round(width)));
  const h = Math.max(1, Math.min(0xffff, Math.round(height)));
  return new Uint8Array([
    // SOI
    0xff, 0xd8,
    // APP0 JFIF
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    // SOF0 (Baseline DCT)
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (h >>> 8) & 0xff, h & 0xff,
    (w >>> 8) & 0xff, w & 0xff,
    0x01, 0x01, 0x11, 0x00,
    // EOI
    0xff, 0xd9,
  ]);
}

// ---------------------------------------------------------------------------
// Scaling helper (matches @nativescript/core image-source-common)
// ---------------------------------------------------------------------------

export function getScaledDimensions(
  width: number,
  height: number,
  maxSize: number,
): { width: number; height: number } {
  if (!Number.isFinite(maxSize) || maxSize <= 0) {
    return { width: 1, height: 1 };
  }
  if (height >= width) {
    if (height <= maxSize) {
      return { width, height };
    }
    return {
      width: Math.max(1, Math.round((maxSize * width) / height)),
      height: maxSize,
    };
  }

  if (width <= maxSize) {
    return { width, height };
  }

  return {
    width: maxSize,
    height: Math.max(1, Math.round((maxSize * height) / width)),
  };
}

// ---------------------------------------------------------------------------
// Android runtime helpers
// ---------------------------------------------------------------------------

function getAndroidGlobals(): AndroidImageGlobals {
  return globalThis as unknown as AndroidImageGlobals;
}

function isAndroidBitmapLike(value: unknown): value is AndroidBitmapLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AndroidBitmapLike).getWidth === 'function' &&
    typeof (value as AndroidBitmapLike).getHeight === 'function'
  );
}

function getTargetAndroidFormat(format: ImageFormat): unknown {
  const compressFormat = getAndroidGlobals().android?.graphics?.Bitmap?.CompressFormat;
  if (!compressFormat) {
    return undefined;
  }
  switch (format) {
    case 'jpeg':
    case 'jpg':
      return compressFormat.JPEG;
    default:
      return compressFormat.PNG;
  }
}

function getRotationAngleFromFile(filename: string): number {
  const ExifInterface = getAndroidGlobals().android?.media?.ExifInterface;
  if (!ExifInterface) {
    return 0;
  }
  try {
    const ei = new ExifInterface(filename);
    const orientation = ei.getAttributeInt(
      ExifInterface.TAG_ORIENTATION,
      ExifInterface.ORIENTATION_NORMAL,
    );
    switch (orientation) {
      case ExifInterface.ORIENTATION_ROTATE_90:
        return 90;
      case ExifInterface.ORIENTATION_ROTATE_180:
        return 180;
      case ExifInterface.ORIENTATION_ROTATE_270:
        return 270;
      default:
        return 0;
    }
  } catch {
    return 0;
  }
}

function toUint8Array(data: unknown): Uint8Array | null {
  if (data instanceof Uint8Array) {
    return data.slice();
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data.slice(0));
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    );
  }
  return null;
}

function normalizeFormat(format: ImageFormat): 'png' | 'jpeg' {
  return format === 'jpeg' || format === 'jpg' ? 'jpeg' : 'png';
}

// ---------------------------------------------------------------------------
// ImageSource
// ---------------------------------------------------------------------------

const RESOURCE_SEARCH_DIRS = [
  'res',
  'assets',
  'App_Resources/Android/src/main/res/drawable',
  'App_Resources/Android/src/main/res/drawable-mdpi',
  'App_Resources/Android/src/main/res/drawable-hdpi',
  'App_Resources/Android/src/main/res/drawable-xhdpi',
  'App_Resources/iOS',
  '../App_Resources/Android/src/main/res/drawable',
  '../App_Resources/Android/src/main/res/drawable-mdpi',
  '../App_Resources/Android/src/main/res/drawable-hdpi',
  '../App_Resources/Android/src/main/res/drawable-xhdpi',
  '../App_Resources/iOS',
  '',
] as const;

interface NodeFsReadLike {
  existsSync(p: string): boolean;
  statSync(p: string): { isFile(): boolean };
  readFileSync(p: string): Uint8Array;
}

function readRealHostFileBytes(filePath: string): Uint8Array | null {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    const nodeFs =
      typeof proc?.getBuiltinModule === 'function'
        ? (proc.getBuiltinModule('node:fs') as NodeFsReadLike | undefined)
        : undefined;
    if (nodeFs && nodeFs.existsSync(filePath) && nodeFs.statSync(filePath).isFile()) {
      const buf = nodeFs.readFileSync(filePath);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    }
  } catch {
    // Ignore host filesystem errors in sandboxed/mobile runtimes
  }
  return null;
}

const RESOURCE_EXTENSIONS = ['', '.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;

export class ImageSource {
  private static readonly _resources = new Map<string, ImageSource | Uint8Array | string>();
  private static readonly _extraResourceDirs: string[] = [];
  private static readonly _pendingHttpCallbacks = new Set<unknown>();

  public android: AndroidBitmapLike | undefined;
  public ios: unknown;

  private _rotationAngle = 0;
  private _bytes: Uint8Array | undefined;
  private _format: DetectedImageFormat | undefined;
  private _width = NaN;
  private _height = NaN;

  constructor(nativeSource?: unknown) {
    if (nativeSource !== undefined && nativeSource !== null) {
      this.setNativeSource(nativeSource);
    }
  }

  public get height(): number {
    if (!Number.isNaN(this._height)) {
      return this._height;
    }
    if (this.android && typeof this.android.getHeight === 'function') {
      this._height = Number(this.android.getHeight());
      return this._height;
    }
    const iosSize = (this.ios as { size?: { height?: number } } | undefined)?.size;
    if (iosSize && typeof iosSize.height === 'number') {
      this._height = iosSize.height;
      return this._height;
    }
    return this._height;
  }

  public get width(): number {
    if (!Number.isNaN(this._width)) {
      return this._width;
    }
    if (this.android && typeof this.android.getWidth === 'function') {
      this._width = Number(this.android.getWidth());
      return this._width;
    }
    const iosSize = (this.ios as { size?: { width?: number } } | undefined)?.size;
    if (iosSize && typeof iosSize.width === 'number') {
      this._width = iosSize.width;
      return this._width;
    }
    return this._width;
  }

  public get rotationAngle(): number {
    return this._rotationAngle;
  }

  public set rotationAngle(value: number) {
    this._rotationAngle = value;
  }

  /** @internal */
  public _setHeadlessImage(
    bytes: Uint8Array,
    width: number,
    height: number,
    format: DetectedImageFormat,
  ): void {
    this._bytes = bytes;
    this._width = width;
    this._height = height;
    this._format = format;
  }

  /** @internal */
  public _createResizedExact(targetWidth: number, targetHeight: number, filter = true): ImageSource {
    const w = Math.max(1, Math.round(targetWidth));
    const h = Math.max(1, Math.round(targetHeight));
    const Bitmap = getAndroidGlobals().android?.graphics?.Bitmap;
    if (this.android && typeof Bitmap?.createScaledBitmap === 'function') {
      const bm = Bitmap.createScaledBitmap(this.android, w, h, filter);
      return new ImageSource(bm);
    }

    const result = new ImageSource();
    const outFormat: DetectedImageFormat = this._format === 'jpeg' ? 'jpeg' : 'png';
    const bytes = outFormat === 'jpeg' ? encodeMinimalJpeg(w, h) : encodeMinimalPng(w, h);
    result._setHeadlessImage(bytes, w, h, outFormat);
    result.rotationAngle = this._rotationAngle;
    return result;
  }

  private _copyFrom(other: ImageSource | null): boolean {
    if (!other) {
      this.android = undefined;
      this.ios = undefined;
      this._bytes = undefined;
      this._format = undefined;
      this._width = NaN;
      this._height = NaN;
      return false;
    }
    this.android = other.android;
    this.ios = other.ios;
    this._bytes = other._bytes?.slice();
    this._format = other._format;
    this._width = other._width;
    this._height = other._height;
    this._rotationAngle = other._rotationAngle;
    return this._hasImageData();
  }

  private _hasImageData(): boolean {
    return Boolean(
      this.android ||
        this.ios ||
        (this._bytes && !Number.isNaN(this._width) && !Number.isNaN(this._height)),
    );
  }

  // ---- Static factory methods ---------------------------------------------

  public static fromAsset(asset: ImageAssetLike): Promise<ImageSource> {
    return new Promise<ImageSource>((resolve, reject) => {
      if (!asset || typeof asset.getImageAsync !== 'function') {
        reject(new Error('Invalid ImageAsset provided to ImageSource.fromAsset().'));
        return;
      }
      asset.getImageAsync((image, err) => {
        if (image) {
          resolve(image instanceof ImageSource ? image : new ImageSource(image));
        } else {
          reject(err ?? new Error('Failed to load image from ImageAsset.'));
        }
      });
    });
  }

  public static async fromUrl(url: string): Promise<ImageSource> {
    if (typeof url !== 'string' || !url.trim()) {
      throw new Error('URL must be a non-empty string.');
    }
    const fetchFn = globalThis.fetch;
    if (typeof fetchFn === 'function') {
      const response = await fetchFn(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch image from ${url}: HTTP ${response.status}`);
      }
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const img = ImageSource.fromDataSync(bytes);
      if (!img) {
        throw new Error(`Failed to decode image data from ${url}.`);
      }
      return img;
    }

    // Android native HttpURLConnection fallback when globalThis.fetch is unavailable on Android V8
    const g = globalThis as Record<string, any>;
    const nsHttpHelper = g.org?.nativescript?.experiment?.NsHttpHelper;
    const NsHttpBytesCallback = g.org?.nativescript?.experiment?.NsHttpBytesCallback;
    const bitmapFactory = g.android?.graphics?.BitmapFactory;
    if (
      nsHttpHelper &&
      typeof nsHttpHelper.fetchBytes === 'function' &&
      NsHttpBytesCallback &&
      bitmapFactory &&
      typeof bitmapFactory.decodeByteArray === 'function'
    ) {
      return new Promise<ImageSource>((resolve, reject) => {
        const cb = new NsHttpBytesCallback({
          onResponse(statusCode: number, body: any, error: string | null) {
            ImageSource._pendingHttpCallbacks.delete(cb);
            if (error) {
              reject(new Error(`Failed to fetch image from ${url}: ${error}`));
              return;
            }
            if (statusCode < 200 || statusCode >= 300 || !body) {
              reject(new Error(`Failed to fetch image from ${url}: HTTP ${statusCode}`));
              return;
            }
            try {
              const bitmap = bitmapFactory.decodeByteArray(body, 0, body.length);
              if (!bitmap) {
                reject(new Error(`Failed to decode image data from ${url}.`));
                return;
              }
              resolve(new ImageSource(bitmap));
            } catch (err) {
              reject(err instanceof Error ? err : new Error(String(err)));
            }
          },
        });
        ImageSource._pendingHttpCallbacks.add(cb);
        nsHttpHelper.fetchBytes(url, 15000, cb);
      });
    }

    throw new Error('Global fetch is not available to download image URL.');
  }

  public static registerResource(
    name: string,
    source: ImageSource | Uint8Array | string,
  ): void {
    const clean = typeof name === 'string' ? name.trim().replace(/^res:\/\//, '') : '';
    if (!clean) {
      return;
    }
    ImageSource._resources.set(clean, source);
  }

  public static unregisterResource(name: string): void {
    const clean = typeof name === 'string' ? name.trim().replace(/^res:\/\//, '') : '';
    if (clean) {
      ImageSource._resources.delete(clean);
    }
  }

  public static clearResources(): void {
    ImageSource._resources.clear();
  }

  public static addResourceSearchDir(dir: string): void {
    const clean = typeof dir === 'string' ? dir.trim() : '';
    if (clean && !ImageSource._extraResourceDirs.includes(clean)) {
      ImageSource._extraResourceDirs.push(clean);
    }
  }

  public static clearResourceSearchDirs(): void {
    ImageSource._extraResourceDirs.length = 0;
  }

  public static fromResourceSync(name: string): ImageSource | null {
    if (typeof name !== 'string' || !name.trim()) {
      return null;
    }
    const cleanName = name.trim().replace(/^res:\/\//, '');
    if (!cleanName) {
      return null;
    }
    const g = getAndroidGlobals();
    const appCtx =
      (Application.android?.context as
        | {
            getResources?(): {
              getIdentifier(resName: string, defType: string, defPackage: string): number;
              getDrawable(id: number): { getBitmap?(): AndroidBitmapLike } | null;
            };
            getPackageName?(): string;
          }
        | undefined) ?? g.com?.tns?.NativeScriptApplication?.getInstance?.();

    const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
    if (appCtx && nsImageHelper && typeof nsImageHelper.loadResourceBitmap === 'function') {
      const bitmap = nsImageHelper.loadResourceBitmap(appCtx, cleanName);
      if (bitmap) {
        return new ImageSource(bitmap);
      }
    } else {
      const resources = appCtx?.getResources?.();
      const pkg = appCtx?.getPackageName?.();
      if (resources && pkg) {
        const identifier = resources.getIdentifier(cleanName, 'drawable', pkg);
        if (identifier > 0) {
          const drawable = resources.getDrawable(identifier) as any;
          if (drawable) {
            if (typeof drawable.getBitmap === 'function') {
              return new ImageSource(drawable.getBitmap());
            }
            const getBitmapFromDrawable = g.org?.nativescript?.widgets?.Utils?.getBitmapFromDrawable;
            if (typeof getBitmapFromDrawable === 'function') {
              try {
                const bmp = getBitmapFromDrawable(drawable);
                if (bmp) return new ImageSource(bmp);
              } catch {
                // Fall through to Canvas rasterization.
              }
            }
            const Bitmap = g.android?.graphics?.Bitmap;
            const Canvas = (g.android?.graphics as any)?.Canvas;
            if (Bitmap?.createBitmap && Bitmap?.Config?.ARGB_8888 && typeof Canvas === 'function') {
              try {
                const rawW = typeof drawable.getIntrinsicWidth === 'function' ? Number(drawable.getIntrinsicWidth()) : 0;
                const rawH = typeof drawable.getIntrinsicHeight === 'function' ? Number(drawable.getIntrinsicHeight()) : 0;
                const w = rawW > 0 ? rawW : 48;
                const h = rawH > 0 ? rawH : 48;
                const bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                const canvas = new Canvas(bmp);
                drawable.setBounds?.(0, 0, w, h);
                drawable.draw?.(canvas);
                return new ImageSource(bmp);
              } catch {
                // Fall through to raw drawable wrapper.
              }
            }
            return new ImageSource(drawable);
          }
        }
      }
    }

    // Registered headless resource lookup
    const registered = ImageSource._resources.get(cleanName);
    if (registered !== undefined) {
      if (registered instanceof ImageSource) {
        const clone = new ImageSource();
        clone._copyFrom(registered);
        return clone;
      }
      if (registered instanceof Uint8Array) {
        return ImageSource.fromDataSync(registered);
      }
      if (typeof registered === 'string') {
        return ImageSource.fromBase64Sync(registered) ?? ImageSource.fromFileSync(registered);
      }
    }

    // Extra host-registered resource search directories (e.g. App_Resources)
    for (const extraDir of ImageSource._extraResourceDirs) {
      for (const ext of RESOURCE_EXTENSIONS) {
        const candidate = fsPath.join(extraDir, `${cleanName}${ext}`);
        if (File.exists(candidate) && !Folder.exists(candidate)) {
          const loaded = ImageSource.fromFileSync(candidate);
          if (loaded) {
            return loaded;
          }
        }
        const diskBytes = readRealHostFileBytes(candidate);
        if (diskBytes) {
          const loaded = ImageSource.fromDataSync(diskBytes);
          if (loaded) {
            return loaded;
          }
        }
      }
    }

    // Headless file-system resource lookup inside knownFolders.currentApp()
    const appPath = knownFolders.currentApp().path;
    for (const dir of RESOURCE_SEARCH_DIRS) {
      for (const ext of RESOURCE_EXTENSIONS) {
        const candidate = dir
          ? fsPath.join(appPath, dir, `${cleanName}${ext}`)
          : fsPath.join(appPath, `${cleanName}${ext}`);
        if (File.exists(candidate) && !Folder.exists(candidate)) {
          const loaded = ImageSource.fromFileSync(candidate);
          if (loaded) {
            return loaded;
          }
        }
        const diskBytes = readRealHostFileBytes(candidate);
        if (diskBytes) {
          const loaded = ImageSource.fromDataSync(diskBytes);
          if (loaded) {
            return loaded;
          }
        }
      }
    }

    return null;
  }

  public static fromResource(name: string): Promise<ImageSource | null> {
    return Promise.resolve(ImageSource.fromResourceSync(name));
  }

  public static fromFileSync(filePath: string): ImageSource | null {
    const resolved = resolveImageFilePath(filePath);
    if (!resolved) {
      return null;
    }

    const g = getAndroidGlobals();
    const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
    if (nsImageHelper && typeof nsImageHelper.decodeFileWithExif === 'function') {
      const bitmap = nsImageHelper.decodeFileWithExif(resolved);
      if (bitmap) {
        return new ImageSource(bitmap);
      }
    } else {
      const bitmapFactory = g.android?.graphics?.BitmapFactory;
      if (bitmapFactory && typeof bitmapFactory.decodeFile === 'function') {
        const bitmap = bitmapFactory.decodeFile(resolved, null);
        if (bitmap) {
          const result = new ImageSource(bitmap);
          result.rotationAngle = getRotationAngleFromFile(resolved);
          return result;
        }
      }
    }

    if (File.exists(resolved) && !Folder.exists(resolved)) {
      try {
        const bytes = File.fromPath(resolved).readSync();
        return ImageSource.fromDataSync(bytes);
      } catch {
        return null;
      }
    }

    const diskBytes = readRealHostFileBytes(resolved);
    if (diskBytes) {
      return ImageSource.fromDataSync(diskBytes);
    }

    return null;
  }

  public static fromFile(filePath: string): Promise<ImageSource | null> {
    return Promise.resolve(ImageSource.fromFileSync(filePath));
  }

  public static fromFileOrResourceSync(filePath: string): ImageSource | null {
    if (!isFileOrResourcePath(filePath)) {
      throw new Error(`${filePath} is not a valid file or resource.`);
    }

    if (filePath.startsWith(RESOURCE_PREFIX)) {
      return ImageSource.fromResourceSync(filePath.slice(RESOURCE_PREFIX.length));
    }

    return ImageSource.fromFileSync(filePath);
  }

  public static fromFileOrResource(filePath: string): Promise<ImageSource | null> {
    return Promise.resolve(ImageSource.fromFileOrResourceSync(filePath));
  }

  public static iosSymbolScaleFor(_scale: iosSymbolScaleType): number {
    return 0;
  }

  public static fromSystemImageSync(name: string): ImageSource | null {
    return ImageSource.fromResourceSync(name);
  }

  public static fromSystemImage(name: string): Promise<ImageSource | null> {
    return ImageSource.fromResource(name);
  }

  public static fromDataSync(data: unknown): ImageSource | null {
    if (data === null || data === undefined) {
      return null;
    }

    const bytes = toUint8Array(data);
    if (bytes) {
      const g = getAndroidGlobals();
      const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
      if (nsImageHelper && typeof nsImageHelper.decodeBytesDirect === 'function') {
        const contiguous =
          bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
            ? bytes
            : bytes.slice();
        const bitmap = nsImageHelper.decodeBytesDirect(
          contiguous.byteLength > 0 ? contiguous : null,
          contiguous.byteLength,
        );
        if (bitmap) {
          return new ImageSource(bitmap);
        }
      } else {
        const bitmapFactory = g.android?.graphics?.BitmapFactory;
        if (bitmapFactory && typeof bitmapFactory.decodeByteArray === 'function') {
          const bitmap = bitmapFactory.decodeByteArray(bytes, 0, bytes.length);
          if (bitmap) {
            return new ImageSource(bitmap);
          }
        }
      }

      const dims = parseImageDimensions(bytes);
      if (!dims) {
        return null;
      }
      const source = new ImageSource();
      source._setHeadlessImage(bytes, dims.width, dims.height, dims.format);
      return source;
    }

    // Android Java InputStream fallback
    const bitmapFactory = getAndroidGlobals().android?.graphics?.BitmapFactory;
    if (bitmapFactory && typeof bitmapFactory.decodeStream === 'function') {
      const bitmap = bitmapFactory.decodeStream(data);
      return bitmap ? new ImageSource(bitmap) : null;
    }

    return null;
  }

  public static fromData(data: unknown): Promise<ImageSource | null> {
    return Promise.resolve(ImageSource.fromDataSync(data));
  }

  public static fromBase64Sync(source: string): ImageSource | null {
    if (typeof source !== 'string') {
      return null;
    }

    const g = getAndroidGlobals();
    const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
    if (nsImageHelper && typeof nsImageHelper.decodeBase64 === 'function') {
      try {
        const bitmap = nsImageHelper.decodeBase64(source);
        if (bitmap) {
          return new ImageSource(bitmap);
        }
      } catch {
        // Fall through to headless decoder
      }
    } else {
      const androidBase64 = g.android?.util?.Base64;
      const bitmapFactory = g.android?.graphics?.BitmapFactory;
      if (
        androidBase64 &&
        bitmapFactory &&
        typeof androidBase64.decode === 'function' &&
        typeof bitmapFactory.decodeByteArray === 'function'
      ) {
        try {
          const nativeBytes = androidBase64.decode(source, androidBase64.DEFAULT);
          const bitmap = bitmapFactory.decodeByteArray(nativeBytes, 0, nativeBytes.length);
          if (bitmap) {
            return new ImageSource(bitmap);
          }
        } catch {
          // Fall through to headless decoder
        }
      }
    }

    const bytes = decodeBase64(source);
    if (!bytes) {
      return null;
    }
    return ImageSource.fromDataSync(bytes);
  }

  public static fromBase64(source: string): Promise<ImageSource | null> {
    return Promise.resolve(ImageSource.fromBase64Sync(source));
  }

  public static fromFontIconCodeSync(
    source: string,
    font?: { fontSize?: number; getAndroidTypeface?: () => unknown } | null,
    color?: Color | null,
  ): ImageSource | null {
    if (typeof source !== 'string' || source.length === 0) {
      return null;
    }

    const g = getAndroidGlobals() as AndroidImageGlobals & {
      android?: {
        graphics?: {
          Paint?: new () => {
            setTypeface?(tf: unknown): void;
            setAntiAlias?(aa: boolean): void;
            setColor?(argb: number): void;
            setTextSize?(size: number): void;
            getTextBounds?(text: string, start: number, end: number, bounds: unknown): void;
          };
          Rect?: new () => {
            left: number;
            top: number;
            width(): number;
            height(): number;
          };
          Canvas?: new (bitmap: AndroidBitmapLike) => {
            drawText(text: string, x: number, y: number, paint: unknown): void;
          };
        };
      };
    };

    const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
    if (nsImageHelper && typeof nsImageHelper.renderFontIcon === 'function') {
      try {
        const typeface =
          typeof font?.getAndroidTypeface === 'function' ? font.getAndroidTypeface() : null;
        const rawFontSize = font?.fontSize;
        const fontSizePx =
          typeof rawFontSize === 'number' && Number.isFinite(rawFontSize) && rawFontSize > 0
            ? rawFontSize
            : 0;
        const colorArgb = color
          ? ((color as unknown as { android?: number }).android ?? (color.argb | 0))
          : -16777216;
        const bitmap = nsImageHelper.renderFontIcon(source, typeface, fontSizePx, colorArgb);
        if (bitmap) {
          return new ImageSource(bitmap);
        }
      } catch {
        // Fall through to headless PNG synthesis
      }
    }

    const Paint = g.android?.graphics?.Paint;
    const Rect = g.android?.graphics?.Rect;
    const Canvas = g.android?.graphics?.Canvas;
    const Bitmap = g.android?.graphics?.Bitmap;
    if (
      Paint &&
      Rect &&
      Canvas &&
      typeof Bitmap?.createBitmap === 'function' &&
      Bitmap.Config?.ARGB_8888 !== undefined
    ) {
      try {
        const paint = new Paint();
        if (typeof font?.getAndroidTypeface === 'function') {
          paint.setTypeface?.(font.getAndroidTypeface());
        }
        paint.setAntiAlias?.(true);
        if (color) {
          const androidColor =
            (color as unknown as { android?: number }).android ?? (color.argb | 0);
          paint.setColor?.(androidColor);
        }
        const rawFontSize = font?.fontSize;
        if (typeof rawFontSize === 'number' && Number.isFinite(rawFontSize) && rawFontSize > 0) {
          paint.setTextSize?.(rawFontSize);
        }
        const bounds = new Rect();
        paint.getTextBounds?.(source, 0, source.length, bounds);
        const padding = 1;
        const textWidth = bounds.width() + padding * 2;
        const textHeight = bounds.height() + padding * 2;
        if (textWidth > 0 && textHeight > 0) {
          const bitmap = Bitmap.createBitmap(textWidth, textHeight, Bitmap.Config.ARGB_8888);
          const canvas = new Canvas(bitmap);
          canvas.drawText(source, -bounds.left + padding, -bounds.top + padding, paint);
          return new ImageSource(bitmap);
        }
      } catch {
        // Fall through to headless PNG synthesis
      }
    }

    const rawSize = font?.fontSize;
    const size =
      typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0
        ? Math.max(1, Math.round(rawSize))
        : 16;
    const img = new ImageSource();
    img._setHeadlessImage(encodeMinimalPng(size, size), size, size, 'png');
    return img;
  }

  // ---- Instance loader methods (legacy compatibility) ---------------------

  public fromAsset(asset: ImageAssetLike): Promise<ImageSource> {
    return ImageSource.fromAsset(asset).then((imgSource) => {
      this._copyFrom(imgSource);
      return this;
    });
  }

  public loadFromResource(name: string): boolean {
    return this._copyFrom(ImageSource.fromResourceSync(name));
  }

  public fromResource(name: string): Promise<boolean> {
    return Promise.resolve(this.loadFromResource(name));
  }

  public loadFromFile(filePath: string): boolean {
    return this._copyFrom(ImageSource.fromFileSync(filePath));
  }

  public fromFile(filePath: string): Promise<boolean> {
    return Promise.resolve(this.loadFromFile(filePath));
  }

  public loadFromData(data: unknown): boolean {
    return this._copyFrom(ImageSource.fromDataSync(data));
  }

  public fromData(data: unknown): Promise<boolean> {
    return Promise.resolve(this.loadFromData(data));
  }

  public loadFromBase64(source: string): boolean {
    return this._copyFrom(ImageSource.fromBase64Sync(source));
  }

  public fromBase64(source: string): Promise<boolean> {
    return Promise.resolve(this.loadFromBase64(source));
  }

  public loadFromFontIconCode(
    source: string,
    font?: { fontSize?: number } | null,
    color?: Color | null,
  ): boolean {
    return this._copyFrom(ImageSource.fromFontIconCodeSync(source, font, color));
  }

  // ---- Native source accessors --------------------------------------------

  public getNativeSource(): unknown {
    return this.android ?? this.ios;
  }

  public setNativeSource(source: unknown): void {
    if (source === null || source === undefined) {
      this.android = undefined;
      this.ios = undefined;
      this._bytes = undefined;
      this._format = undefined;
      this._width = NaN;
      this._height = NaN;
      return;
    }

    if (source instanceof ImageSource) {
      this._copyFrom(source);
      return;
    }

    const g = getAndroidGlobals();
    const AndroidBitmap = g.android?.graphics?.Bitmap;
    const AndroidDrawable = g.android?.graphics?.drawable?.Drawable;

    const assignAndroidBitmap = (bmp: AndroidBitmapLike): void => {
      this.android = bmp;
      this.ios = undefined;
      this._bytes = undefined;
      this._format = undefined;
      this._width = typeof bmp.getWidth === 'function' ? Number(bmp.getWidth()) : NaN;
      this._height = typeof bmp.getHeight === 'function' ? Number(bmp.getHeight()) : NaN;
    };

    if (AndroidBitmap && source instanceof AndroidBitmap) {
      assignAndroidBitmap(source as AndroidBitmapLike);
      return;
    }

    if (AndroidDrawable && source instanceof AndroidDrawable) {
      const utils = g.org?.nativescript?.widgets?.Utils;
      if (typeof utils?.getBitmapFromDrawable === 'function') {
        assignAndroidBitmap(utils.getBitmapFromDrawable(source));
        return;
      }
      const maybeBitmapDrawable = source as { getBitmap?(): AndroidBitmapLike };
      if (typeof maybeBitmapDrawable.getBitmap === 'function') {
        assignAndroidBitmap(maybeBitmapDrawable.getBitmap());
        return;
      }
    }

    if (isAndroidBitmapLike(source)) {
      assignAndroidBitmap(source);
      return;
    }

    if (
      typeof source === 'object' &&
      'size' in source &&
      typeof (source as { size?: { width?: unknown; height?: unknown } }).size?.width === 'number'
    ) {
      const iosObj = source as { size: { width: number; height?: number } };
      this.ios = source;
      this.android = undefined;
      this._bytes = undefined;
      this._format = undefined;
      this._width = iosObj.size.width;
      this._height = typeof iosObj.size.height === 'number' ? iosObj.size.height : NaN;
      return;
    }

    const bytes = toUint8Array(source);
    if (bytes) {
      const decoded = ImageSource.fromDataSync(bytes);
      if (decoded) {
        this._copyFrom(decoded);
        return;
      }
    }

    throw new Error(
      'The method setNativeSource() expects an android.graphics.Bitmap or android.graphics.drawable.Drawable instance.',
    );
  }

  // ---- Serialization & transformation -------------------------------------

  private _encodeHeadlessBytes(format: ImageFormat): Uint8Array | null {
    if (
      !this._hasImageData() ||
      Number.isNaN(this.width) ||
      Number.isNaN(this.height) ||
      this.width <= 0 ||
      this.height <= 0
    ) {
      return null;
    }
    const target = normalizeFormat(format);
    if (this._bytes && this._format === target) {
      return this._bytes.slice();
    }
    return target === 'jpeg'
      ? encodeMinimalJpeg(this.width, this.height)
      : encodeMinimalPng(this.width, this.height);
  }

  public saveToFile(filePath: string, format: ImageFormat, quality = 100): boolean {
    const resolved = resolveImageFilePath(filePath);
    if (!resolved || Folder.exists(resolved)) {
      return false;
    }

    const clampedQuality = Math.max(0, Math.min(100, Number.isFinite(quality) ? quality : 100));

    const g = getAndroidGlobals();
    const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
    if (this.android && nsImageHelper && typeof nsImageHelper.saveBitmap === 'function') {
      return Boolean(nsImageHelper.saveBitmap(this.android, resolved, format, clampedQuality));
    }
    if (
      this.android &&
      typeof this.android.compress === 'function' &&
      g.java?.io?.BufferedOutputStream &&
      g.java?.io?.FileOutputStream
    ) {
      const targetFormat = getTargetAndroidFormat(format);
      const outputStream = new g.java.io.BufferedOutputStream(
        new g.java.io.FileOutputStream(resolved),
      );
      try {
        return this.android.compress(targetFormat, clampedQuality, outputStream);
      } finally {
        outputStream.close();
      }
    }

    const bytes = this._encodeHeadlessBytes(format);
    if (!bytes) {
      return false;
    }
    try {
      const file = File.fromPath(resolved);
      file.writeSync(bytes);
      return true;
    } catch {
      return false;
    }
  }

  public saveToFileAsync(
    filePath: string,
    format: ImageFormat,
    quality = 100,
  ): Promise<boolean> {
    return Promise.resolve(this.saveToFile(filePath, format, quality));
  }

  public toBase64String(format: ImageFormat, quality = 100): string | null {
    const clampedQuality = Math.max(0, Math.min(100, Number.isFinite(quality) ? quality : 100));
    const g = getAndroidGlobals();
    const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
    if (this.android && nsImageHelper && typeof nsImageHelper.bitmapToBase64 === 'function') {
      return String(nsImageHelper.bitmapToBase64(this.android, format, clampedQuality));
    }
    if (
      this.android &&
      typeof this.android.compress === 'function' &&
      g.java?.io?.ByteArrayOutputStream &&
      g.android?.util?.Base64OutputStream &&
      g.android?.util?.Base64
    ) {
      const targetFormat = getTargetAndroidFormat(format);
      const outputStream = new g.java.io.ByteArrayOutputStream();
      const base64Stream = new g.android.util.Base64OutputStream(
        outputStream,
        g.android.util.Base64.NO_WRAP,
      );
      try {
        this.android.compress(targetFormat, clampedQuality, base64Stream);
      } finally {
        base64Stream.close();
        outputStream.close();
      }
      return outputStream.toString();
    }

    const bytes = this._encodeHeadlessBytes(format);
    if (!bytes) {
      return null;
    }
    return encodeBase64(bytes);
  }

  public toBase64StringAsync(format: ImageFormat, quality = 100): Promise<string | null> {
    return Promise.resolve(this.toBase64String(format, quality));
  }

  public resize(maxSize: number, options?: boolean | ResizeOptions): ImageSource {
    if (Number.isNaN(this.width) || Number.isNaN(this.height)) {
      throw new Error('Cannot resize an empty ImageSource.');
    }
    const dim = getScaledDimensions(this.width, this.height, maxSize);
    const filter = typeof options === 'boolean' ? options : Boolean(options?.filter);
    return this._createResizedExact(dim.width, dim.height, filter);
  }

  public resizeAsync(maxSize: number, options?: boolean | ResizeOptions): Promise<ImageSource> {
    return Promise.resolve(this.resize(maxSize, options));
  }
}

// ---------------------------------------------------------------------------
// Deprecated top-level helper exports (legacy @nativescript/core parity)
// ---------------------------------------------------------------------------

export function fromAsset(asset: ImageAssetLike): Promise<ImageSource> {
  return ImageSource.fromAsset(asset);
}

export function fromResource(name: string): ImageSource | null {
  return ImageSource.fromResourceSync(name);
}

export function fromFile(filePath: string): ImageSource | null {
  return ImageSource.fromFileSync(filePath);
}

export function fromData(data: unknown): ImageSource | null {
  return ImageSource.fromDataSync(data);
}

export function fromFontIconCode(
  source: string,
  font?: { fontSize?: number } | null,
  color?: Color | null,
): ImageSource | null {
  return ImageSource.fromFontIconCodeSync(source, font, color);
}

export function fromBase64(source: string): ImageSource | null {
  return ImageSource.fromBase64Sync(source);
}

export function fromNativeSource(nativeSource: unknown): ImageSource {
  return new ImageSource(nativeSource);
}

export function fromUrl(url: string): Promise<ImageSource> {
  return ImageSource.fromUrl(url);
}

export function fromFileOrResource(filePath: string): ImageSource | null {
  return ImageSource.fromFileOrResourceSync(filePath);
}
