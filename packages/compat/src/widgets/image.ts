import { loadRegisteredModule } from '../builder/module-name-resolver.js';
import { CompatWidgetOpcode, parseColorToRgba } from '../kernel-host.js';
import { getAndroidImageHelper } from '../layouts/android-legacy.js';
import { StackLayout, colorToAndroidArgb, getAndroidNamespace } from '../layouts/index.js';
import { CssProperty, Property, booleanConverter } from '../properties.js';
import { StandardSabOpcode, StandardWidgetProp, markSabBuiltin } from '../sab-android.js';
import { View, resolveDimensionPx } from '../view.js';
import {
  ImageWidgetProp,
  mapAndroidScaleType,
  mapImageStretch,
  type CompatColorValue,
  type ImageLoadModeValue,
  type ImageStretchValue,
} from './shared.js';

/* ============================================================================
 * Image & ScrollView
 * ============================================================================ */

export interface ImageSourceLike {
  readonly width: number;
  readonly height: number;
  android?: unknown;
  ios?: unknown;
}

function decodeBase64ToBytes(raw: string): Uint8Array | null {
  let cleaned = raw.trim();
  const commaIdx = cleaned.indexOf(',');
  if (cleaned.startsWith('data:') && commaIdx !== -1) {
    cleaned = cleaned.slice(commaIdx + 1);
  }
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned) {
    return null;
  }
  if (typeof Buffer !== 'undefined') {
    try {
      const buf = Buffer.from(cleaned, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    } catch {
      return null;
    }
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
  return null;
}

function parseImageHeaderDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length >= 24) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    ) {
      const width =
        ((bytes[16]! << 24) | (bytes[17]! << 16) | (bytes[18]! << 8) | bytes[19]!) >>> 0;
      const height =
        ((bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]!) >>> 0;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
  }

  // GIF87a / GIF89a
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    const width = (bytes[6]! | (bytes[7]! << 8)) >>> 0;
    const height = (bytes[8]! | (bytes[9]! << 8)) >>> 0;
    if (width > 0 && height > 0) {
      return { width, height };
    }
  }

  // JPEG SOF markers
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) {
        offset++;
      }
      if (offset >= bytes.length) break;
      const marker = bytes[offset++]!;
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (offset + 1 >= bytes.length) break;
      const segLen = ((bytes[offset]! << 8) | bytes[offset + 1]!) >>> 0;
      if (segLen < 2) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= bytes.length) {
        const height = ((bytes[offset + 3]! << 8) | bytes[offset + 4]!) >>> 0;
        const width = ((bytes[offset + 5]! << 8) | bytes[offset + 6]!) >>> 0;
        if (width > 0 && height > 0) {
          return { width, height };
        }
        return null;
      }
      offset += segLen;
    }
  }

  // WebP (RIFF....WEBP)
  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x20) {
      const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
      const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    } else if (
      bytes[12] === 0x56 &&
      bytes[13] === 0x50 &&
      bytes[14] === 0x38 &&
      bytes[15] === 0x4c &&
      bytes[20] === 0x2f
    ) {
      const bits =
        (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>> 0;
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    } else if (
      bytes[12] === 0x56 &&
      bytes[13] === 0x50 &&
      bytes[14] === 0x38 &&
      bytes[15] === 0x58
    ) {
      const width = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
      const height = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
  }

  return null;
}

function tryReadNodeFileBytes(filePath: string): Uint8Array | null {
  try {
    const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => any } }).process;
    const fs = proc?.getBuiltinModule?.('node:fs');
    if (fs && typeof fs.existsSync === 'function' && fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (buf && typeof buf.byteLength === 'number') {
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
      }
    }
  } catch {
    // Ignore when running outside Node or file is inaccessible
  }
  return null;
}

function tryLoadImageBytesFromGlobal(cleanPath: string): Uint8Array | ImageSourceLike | null {
  const extractImage = (loaded: unknown): Uint8Array | ImageSourceLike | null => {
    if (loaded instanceof Uint8Array) {
      return loaded;
    }
    if (loaded instanceof ArrayBuffer) {
      return new Uint8Array(loaded);
    }
    if (ArrayBuffer.isView(loaded)) {
      return new Uint8Array(loaded.buffer, loaded.byteOffset, loaded.byteLength).slice();
    }
    if (
      loaded &&
      typeof loaded === 'object' &&
      typeof (loaded as ImageSourceLike).width === 'number' &&
      typeof (loaded as ImageSourceLike).height === 'number'
    ) {
      return loaded as ImageSourceLike;
    }
    return null;
  };

  const candidates = [cleanPath, `./${cleanPath}`];
  for (const candidate of candidates) {
    try {
      const fromRegistered = extractImage(loadRegisteredModule(candidate));
      if (fromRegistered) {
        return fromRegistered;
      }
    } catch {
      // Ignore loader misses
    }
  }

  const g = globalThis as {
    loadModule?: (name: string, isExtension?: boolean) => unknown;
    moduleExists?: (name: string) => boolean;
  };
  if (typeof g.loadModule === 'function') {
    for (const candidate of candidates) {
      if (typeof g.moduleExists === 'function' && !g.moduleExists(candidate)) {
        continue;
      }
      try {
        const fromGlobal = extractImage(g.loadModule(candidate, true));
        if (fromGlobal) {
          return fromGlobal;
        }
      } catch {
        // Ignore loader misses
      }
    }
  }
  return null;
}

export const srcProperty = new Property<Image, any>({
  name: 'src',
  defaultValue: undefined,
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._createImageSourceFromSrc(newValue);
  },
});

export const imageSourceProperty = new Property<Image, ImageSourceLike | null | undefined>({
  name: 'imageSource',
  defaultValue: undefined,
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    if (newValue && Number.isFinite(newValue.width) && Number.isFinite(newValue.height)) {
      target._setIntrinsicImageSize(newValue.width, newValue.height);
    } else if (!newValue) {
      target._setIntrinsicImageSize(0, 0);
    }
  },
});

export const isLoadingProperty = new Property<Image, boolean>({
  name: 'isLoading',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const stretchProperty = new Property<Image, ImageStretchValue>({
  name: 'stretch',
  defaultValue: 'aspectFit',
  affectsLayout: true,
});

export const tintColorProperty = new CssProperty<Image, string | number | CompatColorValue | undefined>({
  name: 'tintColor',
  cssName: 'tint-color',
  defaultValue: undefined,
});

export const loadModeProperty = new Property<Image, ImageLoadModeValue>({
  name: 'loadMode',
  defaultValue: 'sync',
});

export class Image extends View {
  declare src: any;
  declare imageSource: ImageSourceLike | null | undefined;
  declare isLoading: boolean;
  declare stretch: ImageStretchValue;
  declare tintColor: string | number | CompatColorValue | undefined;
  declare loadMode: ImageLoadModeValue;

  decodeWidth = 0;
  decodeHeight = 0;
  useCache = true;

  override _widgetOpcode: number = CompatWidgetOpcode.IMAGE;

  private _intrinsicWidth = 0;
  private _intrinsicHeight = 0;
  private _loadToken = 0;

  /** @internal */
  _setIntrinsicImageSize(width: number, height: number): void {
    this._intrinsicWidth = Number.isFinite(width) && width > 0 ? width : 0;
    this._intrinsicHeight = Number.isFinite(height) && height > 0 ? height : 0;
  }

  private _resolveDimensionsForSrc(src: string): { width: number; height: number } | null {
    const trimmed = src.trim();
    if (!trimmed) {
      return null;
    }

    if (trimmed.startsWith('data:')) {
      const bytes = decodeBase64ToBytes(trimmed);
      if (bytes) {
        return parseImageHeaderDimensions(bytes) ?? { width: 1, height: 1 };
      }
      return null;
    }

    if (trimmed.startsWith('res://')) {
      const resName = trimmed.slice('res://'.length).trim();
      const loaded = resName ? tryLoadImageBytesFromGlobal(resName) : null;
      if (loaded instanceof Uint8Array) {
        return parseImageHeaderDimensions(loaded) ?? { width: 48, height: 48 };
      }
      if (loaded && typeof loaded === 'object') {
        return { width: loaded.width, height: loaded.height };
      }
      // Resource icon/drawable intrinsic size fallback when running headlessly
      return resName ? { width: 48, height: 48 } : null;
    }

    if (trimmed.startsWith('font://')) {
      const fs = typeof this.fontSize === 'number' && this.fontSize > 0 ? this.fontSize : 16;
      return { width: fs, height: fs };
    }

    const cleanRel = trimmed.startsWith('~/')
      ? trimmed.slice(2)
      : trimmed.startsWith('./')
        ? trimmed.slice(2)
        : trimmed;
    const fromGlobal = tryLoadImageBytesFromGlobal(cleanRel);
    if (fromGlobal instanceof Uint8Array) {
      return parseImageHeaderDimensions(fromGlobal);
    }
    if (fromGlobal && typeof fromGlobal === 'object') {
      return { width: fromGlobal.width, height: fromGlobal.height };
    }

    let diskPath = trimmed;
    if (diskPath.startsWith('file://')) {
      diskPath = diskPath.slice('file://'.length);
      if (/^\/[A-Za-z]:\//.test(diskPath)) {
        diskPath = diskPath.slice(1);
      }
    } else if (diskPath.startsWith('~/')) {
      diskPath = diskPath.slice(2);
    }
    const bytes = tryReadNodeFileBytes(diskPath);
    if (bytes) {
      return parseImageHeaderDimensions(bytes);
    }
    return null;
  }

  /** @internal */
  _createImageSourceFromSrc(value: unknown): void {
    const token = ++this._loadToken;

    if (value === null || value === undefined || value === '') {
      this.imageSource = null;
      this._setIntrinsicImageSize(0, 0);
      this.isLoading = false;
      return;
    }

    if (typeof value === 'object') {
      const srcObj = value as ImageSourceLike;
      if (typeof srcObj.width === 'number' && typeof srcObj.height === 'number') {
        this.imageSource = srcObj;
        this._setIntrinsicImageSize(srcObj.width, srcObj.height);
      }
      this.isLoading = false;
      return;
    }

    if (typeof value !== 'string') {
      this.isLoading = false;
      return;
    }

    const src = value.trim();
    if (!src) {
      this.imageSource = null;
      this._setIntrinsicImageSize(0, 0);
      this.isLoading = false;
      return;
    }

    const isHttpUrl = /^https?:\/\//i.test(src);
    // On Android (SAB or native context), let native NsStandardBackend / NsHttpHelper load http(s):// ONCE
    // instead of firing a duplicate JS fetch()!
    if (isHttpUrl && (this._sabNodeId !== 0 || this._context != null || getAndroidNamespace() !== null)) {
      this.isLoading = false;
      return;
    }
    const shouldLoadAsync = this.loadMode === 'async' || isHttpUrl;

    if (shouldLoadAsync) {
      this.isLoading = true;

      const finish = (dims: { width: number; height: number } | null): void => {
        if (this._loadToken !== token) {
          return;
        }
        if (dims && dims.width > 0 && dims.height > 0) {
          this.imageSource = { width: dims.width, height: dims.height };
          this._setIntrinsicImageSize(dims.width, dims.height);
        } else {
          this._setIntrinsicImageSize(0, 0);
        }
        this.requestLayout();
        this.isLoading = false;
      };

      if (isHttpUrl && typeof globalThis.fetch === 'function') {
        const controller =
          typeof AbortController !== 'undefined' ? new AbortController() : undefined;
        const timer = controller ? setTimeout(() => controller.abort(), 350) : undefined;
        globalThis
          .fetch(src, controller ? { signal: controller.signal } : undefined)
          .then(async (res) => {
            if (!res.ok) return null;
            const buf = await res.arrayBuffer();
            return parseImageHeaderDimensions(new Uint8Array(buf));
          })
          .catch(() => null)
          .then((dims) => {
            if (timer !== undefined) clearTimeout(timer);
            finish(dims);
          });
      } else {
        Promise.resolve().then(() => {
          if (this._loadToken !== token) {
            return;
          }
          const dims = this._resolveDimensionsForSrc(src);
          finish(dims);
        });
      }
      return;
    }

    // Synchronous load mode
    const dims = this._resolveDimensionsForSrc(src);
    if (dims && dims.width > 0 && dims.height > 0) {
      this.imageSource = { width: dims.width, height: dims.height };
      this._setIntrinsicImageSize(dims.width, dims.height);
    }
    this.isLoading = false;
  }

  protected override _measureContent(
    availW: number,
    availH: number,
  ): { width: number; height: number } {
    const srcW =
      this.imageSource && Number.isFinite(this.imageSource.width) && this.imageSource.width > 0
        ? this.imageSource.width
        : this._intrinsicWidth;
    const srcH =
      this.imageSource && Number.isFinite(this.imageSource.height) && this.imageSource.height > 0
        ? this.imageSource.height
        : this._intrinsicHeight;

    if (srcW <= 0 || srcH <= 0) {
      return super._measureContent(availW, availH);
    }

    const stretch = (this.stretch ?? 'aspectFit').trim().toLowerCase();
    const hasW = Number.isFinite(availW) && availW >= 0;
    const hasH = Number.isFinite(availH) && availH >= 0;

    if (stretch === 'none') {
      return { width: Math.round(srcW), height: Math.round(srcH) };
    }

    if (stretch === 'fill') {
      return {
        width: Math.round(hasW ? availW : srcW),
        height: Math.round(hasH ? availH : srcH),
      };
    }

    if (stretch === 'aspectfill') {
      if (hasW && hasH) {
        const scale = Math.max(availW / srcW, availH / srcH);
        return {
          width: Math.round(Math.min(availW, srcW * scale)),
          height: Math.round(Math.min(availH, srcH * scale)),
        };
      }
      if (hasW) {
        const scale = availW / srcW;
        return { width: Math.round(availW), height: Math.round(srcH * scale) };
      }
      if (hasH) {
        const scale = availH / srcH;
        return { width: Math.round(srcW * scale), height: Math.round(availH) };
      }
      return { width: Math.round(srcW), height: Math.round(srcH) };
    }

    // Default: 'aspectFit'
    if (hasW && hasH) {
      const scale = Math.min(availW / srcW, availH / srcH);
      return {
        width: Math.round(srcW * scale),
        height: Math.round(srcH * scale),
      };
    }
    if (hasW) {
      const scale = availW / srcW;
      return {
        width: Math.round(availW),
        height: Math.round(srcH * scale),
      };
    }
    if (hasH) {
      const scale = availH / srcH;
      return {
        width: Math.round(srcW * scale),
        height: Math.round(availH),
      };
    }
    return { width: Math.round(srcW), height: Math.round(srcH) };
  }

  private _computeFallbackMeasure(): { width: number; height: number } {
    let availW = Number.NaN;
    let availH = Number.NaN;
    const parent = this.parent;
    if (parent instanceof View) {
      const parentW =
        parent.getMeasuredWidth() || resolveDimensionPx(parent.width, Number.NaN) || Number.NaN;
      const parentH =
        parent.getMeasuredHeight() || resolveDimensionPx(parent.height, Number.NaN) || Number.NaN;
      const padX = parent.paddingLeft + parent.paddingRight;
      const padY = parent.paddingTop + parent.paddingBottom;
      if (parent instanceof StackLayout) {
        if (parent.orientation === 'horizontal') {
          availH = Number.isFinite(parentH)
            ? Math.max(0, parentH - padY - this.marginTop - this.marginBottom)
            : Number.NaN;
        } else {
          availW = Number.isFinite(parentW)
            ? Math.max(0, parentW - padX - this.marginLeft - this.marginRight)
            : Number.NaN;
        }
      } else {
        if (Number.isFinite(parentW)) {
          availW = Math.max(0, parentW - padX - this.marginLeft - this.marginRight);
        }
        if (Number.isFinite(parentH)) {
          availH = Math.max(0, parentH - padY - this.marginTop - this.marginBottom);
        }
      }
    }
    return this._measure(availW, availH);
  }

  override getMeasuredWidth(): number {
    const w = super.getMeasuredWidth();
    if (w === 0 && this.kernelHost === null && !this.isLayoutValid) {
      return this._computeFallbackMeasure().width;
    }
    return w;
  }

  override getMeasuredHeight(): number {
    const h = super.getMeasuredHeight();
    if (h === 0 && this.kernelHost === null && !this.isLayoutValid) {
      return this._computeFallbackMeasure().height;
    }
    return h;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidNamespace()?.widget?.ImageView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  [srcProperty.setNative](value: unknown): void {
    const strVal = typeof value === 'string' ? value : '';
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetStringProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.SRC,
        strVal,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetStr(
        this._sabNodeId,
        StandardSabOpcode.IMAGE,
        StandardWidgetProp.IMAGE_SRC,
        strVal,
      );
      return;
    }
    const native = this.nativeViewProtected as
      | {
          setImageURI?: (uri: unknown) => void;
          setImageDrawable?: (d: unknown) => void;
          setImageResource?: (id: number) => void;
          getContext?: () => any;
        }
      | undefined;
    if (native && strVal) {
      const g = globalThis as Record<string, any>;
      if (strVal.startsWith('res://')) {
        const resName = strVal.slice('res://'.length).trim();
        const imgHelper = getAndroidImageHelper();
        if (resName && imgHelper && typeof imgHelper.loadResourceInto === 'function') {
          imgHelper.loadResourceInto(native, resName);
          return;
        }
        const ctx = native.getContext?.() ?? this._context;
        const res = ctx?.getResources?.();
        const pkg = ctx?.getPackageName?.();
        if (res && pkg && resName) {
          const id = Number(res.getIdentifier?.(resName, 'drawable', pkg)) || 0;
          if (id > 0) {
            const appCompatRes = g.androidx?.appcompat?.content?.res?.AppCompatResources;
            const drawable =
              appCompatRes && typeof appCompatRes.getDrawable === 'function'
                ? appCompatRes.getDrawable(ctx, id)
                : ctx.getDrawable?.(id);
            if (drawable && typeof native.setImageDrawable === 'function') {
              native.setImageDrawable(drawable);
              return;
            }
            if (typeof native.setImageResource === 'function') {
              native.setImageResource(id);
              return;
            }
          }
        }
        return;
      }
      if (/^https?:\/\//i.test(strVal) && typeof g.org?.nativescript?.experiment?.NsHttpHelper?.loadImageInto === 'function') {
        g.org.nativescript.experiment.NsHttpHelper.loadImageInto(native, strVal);
        return;
      }
      if (typeof native.setImageURI === 'function') {
        if (typeof g.android?.net?.Uri?.parse === 'function') {
          native.setImageURI(g.android.net.Uri.parse(strVal));
        } else {
          native.setImageURI(strVal);
        }
      }
    }
  }

  [imageSourceProperty.setNative](value: ImageSourceLike | null | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value?.android !== undefined && value?.android !== null) {
        const native = this.nativeViewProtected as
          | { setImageBitmap?: (bmp: unknown) => void }
          | undefined;
        native?.setImageBitmap?.(value.android);
        return;
      }
      if ((value === null || value === undefined) && !this.src && this._nativeView !== undefined) {
        const native = this._nativeView as { setImageBitmap?: (bmp: unknown) => void };
        native.setImageBitmap?.(null);
      }
      return;
    }
    const native = this._nativeView as
      | { setImageBitmap?: (bmp: unknown) => void }
      | undefined;
    if (!native || typeof native.setImageBitmap !== 'function') {
      return;
    }
    if (value?.android !== undefined && value?.android !== null) {
      native.setImageBitmap(value.android);
      return;
    }
    if ((value === null || value === undefined) && !this.src) {
      native.setImageBitmap(null);
    }
  }

  [stretchProperty.setNative](value: ImageStretchValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.STRETCH,
        mapImageStretch(value),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.IMAGE,
        StandardWidgetProp.IMAGE_STRETCH,
        mapImageStretch(value),
      );
      return;
    }
    const native = this._nativeView as { setScaleType?: (st: unknown) => void } | undefined;
    const scaleType = mapAndroidScaleType(value);
    if (native && typeof native.setScaleType === 'function' && scaleType !== undefined) {
      native.setScaleType(scaleType);
    }
  }

  [tintColorProperty.setNative](value: string | number | CompatColorValue | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const primitive =
        value && typeof value === 'object' && 'hex' in value ? value.hex : (value as string | number | undefined);
      this.kernelHost.setWidgetProp(
        this.nodeId,
        this._widgetOpcode,
        ImageWidgetProp.TINT_COLOR,
        parseColorToRgba(primitive),
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.IMAGE,
        StandardWidgetProp.IMAGE_TINT_COLOR,
        value === undefined ? 0 : colorToAndroidArgb(value),
      );
      return;
    }
    const native = this.nativeViewProtected as
      | { setColorFilter?: (...args: any[]) => void; clearColorFilter?: () => void }
      | undefined;
    if (!native) return;
    const imgHelper = getAndroidImageHelper();
    if (value === undefined || value === null || value === '') {
      if (imgHelper && typeof imgHelper.clearTint === 'function') {
        imgHelper.clearTint(native);
      } else {
        native.clearColorFilter?.();
      }
    } else {
      const argb =
        typeof value === 'object' && value !== null && 'argb' in value
          ? (value.argb | 0)
          : colorToAndroidArgb(value as string | number);
      if (imgHelper && typeof imgHelper.setTint === 'function') {
        imgHelper.setTint(native, argb);
      } else {
        const g = globalThis as Record<string, any>;
        const mode = g.android?.graphics?.PorterDuff?.Mode?.SRC_IN;
        if (mode !== undefined) {
          native.setColorFilter?.(argb, mode);
        } else {
          native.setColorFilter?.(argb);
        }
      }
    }
  }
}

srcProperty.register(Image);
imageSourceProperty.register(Image);
isLoadingProperty.register(Image);
stretchProperty.register(Image);
tintColorProperty.register(Image);
loadModeProperty.register(Image);
(Image.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.IMAGE;
markSabBuiltin(Image.prototype.createNativeView);
