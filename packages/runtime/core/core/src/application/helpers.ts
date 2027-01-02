export enum CacheMode {
  none = 0,
  memory = 1,
  diskAndMemory = 2,
}

let _imageFetcher: unknown = undefined;
let _currentCacheMode: CacheMode | undefined = undefined;

export function getImageFetcher(): unknown {
  return _imageFetcher;
}

export function setImageFetcher(fetcher: unknown): void {
  _imageFetcher = fetcher;
}

export function initImageCache(
  _context?: unknown,
  mode: CacheMode = CacheMode.diskAndMemory,
  _memoryCacheSize = 0.25,
  _diskCacheSize = 10 * 1024 * 1024,
): void {
  if (_currentCacheMode === mode) {
    return;
  }
  _currentCacheMode = mode;
}

/**
 * Return the Android `AccessibilityManager` system service when running on Android,
 * or `null` in non-Android / headless environments.
 */
export function getAndroidAccessibilityManager(
  androidHost?: { context?: unknown; nativeApp?: unknown },
): unknown {
  const g = globalThis as Record<string, any>;
  if (!g.android) {
    return null;
  }
  try {
    const ctx =
      androidHost?.context ??
      androidHost?.nativeApp ??
      g.com?.tns?.NativeScriptApplication?.getInstance?.()?.getApplicationContext?.();
    if (!ctx || typeof ctx.getSystemService !== 'function') {
      return null;
    }
    const serviceKey = g.android?.content?.Context?.ACCESSIBILITY_SERVICE ?? 'accessibility';
    return ctx.getSystemService(serviceKey) ?? null;
  } catch {
    return null;
  }
}

/**
 * Returns `true` when Android touch exploration accessibility service is active
 * (matching `@nativescript/core`'s `isAccessibilityServiceEnabled()` contract).
 */
export function isAccessibilityServiceEnabled(
  androidHost?: { context?: unknown; nativeApp?: unknown },
): boolean {
  const manager = getAndroidAccessibilityManager(androidHost) as
    | { isEnabled?: () => boolean; isTouchExplorationEnabled?: () => boolean }
    | null;
  if (!manager) {
    return false;
  }
  try {
    return Boolean(manager.isEnabled?.() && manager.isTouchExplorationEnabled?.());
  } catch {
    return false;
  }
}
