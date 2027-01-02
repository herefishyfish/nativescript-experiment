/**
 * Windows WinUI 3 (`NsMasonBatchWinUIBackend`) batch transport and adapter.
 */

import {
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from '../batch-adapter.js';
import { MasonDOMRect, type MasonRectInit } from '../dom-geometry.js';
import { resolveWinUIBridge } from '../platform-globals.js';
import { parseJsonSafe } from '../types.js';

export function createWinUIMasonTransport(): MasonExtendedBatchTransport {
  return {
    platform: 'windows',
    isAvailable: () => resolveWinUIBridge() !== null,
    getBridgeToken: () => resolveWinUIBridge(),
    execBatch(commands, strings) {
      const b = resolveWinUIBridge();
      if (!b) return 0;
      if (typeof b.ExecBatch === 'function') {
        return b.ExecBatch(commands, strings);
      }
      if (typeof b.ExecBatchSlice === 'function') {
        return b.ExecBatchSlice(commands, commands.byteLength, strings, strings.byteLength);
      }
      return 0;
    },
    setRoot(nodeId) {
      resolveWinUIBridge()?.SetRoot?.(nodeId);
    },
    adoptForeignElement(nativeElement) {
      const b = resolveWinUIBridge();
      if (!b || typeof b.AdoptForeignElement !== 'function') return 0;
      return b.AdoptForeignElement(nativeElement);
    },
    getNativeElement(nodeId) {
      const b = resolveWinUIBridge();
      return b ? (b.GetNativeView?.(nodeId) ?? b.GetNativeElement?.(nodeId)) : undefined;
    },
    getRect(nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return null;
      if (typeof b.GetBoundingRectJson === 'function') {
        const parsed = parseJsonSafe<MasonRectInit>(b.GetBoundingRectJson(nodeId));
        return parsed ? MasonDOMRect.fromRect(parsed) : null;
      }
      if (typeof b.GetRect === 'function') {
        const r = b.GetRect(nodeId);
        if (r && r.length >= 4) {
          return {
            x: Number(r[0]) || 0,
            y: Number(r[1]) || 0,
            width: Number(r[2]) || 0,
            height: Number(r[3]) || 0,
          };
        }
      }
      return null;
    },
    getScrollOffset(nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return null;
      if (typeof b.GetScrollOffsetJson === 'function') {
        const parsed = parseJsonSafe<{ x?: number; y?: number }>(b.GetScrollOffsetJson(nodeId));
        return parsed ? { x: Number(parsed.x) || 0, y: Number(parsed.y) || 0 } : null;
      }
      if (typeof b.GetScrollOffset === 'function') {
        const arr = b.GetScrollOffset(nodeId);
        if (arr && arr.length >= 2) {
          return { x: Number(arr[0]) || 0, y: Number(arr[1]) || 0 };
        }
      }
      return null;
    },
    setPointerCapture(nodeId, pointerId) {
      const b = resolveWinUIBridge();
      if (!b || typeof b.SetPointerCapture !== 'function') return false;
      return Boolean(b.SetPointerCapture(nodeId, pointerId));
    },
    releasePointerCapture(nodeId, pointerId) {
      resolveWinUIBridge()?.ReleasePointerCapture?.(nodeId, pointerId);
    },
    setEventCallback(cb) {
      resolveWinUIBridge()?.SetEventCallback?.(cb);
    },
    debug: {
      captureRootPng(pngPath) {
        return resolveWinUIBridge()?.CaptureRootPng?.(pngPath) ?? '';
      },
      dumpTreeJson() {
        return resolveWinUIBridge()?.DumpTreeJson?.() ?? '[]';
      },
      simulateEvent(nodeId, eventType, payloadJson) {
        return Boolean(resolveWinUIBridge()?.SimulateEvent?.(nodeId, eventType, payloadJson));
      },
    },
  };
}

export function createWinUIMasonAdapter(): ResettableMasonHostAdapter {
  return createMasonBatchAdapter('windows-winui', createWinUIMasonTransport(), {
    isBatchProtocol: true,
    lazyNativeView: true,
    handlesInlineClipAndFont: true,
    defersTapToTouchGestures: false,
  });
}
