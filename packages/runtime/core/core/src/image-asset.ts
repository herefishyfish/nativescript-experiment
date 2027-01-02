/**
 * `@nativescript/core/image-asset`-compatible `ImageAsset` with zero UI
 * dependencies.
 */

import { Application } from './application/index.js';
import { ImageSource, resolveImageFilePath } from './image-source.js';
import { Screen } from './platform/index.js';

export interface ImageAssetOptions {
  width?: number | undefined;
  height?: number | undefined;
  keepAspectRatio?: boolean | undefined;
  autoScaleFactor?: boolean | undefined;
}

interface AndroidImageAssetGlobals {
  org?: {
    nativescript?: {
      widgets?: {
        Utils?: {
          loadImageAsync?(
            context: unknown,
            filePath: string,
            optionsJson: string,
            maxWidth: number,
            maxHeight: number,
            callback: unknown,
          ): void;
          AsyncImageCallback?: new (impl: {
            onSuccess(bitmap: unknown): void;
            onError(ex: unknown): void;
          }) => unknown;
        };
      };
    };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: {
        getInstance(): {
          getApplicationContext?(): unknown;
        } | null;
      };
    };
  };
}

function toPositiveInt(value: unknown): number {
  if (value === null || value === undefined) {
    return 0;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) || parsed <= 0 ? 0 : parsed;
  }
  return 0;
}

function normalizeImageAssetOptions(options?: ImageAssetOptions): ImageAssetOptions {
  const normalized: ImageAssetOptions = options ? { ...options } : {};
  normalized.width = toPositiveInt((options as { width?: unknown } | undefined)?.width);
  normalized.height = toPositiveInt((options as { height?: unknown } | undefined)?.height);
  if (typeof normalized.keepAspectRatio !== 'boolean') {
    normalized.keepAspectRatio = true;
  }
  if (typeof normalized.autoScaleFactor !== 'boolean') {
    normalized.autoScaleFactor = true;
  }
  return normalized;
}

export function getAspectSafeDimensions(
  sourceWidth: number,
  sourceHeight: number,
  reqWidth: number,
  reqHeight: number,
): { width: number; height: number } {
  const widthCoef = sourceWidth / reqWidth;
  const heightCoef = sourceHeight / reqHeight;
  const aspectCoef = Math.min(widthCoef, heightCoef);

  return {
    width: Math.floor(sourceWidth / aspectCoef),
    height: Math.floor(sourceHeight / aspectCoef),
  };
}

export function getRequestedImageSize(
  src: { width: number; height: number },
  options?: ImageAssetOptions,
): { width: number; height: number } {
  const normalized = normalizeImageAssetOptions(options);
  const screenWidth = Screen.mainScreen.widthPixels || src.width;
  const screenHeight = Screen.mainScreen.heightPixels || src.height;

  let reqWidth = normalized.width || Math.min(src.width, screenWidth);
  let reqHeight = normalized.height || Math.min(src.height, screenHeight);

  if (normalized.keepAspectRatio) {
    const safeAspectSize = getAspectSafeDimensions(src.width, src.height, reqWidth, reqHeight);
    reqWidth = safeAspectSize.width;
    reqHeight = safeAspectSize.height;
  }

  return {
    width: reqWidth,
    height: reqHeight,
  };
}

export class ImageAssetBase {
  private _options: ImageAssetOptions = { keepAspectRatio: true, autoScaleFactor: true };
  private _nativeImage: unknown;

  public ios: unknown;
  public android: string | undefined;

  public get options(): ImageAssetOptions {
    return this._options;
  }

  public set options(value: ImageAssetOptions) {
    this._options = normalizeImageAssetOptions(value);
  }

  public get nativeImage(): unknown {
    return this._nativeImage;
  }

  public set nativeImage(value: unknown) {
    this._nativeImage = value;
  }

  public getImageAsync(_callback: (image: unknown, error: Error | null) => void): void {
    // Overridden by ImageAsset
  }
}

export class ImageAsset extends ImageAssetBase {
  constructor(asset: string | unknown) {
    super();
    if (typeof asset === 'string') {
      const resolved = resolveImageFilePath(asset);
      this.android = resolved || asset.trim();
    } else if (asset !== null && asset !== undefined) {
      this.nativeImage = asset;
      this.ios = asset;
    }
  }

  public override getImageAsync(callback: (image: unknown, error: Error | null) => void): void {
    const g = globalThis as unknown as AndroidImageAssetGlobals;
    const widgetsUtils = g.org?.nativescript?.widgets?.Utils;
    if (
      this.android &&
      typeof widgetsUtils?.loadImageAsync === 'function' &&
      typeof widgetsUtils.AsyncImageCallback === 'function'
    ) {
      const appCtx =
        Application.android?.context ??
        g.com?.tns?.NativeScriptApplication?.getInstance?.()?.getApplicationContext?.();
      if (appCtx) {
        widgetsUtils.loadImageAsync(
          appCtx,
          this.android,
          JSON.stringify(this.options || {}),
          Screen.mainScreen.widthPixels,
          Screen.mainScreen.heightPixels,
          new widgetsUtils.AsyncImageCallback({
            onSuccess(bitmap: unknown) {
              callback(bitmap, null);
            },
            onError(ex: unknown) {
              callback(null, ex instanceof Error ? ex : new Error(String(ex)));
            },
          }),
        );
        return;
      }
    }

    queueMicrotask(() => {
      try {
        let source: ImageSource | null = null;
        if (this.nativeImage instanceof ImageSource) {
          source = this.nativeImage;
        } else if (this.nativeImage) {
          source = new ImageSource(this.nativeImage);
        } else if (typeof this.android === 'string' && this.android.length > 0) {
          source = ImageSource.fromFileSync(this.android);
        }

        if (!source) {
          callback(null, new Error(`Image asset could not be loaded: ${String(this.android ?? '')}`));
          return;
        }

        const normalized = normalizeImageAssetOptions(this.options);
        const requested = getRequestedImageSize(
          { width: source.width, height: source.height },
          normalized,
        );

        let result = source;
        if (
          Number.isFinite(requested.width) &&
          Number.isFinite(requested.height) &&
          (requested.width !== source.width || requested.height !== source.height)
        ) {
          result = source._createResizedExact(requested.width, requested.height);
        }

        callback(result.android ?? result, null);
      } catch (err) {
        callback(null, err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
