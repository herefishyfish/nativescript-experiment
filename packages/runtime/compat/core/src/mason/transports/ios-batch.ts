/**
 * iOS / macOS modular `NsMasonBatchIOS` batch transport and adapter.
 *
 * Consumes ONLY the normalized canonical `MasonBatchIOSBridge` contract
 * produced by `mason/platform-globals.ts` (zero legacy alias probing or silent catches).
 */

import {
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from '../batch-adapter.js';
import { resolveIOSBatchBridge } from '../platform-globals.js';

export function createIOSBatchMasonTransport(): MasonExtendedBatchTransport {
  return {
    platform: 'ios',
    isAvailable: () => resolveIOSBatchBridge() !== null,
    getBridgeToken: () => resolveIOSBatchBridge(),
    execBatch(commands, strings) {
      const b = resolveIOSBatchBridge();
      return b ? b.exec(commands, strings) : 0;
    },
    registerForeignWithId(nodeId, nativeView) {
      resolveIOSBatchBridge()?.registerForeignView?.(nodeId, nativeView);
    },
    getNativeElement(nodeId) {
      return resolveIOSBatchBridge()?.getView?.(nodeId);
    },
    getRect(nodeId) {
      return resolveIOSBatchBridge()?.getRect?.(nodeId) ?? null;
    },
    setPointerCapture(nodeId, pointerId) {
      return resolveIOSBatchBridge()?.setPointerCapture?.(nodeId, pointerId) ?? false;
    },
    releasePointerCapture(nodeId, pointerId) {
      resolveIOSBatchBridge()?.releasePointerCapture?.(nodeId, pointerId);
    },
    setEventCallback(cb) {
      resolveIOSBatchBridge()?.setEventCallback?.(cb);
    },
  };
}

export function createIOSBatchMasonAdapter(): ResettableMasonHostAdapter {
  return createMasonBatchAdapter('ios-batch', createIOSBatchMasonTransport(), {
    isBatchProtocol: true,
    lazyNativeView: true,
    handlesInlineClipAndFont: true,
    defersTapToTouchGestures: false,
  });
}
