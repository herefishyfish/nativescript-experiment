/**
 * Pure runtime platform detection helpers for `tools/core-dropin`.
 * Keeps Android, iOS, macOS, Windows WinUI 3, Linux GTK4, and visionOS checks
 * consistent across `CSSUtils.SYSTEM_CLASSES` and platform bootloaders.
 */

interface RuntimeHostGlobals {
  Microsoft?: { UI?: { Xaml?: unknown } };
  android?: unknown;
  org?: { nativescript?: { experiment?: { NsAndroidRuntime?: unknown } } };
  __nsMasonLinuxBatch?: { exec?: unknown };
  MasonLinuxBatchBridge?: { exec?: unknown };
  mason_linux_batch_exec?: unknown;
  __MACOS__?: boolean;
  __IOS__?: boolean;
  __WINDOWS__?: boolean;
  __LINUX__?: boolean;
  __VISIONOS__?: boolean;
  __ANDROID__?: boolean;
  NSApplication?: unknown;
  UIApplication?: unknown;
  NsAppKitHost?: unknown;
  NsIOSHost?: unknown;
  NsIOSRuntime?: unknown;
  process?: { platform?: string };
}

function getRuntimeHostGlobals(): RuntimeHostGlobals {
  return globalThis as RuntimeHostGlobals;
}

export function isWindowsWinUIRuntimeHost(): boolean {
  const g = getRuntimeHostGlobals();
  return typeof g.Microsoft?.UI?.Xaml !== 'undefined';
}

export function isAndroidRuntimeHost(): boolean {
  const g = getRuntimeHostGlobals();
  return (
    typeof g.android !== 'undefined' &&
    typeof g.org?.nativescript?.experiment?.NsAndroidRuntime !== 'undefined'
  );
}

export function isLinuxGtkRuntime(): boolean {
  const g = getRuntimeHostGlobals();
  if (isWindowsWinUIRuntimeHost() || typeof g.android !== 'undefined') {
    return false;
  }
  return (
    typeof g.__nsMasonLinuxBatch?.exec === 'function' ||
    typeof g.MasonLinuxBatchBridge?.exec === 'function' ||
    typeof g.mason_linux_batch_exec === 'function'
  );
}

export function isMacOSRuntimeHost(): boolean {
  const g = getRuntimeHostGlobals();
  if (g.__MACOS__ === true) {
    return true;
  }
  return (
    (typeof g.NSApplication !== 'undefined' && typeof g.UIApplication === 'undefined') ||
    typeof g.NsAppKitHost !== 'undefined'
  );
}

export function isIOSRuntimeHost(): boolean {
  const g = getRuntimeHostGlobals();
  if (g.__IOS__ === true) {
    return true;
  }
  return (
    typeof g.UIApplication !== 'undefined' ||
    typeof g.NsIOSHost !== 'undefined' ||
    typeof g.NsIOSRuntime !== 'undefined'
  );
}

export function detectSystemCssPlatformClass(): string {
  const g = getRuntimeHostGlobals();
  if (isWindowsWinUIRuntimeHost() || g.__WINDOWS__ === true) {
    return 'ns-windows';
  }
  if (isLinuxGtkRuntime() || g.__LINUX__ === true) {
    return 'ns-linux';
  }
  if (g.__VISIONOS__ === true) {
    return 'ns-visionos';
  }
  if (isMacOSRuntimeHost()) {
    return 'ns-macos';
  }
  if (isIOSRuntimeHost()) {
    return 'ns-ios';
  }
  if (g.__ANDROID__ === true || typeof g.android !== 'undefined') {
    return 'ns-android';
  }
  const platform = g.process?.platform;
  if (platform === 'darwin') {
    return 'ns-macos';
  }
  if (platform === 'win32') {
    return 'ns-windows';
  }
  if (platform === 'linux') {
    return 'ns-linux';
  }
  return 'ns-android';
}
