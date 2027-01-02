/** Canonical 8-bit widget opcode for Gestures recognizer bridge (0xA8). */
export const GESTURES_WIDGET_OPCODE = 0xa8 as const;

export const GestureProp = {
  ENABLE_RECOGNIZER: 1,
  DISABLE_RECOGNIZER: 2,
} as const;

export const GestureType = {
  TAP: 1,
  DOUBLE_TAP: 2,
  LONG_PRESS: 3,
  PAN: 4,
  PINCH: 5,
  SWIPE: 6,
  ROTATION: 7,
} as const;

export type GestureTypeValue =
  (typeof GestureType)[keyof typeof GestureType];

export type GestureKindName =
  | 'tap'
  | 'doubleTap'
  | 'longPress'
  | 'pan'
  | 'pinch'
  | 'swipe'
  | 'rotation';

/** Primary value-event name emitted by Android `NsAndroidRuntime.kt` for `0xA8` gestures. */
export const GESTURE_VALUE_EVENT_NAME = 'gesture' as const;

/** Per-gesture qualified value-event names also accepted by `parseNativeGestureEvent`. */
export const GestureEventName = {
  TAP: 'gesture:tap',
  DOUBLE_TAP: 'gesture:doubleTap',
  LONG_PRESS: 'gesture:longPress',
  PAN: 'gesture:pan',
  PINCH: 'gesture:pinch',
  SWIPE: 'gesture:swipe',
  ROTATION: 'gesture:rotation',
} as const;

export const GESTURE_TYPE_TO_NAME: Readonly<Record<GestureTypeValue, GestureKindName>> =
  Object.freeze({
    [GestureType.TAP]: 'tap',
    [GestureType.DOUBLE_TAP]: 'doubleTap',
    [GestureType.LONG_PRESS]: 'longPress',
    [GestureType.PAN]: 'pan',
    [GestureType.PINCH]: 'pinch',
    [GestureType.SWIPE]: 'swipe',
    [GestureType.ROTATION]: 'rotation',
  });

export const GESTURE_NAME_TO_TYPE: Readonly<Record<GestureKindName, GestureTypeValue>> =
  Object.freeze({
    tap: GestureType.TAP,
    doubleTap: GestureType.DOUBLE_TAP,
    longPress: GestureType.LONG_PRESS,
    pan: GestureType.PAN,
    pinch: GestureType.PINCH,
    swipe: GestureType.SWIPE,
    rotation: GestureType.ROTATION,
  });

export const GestureState = {
  BEGAN: 0,
  CHANGED: 1,
  ENDED: 2,
  CANCELLED: 3,
} as const;

export type GestureStateValue =
  (typeof GestureState)[keyof typeof GestureState];

export const SwipeDirection = {
  RIGHT: 1 << 0,
  LEFT: 1 << 1,
  UP: 1 << 2,
  DOWN: 1 << 3,
} as const;

export type SwipeDirectionValue =
  (typeof SwipeDirection)[keyof typeof SwipeDirection];

export const ALL_SWIPE_DIRECTIONS: number =
  SwipeDirection.LEFT |
  SwipeDirection.RIGHT |
  SwipeDirection.UP |
  SwipeDirection.DOWN;

export interface WidgetCommandSink<TNode extends number = number> {
  createNode?(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp?(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
}

/** Structural host target compatible with `KernelHostRuntime` (and lightweight mocks). */
export interface GestureHostTarget<TNode extends number = number> {
  readonly kernel: WidgetCommandSink<TNode>;
  registerNodeValueListener?(
    nodeId: TNode | number,
    listener: (eventName: string, rawValue: string) => void,
  ): () => void;
}

export interface GestureEvent<TNode extends number = number> {
  readonly nodeId: TNode;
  readonly type: GestureTypeValue;
  readonly name?: GestureKindName | undefined;
  readonly state: GestureStateValue;
  readonly x: number;
  readonly y: number;
  readonly deltaX?: number | undefined;
  readonly deltaY?: number | undefined;
  readonly scale?: number | undefined;
  readonly rotation?: number | undefined;
  readonly direction?: SwipeDirectionValue | undefined;
  readonly timestamp?: number | undefined;
}

export type GestureListener<TNode extends number = number> = (
  event: GestureEvent<TNode>,
) => void;

/** Enables a native gesture recognizer bit/type on `nodeId`. */
export function enableGestureRecognizer<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  gestureType: GestureTypeValue,
  configFlags = 0,
): void {
  sink.setWidgetProp(
    nodeId,
    GESTURES_WIDGET_OPCODE,
    GestureProp.ENABLE_RECOGNIZER,
    gestureType >>> 0,
    configFlags >>> 0,
  );
}

/** Disables a native gesture recognizer type on `nodeId`. */
export function disableGestureRecognizer<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  gestureType: GestureTypeValue,
): void {
  sink.setWidgetProp(
    nodeId,
    GESTURES_WIDGET_OPCODE,
    GestureProp.DISABLE_RECOGNIZER,
    gestureType >>> 0,
  );
}

function resolveGestureTypeFromName(raw: unknown): GestureTypeValue | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const key = trimmed.startsWith('gesture:') ? trimmed.slice('gesture:'.length) : trimmed;
  if (key in GESTURE_NAME_TO_TYPE) {
    return GESTURE_NAME_TO_TYPE[key as GestureKindName];
  }
  const lower = key.toLowerCase();
  switch (lower) {
    case 'tap':
      return GestureType.TAP;
    case 'doubletap':
    case 'double_tap':
      return GestureType.DOUBLE_TAP;
    case 'longpress':
    case 'long_press':
      return GestureType.LONG_PRESS;
    case 'pan':
      return GestureType.PAN;
    case 'pinch':
      return GestureType.PINCH;
    case 'swipe':
      return GestureType.SWIPE;
    case 'rotation':
    case 'rotate':
      return GestureType.ROTATION;
    default:
      return null;
  }
}

function resolveGestureTypeValue(rawType: unknown, rawName: unknown, eventName: string): GestureTypeValue | null {
  if (typeof rawType === 'number' && Number.isInteger(rawType) && rawType >= 1 && rawType <= 7) {
    return rawType as GestureTypeValue;
  }
  return resolveGestureTypeFromName(rawName) ?? resolveGestureTypeFromName(eventName);
}

function resolveGestureState(rawState: unknown): GestureStateValue {
  if (typeof rawState === 'number' && Number.isInteger(rawState) && rawState >= 0 && rawState <= 3) {
    return rawState as GestureStateValue;
  }
  if (typeof rawState === 'string') {
    switch (rawState.toLowerCase()) {
      case 'began':
      case 'start':
        return GestureState.BEGAN;
      case 'changed':
      case 'move':
        return GestureState.CHANGED;
      case 'cancelled':
      case 'canceled':
        return GestureState.CANCELLED;
      default:
        return GestureState.ENDED;
    }
  }
  return GestureState.ENDED;
}

function resolveSwipeDirection(rawDir: unknown): SwipeDirectionValue | undefined {
  if (
    rawDir === SwipeDirection.RIGHT ||
    rawDir === SwipeDirection.LEFT ||
    rawDir === SwipeDirection.UP ||
    rawDir === SwipeDirection.DOWN
  ) {
    return rawDir;
  }
  if (typeof rawDir === 'string') {
    switch (rawDir.toLowerCase()) {
      case 'right':
        return SwipeDirection.RIGHT;
      case 'left':
        return SwipeDirection.LEFT;
      case 'up':
        return SwipeDirection.UP;
      case 'down':
        return SwipeDirection.DOWN;
    }
  }
  return undefined;
}

/** Returns `true` if `eventName` is `"gesture"` or `"gesture:<kind>"`. */
export function isGestureValueEvent(eventName: string): boolean {
  return eventName === GESTURE_VALUE_EVENT_NAME || eventName.startsWith('gesture:');
}

/**
 * Parses a native Android `NsAndroidRuntime.emitNodeValueEvent` gesture payload into a
 * typed `GestureEvent<TNode>`.
 *
 * Accepts BOTH `"gesture"` (with `type`/`name` inside JSON) AND `"gesture:doubleTap"`,
 * `"gesture:longPress"`, `"gesture:pan"`, `"gesture:swipe"`, `"gesture:pinch"`,
 * `"gesture:rotation"`, `"gesture:tap"`.
 */
export function parseNativeGestureEvent<TNode extends number = number>(
  nodeId: TNode,
  eventName: string,
  rawPayload: string,
): GestureEvent<TNode> | null {
  if (!isGestureValueEvent(eventName)) return null;

  let obj: Record<string, unknown> = {};
  const trimmed = typeof rawPayload === 'string' ? rawPayload.trim() : '';
  if (trimmed.length > 0) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }

  const type = resolveGestureTypeValue(obj['type'], obj['name'], eventName);
  if (type === null) return null;

  const state = resolveGestureState(obj['state']);
  const x = typeof obj['x'] === 'number' && Number.isFinite(obj['x']) ? obj['x'] : 0;
  const y = typeof obj['y'] === 'number' && Number.isFinite(obj['y']) ? obj['y'] : 0;

  const deltaX =
    typeof obj['deltaX'] === 'number' && Number.isFinite(obj['deltaX']) ? obj['deltaX'] : undefined;
  const deltaY =
    typeof obj['deltaY'] === 'number' && Number.isFinite(obj['deltaY']) ? obj['deltaY'] : undefined;
  const scale =
    typeof obj['scale'] === 'number' && Number.isFinite(obj['scale']) ? obj['scale'] : undefined;
  const rotation =
    typeof obj['rotation'] === 'number' && Number.isFinite(obj['rotation'])
      ? obj['rotation']
      : undefined;
  const direction = resolveSwipeDirection(obj['direction']);
  const timestamp =
    typeof obj['timestamp'] === 'number' && Number.isFinite(obj['timestamp'])
      ? obj['timestamp']
      : undefined;

  return {
    nodeId,
    type,
    name: GESTURE_TYPE_TO_NAME[type],
    state,
    x,
    y,
    ...(deltaX !== undefined ? { deltaX } : {}),
    ...(deltaY !== undefined ? { deltaY } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(direction !== undefined ? { direction } : {}),
    ...(timestamp !== undefined ? { timestamp } : {}),
  };
}

/**
 * NodeId-keyed gesture recognizer registry supporting tap, doubleTap,
 * longPress, pan, pinch, swipe, and rotation events. Automatically enables and
 * disables native host recognizers via `WidgetCommandSink`.
 */
export class GestureRegistry<TNode extends number = number> {
  private readonly sink: WidgetCommandSink<TNode> | undefined;
  private readonly listeners = new Map<
    TNode,
    Map<GestureTypeValue, Set<GestureListener<TNode>>>
  >();

  constructor(sink?: WidgetCommandSink<TNode>) {
    this.sink = sink;
  }

  observe(
    nodeId: TNode,
    type: GestureTypeValue,
    listener: GestureListener<TNode>,
    configFlags = 0,
  ): () => void {
    let byType = this.listeners.get(nodeId);
    if (!byType) {
      byType = new Map();
      this.listeners.set(nodeId, byType);
    }
    let set = byType.get(type);
    const isFirst = !set || set.size === 0;
    if (!set) {
      set = new Set();
      byType.set(type, set);
    }
    set.add(listener);

    if (isFirst && this.sink) {
      enableGestureRecognizer(this.sink, nodeId, type, configFlags);
    }

    return () => {
      set.delete(listener);
      if (set.size === 0) {
        byType.delete(type);
        if (this.sink) {
          disableGestureRecognizer(this.sink, nodeId, type);
        }
        if (byType.size === 0) {
          this.listeners.delete(nodeId);
        }
      }
    };
  }

  onTap(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.TAP, listener);
  }

  onDoubleTap(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.DOUBLE_TAP, listener);
  }

  onLongPress(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.LONG_PRESS, listener);
  }

  onPan(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.PAN, listener);
  }

  onPinch(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.PINCH, listener);
  }

  onSwipe(
    nodeId: TNode,
    listener: GestureListener<TNode>,
    directionMask = ALL_SWIPE_DIRECTIONS,
  ): () => void {
    return this.observe(nodeId, GestureType.SWIPE, listener, directionMask);
  }

  onRotation(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.ROTATION, listener);
  }

  dispatch(event: GestureEvent<TNode>): number {
    const byType = this.listeners.get(event.nodeId);
    const set = byType?.get(event.type);
    if (!set || set.size === 0) return 0;
    let invoked = 0;
    for (const listener of [...set]) {
      listener(event);
      invoked += 1;
    }
    return invoked;
  }

  /**
   * Parses a native `NsUiEventListener.onNodeValueEvent(nodeId, eventName, rawValue)`
   * gesture callback and dispatches it to any registered listeners on `nodeId`.
   */
  dispatchNativeValueEvent(nodeId: TNode, eventName: string, rawValue: string): number {
    const parsed = parseNativeGestureEvent(nodeId, eventName, rawValue);
    if (!parsed) return 0;
    return this.dispatch(parsed);
  }

  clearNode(nodeId: TNode): void {
    const byType = this.listeners.get(nodeId);
    if (!byType) return;
    if (this.sink) {
      for (const type of byType.keys()) {
        disableGestureRecognizer(this.sink, nodeId, type);
      }
    }
    this.listeners.delete(nodeId);
  }

  clearAll(): void {
    for (const nodeId of [...this.listeners.keys()]) {
      this.clearNode(nodeId);
    }
  }
}

/* ============================================================================
 * High-Level Native 0xA8 Attachment Helpers (KernelHostRuntime-ready)
 * ============================================================================ */

function isGestureHostTarget<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
): target is GestureHostTarget<TNode> {
  return 'kernel' in target && target.kernel !== undefined;
}

/**
 * Attaches a native `0xA8` gesture recognizer on `nodeId` and wires
 * `host.registerNodeValueListener` (when available) so native Android gesture JSON
 * events are parsed and delivered directly to `listener`.
 *
 * Returns a cleanup function that unregisters the listener and disables the native recognizer.
 */
export function attachGesture<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  gesture: GestureTypeValue | GestureKindName,
  listener: GestureListener<TNode>,
  configFlags = 0,
): () => void {
  const gestureType =
    typeof gesture === 'number' ? gesture : GESTURE_NAME_TO_TYPE[gesture];
  const sink = isGestureHostTarget(target) ? target.kernel : target;
  enableGestureRecognizer(sink, nodeId, gestureType, configFlags);

  let unsubHost: (() => void) | null = null;
  if (isGestureHostTarget(target) && typeof target.registerNodeValueListener === 'function') {
    unsubHost = target.registerNodeValueListener(nodeId, (eventName, rawValue) => {
      const event = parseNativeGestureEvent(nodeId, eventName, rawValue);
      if (event && event.type === gestureType) {
        listener(event);
      }
    });
  }

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    unsubHost?.();
    unsubHost = null;
    disableGestureRecognizer(sink, nodeId, gestureType);
  };
}

export function attachTap<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
): () => void {
  return attachGesture(target, nodeId, GestureType.TAP, listener);
}

export function attachDoubleTap<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
): () => void {
  return attachGesture(target, nodeId, GestureType.DOUBLE_TAP, listener);
}

export function attachLongPress<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
): () => void {
  return attachGesture(target, nodeId, GestureType.LONG_PRESS, listener);
}

export function attachPan<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
): () => void {
  return attachGesture(target, nodeId, GestureType.PAN, listener);
}

export function attachSwipe<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
  directionMask = ALL_SWIPE_DIRECTIONS,
): () => void {
  return attachGesture(target, nodeId, GestureType.SWIPE, listener, directionMask);
}

export function attachPinch<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
): () => void {
  return attachGesture(target, nodeId, GestureType.PINCH, listener);
}

export function attachRotation<TNode extends number>(
  target: GestureHostTarget<TNode> | WidgetCommandSink<TNode>,
  nodeId: TNode,
  listener: GestureListener<TNode>,
): () => void {
  return attachGesture(target, nodeId, GestureType.ROTATION, listener);
}

/**
 * Host-bound gesture controller that attaches `0xA8` recognizers on any number of nodes,
 * shares one `registerNodeValueListener` subscription per node, and cleans up all native
 * recognizers on `clearNode()` or `dispose()`.
 */
export class NativeGestureController<TNode extends number = number> {
  readonly registry: GestureRegistry<TNode>;
  private readonly host: GestureHostTarget<TNode>;
  private readonly nodeUnsubs = new Map<TNode, () => void>();
  private readonly nodeRefCounts = new Map<TNode, number>();
  private destroyed = false;

  constructor(host: GestureHostTarget<TNode>) {
    this.host = host;
    this.registry = new GestureRegistry<TNode>(host.kernel);
  }

  observe(
    nodeId: TNode,
    gesture: GestureTypeValue | GestureKindName,
    listener: GestureListener<TNode>,
    configFlags = 0,
  ): () => void {
    if (this.destroyed) return () => {};
    const type = typeof gesture === 'number' ? gesture : GESTURE_NAME_TO_TYPE[gesture];
    const prevCount = this.nodeRefCounts.get(nodeId) ?? 0;
    this.nodeRefCounts.set(nodeId, prevCount + 1);

    if (prevCount === 0 && typeof this.host.registerNodeValueListener === 'function') {
      const unsub = this.host.registerNodeValueListener(nodeId, (eventName, rawValue) => {
        this.registry.dispatchNativeValueEvent(nodeId, eventName, rawValue);
      });
      this.nodeUnsubs.set(nodeId, unsub);
    }

    const unsubReg = this.registry.observe(nodeId, type, listener, configFlags);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      unsubReg();
      const nextCount = (this.nodeRefCounts.get(nodeId) ?? 1) - 1;
      if (nextCount <= 0) {
        this.nodeRefCounts.delete(nodeId);
        this.nodeUnsubs.get(nodeId)?.();
        this.nodeUnsubs.delete(nodeId);
      } else {
        this.nodeRefCounts.set(nodeId, nextCount);
      }
    };
  }

  onTap(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.TAP, listener);
  }

  onDoubleTap(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.DOUBLE_TAP, listener);
  }

  onLongPress(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.LONG_PRESS, listener);
  }

  onPan(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.PAN, listener);
  }

  onSwipe(
    nodeId: TNode,
    listener: GestureListener<TNode>,
    directionMask = ALL_SWIPE_DIRECTIONS,
  ): () => void {
    return this.observe(nodeId, GestureType.SWIPE, listener, directionMask);
  }

  onPinch(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.PINCH, listener);
  }

  onRotation(nodeId: TNode, listener: GestureListener<TNode>): () => void {
    return this.observe(nodeId, GestureType.ROTATION, listener);
  }

  dispatchNativeValueEvent(nodeId: TNode, eventName: string, rawValue: string): number {
    return this.registry.dispatchNativeValueEvent(nodeId, eventName, rawValue);
  }

  clearNode(nodeId: TNode): void {
    this.registry.clearNode(nodeId);
    this.nodeRefCounts.delete(nodeId);
    this.nodeUnsubs.get(nodeId)?.();
    this.nodeUnsubs.delete(nodeId);
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.registry.clearAll();
    for (const unsub of this.nodeUnsubs.values()) unsub();
    this.nodeUnsubs.clear();
    this.nodeRefCounts.clear();
  }
}

export function createGestureController<TNode extends number = number>(
  host: GestureHostTarget<TNode>,
): NativeGestureController<TNode> {
  return new NativeGestureController<TNode>(host);
}

export const GESTURES_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-gestures',
  opcode: GESTURES_WIDGET_OPCODE,
  props: Object.freeze({
    enableRecognizer: Object.freeze({
      id: GestureProp.ENABLE_RECOGNIZER,
      type: 'u32_pair',
    }),
    disableRecognizer: Object.freeze({
      id: GestureProp.DISABLE_RECOGNIZER,
      type: 'u32',
    }),
  }),
});
