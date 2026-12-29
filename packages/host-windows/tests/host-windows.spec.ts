import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  WINDOWS_DESKTOP_HOST_DESCRIPTOR,
  isWindowsNativeHostAvailable,
  loadWindowsNativeHostAddon,
  resolveWindowsNativeHostAddonPath,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@ns-experiment/host-windows platform descriptor & real WinUI 3 addon contract', () => {
  it('configures winui3-xaml platform descriptor and uses real NsWinUIBackend.cpp', () => {
    expect(WINDOWS_DESKTOP_HOST_DESCRIPTOR.platform).toBe('windows');
    expect(WINDOWS_DESKTOP_HOST_DESCRIPTOR.defaultDisplayBackend).toBe('winui3-xaml');
    expect(resolveWindowsNativeHostAddonPath()).toContain('ns_windows_host.node');

    // Legacy Win32 backend & dead stubs must not exist
    expect(existsSync(path.resolve(__dirname, '../platforms/windows/src/NsWinUIHost.h'))).toBe(false);
    expect(existsSync(path.resolve(__dirname, '../platforms/windows/src/NsWinUIHost.cpp'))).toBe(false);
    expect(existsSync(path.resolve(__dirname, '../platforms/windows/src/NsWin32Backend.cpp'))).toBe(false);
    expect(existsSync(path.resolve(__dirname, '../platforms/windows/src/NsWinUIBackend.cpp'))).toBe(true);
  });

  it('exports real platform-view introspection and dynamic wire-registry APIs on Windows', () => {
    if (process.platform !== 'win32') return;
    expect(isWindowsNativeHostAvailable()).toBe(true);
    const addon = loadWindowsNativeHostAddon() as unknown as Record<string, unknown>;
    expect(typeof addon.createWindow).toBe('function');
    expect(typeof addon.flushRing).toBe('function');
    expect(typeof addon.getNativeViewClass).toBe('function');
    expect(typeof addon.getNativeViewHandle).toBe('function');
    expect(typeof addon.registerDynamicWidget).toBe('function');
    expect(typeof addon.syncWireRegistry).toBe('function');
    expect(typeof addon.getWireRegistryJson).toBe('function');
  });
});
