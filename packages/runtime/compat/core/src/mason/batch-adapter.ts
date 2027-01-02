/**
 * Double-buffered `MasonBatchFrameQueue` and single capability-driven
 * `createMasonBatchAdapter(kind, transport, capabilities)` factory replacing
 * four copy-pasted platform batch adapters (WinUI, Android, iOS, Linux GTK4).
 */

import type { MasonBatchTransport } from '@ns-experiment/layout-mason';
import {
  MasonBatchEncoder,
  MasonBatchInputProp,
  MasonBatchNodeKind,
  MasonBatchScrollFlag,
  mapMasonOpcodeToBatchKind,
  translateMasonEventMaskToBatch,
} from '@ns-experiment/layout-mason/batch-protocol';
import { sanitizeCssDeclValue } from '../mason-css.js';
import type { View } from '../view.js';
import { minHeightProperty } from '../view/view-box-properties.js';
import { MasonDOMRect } from './dom-geometry.js';
import { dispatchNativeBridgeEvent } from './events.js';
import type {
  MasonBatchFlushCapability,
  MasonDebugCapability,
  MasonEventCapability,
  MasonFocusCapability,
  MasonForeignViewCapability,
  MasonHostAdapter,
  MasonHostAdapterCapabilities,
  MasonHostKind,
  MasonMeasurementCapability,
  MasonPointerCaptureCapability,
  MasonScrollCapability,
  MasonTreeCapability,
  MasonVisualCapability,
} from './types.js';

export function mapStretchToObjectFit(stretch: string): string {
  switch (stretch.trim().toLowerCase()) {
    case 'aspectfill':
    case 'cover':
      return 'cover';
    case 'aspectfit':
    case 'contain':
      return 'contain';
    case 'none':
      return 'none';
    default:
      return 'fill';
  }
}

export function computeScrollFlags(orientation: string, showIndicator: boolean): number {
  const o = (orientation || 'vertical').trim().toLowerCase();
  let flags = 0;
  if (o === 'horizontal' || o === 'both') flags |= MasonBatchScrollFlag.ScrollX;
  if (o !== 'horizontal') flags |= MasonBatchScrollFlag.ScrollY;
  if (showIndicator) flags |= MasonBatchScrollFlag.ShowIndicator;
  return flags;
}

const DEFAULT_SCROLL_FLAGS = MasonBatchScrollFlag.ScrollY | MasonBatchScrollFlag.ShowIndicator;

/**
 * Extended platform transport built on `@ns-experiment/layout-mason`'s `MasonBatchTransport`.
 * Each platform module (`transports/{winui,android-batch,ios-batch,linux-gtk4}.ts`)
 * implements only its tiny native bridge hooks and passes them to `createMasonBatchAdapter`.
 */
export interface MasonExtendedBatchTransport extends MasonBatchTransport {
  isAvailable(): boolean;
  /** Returns the current native bridge object identity so hot-swapped bridges re-wire callbacks cleanly. */
  getBridgeToken?(): unknown;
  setRoot?(nodeId: number): void;
  /** WinUI-style adoption where native allocates and returns a new node ID. */
  adoptForeignElement?(nativeElement: unknown): number;
  /** Android/iOS/Linux-style adoption where JS allocates the node ID and binds the native view after flush. */
  registerForeignWithId?(nodeId: number, nativeElement: unknown): void;
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  readonly debug?: MasonDebugCapability;
}

/**
 * Double-buffered 1-crossing JS->Native `MASON_BATCH_PROTOCOL v1` frame queue.
 *
 * Swaps encoder slabs BEFORE calling `execFn(commands, strings)` and guards
 * nested re-entrant flushes with `try/finally`, guaranteeing that live
 * `Uint8Array` views passed to native code are never overwritten in place by
 * re-entrant callbacks and that thrown errors leave the queue cleanly reset.
 */
export class MasonBatchFrameQueue {
  private activeEncoder = new MasonBatchEncoder();
  private spareEncoder = new MasonBatchEncoder();
  private flushingDepth = 0;

  readonly scrollFlags = new Map<number, number>();
  nextNodeId = 1;
  pendingRootId = 0;
  flushScheduled = false;
  totalFlushes = 0;
  totalCommands = 0;

  constructor(
    private readonly execFn: (commands: Uint8Array, strings: Uint8Array) => number,
    private readonly onAfterFlush?: (pendingRootId: number) => void,
  ) {}

  get encoder(): MasonBatchEncoder {
    return this.activeEncoder;
  }

  reset(): void {
    if (this.flushingDepth > 0) {
      // Never clobber an in-flight slab if reset() is invoked re-entrantly.
      this.activeEncoder = new MasonBatchEncoder();
      this.spareEncoder = new MasonBatchEncoder();
    } else {
      this.activeEncoder.reset();
      this.spareEncoder.reset();
    }
    this.scrollFlags.clear();
    this.nextNodeId = 1;
    this.pendingRootId = 0;
    this.flushScheduled = false;
    this.totalFlushes = 0;
    this.totalCommands = 0;
  }

  allocateNodeId(): number {
    return this.nextNodeId++;
  }

  syncExternalNodeId(id: number): void {
    if (id >= this.nextNodeId) {
      this.nextNodeId = id + 1;
    }
  }

  schedule(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    const run = (): void => {
      this.flush();
    };
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(run);
    } else {
      Promise.resolve().then(run);
    }
  }

  flush(): number {
    this.flushScheduled = false;
    const rootId = this.pendingRootId;
    const encoderToFlush = this.activeEncoder;
    const count = encoderToFlush.commandCount;
    let res = 0;

    if (count > 0) {
      // Swap slabs BEFORE finishing & calling execFn so re-entrant mutations
      // or nested flushes write to an isolated encoder slab.
      this.activeEncoder = this.flushingDepth === 0 ? this.spareEncoder : new MasonBatchEncoder();
      const { commands, strings } = encoderToFlush.finish();
      this.flushingDepth++;
      try {
        res = this.execFn(commands, strings);
        this.totalFlushes++;
        this.totalCommands += count;
      } finally {
        this.flushingDepth--;
        encoderToFlush.reset();
        if (this.flushingDepth === 0) {
          this.spareEncoder = encoderToFlush;
        }
      }
    }

    if (rootId > 0 && this.pendingRootId === rootId) {
      this.pendingRootId = 0;
      this.onAfterFlush?.(rootId);
    }
    return res;
  }
}

export interface ResettableMasonHostAdapter extends MasonHostAdapter {
  resetState(): void;
}

/**
 * Capability-driven factory creating a full `MasonHostAdapter` over any
 * `MasonExtendedBatchTransport` (WinUI 3, Android Batch, iOS Batch, Linux GTK4).
 */
export function createMasonBatchAdapter(
  kind: MasonHostKind,
  transport: MasonExtendedBatchTransport,
  capabilities: MasonHostAdapterCapabilities,
): ResettableMasonHostAdapter {
  const nodes = new Map<number, View>();
  let wiredToken: unknown = null;

  const queue = new MasonBatchFrameQueue(
    (commands, strings) => transport.execBatch(commands, strings),
    transport.setRoot ? (rootId) => transport.setRoot?.(rootId) : undefined,
  );

  const ensureWired = (): void => {
    const token = transport.getBridgeToken ? transport.getBridgeToken() : transport;
    if (!token || wiredToken === token) return;
    wiredToken = token;
    queue.reset();
    nodes.clear();
    transport.setEventCallback?.((nodeId, evType, json) => {
      dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
    });
  };

  const flushIfPending = (): number => {
    if (queue.encoder.commandCount > 0 || queue.pendingRootId > 0) {
      return queue.flush();
    }
    return 0;
  };

  const tree: MasonTreeCapability = {
    destroyNode(_view, nodeId) {
      nodes.delete(nodeId);
      queue.scrollFlags.delete(nodeId);
      queue.encoder.destroyNode(nodeId);
      queue.schedule();
    },
    appendChild(_p, parentId, _c, childId) {
      queue.encoder.insertChild(parentId, childId, -1);
      queue.schedule();
    },
    insertChild(_p, parentId, _c, childId, index) {
      queue.encoder.insertChild(parentId, childId, index);
      queue.schedule();
    },
    removeChild(_p, parentId, _c, childId) {
      queue.encoder.removeChild(parentId, childId);
      queue.schedule();
    },
    ...(transport.setRoot
      ? {
          setRoot(_view: View, nodeId: number) {
            queue.pendingRootId = nodeId;
            queue.schedule();
          },
        }
      : {}),
  };

  const scroll: MasonScrollCapability = {
    setScrollOptions(_v, nodeId, orient, show) {
      const flags = computeScrollFlags(orient, show);
      queue.scrollFlags.set(nodeId, flags);
      queue.encoder.setScrollOptions(nodeId, flags, 0, 0, false, false);
      queue.schedule();
    },
    scrollTo(_v, nodeId, x, y, animated) {
      const flags = queue.scrollFlags.get(nodeId) ?? DEFAULT_SCROLL_FLAGS;
      queue.encoder.setScrollOptions(nodeId, flags, x, y, true, animated);
      queue.schedule();
    },
    getScrollOffset(_v, nodeId) {
      if (!transport.isAvailable()) return null;
      flushIfPending();
      return transport.getScrollOffset?.(nodeId) ?? null;
    },
  };

  const foreignView: MasonForeignViewCapability | undefined =
    transport.adoptForeignElement || transport.registerForeignWithId
      ? {
          adoptForeignView(view, nativeElement) {
            if (!transport.isAvailable()) return 0;
            ensureWired();
            if (transport.adoptForeignElement) {
              flushIfPending();
              const id = transport.adoptForeignElement(nativeElement);
              if (id > 0) {
                queue.syncExternalNodeId(id);
                nodes.set(id, view);
              }
              return id;
            }
            if (transport.registerForeignWithId) {
              const id = queue.allocateNodeId();
              nodes.set(id, view);
              queue.encoder.createNode(id, MasonBatchNodeKind.Foreign);
              queue.flush();
              transport.registerForeignWithId(id, nativeElement);
              return id;
            }
            return 0;
          },
        }
      : undefined;

  const pointerCapture: MasonPointerCaptureCapability | undefined = transport.setPointerCapture
    ? {
        setPointerCapture(_v, nodeId, pointerId) {
          if (!transport.isAvailable()) return false;
          flushIfPending();
          return Boolean(transport.setPointerCapture?.(nodeId, pointerId));
        },
        releasePointerCapture(_v, nodeId, pointerId) {
          if (!transport.isAvailable()) return;
          flushIfPending();
          transport.releasePointerCapture?.(nodeId, pointerId);
        },
      }
    : undefined;

  const visual: MasonVisualCapability = {
    setTransform(_v, nodeId, tx, ty, sx, sy, rot) {
      const ftx = Number.isFinite(tx) ? tx : 0;
      const fty = Number.isFinite(ty) ? ty : 0;
      const fsx = Number.isFinite(sx) ? sx : 1;
      const fsy = Number.isFinite(sy) ? sy : 1;
      const frot = Number.isFinite(rot) ? rot : 0;
      queue.encoder.applyCssDecls(
        nodeId,
        `transform:translate(${ftx}px, ${fty}px) rotate(${frot}deg) scale(${fsx}, ${fsy});`,
      );
      queue.schedule();
    },
    setImageStretch(_v, nodeId, stretch) {
      if (!stretch) return;
      queue.encoder.applyCssDecls(nodeId, `object-fit:${mapStretchToObjectFit(stretch)};`);
      queue.schedule();
    },
  };

  const focus: MasonFocusCapability = {
    focusNode(_v, nodeId) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 1);
      queue.schedule();
    },
    blurNode(_v, nodeId) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 0);
      queue.schedule();
    },
  };

  const measurement: MasonMeasurementCapability = {
    getBoundingRect(_v, nodeId) {
      if (!transport.isAvailable()) return null;
      flushIfPending();
      const r = transport.getRect?.(nodeId);
      return r ? MasonDOMRect.fromRect(r) : null;
    },
  };

  const events: MasonEventCapability = {
    enableEvents(_v, nodeId, mask) {
      queue.encoder.setEventMask(nodeId, translateMasonEventMaskToBatch(mask));
      queue.schedule();
    },
    setPseudoState(_v, nodeId, pseudoMask) {
      queue.encoder.setPseudoState(nodeId, pseudoMask);
      queue.schedule();
    },
    setAria(_v, nodeId, propId, value) {
      queue.encoder.setAria(nodeId, propId, value);
      queue.schedule();
    },
  };

  const batch: MasonBatchFlushCapability = {
    flushBatch: () => flushIfPending(),
  };

  return {
    kind,
    capabilities,
    tree,
    scroll,
    visual,
    focus,
    measurement,
    events,
    batch,
    ...(foreignView ? { foreignView } : {}),
    ...(pointerCapture ? { pointerCapture } : {}),
    ...(transport.debug ? { debug: transport.debug } : {}),
    resetState() {
      wiredToken = null;
      nodes.clear();
      queue.reset();
    },
    isAvailable: () => transport.isAvailable(),
    createNode(view, opcode) {
      if (!transport.isAvailable()) {
        throw new Error(
          `MasonHostAdapter("${kind}").createNode() called while transport is unavailable. Check adapter.isAvailable() first.`,
        );
      }
      ensureWired();
      const id = queue.allocateNodeId();
      nodes.set(id, view);
      queue.encoder.createNode(id, mapMasonOpcodeToBatchKind(opcode));
      queue.schedule();
      return id;
    },
    getNativeView(_v, nodeId) {
      if (!transport.isAvailable()) return undefined;
      flushIfPending();
      return transport.getNativeElement?.(nodeId);
    },
    applyCssBlock(_v, nodeId, css) {
      if (!css) return;
      queue.encoder.applyCssDecls(nodeId, css);
      queue.schedule();
    },
    setOpacity(_v, nodeId, opacity) {
      if (!Number.isFinite(opacity)) return;
      queue.encoder.applyCssDecls(nodeId, `opacity:${opacity};`);
      queue.schedule();
    },
    setClip(_v, nodeId, clip) {
      queue.encoder.applyCssDecls(nodeId, clip ? 'overflow:hidden;' : 'overflow:visible;');
      queue.schedule();
    },
    setText(_v, nodeId, text) {
      queue.encoder.setText(nodeId, text ?? '');
      queue.schedule();
    },
    setFontFamily(_v, nodeId, family) {
      const safe = sanitizeCssDeclValue(family);
      if (!safe) return;
      queue.encoder.applyCssDecls(nodeId, `font-family:${safe};`);
      queue.schedule();
    },
    setImageSrc(_v, nodeId, src) {
      queue.encoder.setImageSrc(nodeId, src ?? '');
      queue.schedule();
    },
    setInputProps(view, nodeId, props) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, props.text ?? '');
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, props.hint ?? '');
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Readonly, props.editable ? 0 : 1);
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Secure, props.secure ? 1 : 0);
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Multiline, props.multiline ? 1 : 0);
      if (
        props.multiline &&
        Number.isFinite(props.rows) &&
        props.rows > 0 &&
        !minHeightProperty.isSet(view)
      ) {
        const rows = Math.max(1, Math.trunc(props.rows));
        queue.encoder.applyCssDecls(nodeId, `min-height:${+(rows * 1.4).toFixed(2)}em;`);
      }
      queue.schedule();
    },
    setInputText(_v, nodeId, text) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, text ?? '');
      queue.schedule();
    },
    setInputHint(_v, nodeId, hint) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, hint ?? '');
      queue.schedule();
    },
  };
}
