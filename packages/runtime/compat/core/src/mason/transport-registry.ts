/**
 * Open/Closed lazy Mason transport registry decoupling `mason/lifecycle.ts` from
 * concrete platform transports (`android-batch`, `android-sab`, `windows-winui`,
 * `linux-gtk4`, `ios-batch`, `desktop-kernel`).
 *
 * Adding a new host transport requires only calling `registerMasonTransport(kind, factory)`
 * with zero edits to `mason/lifecycle.ts`.
 */

import type { ResettableMasonHostAdapter } from './batch-adapter.js';
import {
  resolveAndroidBatchBridge,
  resolveIOSBatchBridge,
  resolveLinuxBatchBridge,
  resolveWinUIBridge,
} from './platform-globals.js';
import { createAndroidBatchMasonAdapter } from './transports/android-batch.js';
import { ANDROID_SAB_PROXY_ADAPTER } from './transports/android-sab.js';
import { createDesktopKernelMasonAdapter } from './transports/desktop-kernel.js';
import { createIOSBatchMasonAdapter } from './transports/ios-batch.js';
import { createLinuxGtk4MasonAdapter } from './transports/linux-gtk4.js';
import { createWinUIMasonAdapter } from './transports/winui.js';
import type { MasonHostAdapter, MasonHostKind } from './types.js';

export interface MasonTransportFactory {
  /** Lower priority numbers are probed first during auto-detection (default: 100). */
  readonly priority?: number;
  /** Whether this transport's underlying native bridge is currently present on the host. */
  readonly isAvailable: () => boolean;
  /** Lazy factory creating the adapter on first use. */
  readonly create: () => MasonHostAdapter | ResettableMasonHostAdapter;
}

interface TransportSlot {
  readonly kind: MasonHostKind;
  readonly priority: number;
  readonly isAvailable: () => boolean;
  readonly create: () => MasonHostAdapter | ResettableMasonHostAdapter;
  instance: MasonHostAdapter | ResettableMasonHostAdapter | null;
}

const slotsByKind = new Map<MasonHostKind, TransportSlot>();
let orderedSlots: TransportSlot[] = [];

function isResettableAdapter(
  adapter: MasonHostAdapter | ResettableMasonHostAdapter,
): adapter is ResettableMasonHostAdapter {
  return 'resetState' in adapter && typeof adapter.resetState === 'function';
}

function rebuildOrderedSlots(): void {
  orderedSlots = Array.from(slotsByKind.values()).sort((a, b) => a.priority - b.priority);
}

/** Register (or replace) a lazy Mason host transport factory by `kind`. */
export function registerMasonTransport(
  kind: MasonHostKind,
  factory: MasonTransportFactory,
): void {
  slotsByKind.set(kind, {
    kind,
    priority: factory.priority ?? 100,
    isAvailable: factory.isAvailable,
    create: factory.create,
    instance: null,
  });
  rebuildOrderedSlots();
}

function getOrCreateSlotAdapter(slot: TransportSlot): MasonHostAdapter {
  if (slot.instance === null) {
    slot.instance = slot.create();
  }
  return slot.instance;
}

/** Check whether a specifically named transport's host bridge is currently present. */
export function isMasonTransportAvailable(kind: MasonHostKind): boolean {
  const slot = slotsByKind.get(kind);
  return slot !== undefined && slot.isAvailable();
}

/**
 * Resolve a Mason transport adapter:
 * - When `kind` is provided, lazily returns the registered adapter for that kind (or `null` if unregistered).
 * - When omitted, auto-detects the highest-priority available transport in priority order (or `null` in headless mode).
 */
export function resolveMasonTransport(kind?: MasonHostKind): MasonHostAdapter | null {
  if (kind !== undefined) {
    const slot = slotsByKind.get(kind);
    return slot ? getOrCreateSlotAdapter(slot) : null;
  }
  for (let i = 0; i < orderedSlots.length; i++) {
    const slot = orderedSlots[i]!;
    if (slot.isAvailable()) {
      return getOrCreateSlotAdapter(slot);
    }
  }
  return null;
}

/** Reset state on any lazily instantiated resettable transport adapters without instantiating inactive ones. */
export function resetRegisteredMasonTransports(): void {
  for (let i = 0; i < orderedSlots.length; i++) {
    const inst = orderedSlots[i]!.instance;
    if (inst !== null && isResettableAdapter(inst)) {
      inst.resetState();
    }
  }
}

/** Flush queued batch mutations across all lazily instantiated transports that support `batch.flushBatch`. */
export function flushRegisteredMasonTransports(): number {
  let executed = 0;
  for (let i = 0; i < orderedSlots.length; i++) {
    const inst = orderedSlots[i]!.instance;
    if (inst?.batch) {
      executed += inst.batch.flushBatch() || 0;
    }
  }
  return executed;
}

/* ---- Built-in Platform Transport Registrations ---- */

registerMasonTransport('android-batch', {
  priority: 10,
  isAvailable: () => resolveAndroidBatchBridge() !== null,
  create: createAndroidBatchMasonAdapter,
});

registerMasonTransport('android-sab', {
  priority: 20,
  isAvailable: () => ANDROID_SAB_PROXY_ADAPTER.isAvailable(),
  create: () => ANDROID_SAB_PROXY_ADAPTER,
});

registerMasonTransport('windows-winui', {
  priority: 30,
  isAvailable: () => resolveWinUIBridge() !== null,
  create: createWinUIMasonAdapter,
});

registerMasonTransport('linux-gtk4', {
  priority: 40,
  isAvailable: () => resolveLinuxBatchBridge() !== null,
  create: createLinuxGtk4MasonAdapter,
});

registerMasonTransport('ios-batch', {
  priority: 50,
  isAvailable: () => resolveIOSBatchBridge() !== null,
  create: createIOSBatchMasonAdapter,
});

// Desktop Node-API SAB adapter is resolved explicitly by kind (`resolveMasonTransport('desktop-kernel')`)
// when a `CompatKernelHost` is provided to `_setupUI(host)`, never auto-selected in headless mode.
registerMasonTransport('desktop-kernel', {
  priority: 1000,
  isAvailable: () => false,
  create: createDesktopKernelMasonAdapter,
});
