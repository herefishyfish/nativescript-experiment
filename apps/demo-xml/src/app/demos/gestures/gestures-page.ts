import type { NodeId } from '@ns-experiment/kernel';
import {
  GestureState,
  GestureType,
  SwipeDirection,
  createGestureController,
  type GestureEvent,
  type NativeGestureController,
} from '@ns-experiment/widget-gestures';
import { fromObject, type NsXmlHostContext, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

type RecognizerKey = 'tap' | 'doubleTap' | 'longPress' | 'pan' | 'swipe' | 'pinch';

const GESTURE_NAMES: Readonly<Record<number, string>> = {
  [GestureType.TAP]: 'TAP',
  [GestureType.DOUBLE_TAP]: 'DOUBLE-TAP',
  [GestureType.LONG_PRESS]: 'LONG-PRESS',
  [GestureType.PAN]: 'PAN',
  [GestureType.PINCH]: 'PINCH',
  [GestureType.SWIPE]: 'SWIPE',
};

const STATE_NAMES: Readonly<Record<number, string>> = {
  [GestureState.BEGAN]: 'BEGAN',
  [GestureState.CHANGED]: 'CHANGED',
  [GestureState.ENDED]: 'ENDED',
  [GestureState.CANCELLED]: 'CANCELLED',
};

function directionName(dir: number | undefined): string {
  switch (dir) {
    case SwipeDirection.LEFT:
      return 'LEFT';
    case SwipeDirection.RIGHT:
      return 'RIGHT';
    case SwipeDirection.UP:
      return 'UP';
    case SwipeDirection.DOWN:
      return 'DOWN';
    default:
      return 'NONE';
  }
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host?.kernel ? (page.host as NsXmlHostContext) : null;

  const controller: NativeGestureController<NodeId> | null = host
    ? createGestureController<NodeId>({
        kernel: host.kernel,
        registerNodeValueListener: (nodeId, listener) =>
          host.registerNodeValueListener(nodeId, listener),
      })
    : null;

  const unsubs = new Map<RecognizerKey, () => void>();
  let padNodeId: NodeId | null = null;
  let eventCount = 0;
  let logEntries: string[] = ['Ready • Touch the pad or trigger a payload below'];

  const handleGesture = (ev: GestureEvent<NodeId>): void => {
    eventCount += 1;
    const name = GESTURE_NAMES[ev.type] ?? `TYPE_${ev.type}`;
    const state = STATE_NAMES[ev.state] ?? 'UNKNOWN';
    let extra = '';
    if (ev.deltaX !== undefined || ev.deltaY !== undefined) {
      extra = `  Δ(${Math.round(ev.deltaX ?? 0)}, ${Math.round(ev.deltaY ?? 0)})`;
    } else if (ev.scale !== undefined) {
      extra = `  scale=${ev.scale.toFixed(2)}x`;
    } else if (ev.direction !== undefined) {
      extra = `  dir=${directionName(ev.direction)}`;
    }
    const detail = `${state} at (${Math.round(ev.x)}, ${Math.round(ev.y)})${extra}`;
    logEntries = [`#${eventCount} ${name} ${detail}`, ...logEntries].slice(0, 4);

    vm.set('eventCount', eventCount);
    vm.set('lastGestureTitle', name);
    vm.set('lastGestureDetail', detail);
    vm.set('eventLog', logEntries);
  };

  const subscribeKey = (key: RecognizerKey): void => {
    if (!controller || padNodeId === null || unsubs.has(key)) return;
    let unsub: () => void;
    switch (key) {
      case 'tap':
        unsub = controller.onTap(padNodeId, handleGesture);
        break;
      case 'doubleTap':
        unsub = controller.onDoubleTap(padNodeId, handleGesture);
        break;
      case 'longPress':
        unsub = controller.onLongPress(padNodeId, handleGesture);
        break;
      case 'pan':
        unsub = controller.onPan(padNodeId, handleGesture);
        break;
      case 'swipe':
        unsub = controller.onSwipe(padNodeId, handleGesture);
        break;
      case 'pinch':
        unsub = controller.onPinch(padNodeId, handleGesture);
        break;
    }
    unsubs.set(key, unsub);
  };

  const syncToggleFlags = (): void => {
    vm.set('tapEnabled', unsubs.has('tap'));
    vm.set('doubleTapEnabled', unsubs.has('doubleTap'));
    vm.set('longPressEnabled', unsubs.has('longPress'));
    vm.set('panEnabled', unsubs.has('pan'));
    vm.set('swipeEnabled', unsubs.has('swipe'));
    vm.set('pinchEnabled', unsubs.has('pinch'));
    vm.set('activeCount', unsubs.size);
  };

  const dispatchSimulated = (key: RecognizerKey): void => {
    if (!controller || padNodeId === null) return;
    const rawPayloads: Readonly<Record<RecognizerKey, Record<string, unknown>>> = {
      tap: { type: GestureType.TAP, name: 'tap', state: GestureState.ENDED, x: 140, y: 64 },
      doubleTap: {
        type: GestureType.DOUBLE_TAP,
        name: 'doubleTap',
        state: GestureState.ENDED,
        x: 168,
        y: 72,
      },
      longPress: {
        type: GestureType.LONG_PRESS,
        name: 'longPress',
        state: GestureState.BEGAN,
        x: 192,
        y: 80,
      },
      pan: {
        type: GestureType.PAN,
        name: 'pan',
        state: GestureState.CHANGED,
        x: 210,
        y: 58,
        deltaX: 42,
        deltaY: -18,
      },
      swipe: {
        type: GestureType.SWIPE,
        name: 'swipe',
        state: GestureState.ENDED,
        x: 120,
        y: 76,
        direction: SwipeDirection.LEFT,
      },
      pinch: {
        type: GestureType.PINCH,
        name: 'pinch',
        state: GestureState.CHANGED,
        x: 180,
        y: 76,
        scale: 1.45,
      },
    };
    const invoked = controller.registry.dispatchNativeValueEvent(
      padNodeId,
      'gesture',
      JSON.stringify(rawPayloads[key]),
    );
    if (invoked === 0) {
      vm.set('lastGestureTitle', `${key.toUpperCase()} IGNORED`);
      vm.set('lastGestureDetail', `Recognizer "${key}" is currently disabled`);
    }
  };

  const vm = fromObject({
    lastGestureTitle: 'Awaiting Gesture',
    lastGestureDetail: 'Tap, double-tap, long-press, drag, swipe, or pinch',
    eventCount: 0,
    activeCount: 6,
    tapEnabled: true,
    doubleTapEnabled: true,
    longPressEnabled: true,
    panEnabled: true,
    swipeEnabled: true,
    pinchEnabled: true,
    eventLog: logEntries,
    toggleRecognizer(key: RecognizerKey): void {
      const existing = unsubs.get(key);
      if (existing) {
        existing();
        unsubs.delete(key);
      } else {
        subscribeKey(key);
      }
      syncToggleFlags();
      host?.flush();
    },
    simulate(key: RecognizerKey): void {
      dispatchSimulated(key);
    },
  });

  page.bindingContext = vm;

  const padEl = page.getViewById('gesture-pad');
  if (padEl && controller) {
    padNodeId = padEl.id;
    const allKeys: readonly RecognizerKey[] = [
      'tap',
      'doubleTap',
      'longPress',
      'pan',
      'swipe',
      'pinch',
    ];
    for (const key of allKeys) {
      subscribeKey(key);
    }
    syncToggleFlags();
    host?.flush();

    registerPageCleanup(page, () => {
      controller.dispose();
      unsubs.clear();
    });
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
