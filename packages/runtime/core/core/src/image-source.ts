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

import type { Color } from './color/index.js';
import { File, Folder, knownFolders, path as fsPath } from './file-system/index.js';
import {
  androidBitmapToBase64,
  decodeAndroidBase64,
  decodeAndroidBytes,
  decodeAndroidFile,
  decodeAndroidStream,
  fetchAndroidImageBitmap,
  loadAndroidResourceNative,
  renderAndroidFontIcon,
  saveAndroidBitmapToFile,
} from './image-source-android.js';
import {
  decodeBase64,
  encodeBase64,
  encodeMinimalJpeg,
  encodeMinimalPng,
  getScaledDimensions,
  normalizeFormat,
  parseImageDimensions,
  readRealHostFileBytes,
  resolveImageFilePath,
  toUint8Array,
} from './image-source-codecs.js';
import {
  getAndroidGlobals,
  isAndroidBitmapLike,
  type AndroidBitmapLike,
  type DetectedImageFormat,
  type ImageAssetLike,
  type ImageDimensions,
  type ImageFormat,
  type iosSymbolScaleType,
  type ResizeOptions,
} from './image-source-types.js';
import { RESOURCE_PREFIX, isFileOrResourcePath } from './utils/index.js';

export {
  decodeBase64,
  encodeBase64,
  getScaledDimensions,
  isFileOrResourcePath,
  parseImageDimensions,
  resolveImageFilePath,
  type AndroidBitmapLike,
  type DetectedImageFormat,
  type ImageAssetLike,
  type ImageDimensions,
  type ImageFormat,
  type iosSymbolScaleType,
  type ResizeOptions,
};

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

const RESOURCE_EXTENSIONS = ['', '.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;

function tryLoadCandidateFile(candidate: string): ImageSource | null {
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
  return null;
}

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

    const androidPromise = fetchAndroidImageBitmap(url, ImageSource._pendingHttpCallbacks);
    if (androidPromise) {
      return androidPromise.then((bitmap) => new ImageSource(bitmap));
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

    const nativeRes = loadAndroidResourceNative(cleanName);
    if (nativeRes) {
      return new ImageSource(nativeRes);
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
        const loaded = tryLoadCandidateFile(fsPath.join(extraDir, `${cleanName}${ext}`));
        if (loaded) {
          return loaded;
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
        const loaded = tryLoadCandidateFile(candidate);
        if (loaded) {
          return loaded;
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

    const androidDecoded = decodeAndroidFile(resolved);
    if (androidDecoded) {
      const result = new ImageSource(androidDecoded.bitmap);
      result.rotationAngle = androidDecoded.rotationAngle;
      return result;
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
      const bitmap = decodeAndroidBytes(bytes);
      if (bitmap) {
        return new ImageSource(bitmap);
      }

      const dims = parseImageDimensions(bytes);
      if (!dims) {
        return null;
      }
      const source = new ImageSource();
      source._setHeadlessImage(bytes, dims.width, dims.height, dims.format);
      return source;
    }

    const streamBitmap = decodeAndroidStream(data);
    return streamBitmap ? new ImageSource(streamBitmap) : null;
  }

  public static fromData(data: unknown): Promise<ImageSource | null> {
    return Promise.resolve(ImageSource.fromDataSync(data));
  }

  public static fromBase64Sync(source: string): ImageSource | null {
    if (typeof source !== 'string') {
      return null;
    }

    const androidBitmap = decodeAndroidBase64(source);
    if (androidBitmap) {
      return new ImageSource(androidBitmap);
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

    const androidBitmap = renderAndroidFontIcon(source, font, color);
    if (androidBitmap) {
      return new ImageSource(androidBitmap);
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
      assignAndroidBitmap(source);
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

    if (this.android) {
      const saved = saveAndroidBitmapToFile(this.android, resolved, format, clampedQuality);
      if (saved !== undefined) {
        return saved;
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
    if (this.android) {
      const encoded = androidBitmapToBase64(this.android, format, clampedQuality);
      if (encoded !== undefined) {
        return encoded;
      }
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
