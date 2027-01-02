import { Application } from './application/index.js';
import type { Color } from './color/index.js';
import {
  getAndroidGlobals,
  type AndroidBitmapLike,
  type AndroidContextLike,
  type AndroidDrawableLike,
  type ImageFormat,
} from './image-source-types.js';

export function getTargetAndroidFormat(format: ImageFormat): unknown {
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

export function getRotationAngleFromFile(filename: string): number {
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

export function fetchAndroidImageBitmap(
  url: string,
  pendingCallbacks: Set<unknown>,
): Promise<AndroidBitmapLike> | null {
  const g = getAndroidGlobals();
  const nsHttpHelper = g.org?.nativescript?.experiment?.NsHttpHelper;
  const NsHttpBytesCallback = g.org?.nativescript?.experiment?.NsHttpBytesCallback;
  const bitmapFactory = g.android?.graphics?.BitmapFactory;
  if (
    !nsHttpHelper ||
    typeof nsHttpHelper.fetchBytes !== 'function' ||
    !NsHttpBytesCallback ||
    !bitmapFactory ||
    typeof bitmapFactory.decodeByteArray !== 'function'
  ) {
    return null;
  }

  const fetchBytes = nsHttpHelper.fetchBytes;
  return new Promise<AndroidBitmapLike>((resolve, reject) => {
    const cb = new NsHttpBytesCallback({
      onResponse(statusCode, body, error) {
        pendingCallbacks.delete(cb);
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
          resolve(bitmap);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      },
    });
    pendingCallbacks.add(cb);
    fetchBytes.call(nsHttpHelper, url, 15000, cb);
  });
}

export function loadAndroidResourceNative(cleanName: string): AndroidBitmapLike | AndroidDrawableLike | null {
  const g = getAndroidGlobals();
  const appCtx =
    (Application.android?.context as AndroidContextLike | undefined) ??
    g.com?.tns?.NativeScriptApplication?.getInstance?.() ??
    undefined;

  const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
  if (appCtx && nsImageHelper && typeof nsImageHelper.loadResourceBitmap === 'function') {
    const bitmap = nsImageHelper.loadResourceBitmap(appCtx, cleanName);
    if (bitmap) {
      return bitmap;
    }
    return null;
  }

  const resources = appCtx?.getResources?.();
  const pkg = appCtx?.getPackageName?.();
  if (!resources || !pkg) {
    return null;
  }
  const identifier = resources.getIdentifier(cleanName, 'drawable', pkg);
  if (identifier <= 0) {
    return null;
  }
  const drawable = resources.getDrawable(identifier);
  if (!drawable) {
    return null;
  }
  if (typeof drawable.getBitmap === 'function') {
    return drawable.getBitmap();
  }
  const getBitmapFromDrawable = g.org?.nativescript?.widgets?.Utils?.getBitmapFromDrawable;
  if (typeof getBitmapFromDrawable === 'function') {
    try {
      const bmp = getBitmapFromDrawable(drawable);
      if (bmp) return bmp;
    } catch {
      // Fall through to Canvas rasterization.
    }
  }
  const Bitmap = g.android?.graphics?.Bitmap;
  const Canvas = g.android?.graphics?.Canvas;
  if (Bitmap?.createBitmap && Bitmap.Config?.ARGB_8888 !== undefined && typeof Canvas === 'function') {
    try {
      const rawW =
        typeof drawable.getIntrinsicWidth === 'function' ? Number(drawable.getIntrinsicWidth()) : 0;
      const rawH =
        typeof drawable.getIntrinsicHeight === 'function' ? Number(drawable.getIntrinsicHeight()) : 0;
      const w = rawW > 0 ? rawW : 48;
      const h = rawH > 0 ? rawH : 48;
      const bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
      const canvas = new Canvas(bmp);
      drawable.setBounds?.(0, 0, w, h);
      drawable.draw?.(canvas);
      return bmp;
    } catch {
      // Fall through to raw drawable wrapper.
    }
  }
  return drawable;
}

export function decodeAndroidFile(
  resolved: string,
): { bitmap: AndroidBitmapLike; rotationAngle: number } | null {
  const g = getAndroidGlobals();
  const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
  if (nsImageHelper && typeof nsImageHelper.decodeFileWithExif === 'function') {
    const bitmap = nsImageHelper.decodeFileWithExif(resolved);
    return bitmap ? { bitmap, rotationAngle: 0 } : null;
  }
  const bitmapFactory = g.android?.graphics?.BitmapFactory;
  if (bitmapFactory && typeof bitmapFactory.decodeFile === 'function') {
    const bitmap = bitmapFactory.decodeFile(resolved, null);
    if (bitmap) {
      return { bitmap, rotationAngle: getRotationAngleFromFile(resolved) };
    }
  }
  return null;
}

export function decodeAndroidBytes(bytes: Uint8Array): AndroidBitmapLike | null {
  const g = getAndroidGlobals();
  const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
  if (nsImageHelper && typeof nsImageHelper.decodeBytesDirect === 'function') {
    const contiguous =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes
        : bytes.slice();
    return nsImageHelper.decodeBytesDirect(
      contiguous.byteLength > 0 ? contiguous : null,
      contiguous.byteLength,
    );
  }
  const bitmapFactory = g.android?.graphics?.BitmapFactory;
  if (bitmapFactory && typeof bitmapFactory.decodeByteArray === 'function') {
    return bitmapFactory.decodeByteArray(bytes, 0, bytes.length);
  }
  return null;
}

export function decodeAndroidStream(data: unknown): AndroidBitmapLike | null {
  const bitmapFactory = getAndroidGlobals().android?.graphics?.BitmapFactory;
  if (bitmapFactory && typeof bitmapFactory.decodeStream === 'function') {
    return bitmapFactory.decodeStream(data);
  }
  return null;
}

export function decodeAndroidBase64(source: string): AndroidBitmapLike | null {
  const g = getAndroidGlobals();
  const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
  if (nsImageHelper && typeof nsImageHelper.decodeBase64 === 'function') {
    try {
      return nsImageHelper.decodeBase64(source);
    } catch {
      return null;
    }
  }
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
      return bitmapFactory.decodeByteArray(nativeBytes, 0, nativeBytes.length);
    } catch {
      return null;
    }
  }
  return null;
}

export function renderAndroidFontIcon(
  source: string,
  font?: { fontSize?: number; getAndroidTypeface?: () => unknown } | null,
  color?: Color | null,
): AndroidBitmapLike | null {
  const g = getAndroidGlobals();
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
      const colorArgb = color ? (color.android ?? (color.argb | 0)) : -16777216;
      const bitmap = nsImageHelper.renderFontIcon(source, typeface, fontSizePx, colorArgb);
      if (bitmap) {
        return bitmap;
      }
    } catch {
      // Fall through to Android Canvas or headless PNG synthesis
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
        const androidColor = color.android ?? (color.argb | 0);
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
        return bitmap;
      }
    } catch {
      // Fall through to headless PNG synthesis
    }
  }
  return null;
}

export function saveAndroidBitmapToFile(
  bitmap: AndroidBitmapLike,
  resolved: string,
  format: ImageFormat,
  clampedQuality: number,
): boolean | undefined {
  const g = getAndroidGlobals();
  const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
  if (nsImageHelper && typeof nsImageHelper.saveBitmap === 'function') {
    return Boolean(nsImageHelper.saveBitmap(bitmap, resolved, format, clampedQuality));
  }
  if (
    typeof bitmap.compress === 'function' &&
    g.java?.io?.BufferedOutputStream &&
    g.java?.io?.FileOutputStream
  ) {
    const targetFormat = getTargetAndroidFormat(format);
    const outputStream = new g.java.io.BufferedOutputStream(
      new g.java.io.FileOutputStream(resolved),
    );
    try {
      return bitmap.compress(targetFormat, clampedQuality, outputStream);
    } finally {
      outputStream.close();
    }
  }
  return undefined;
}

export function androidBitmapToBase64(
  bitmap: AndroidBitmapLike,
  format: ImageFormat,
  clampedQuality: number,
): string | undefined {
  const g = getAndroidGlobals();
  const nsImageHelper = g.org?.nativescript?.experiment?.NsImageHelper;
  if (nsImageHelper && typeof nsImageHelper.bitmapToBase64 === 'function') {
    return String(nsImageHelper.bitmapToBase64(bitmap, format, clampedQuality));
  }
  if (
    typeof bitmap.compress === 'function' &&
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
      bitmap.compress(targetFormat, clampedQuality, base64Stream);
    } finally {
      base64Stream.close();
      outputStream.close();
    }
    return outputStream.toString();
  }
  return undefined;
}
