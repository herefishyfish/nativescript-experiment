/**
 * Windows file-system backend.
 *
 * Eliminates the 30-second WinRT UI-thread busy-wait spin deadlock (`awaitSync`):
 * 1. Uses a synchronous native Win32/C# host bridge (`globalThis.__nsWinFs` or
 *    `globalThis.NativeScript.FileSystem`) when available.
 * 2. Falls back to synchronous `node:fs` using synchronous WinRT known-folder
 *    `.Path` metadata when running in a Node-capable Windows host.
 * 3. Fails cleanly and immediately (zero CPU spin-wait) if only async WinRT
 *    `Windows.Storage` is present without a synchronous host bridge.
 */

import { normalizeHostPath } from '../path.js';
import { getNodeFs, getWindowsFsGlobals } from '../platform-globals.js';
import type { FileSystemBackend } from '../types.js';
import { createNodeFsBackedBackend, wrapNativeSyncFsBridge } from './posix.js';

export const WINRT_SYNC_UNAVAILABLE_ERROR =
  'Windows synchronous file-system bridge is unavailable: busy-waiting on WinRT IAsyncOperation on the UI thread is disabled to prevent deadlocks. Provide a synchronous Win32/C# bridge (globalThis.__nsWinFs) or call setFileSystemBackend(...).';

let lastWindowsUnavailableReason: string | null = null;

/**
 * Returns the diagnostic reason why `createWindowsFileSystemBackend()` returned `null`
 * (e.g. async-only WinRT `Windows.Storage` without a synchronous bridge), or `null`
 * when Windows FS was either initialized or not applicable on this host.
 */
export function getWindowsBackendUnavailableReason(): string | null {
  return lastWindowsUnavailableReason;
}

export function createWindowsFileSystemBackend(): FileSystemBackend | null {
  lastWindowsUnavailableReason = null;
  try {
    const { syncBridge, hasWinRTStorage, winRTPaths } = getWindowsFsGlobals();

    if (syncBridge) {
      return wrapNativeSyncFsBridge(syncBridge);
    }

    if (!hasWinRTStorage || !winRTPaths) {
      return null;
    }

    const documentsPath = normalizeHostPath(winRTPaths.documentsPath);
    const externalDocumentsPath = documentsPath;
    const tempPath = normalizeHostPath(winRTPaths.tempPath);
    const currentAppPath = normalizeHostPath(winRTPaths.currentAppPath);

    const nodeFs = getNodeFs();
    if (nodeFs) {
      return createNodeFsBackedBackend(nodeFs, {
        documentsPath,
        externalDocumentsPath,
        tempPath,
        currentAppPath,
      });
    }

    // Do NOT return a fake throwing stub `FileSystemBackend` (LSP): record the
    // unavailable reason and return `null` so `getFileSystemBackend()` fails
    // immediately with `WINRT_SYNC_UNAVAILABLE_ERROR` on any FS access.
    lastWindowsUnavailableReason = WINRT_SYNC_UNAVAILABLE_ERROR;
    return null;
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    console.warn(`[file-system/windows] Failed to initialize Windows file-system backend: ${detail}`);
    return null;
  }
}
