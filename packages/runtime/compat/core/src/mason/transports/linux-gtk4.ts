/**
 * Linux GTK4 (`MasonLinuxBatchBridge`) batch transport and adapter.
 *
 * Omits `setPointerCapture` so the factory omits the `pointerCapture` capability
 * (ISP + LSP: pointer capture returns `false` cleanly instead of faking `true`).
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
