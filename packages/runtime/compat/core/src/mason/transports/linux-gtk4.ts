/**
 * Linux GTK4 (`MasonLinuxBatchBridge`) batch transport and adapter.
 *
 * Delegates `execBatch`, foreign widget registration, `getRect`, `getScrollOffset`,
 * `setPointerCapture` / `releasePointerCapture`, and `setEventCallback` directly to the
 * active `libmasonkit.so` batch bridge. When a mock/minimal bridge omits `setPointerCapture`,
 * `setPointerCapture` returns `false` cleanly (LSP).
 */

import {
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from '../batch-adapter.js';
import { resolveLinuxBatchBridge } from '../platform-globals.js';

export function createLinuxGtk4MasonTransport(): MasonExtendedBatchTransport {
  return {
    platform: 'linux',
    isAvailable: () => resolveLinuxBatchBridge() !== null,
    getBridgeToken: () => resolveLinuxBatchBridge(),
    execBatch(commands, strings) {
      const b = resolveLinuxBatchBridge();
      return b ? b.exec(commands, strings) : 0;
    },
    registerForeignWithId(nodeId, gtkWidget) {
      resolveLinuxBatchBridge()?.registerForeign?.(nodeId, gtkWidget);
    },
    getNativeElement(nodeId) {
      return resolveLinuxBatchBridge()?.getWidget?.(nodeId);
    },
    getRect(nodeId) {
      return resolveLinuxBatchBridge()?.getRect?.(nodeId) ?? null;
    },
    getScrollOffset(nodeId) {
      return resolveLinuxBatchBridge()?.getScrollOffset?.(nodeId) ?? null;
    },
    setPointerCapture(nodeId, pointerId) {
      return Boolean(resolveLinuxBatchBridge()?.setPointerCapture?.(nodeId, pointerId));
    },
    releasePointerCapture(nodeId, pointerId) {
      resolveLinuxBatchBridge()?.releasePointerCapture?.(nodeId, pointerId);
    },
    setEventCallback(cb) {
      resolveLinuxBatchBridge()?.setEventCallback?.(cb);
    },
  };
}

export function createLinuxGtk4MasonAdapter(): ResettableMasonHostAdapter {
  return createMasonBatchAdapter('linux-gtk4', createLinuxGtk4MasonTransport(), {
    isBatchProtocol: true,
    lazyNativeView: true,
    handlesInlineClipAndFont: true,
    defersTapToTouchGestures: false,
  });
}
