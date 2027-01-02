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
  [key: string]: unknown;
}

export interface AndroidDrawableLike {
  getBitmap?(): AndroidBitmapLike;
  getIntrinsicWidth?(): number;
  getIntrinsicHeight?(): number;
  setBounds?(left: number, top: number, right: number, bottom: number): void;
  draw?(canvas: unknown): void;
}

export interface AndroidContextLike {
  getResources?(): {
    getIdentifier(name: string, defType: string, defPackage: string): number;
    getDrawable(id: number): AndroidDrawableLike | null;
  };
  getPackageName?(): string;
}

export interface NsImageHelperLike {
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

export interface NsHttpBytesBodyLike {
  length: number;
}

export interface NsHttpBytesCallbackHandlers {
  onResponse(statusCode: number, body: NsHttpBytesBodyLike | null, error: string | null): void;
}

export interface NsHttpHelperLike {
  fetchBytes?(url: string, timeoutMs: number, callback: unknown): void;
}

export interface AndroidPaintLike {
  setTypeface?(tf: unknown): void;
  setAntiAlias?(aa: boolean): void;
  setColor?(argb: number): void;
  setTextSize?(size: number): void;
  getTextBounds?(text: string, start: number, end: number, bounds: unknown): void;
}

export interface AndroidRectLike {
  left: number;
  top: number;
  width(): number;
  height(): number;
}

export interface AndroidCanvasLike {
  drawText(text: string, x: number, y: number, paint: unknown): void;
}

export interface AndroidImageGlobals {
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
      Canvas?: new (bitmap: AndroidBitmapLike) => AndroidCanvasLike;
      Paint?: new () => AndroidPaintLike;
      Rect?: new () => AndroidRectLike;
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
        NsHttpHelper?: NsHttpHelperLike;
        NsHttpBytesCallback?: new (handlers: NsHttpBytesCallbackHandlers) => unknown;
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
        getInstance(): AndroidContextLike | null;
      };
    };
  };
}

export function getAndroidGlobals(): AndroidImageGlobals {
  return globalThis as AndroidImageGlobals;
}

export function isAndroidBitmapLike(value: unknown): value is AndroidBitmapLike {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { getWidth?: unknown; getHeight?: unknown };
  return typeof candidate.getWidth === 'function' && typeof candidate.getHeight === 'function';
}
