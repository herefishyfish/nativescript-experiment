import { knownFolders, path as fsPath } from './file-system/index.js';
import type { ImageDimensions, ImageFormat } from './image-source-types.js';
import { FILE_PREFIX } from './utils/index.js';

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
    const c2 =
      i + 2 < cleaned.length && cleaned[i + 2] !== '='
        ? (BASE64_LOOKUP[cleaned.charCodeAt(i + 2)] ?? 0)
        : 0;
    const c3 =
      i + 3 < cleaned.length && cleaned[i + 3] !== '='
        ? (BASE64_LOOKUP[cleaned.charCodeAt(i + 3)] ?? 0)
        : 0;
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

export function encodeMinimalPng(width: number, height: number): Uint8Array {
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

export function encodeMinimalJpeg(width: number, height: number): Uint8Array {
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
// Scaling & byte conversion helpers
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

export function toUint8Array(data: unknown): Uint8Array | null {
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

export function normalizeFormat(format: ImageFormat): 'png' | 'jpeg' {
  return format === 'jpeg' || format === 'jpg' ? 'jpeg' : 'png';
}

interface NodeFsReadLike {
  existsSync(p: string): boolean;
  statSync(p: string): { isFile(): boolean };
  readFileSync(p: string): Uint8Array;
}

export function readRealHostFileBytes(filePath: string): Uint8Array | null {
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
