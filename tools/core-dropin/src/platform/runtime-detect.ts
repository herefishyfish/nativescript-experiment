/**
 * Pure runtime platform detection helpers for `tools/core-dropin`.
 * Keeps Android, iOS, macOS, Windows WinUI 3, Linux GTK4, and visionOS checks
 * consistent across `CSSUtils.SYSTEM_CLASSES` and platform bootloaders.
 */

export function isWindowsWinUIRuntimeHost(): boolean {
  const g = globalThis as Record<string, any>;
  return typeof g['Microsoft']?.UI?.Xaml !== 'undefined';
}

export function isAndroidRuntimeHost(): boolean {
  const g = globalThis as Record<string, any>;
  return (
    typeof g['android'] !== 'undefined' &&
    typeof g['org']?.nativescript?.experiment?.NsAndroidRuntime !== 'undefined'
  );
}

export function isLinuxGtkRuntime(): boolean {
  const g = globalThis as Record<string, any>;
  if (isWindowsWinUIRuntimeHost() || typeof g['android'] !== 'undefined') {
    return false;
  }
  return (
    typeof g['__nsMasonLinuxBatch']?.exec === 'function' ||
    typeof g['MasonLinuxBatchBridge']?.exec === 'function' ||
    typeof g['mason_linux_batch_exec'] === 'function'
  );
}

export function isMacOSRuntimeHost(): boolean {
  const g = globalThis as Record<string, any>;
  if (g['__MACOS__'] === true) {
    return true;
  }
  return (
    typeof g['NSApplication'] !== 'undefined' &&
    typeof g['UIApplication'] === 'undefined'
  ) || typeof g['NsAppKitHost'] !== 'undefined';
}

export function isIOSRuntimeHost(): boolean {
  const g = globalThis as Record<string, any>;
  if (g['__IOS__'] === true) {
    return true;
  }
  return (
    typeof g['UIApplication'] !== 'undefined' ||
    typeof g['NsIOSHost'] !== 'undefined' ||
    typeof g['NsIOSRuntime'] !== 'undefined'
  );
}

export function detectSystemCssPlatformClass(): string {
  const g = globalThis as Record<string, any>;
  if (isWindowsWinUIRuntimeHost() || g['__WINDOWS__'] === true) {
    return 'ns-windows';
  }
  if (isLinuxGtkRuntime() || g['__LINUX__'] === true) {
    return 'ns-linux';
  }
  if (g['__VISIONOS__'] === true) {
    return 'ns-visionos';
  }
  if (isMacOSRuntimeHost()) {
    return 'ns-macos';
  }
  if (isIOSRuntimeHost()) {
    return 'ns-ios';
  }
  if (g['__ANDROID__'] === true || typeof g['android'] !== 'undefined') {
    return 'ns-android';
  }
  const proc = (globalThis as { process?: { platform?: string } }).process;
  if (proc?.platform === 'darwin') {
    return 'ns-macos';
  }
  if (proc?.platform === 'win32') {
    return 'ns-windows';
  }
  if (proc?.platform === 'linux') {
    return 'ns-linux';
  }
  return 'ns-android';
}
