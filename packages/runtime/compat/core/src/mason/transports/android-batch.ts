/**
 * Android modular `NsMasonBatchAndroid` batch transport and adapter.
 *
 * Consumes ONLY the normalized canonical `MasonBatchAndroidBridge` contract
 * produced by `mason/platform-globals.ts` (zero legacy alias or arity probing).
 */

import {
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from '../batch-adapter.js';
import { resolveAndroidBatchBridge } from '../platform-globals.js';
import { getCompatViewHooks } from '../types.js';

export function createAndroidBatchMasonTransport(): MasonExtendedBatchTransport {
  return {
    platform: 'android',
    isAvailable: () => resolveAndroidBatchBridge() !== null,
    getBridgeToken: () => resolveAndroidBatchBridge(),
    execBatch(commands, strings) {
      const b = resolveAndroidBatchBridge();
      if (!b) return 0;
      const res = b.exec(commands, strings);
      if (res < 0) {
        console.error(
          `[NsMasonBatchAndroid] Batch execution failed with status ${res} (cmdBytes=${commands.byteLength}, strBytes=${strings.byteLength})`,
        );
      }
      return res;
    },
    registerForeignWithId(nodeId, nativeView) {
      resolveAndroidBatchBridge()?.registerForeignView?.(nodeId, nativeView);
    },
    getNativeElement(nodeId) {
      return resolveAndroidBatchBridge()?.getView?.(nodeId);
    },
    getRect(nodeId) {
      return resolveAndroidBatchBridge()?.getRect?.(nodeId) ?? null;
    },
    setPointerCapture(nodeId, pointerId) {
      return resolveAndroidBatchBridge()?.setPointerCapture?.(nodeId, pointerId) ?? false;
    },
    releasePointerCapture(nodeId, pointerId) {
      resolveAndroidBatchBridge()?.releasePointerCapture?.(nodeId, pointerId);
    },
    setEventCallback(cb) {
      resolveAndroidBatchBridge()?.setEventCallback?.(cb);
    },
  };
}

export function createAndroidBatchMasonAdapter(): ResettableMasonHostAdapter {
  return createMasonBatchAdapter('android-batch', createAndroidBatchMasonTransport(), {
    isBatchProtocol: true,
    lazyNativeView: true,
    handlesInlineClipAndFont: true,
    defersTapToTouchGestures: true,
    onMounted: (view) => {
      getCompatViewHooks(view)._syncSabGestures?.();
    },
  });
}
