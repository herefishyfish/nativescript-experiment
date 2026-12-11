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

export interface WidgetCommandSink<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
}

export interface GestureEvent<TNode extends number = number> {
  readonly nodeId: TNode;
  readonly type: GestureTypeValue;
  readonly state: GestureStateValue;
  readonly x: number;
  readonly y: number;
  readonly deltaX?: number;
  readonly deltaY?: number;
  readonly scale?: number;
  readonly rotation?: number;
  readonly direction?: SwipeDirectionValue;
  readonly timestamp?: number;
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
    directionMask = SwipeDirection.LEFT |
      SwipeDirection.RIGHT |
      SwipeDirection.UP |
      SwipeDirection.DOWN,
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
