/**
 * Android modular `NsMasonBatchAndroid` batch transport and adapter.
 */

import {
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from '../batch-adapter.js';
import { MasonDOMRect } from '../dom-geometry.js';
import {
  createAndroidIntArray2,
  resolveAndroidBatchBridge,
  resolveAndroidBatchEventListenerCtor,
  resolveAndroidContext,
  resolveAndroidDisplayDensity,
  type AndroidNativeViewLike,
} from '../platform-globals.js';
import { getCompatViewHooks } from '../types.js';

function toDirectSlice(u8: Uint8Array): Uint8Array {
  return u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8 : u8.slice();
}

export function createAndroidBatchMasonTransport(): MasonExtendedBatchTransport {
  return {
    platform: 'android',
    isAvailable: () => resolveAndroidBatchBridge() !== null,
    getBridgeToken: () => resolveAndroidBatchBridge(),
    execBatch(commands, strings) {
      const b = resolveAndroidBatchBridge();
      if (!b) return 0;
      const ctx = b.context ?? resolveAndroidContext();
      // NativeScript Android V8 marshals JS Uint8Array directly to java.nio.ByteBuffer (zero-copy)
      // for NsMasonBatchAndroid.exec(ctx, ByteBuffer, Int, ByteBuffer?, Int). Java method proxies
      // report .length === 0, so presence of `execBytes` alongside `exec` identifies the 5-arg bridge.
      const useNativeByteBufferExec =
        Boolean(ctx) &&
        typeof b.exec === 'function' &&
        (typeof b.execBytes === 'function' || b.exec.length >= 3);
      let res = 0;
      if (useNativeByteBufferExec) {
        const cmdBuf = toDirectSlice(commands);
        const strBuf = strings.byteLength > 0 ? toDirectSlice(strings) : null;
        res = b.exec!(ctx, cmdBuf, cmdBuf.byteLength, strBuf, strBuf ? strBuf.byteLength : 0);
      } else if (typeof b.exec === 'function') {
        res = b.exec(commands, strings);
      } else if (ctx && typeof b.execBytes === 'function') {
        const cmdBuf = toDirectSlice(commands);
        const strBuf = strings.byteLength > 0 ? toDirectSlice(strings) : null;
        res = b.execBytes(ctx, cmdBuf, cmdBuf.byteLength, strBuf, strBuf ? strBuf.byteLength : 0);
      }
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
      const b = resolveAndroidBatchBridge();
      if (!b) return null;
      const native = b.getView?.(nodeId) as AndroidNativeViewLike | null | undefined;
      const density = resolveAndroidDisplayDensity(native);
      if (
        native &&
        typeof native.getLocationInWindow === 'function' &&
        typeof native.getWidth === 'function' &&
        typeof native.getHeight === 'function'
      ) {
        const w = Number(native.getWidth()) || 0;
        const h = Number(native.getHeight()) || 0;
        if (w > 0 || h > 0) {
          const loc = createAndroidIntArray2();
          native.getLocationInWindow(loc);
          const leftPx = Number(loc[0]) || 0;
          const topPx = Number(loc[1]) || 0;
          return { x: leftPx / density, y: topPx / density, width: w / density, height: h / density };
        }
      }
      if (typeof b.getRectArray === 'function') {
        const arr = b.getRectArray(nodeId);
        if (arr && arr.length >= 4) {
          return {
            x: (Number(arr[0]) || 0) / density,
            y: (Number(arr[1]) || 0) / density,
            width: (Number(arr[2]) || 0) / density,
            height: (Number(arr[3]) || 0) / density,
          };
        }
      }
      if (typeof b.getRect === 'function') {
        const out = new Float32Array(4);
        const r = b.getRect(nodeId, out);
        if (r === true) {
          return {
            x: out[0]! / density,
            y: out[1]! / density,
            width: out[2]! / density,
            height: out[3]! / density,
          };
        }
        if (r && typeof r === 'object') {
          const rect = MasonDOMRect.fromRect(r);
          return {
            x: rect.x / density,
            y: rect.y / density,
            width: rect.width / density,
            height: rect.height / density,
          };
        }
      }
      return null;
    },
    setPointerCapture(nodeId, pointerId) {
      const b = resolveAndroidBatchBridge();
      if (!b) return false;
      const native = b.getView?.(nodeId) as AndroidNativeViewLike | null | undefined;
      if (native && typeof native.setPointerCapture === 'function') {
        return Boolean(native.setPointerCapture(pointerId));
      }
      return false;
    },
    releasePointerCapture(nodeId, pointerId) {
      const b = resolveAndroidBatchBridge();
      if (!b) return;
      const native = b.getView?.(nodeId) as AndroidNativeViewLike | null | undefined;
      native?.releasePointerCapture?.(pointerId);
    },
    setEventCallback(cb) {
      const b = resolveAndroidBatchBridge();
      if (!b) return;
      if (typeof b.setEventCallback === 'function') {
        b.setEventCallback(cb);
      } else if (typeof b.setEventListener === 'function') {
        if (!cb) {
          b.setEventListener(null);
          return;
        }
        const Ctor = resolveAndroidBatchEventListenerCtor();
        const handler = {
          onEvent(nodeId: number, evType: string, json: string) {
            cb(nodeId, evType, json);
          },
        };
        b.setEventListener(Ctor ? new Ctor(handler) : handler);
      }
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
