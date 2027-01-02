/**
 * iOS / macOS modular `NsMasonBatchIOS` batch transport and adapter.
 */

import {
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from '../batch-adapter.js';
import { MasonDOMRect, type MasonRectInit } from '../dom-geometry.js';
import { resolveIOSBatchBridge, type IOSNativeViewLike } from '../platform-globals.js';

export function createIOSBatchMasonTransport(): MasonExtendedBatchTransport {
  return {
    platform: 'ios',
    isAvailable: () => resolveIOSBatchBridge() !== null,
    getBridgeToken: () => resolveIOSBatchBridge(),
    execBatch(commands, strings) {
      const b = resolveIOSBatchBridge();
      if (!b) return 0;
      if (typeof b.exec === 'function') return b.exec(commands, strings);
      if (typeof b.execute === 'function') return b.execute(commands, strings);
      if (typeof b.executeCommandsStrings === 'function') {
        return b.executeCommandsStrings(commands, strings);
      }
      return 0;
    },
    registerForeignWithId(nodeId, nativeView) {
      resolveIOSBatchBridge()?.registerForeignView?.(nodeId, nativeView);
    },
    getNativeElement(nodeId) {
      const b = resolveIOSBatchBridge();
      return b ? (b.getView?.(nodeId) ?? b.viewForNodeId?.(nodeId)) : undefined;
    },
    getRect(nodeId) {
      const b = resolveIOSBatchBridge();
      if (!b) return null;
      const nativeView = (b.getView?.(nodeId) ?? b.viewForNodeId?.(nodeId)) as
        | IOSNativeViewLike
        | null
        | undefined;
      if (nativeView && typeof nativeView.convertRectToView === 'function' && nativeView.bounds) {
        try {
          const winRect = nativeView.convertRectToView(nativeView.bounds, null);
          if (winRect?.origin && winRect?.size && (winRect.size.width > 0 || winRect.size.height > 0)) {
            return {
              x: winRect.origin.x,
              y: winRect.origin.y,
              width: winRect.size.width,
              height: winRect.size.height,
            };
          }
        } catch {
          // Fall through to bridge getRect
        }
      }
      if (typeof b.getRect === 'function') {
        const r = b.getRect(nodeId);
        if (r && 'length' in r && r.length >= 4) {
          return {
            x: Number(r[0]) || 0,
            y: Number(r[1]) || 0,
            width: Number(r[2]) || 0,
            height: Number(r[3]) || 0,
          };
        }
        if (r && typeof r === 'object') {
          return MasonDOMRect.fromRect(r as MasonRectInit);
        }
      }
      if (typeof b.getRectForNodeId === 'function') {
        const r = b.getRectForNodeId(nodeId);
        if (r) {
          if (r.origin && r.size) {
            return {
              x: r.origin.x,
              y: r.origin.y,
              width: r.size.width,
              height: r.size.height,
            };
          }
          return MasonDOMRect.fromRect(r);
        }
      }
      return null;
    },
    setPointerCapture(nodeId, pointerId) {
      const b = resolveIOSBatchBridge();
      const nativeView = (b?.getView?.(nodeId) ?? b?.viewForNodeId?.(nodeId)) as
        | IOSNativeViewLike
        | null
        | undefined;
      if (nativeView && typeof nativeView.setPointerCapture === 'function') {
        try {
          const res = nativeView.setPointerCapture(pointerId);
          return res === undefined ? true : Boolean(res);
        } catch {
          return false;
        }
      }
      return false;
    },
    releasePointerCapture(nodeId, pointerId) {
      const b = resolveIOSBatchBridge();
      const nativeView = (b?.getView?.(nodeId) ?? b?.viewForNodeId?.(nodeId)) as
        | IOSNativeViewLike
        | null
        | undefined;
      if (nativeView && typeof nativeView.releasePointerCapture === 'function') {
        try {
          nativeView.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }
    },
    setEventCallback(cb) {
      const b = resolveIOSBatchBridge();
      if (!b) return;
      if (typeof b.setEventCallback === 'function') {
        b.setEventCallback(cb);
      } else if ('onEvent' in b) {
        b.onEvent = cb
          ? (nodeId, evType, payload) => {
              const json = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
              cb(nodeId, evType, json);
            }
          : null;
      }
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
