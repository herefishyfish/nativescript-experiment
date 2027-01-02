/**
 * W3C pointer & keyboard event synthesis, bubbling, right-click `contextmenu`
 * deduplication, pointer capture, focus/blur, pseudo-state & event-mask sync,
 * and inbound native bridge event dispatch.
 */

import { computeMasonPseudoMask } from '@ns-experiment/layout-mason/batch-protocol';
import { MasonInputProp, MasonSabOpcode } from '../sab-android.js';
import { View, type ViewBase } from '../view.js';
import { notifyMasonLayoutChange } from '../web/observers.js';
import {
  MasonEventMask,
  activePointerCaptures,
  getCompatViewHooks,
  getMasonBinding,
  lastSyncedEventMask,
  lastSyncedPseudoMask,
  parseJsonSafe,
  type MasonHostAdapterCapabilities,
  type MasonKeyboardEvent,
  type MasonKeyboardEventPayload,
  type MasonLayoutEvent,
  type MasonPointerEvent,
  type MasonPointerEventPayload,
  type MasonScrollEvent,
} from './types.js';

export function syncMasonPseudoState(view: View): void {
  const b = getMasonBinding(view);
  if (!b || b.nodeId === 0 || !b.adapter.setPseudoState) return;
  const mask = computeMasonPseudoMask(view.cssPseudoClasses);
  if ((lastSyncedPseudoMask.get(view) ?? 0) === mask) return;
  lastSyncedPseudoMask.set(view, mask);
  b.adapter.setPseudoState(view, b.nodeId, mask);
}

function hasAndroidTouchGesture(view: View): boolean {
  if (
    view.hasListeners('pan') ||
    view.hasListeners('swipe') ||
    view.hasListeners('doubleTap') ||
    view.hasListeners('longPress') ||
    view.hasListeners('touch')
  ) {
    return true;
  }
  const getObs = getCompatViewHooks(view).getGestureObservers;
  if (typeof getObs === 'function') {
    // GestureTypes bitmask: doubleTap=2, pan=8, swipe=16, longPress=64, touch=128
    return (
      (getObs.call(view, 2)?.length ?? 0) > 0 ||
      (getObs.call(view, 8)?.length ?? 0) > 0 ||
      (getObs.call(view, 16)?.length ?? 0) > 0 ||
      (getObs.call(view, 64)?.length ?? 0) > 0 ||
      (getObs.call(view, 128)?.length ?? 0) > 0
    );
  }
  return false;
}

export function computeMasonEventMask(
  view: View,
  capabilities?: MasonHostAdapterCapabilities,
): number {
  let mask = MasonEventMask.NONE;
  if (view.hasListeners('tap') || view.hasListeners('click')) {
    if (!capabilities?.defersTapToTouchGestures || !hasAndroidTouchGesture(view)) {
      mask |= MasonEventMask.TAP;
    }
  }
  if (
    view.hasListeners('pointerdown') ||
    view.hasListeners('pointerup') ||
    view.hasListeners('pointercancel')
  ) {
    mask |= MasonEventMask.POINTER;
  }
  if (view.hasListeners('pointermove')) {
    mask |= MasonEventMask.POINTER_MOVE;
  }
  const hooks = getCompatViewHooks(view);
  const scope = hooks._getActiveCssScope?.();
  if (
    view.hasListeners('pointerenter') ||
    view.hasListeners('pointerleave') ||
    scope?.mightMatchHover?.(view) === true
  ) {
    mask |= MasonEventMask.HOVER;
  }
  if (view.hasListeners('wheel')) mask |= MasonEventMask.WHEEL;
  if (view.hasListeners('contextmenu')) mask |= MasonEventMask.CONTEXTMENU;
  if (view.hasListeners('scroll')) mask |= MasonEventMask.SCROLL;
  if (
    view.hasListeners('textChange') ||
    view.hasListeners('input') ||
    view.hasListeners('returnPress') ||
    view.hasListeners('submit') ||
    view.hasListeners('keydown') ||
    view.hasListeners('keyup')
  ) {
    mask |= MasonEventMask.INPUT;
  }
  if (view.hasListeners('focus') || view.hasListeners('blur')) {
    mask |= MasonEventMask.FOCUS;
  }
  if (view.hasListeners('layoutChanged') || hooks._isMasonScroll === true) {
    mask |= MasonEventMask.LAYOUT;
  }
  return mask;
}

export function syncMasonAdapterEventMask(view: View): void {
  const b = getMasonBinding(view);
  if (!b || b.nodeId === 0 || !b.adapter.enableEvents) return;
  const mask = computeMasonEventMask(view, b.adapter.capabilities);
  const prev = lastSyncedEventMask.get(view) ?? 0;
  if (prev === mask) return;
  lastSyncedEventMask.set(view, mask);
  b.adapter.enableEvents(view, b.nodeId, mask);
}

const NON_BUBBLING_POINTER_EVENTS = new Set(['pointerenter', 'pointerleave']);
const synthesizedContextMenuPointers = new Set<number>();

function collectBubblePath(targetView: View, bubbles: boolean): View[] {
  const path: View[] = [targetView];
  if (!bubbles) return path;
  let cur: ViewBase | null | undefined = targetView.parent;
  let guard = 0;
  while (cur && guard++ < 512) {
    if (cur instanceof View) {
      path.push(cur);
    }
    cur = cur.parent;
  }
  return path;
}

export function dispatchMasonKeyboardEvent(
  view: View,
  eventName: string,
  payload: MasonKeyboardEventPayload,
): MasonKeyboardEvent {
  const path = collectBubblePath(view, true);
  const ev: MasonKeyboardEvent = {
    eventName,
    object: view,
    currentTarget: view,
    target: view,
    key: typeof payload.key === 'string' ? payload.key : '',
    code: typeof payload.code === 'string' ? payload.code : '',
    ctrlKey: Boolean(payload.ctrlKey),
    shiftKey: Boolean(payload.shiftKey),
    altKey: Boolean(payload.altKey),
    metaKey: Boolean(payload.metaKey),
    value: typeof payload.value === 'string' ? payload.value : undefined,
    defaultPrevented: false,
    cancelBubble: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.cancelBubble = true;
    },
    stopImmediatePropagation() {
      this.cancelBubble = true;
    },
  };
  for (let i = 0; i < path.length; i++) {
    const cur = path[i]!;
    ev.currentTarget = cur;
    ev.object = cur;
    if (cur.hasListeners(eventName)) {
      cur.notify(ev);
    }
    if (ev.cancelBubble) break;
  }
  return ev;
}

/**
 * Dispatch a normalized W3C pointer / mouse / wheel / contextmenu / tap event on a Mason
 * view, bubbling up `view.parent` honoring `stopPropagation()` and updating `:hover`/`:active`.
 */
export function dispatchMasonPointerEvent(
  view: View,
  eventName: string,
  payload: MasonPointerEventPayload = {},
): MasonPointerEvent {
  const normalizedName = eventName === 'click' ? 'tap' : eventName;
  const pointerId = Number(payload.pointerId ?? 1);

  if (normalizedName === 'pointerenter') {
    view.addPseudoClass('hover');
    syncMasonPseudoState(view);
  } else if (normalizedName === 'pointerleave') {
    view.deletePseudoClass('hover');
    syncMasonPseudoState(view);
  } else if (normalizedName === 'pointerdown') {
    synthesizedContextMenuPointers.delete(pointerId);
    view.addPseudoClass('active');
    syncMasonPseudoState(view);
  } else if (normalizedName === 'pointerup' || normalizedName === 'pointercancel') {
    view.deletePseudoClass('active');
    syncMasonPseudoState(view);
  }

  const clientX = Number(payload.clientX ?? payload.pageX ?? 0) || 0;
  const clientY = Number(payload.clientY ?? payload.pageY ?? 0) || 0;
  const ev: MasonPointerEvent & { object: View; currentTarget: View } = {
    eventName: normalizedName,
    object: view,
    currentTarget: view,
    target: view,
    pointerId,
    clientX,
    clientY,
    pageX: Number(payload.pageX ?? clientX) || 0,
    pageY: Number(payload.pageY ?? clientY) || 0,
    offsetX: Number(payload.offsetX ?? 0) || 0,
    offsetY: Number(payload.offsetY ?? 0) || 0,
    button: Number(payload.button ?? 0) || 0,
    buttons: Number(payload.buttons ?? (normalizedName === 'pointerdown' ? 1 : 0)) || 0,
    deltaX: Number(payload.deltaX ?? 0) || 0,
    deltaY: Number(payload.deltaY ?? 0) || 0,
    ctrlKey: Boolean(payload.ctrlKey),
    shiftKey: Boolean(payload.shiftKey),
    altKey: Boolean(payload.altKey),
    metaKey: Boolean(payload.metaKey),
    pointerType: payload.pointerType ?? 'mouse',
    defaultPrevented: false,
    cancelBubble: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.cancelBubble = true;
    },
    stopImmediatePropagation() {
      this.cancelBubble = true;
    },
  };

  // Deduplicate native `contextmenu` if we already synthesized one on `pointerdown(button=2)`
  if (normalizedName === 'contextmenu' && synthesizedContextMenuPointers.delete(pointerId)) {
    return ev;
  }

  const bubbles = !NON_BUBBLING_POINTER_EVENTS.has(normalizedName);
  const path = collectBubblePath(view, bubbles);

  for (let i = 0; i < path.length; i++) {
    const cur = path[i]!;
    ev.currentTarget = cur;
    ev.object = cur;
    if (cur.hasListeners(normalizedName)) {
      cur.notify(ev);
    }
    if (ev.cancelBubble) break;
  }

  // Right-click (`pointerdown` with `button === 2`) synthesizes `contextmenu` once along the bubble path
  if (normalizedName === 'pointerdown' && ev.button === 2) {
    const hasCtxListener = path.some((n) => n.hasListeners('contextmenu'));
    if (hasCtxListener) {
      synthesizedContextMenuPointers.add(pointerId);
      const ctxEv: MasonPointerEvent & { object: View; currentTarget: View } = {
        ...ev,
        eventName: 'contextmenu',
        defaultPrevented: false,
        cancelBubble: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.cancelBubble = true;
        },
        stopImmediatePropagation() {
          this.cancelBubble = true;
        },
      };
      for (let i = 0; i < path.length; i++) {
        const cur = path[i]!;
        ctxEv.currentTarget = cur;
        ctxEv.object = cur;
        if (cur.hasListeners('contextmenu')) {
          cur.notify(ctxEv);
        }
        if (ctxEv.cancelBubble) break;
      }
    }
  }

  return ev;
}

function toFiniteOrZero(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toOptionalNum(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function toOptionalBool(value: unknown): boolean | undefined {
  return value === undefined ? undefined : Boolean(value);
}

function toPointerPayload(obj: Record<string, unknown>): MasonPointerEventPayload {
  const out: MasonPointerEventPayload = {};
  const setNum = (
    key:
      | 'pointerId'
      | 'clientX'
      | 'clientY'
      | 'pageX'
      | 'pageY'
      | 'offsetX'
      | 'offsetY'
      | 'button'
      | 'buttons'
      | 'deltaX'
      | 'deltaY',
  ): void => {
    const v = toOptionalNum(obj[key]);
    if (v !== undefined) out[key] = v;
  };
  const setBool = (key: 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'): void => {
    const v = toOptionalBool(obj[key]);
    if (v !== undefined) out[key] = v;
  };
  setNum('pointerId');
  setNum('clientX');
  setNum('clientY');
  setNum('pageX');
  setNum('pageY');
  setNum('offsetX');
  setNum('offsetY');
  setNum('button');
  setNum('buttons');
  setNum('deltaX');
  setNum('deltaY');
  setBool('ctrlKey');
  setBool('shiftKey');
  setBool('altKey');
  setBool('metaKey');
  if (typeof obj['pointerType'] === 'string') out.pointerType = obj['pointerType'];
  return out;
}

function toKeyboardPayload(obj: Record<string, unknown>): MasonKeyboardEventPayload {
  const out: MasonKeyboardEventPayload = {};
  if (typeof obj['key'] === 'string') out.key = obj['key'];
  if (typeof obj['code'] === 'string') out.code = obj['code'];
  const ctrl = toOptionalBool(obj['ctrlKey']);
  if (ctrl !== undefined) out.ctrlKey = ctrl;
  const shift = toOptionalBool(obj['shiftKey']);
  if (shift !== undefined) out.shiftKey = shift;
  const alt = toOptionalBool(obj['altKey']);
  if (alt !== undefined) out.altKey = alt;
  const meta = toOptionalBool(obj['metaKey']);
  if (meta !== undefined) out.metaKey = meta;
  if (typeof obj['value'] === 'string') out.value = obj['value'];
  return out;
}

/** Shared inbound native event dispatcher for Android, WinUI 3, Linux GTK4, and iOS bridges. */
export function dispatchNativeBridgeEvent(
  nodeMap: Map<number, View>,
  nodeId: number,
  eventType: string,
  payloadJson: string | null | undefined,
): void {
  const view = nodeMap.get(nodeId);
  if (!view) return;
  const rawStr = typeof payloadJson === 'string' ? payloadJson : '';
  const payload = parseJsonSafe<Record<string, unknown>>(payloadJson);

  if (eventType === 'scroll') {
    let sx = 0;
    let sy = 0;
    if (payload) {
      sx = toFiniteOrZero(payload['scrollX'] ?? payload['scrollLeft'] ?? payload['x'] ?? 0);
      sy = toFiniteOrZero(payload['scrollY'] ?? payload['scrollTop'] ?? payload['y'] ?? 0);
    } else if (rawStr) {
      const parts = rawStr.split(',');
      sx = toFiniteOrZero(parts[0]);
      sy = toFiniteOrZero(parts[1]);
    }
    const hooks = getCompatViewHooks(view);
    if (typeof hooks._onNativeScrollOffset === 'function') {
      hooks._onNativeScrollOffset.call(view, sx, sy);
    } else {
      const scrollEv: MasonScrollEvent = {
        eventName: 'scroll',
        object: view,
        scrollX: sx,
        scrollY: sy,
      };
      view.notify(scrollEv);
    }
    return;
  }

  if (eventType === 'layoutChanged' || eventType === 'layout') {
    let x = 0;
    let y = 0;
    let width = 0;
    let height = 0;
    if (payload) {
      x = toFiniteOrZero(payload['x']);
      y = toFiniteOrZero(payload['y']);
      width = toFiniteOrZero(payload['width']);
      height = toFiniteOrZero(payload['height']);
    } else if (rawStr) {
      const parts = rawStr.split(',');
      x = toFiniteOrZero(parts[0]);
      y = toFiniteOrZero(parts[1]);
      width = toFiniteOrZero(parts[2]);
      height = toFiniteOrZero(parts[3]);
    }
    const layoutEv: MasonLayoutEvent = {
      eventName: 'layoutChanged',
      object: view,
      x,
      y,
      width,
      height,
    };
    view.notify(layoutEv);
    notifyMasonLayoutChange(view);
    return;
  }

  if (eventType === 'keydown' || eventType === 'keyup') {
    const keyPayload: MasonKeyboardEventPayload = payload
      ? toKeyboardPayload(payload)
      : { key: rawStr };
    dispatchMasonKeyboardEvent(view, eventType, keyPayload);
    return;
  }

  if (
    eventType === 'textChange' ||
    eventType === 'input' ||
    eventType === 'change' ||
    eventType === 'returnPress' ||
    eventType === 'submit'
  ) {
    const val = payload
      ? typeof payload['value'] === 'string'
        ? payload['value']
        : String(payload['value'] ?? '')
      : rawStr;
    view._onSabUiEvent(eventType === 'change' ? 'textChange' : eventType, val);
    return;
  }

  if (eventType === 'focus' || eventType === 'blur') {
    if (eventType === 'focus') view.addPseudoClass('focus');
    else view.deletePseudoClass('focus');
    syncMasonPseudoState(view);
    view.notify({ eventName: eventType, object: view, target: view, currentTarget: view });
    return;
  }

  let pointerPayload: MasonPointerEventPayload;
  if (payload) {
    pointerPayload = toPointerPayload(payload);
  } else if (rawStr) {
    const parts = rawStr.split(',');
    pointerPayload = {
      clientX: toFiniteOrZero(parts[0]),
      clientY: toFiniteOrZero(parts[1]),
      pointerId: toFiniteOrZero(parts[2]) || 1,
    };
  } else {
    pointerPayload = {};
  }
  dispatchMasonPointerEvent(view, eventType, pointerPayload);
}

export function masonSetPointerCapture(view: View, pointerId: number): boolean {
  const b = getMasonBinding(view);
  if (!b || b.nodeId === 0) {
    return false;
  }
  const captured = b.adapter.pointerCapture
    ? b.adapter.pointerCapture.setPointerCapture(view, b.nodeId, pointerId)
    : typeof b.adapter.setPointerCapture === 'function'
      ? b.adapter.setPointerCapture(view, b.nodeId, pointerId)
      : false;
  if (!captured) {
    return false;
  }
  let set = activePointerCaptures.get(view);
  if (!set) {
    set = new Set();
    activePointerCaptures.set(view, set);
  }
  set.add(pointerId);
  return true;
}

export function masonReleasePointerCapture(view: View, pointerId: number): void {
  activePointerCaptures.get(view)?.delete(pointerId);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    if (b.adapter.pointerCapture) {
      b.adapter.pointerCapture.releasePointerCapture(view, b.nodeId, pointerId);
    } else {
      b.adapter.releasePointerCapture?.(view, b.nodeId, pointerId);
    }
  }
}

export function masonHasPointerCapture(view: View, pointerId: number): boolean {
  return activePointerCaptures.get(view)?.has(pointerId) ?? false;
}

export function masonFocusView(view: View): void {
  view.addPseudoClass('focus');
  syncMasonPseudoState(view);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    b.adapter.focusNode?.(view, b.nodeId);
  }
  if (
    view._sabSession !== null &&
    view._sabNodeId !== 0 &&
    view._standardSabOpcode === MasonSabOpcode.INPUT
  ) {
    view._sabSession.setWidgetProp(view._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.FOCUS, 1);
  }
  view.notify({ eventName: 'focus', object: view, target: view, currentTarget: view });
}

export function masonBlurView(view: View): void {
  view.deletePseudoClass('focus');
  syncMasonPseudoState(view);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    b.adapter.blurNode?.(view, b.nodeId);
  }
  if (
    view._sabSession !== null &&
    view._sabNodeId !== 0 &&
    view._standardSabOpcode === MasonSabOpcode.INPUT
  ) {
    view._sabSession.setWidgetProp(view._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.FOCUS, 0);
  }
  view.notify({ eventName: 'blur', object: view, target: view, currentTarget: view });
}
