import {
  Opcode,
  RING_HEADER_BYTES,
  RING_HEADER_WORDS,
  RING_SLOT_WORDS,
  RingHeaderWord,
  syncWireRegistry as syncKernelWireRegistry,
  toNodeId,
  type Rect,
  type WireRegistryHandshake,
} from '@ns-experiment/kernel';
import type {
  PlatformHostDriver,
  PlatformHostUiEvent,
  PlatformHostViewport,
} from '../protocol.js';
import { DesktopViewProp, DesktopWidgetOpcode } from './protocol.js';
import type {
  DesktopHostEvent,
  DesktopPlatformDriverOptions,
  DesktopRuntime,
} from './runtime-types.js';

/**
 * Adapts a `DesktopRuntime` (Windows Win32 HWND or Linux GTK4 native host) into the
 * platform-agnostic `PlatformHostDriver` interface with direct SAB ring flushing so
 * React, Vue, Angular, Solid, XML, and Compat all drive real native desktop views
 * directly through `createKernelHostRuntime({ driver })`.
 */
export function createDesktopPlatformDriver(
  runtime: DesktopRuntime,
  options: DesktopPlatformDriverOptions = {},
): PlatformHostDriver {
  const autoRenderOnFlush = options.autoRenderOnFlush ?? true;
  const ownsRuntime = options.ownsRuntime ?? false;

  const uiListeners = new Set<(event: PlatformHostUiEvent) => void>();
  const valueListeners = new Set<(nodeId: number, eventName: string, rawValue: string) => void>();
  const animListeners = new Set<(eventName: string, nodeId: number, rawAnimId: unknown) => void>();
  const vpListeners = new Set<(width: number, height: number) => void>();
  const flushedNodes = new Set<number>();
  const pendingClickable = new Map<number, boolean>();

  const scanRingLifecycleOps = (ringBytes: Uint8Array): void => {
    if (ringBytes.byteLength < RING_HEADER_BYTES) return;
    const header = new Uint32Array(ringBytes.buffer, ringBytes.byteOffset, RING_HEADER_WORDS);
    const capacity = header[RingHeaderWord.CAPACITY] ?? 0;
    if (capacity < 2 || (capacity & (capacity - 1)) !== 0) return;
    const slotsByteEnd = RING_HEADER_BYTES + capacity * RING_SLOT_WORDS * 4;
    if (slotsByteEnd > ringBytes.byteLength) return;

    const isShared =
      typeof SharedArrayBuffer !== 'undefined' && ringBytes.buffer instanceof SharedArrayBuffer;
    let readIdx = isShared
      ? Atomics.load(header, RingHeaderWord.READ_IDX)
      : (header[RingHeaderWord.READ_IDX] ?? 0);
    const writeIdx = isShared
      ? Atomics.load(header, RingHeaderWord.WRITE_IDX)
      : (header[RingHeaderWord.WRITE_IDX] ?? 0);
    if (readIdx === writeIdx) return;

    const mask = capacity - 1;
    const slots = new Uint32Array(
      ringBytes.buffer,
      ringBytes.byteOffset + RING_HEADER_BYTES,
      capacity * RING_SLOT_WORDS,
    );
    while (readIdx !== writeIdx) {
      const base = (readIdx & mask) * RING_SLOT_WORDS;
      const opcode = (slots[base] ?? 0) & 0xff;
      const nodeId = slots[base + 1] ?? 0;
      if (nodeId > 0) {
        if (opcode === Opcode.CREATE_NODE || opcode === Opcode.CREATE_DYNAMIC) {
          flushedNodes.add(nodeId);
        } else if (opcode === Opcode.DESTROY_NODE) {
          flushedNodes.delete(nodeId);
          pendingClickable.delete(nodeId);
        }
      }
      readIdx = (readIdx + 1) >>> 0;
    }
  };

  const flushPendingClickable = (): number => {
    if (!runtime.isOpen || pendingClickable.size === 0) return 0;
    let queued = 0;
    for (const [nodeId, clickable] of [...pendingClickable.entries()]) {
      if (!flushedNodes.has(nodeId)) continue;
      pendingClickable.delete(nodeId);
      runtime.producer.setWidgetProp(
        toNodeId(nodeId),
        DesktopWidgetOpcode.VIEW,
        DesktopViewProp.TAP_ENABLED,
        clickable ? 1 : 0,
      );
      queued++;
    }
    return queued > 0 ? runtime.flush() : 0;
  };

  const unsubDesktop = runtime.onEvent((ev: DesktopHostEvent) => {
    switch (ev.type) {
      case 'resize': {
        const w = ev.width ?? runtime.width;
        const h = ev.height ?? runtime.height;
        if (w > 0 && h > 0) {
          for (const fn of [...vpListeners]) fn(w, h);
        }
        return;
      }
      case 'tap':
      case 'hover':
      case 'focus':
      case 'blur': {
        const uiEv: PlatformHostUiEvent = {
          nodeId: ev.nodeId,
          eventName: ev.type,
          ...(ev.x !== undefined ? { x: ev.x } : {}),
          ...(ev.y !== undefined ? { y: ev.y } : {}),
        };
        for (const fn of [...uiListeners]) fn(uiEv);
        return;
      }
      case 'textChange': {
        const text = ev.text ?? '';
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'textChange', text);
        return;
      }
      case 'checkedChange': {
        const val = ev.checked ? 'true' : 'false';
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'checkedChange', val);
        return;
      }
      case 'valueChange': {
        const val = String(ev.value ?? 0);
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'valueChange', val);
        return;
      }
      case 'scroll': {
        const val = `${ev.scrollX ?? 0},${ev.scrollY ?? 0}`;
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'scroll', val);
        return;
      }
      case 'nodeValue': {
        if (ev.eventName) {
          for (const fn of [...valueListeners]) fn(ev.nodeId, ev.eventName, ev.text ?? '');
        }
        return;
      }
      case 'gesture': {
        const rawJson =
          ev.text ??
          JSON.stringify({
            type: ev.gestureType ?? 0,
            name: ev.gestureName ?? 'unknown',
            state: ev.state ?? 2,
            x: ev.x ?? 0,
            y: ev.y ?? 0,
            deltaX: ev.deltaX ?? 0,
            deltaY: ev.deltaY ?? 0,
            scale: ev.scale ?? 1,
            rotation: ev.rotation ?? 0,
            direction: ev.direction ?? 0,
          });
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'gesture', rawJson);
        return;
      }
      case 'anim:start':
      case 'anim:finish':
      case 'anim:cancel': {
        const animId = ev.animId ?? 0;
        if (animListeners.size > 0) {
          for (const fn of [...animListeners]) fn(ev.type, ev.nodeId, animId);
          return;
        }
        const rawAnimId = String(animId);
        for (const fn of [...valueListeners]) fn(ev.nodeId, ev.type, rawAnimId);
        return;
      }
      default:
        return;
    }
  });

  return {
    platform: runtime.platform,

    flushRing(ringBytes: Uint8Array): number {
      if (!runtime.isOpen) return 0;
      scanRingLifecycleOps(ringBytes);
      const drained = runtime.flushRing(ringBytes);
      const clickableDrained = flushPendingClickable();
      if ((drained > 0 || clickableDrained > 0) && autoRenderOnFlush) {
        runtime.render();
      }
      return drained;
    },

    getBoundingClientRect(nodeId: number): Rect | null {
      return runtime.getNodeRect(nodeId);
    },

    getViewport(): PlatformHostViewport | null {
      if (runtime.width > 0 && runtime.height > 0) {
        return { width: runtime.width, height: runtime.height };
      }
      return null;
    },

    onViewportChange(listener: (width: number, height: number) => void): () => void {
      vpListeners.add(listener);
      return () => {
        vpListeners.delete(listener);
      };
    },

    setNodeClickable(nodeId: number, clickable: boolean): void {
      if (!runtime.isOpen) return;
      const id = nodeId >>> 0;
      if (!flushedNodes.has(id)) {
        pendingClickable.set(id, clickable);
        return;
      }
      pendingClickable.delete(id);
      runtime.producer.setWidgetProp(
        toNodeId(id),
        DesktopWidgetOpcode.VIEW,
        DesktopViewProp.TAP_ENABLED,
        clickable ? 1 : 0,
      );
      runtime.flush();
    },

    onUiEvent(listener: (event: PlatformHostUiEvent) => void): () => void {
      uiListeners.add(listener);
      return () => {
        uiListeners.delete(listener);
      };
    },

    onNodeValueEvent(
      listener: (nodeId: number, eventName: string, rawValue: string) => void,
    ): () => void {
      valueListeners.add(listener);
      return () => {
        valueListeners.delete(listener);
      };
    },

    onAnimationEvent(
      listener: (eventName: string, nodeId: number, rawAnimId: unknown) => void,
    ): () => void {
      animListeners.add(listener);
      return () => {
        animListeners.delete(listener);
      };
    },

    getWireRegistryJson(): string | null {
      return runtime.getWireRegistryJson?.() ?? null;
    },

    syncWireRegistry(): WireRegistryHandshake | null {
      const json = runtime.getWireRegistryJson?.();
      if (typeof json === 'string' && json.length > 0) {
        return syncKernelWireRegistry(json);
      }
      return syncKernelWireRegistry();
    },

    getRegisteredBackendNames(): readonly string[] {
      const engine = runtime.getStats().layoutEngine;
      return engine ? [engine] : ['mason'];
    },

    verifyRenderedTree(): boolean {
      return runtime.isOpen && runtime.getStats().nodeCount > 0;
    },

    capabilities: {
      fragmentHost: false,
      getNativeViewClass(nodeId: number): string | null {
        return runtime.getNativeViewClass?.(nodeId) ?? null;
      },
      getNativeView(nodeId: number): unknown | null {
        return runtime.getNativeViewHandle?.(nodeId) ?? null;
      },
    },

    destroy(): void {
      unsubDesktop();
      uiListeners.clear();
      valueListeners.clear();
      animListeners.clear();
      vpListeners.clear();
      flushedNodes.clear();
      pendingClickable.clear();
      if (ownsRuntime) {
        runtime.close();
      }
    },
  };
}
