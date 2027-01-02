/**
 * Shared contracts, segregated capability interfaces (ISP), typed event shapes,
 * per-view binding maps, and `CompatViewHooks` for modular Mason compat views.
 */

import type { View, ViewBase } from '../view.js';
import type { MasonDOMRect } from './dom-geometry.js';

/** Extended Mason widget opcode for multiline `<textarea>` (`0xA5`). */
export const MASON_OPCODE_TEXTAREA = 0xa5 as const;

/** Shared event subscription bitmask used by WinUI 3, Android, iOS, and Linux GTK4 Mason bridges. */
export const MasonEventMask = {
  NONE: 0,
  TAP: 1 << 0,
  POINTER: 1 << 1,
  HOVER: 1 << 2,
  WHEEL: 1 << 3,
  CONTEXTMENU: 1 << 4,
  SCROLL: 1 << 5,
  INPUT: 1 << 6,
  FOCUS: 1 << 7,
  LAYOUT: 1 << 8,
  POINTER_MOVE: 1 << 9,
} as const;

export interface MasonHtmlHooks {
  setInnerHtml(view: ViewBase, html: string): void;
  getInnerHtml(view: ViewBase): string;
  getTextContent(view: ViewBase): string;
  setTextContent(view: ViewBase, value: string): void;
}

let masonHtmlHooks: MasonHtmlHooks | null = null;

/** @internal Wire `web/html-elements.ts` `innerHTML` and `textContent` handlers into Mason views. */
export function registerMasonHtmlHooks(hooks: MasonHtmlHooks): void {
  masonHtmlHooks = hooks;
}

export function getMasonHtmlHooks(): MasonHtmlHooks | null {
  return masonHtmlHooks;
}

/* ---- Typed DOM-Compat Events ---- */

export interface MasonPointerEventPayload {
  pointerId?: number;
  clientX?: number;
  clientY?: number;
  pageX?: number;
  pageY?: number;
  offsetX?: number;
  offsetY?: number;
  button?: number;
  buttons?: number;
  deltaX?: number;
  deltaY?: number;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  pointerType?: string;
}

export interface MasonPointerEvent extends MasonPointerEventPayload {
  readonly eventName: string;
  readonly object: View;
  readonly currentTarget: View;
  readonly target: View;
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pageX: number;
  readonly pageY: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly button: number;
  readonly buttons: number;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  defaultPrevented: boolean;
  cancelBubble: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  stopImmediatePropagation?(): void;
}

export interface MasonKeyboardEventPayload {
  key?: string;
  code?: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  value?: string;
}

export interface MasonKeyboardEvent {
  readonly eventName: string;
  object: View;
  currentTarget: View;
  readonly target: View;
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly value: string | undefined;
  defaultPrevented: boolean;
  cancelBubble: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  stopImmediatePropagation(): void;
}

export interface MasonScrollEvent {
  readonly eventName: 'scroll';
  readonly object: View;
  readonly scrollX: number;
  readonly scrollY: number;
}

export interface MasonLayoutEvent {
  readonly eventName: 'layoutChanged';
  readonly object: View;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/* ---- Segregated Host Adapter Capabilities (ISP + OCP) ---- */

export type MasonHostKind =
  | 'android-sab'
  | 'android-batch'
  | 'windows-winui'
  | 'linux-gtk4'
  | 'ios-batch'
  | 'desktop-kernel'
  | 'custom';

export interface MasonInputNativeProps {
  text: string;
  hint: string;
  editable: boolean;
  secure: boolean;
  multiline: boolean;
  rows: number;
}

/** Explicit adapter behavioral capabilities replacing hardcoded `adapter.kind === '...'` switches. */
export interface MasonHostAdapterCapabilities {
  readonly isBatchProtocol: boolean;
  readonly lazyNativeView: boolean;
  readonly handlesInlineClipAndFont: boolean;
  readonly defersTapToTouchGestures: boolean;
  readonly onMounted?: (view: View) => void;
}

/** Segregated tree-mutation capability for adapters that manage a native node tree directly. */
export interface MasonTreeCapability {
  destroyNode(view: View, nodeId: number): void;
  appendChild(parent: View, parentId: number, child: View, childId: number): void;
  insertChild(parent: View, parentId: number, child: View, childId: number, index: number): void;
  removeChild(parent: View, parentId: number, child: View, childId: number): void;
  setRoot?(view: View, nodeId: number): void;
}

/** Segregated scroll capability for adapters supporting native scroll options & offsets. */
export interface MasonScrollCapability {
  setScrollOptions(view: View, nodeId: number, orientation: string, showIndicator: boolean): void;
  scrollTo(view: View, nodeId: number, x: number, y: number, animated: boolean): void;
  getScrollOffset(view: View, nodeId: number): { x: number; y: number } | null;
}

/** Segregated pointer-capture capability (adapters without support omit it so capture returns `false`). */
export interface MasonPointerCaptureCapability {
  setPointerCapture(view: View, nodeId: number, pointerId: number): boolean;
  releasePointerCapture(view: View, nodeId: number, pointerId: number): void;
}

/** Segregated foreign native view adoption capability. */
export interface MasonForeignViewCapability {
  adoptForeignView(view: View, nativeElement: unknown): number;
}

/** Segregated debug/test read-barrier capability (`captureRootPng`, `dumpTreeJson`, `simulateEvent`). */
export interface MasonDebugCapability {
  captureRootPng?(pngPath: string): string;
  dumpTreeJson?(): string;
  simulateEvent?(nodeId: number, eventType: string, payloadJson: string): boolean;
}

/** Segregated visual transform & image-stretch capability. */
export interface MasonVisualCapability {
  setTransform(
    view: View,
    nodeId: number,
    tx: number,
    ty: number,
    sx: number,
    sy: number,
    rotateDeg: number,
  ): void;
  setImageStretch(view: View, nodeId: number, stretch: string): void;
}

/** Segregated focus/blur capability. */
export interface MasonFocusCapability {
  focusNode(view: View, nodeId: number): void;
  blurNode(view: View, nodeId: number): void;
}

/** Segregated layout bounding-rect measurement capability. */
export interface MasonMeasurementCapability {
  getBoundingRect(view: View, nodeId: number): MasonDOMRect | null;
}

/** Segregated native event subscription, pseudo-state, and ARIA capability. */
export interface MasonEventCapability {
  enableEvents(view: View, nodeId: number, eventMask: number): void;
  setPseudoState(view: View, nodeId: number, pseudoMask: number): void;
  setAria(view: View, nodeId: number, propId: number, value: string): void;
}

/** Segregated batch queue flush capability. */
export interface MasonBatchFlushCapability {
  flushBatch(): number;
}

/**
 * Core cross-platform Mason host adapter contract.
 * ALL optional subsystems are segregated into capability objects (`tree`, `scroll`,
 * `pointerCapture`, `foreignView`, `debug`, `visual`, `focus`, `measurement`,
 * `events`, `batch`) so the core interface has ZERO loose optional methods and
 * lightweight adapters (`android-sab`, `desktop-kernel`) never implement silent
 * no-ops. Headless mode is represented explicitly as `null` from
 * `getMasonHostAdapter()`.
 */
export interface MasonHostAdapter {
  readonly kind: MasonHostKind;
  readonly capabilities?: MasonHostAdapterCapabilities;
  isAvailable(): boolean;
  createNode(view: View, opcode: number): number;
  getNativeView(view: View, nodeId: number): unknown;
  applyCssBlock(view: View, nodeId: number, cssBlock: string): void;
  setOpacity(view: View, nodeId: number, opacity: number): void;
  setClip(view: View, nodeId: number, clip: boolean): void;
  setText(view: View, nodeId: number, text: string): void;
  setFontFamily(view: View, nodeId: number, fontFamily: string): void;
  setImageSrc(view: View, nodeId: number, src: string): void;
  setInputProps(view: View, nodeId: number, props: MasonInputNativeProps): void;
  setInputText(view: View, nodeId: number, text: string): void;
  setInputHint(view: View, nodeId: number, hint: string): void;

  // Segregated ISP capabilities
  readonly tree?: MasonTreeCapability;
  readonly scroll?: MasonScrollCapability;
  readonly pointerCapture?: MasonPointerCaptureCapability;
  readonly foreignView?: MasonForeignViewCapability;
  readonly debug?: MasonDebugCapability;
  readonly visual?: MasonVisualCapability;
  readonly focus?: MasonFocusCapability;
  readonly measurement?: MasonMeasurementCapability;
  readonly events?: MasonEventCapability;
  readonly batch?: MasonBatchFlushCapability;
}

/** Narrowed WinUI 3 batch + read-barrier bridge (`NsMasonBatchWinUIBackend` via DotNetBridge). */
export interface MasonWinUIBridge {
  Instance?: MasonWinUIBridge;
  ExecBatch?(cmdBytes: Uint8Array, strBytes: Uint8Array): number;
  ExecBatchSlice?(cmdBytes: Uint8Array, cmdLen: number, strBytes: Uint8Array, strLen: number): number;
  FlushBatch?(): number;
  AdoptForeignElement?(nativeElement: unknown): number;
  GetNativeView?(nodeId: number): unknown;
  GetNativeElement?(nodeId: number): unknown;
  SetRoot?(nodeId: number): void;
  GetScrollOffset?(nodeId: number): ArrayLike<number> | null;
  GetScrollOffsetJson?(nodeId: number): string;
  GetRect?(nodeId: number): ArrayLike<number> | null;
  GetBoundingRectJson?(nodeId: number): string;
  SetPointerCapture?(nodeId: number, pointerId: number): boolean;
  ReleasePointerCapture?(nodeId: number, pointerId: number): void;
  SetEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  CaptureRootPng?(pngPath: string): string;
  DumpTreeJson?(): string;
  SimulateEvent?(nodeId: number, eventType: string, payloadJson: string): boolean;
}

export interface MasonRectLike {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type MasonBridgeEventCallback = (
  nodeId: number,
  eventType: string,
  payloadJson: string,
) => void;

/** Normalized canonical Android `MASON_BATCH_PROTOCOL v1` bridge contract (one method per operation). */
export interface MasonBatchAndroidBridge {
  exec(commands: Uint8Array, strings: Uint8Array): number;
  getView?(nodeId: number): unknown;
  registerForeignView?(nodeId: number, nativeView: unknown): void;
  getRect?(nodeId: number): MasonRectLike | null;
  setRoot?(nodeId: number): void;
  setEventCallback?(cb: MasonBridgeEventCallback | null): void;
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
}

/** Modular Linux `MASON_BATCH_PROTOCOL v1` bridge (`MasonLinuxBatchBridge` / `libmasonkit.so`). */
export interface MasonBatchLinuxBridge {
  exec(commands: Uint8Array, strings?: Uint8Array): number;
  getWidget?(nodeId: number): unknown;
  registerForeign?(nodeId: number, widget: unknown): boolean;
  getRect?(nodeId: number): MasonRectLike | null;
  setEventCallback?(cb: MasonBridgeEventCallback | null): void;
  isDestroyed?: boolean;
}

/** Normalized canonical iOS/macOS `MASON_BATCH_PROTOCOL v1` bridge contract (one method per operation). */
export interface MasonBatchIOSBridge {
  exec(commands: Uint8Array, strings: Uint8Array): number;
  getView?(nodeId: number): unknown;
  registerForeignView?(nodeId: number, nativeView: unknown): void;
  getRect?(nodeId: number): MasonRectLike | null;
  setRoot?(nodeId: number): void;
  setEventCallback?(cb: MasonBridgeEventCallback | null): void;
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
}

/* ---- Centralized `CompatViewHooks` (eliminates scattered `as unknown as` casts) ---- */

export interface MasonCssScopeLike {
  applyToView(v: ViewBase): void;
  mightMatchHover?(v: ViewBase): boolean;
}

export interface CompatViewHooks {
  readonly isMason?: boolean | undefined;
  readonly isProxy?: boolean | undefined;
  readonly _isMasonScroll?: boolean | undefined;
  getGestureObservers?(type: number): unknown[] | undefined;
  _getActiveCssScope?(): MasonCssScopeLike | undefined;
  _syncSabGestures?(): void;
  _syncMasonAdapterProps?(adapter: MasonHostAdapter, nodeId: number): void;
  _onNativeScrollOffset?(scrollX: number, scrollY: number): void;
}

export function getCompatViewHooks(view: ViewBase): CompatViewHooks {
  return view;
}

/* ---- Shared Per-View Binding State ---- */

export interface MasonNodeBinding {
  adapter: MasonHostAdapter;
  nodeId: number;
  foreign?: boolean;
}

export const masonNodeBindings = new WeakMap<ViewBase, MasonNodeBinding>();
export const activePointerCaptures = new WeakMap<ViewBase, Set<number>>();
export const lastSyncedEventMask = new WeakMap<View, number>();
export const lastSyncedPseudoMask = new WeakMap<View, number>();

export function getMasonBinding(view: ViewBase): MasonNodeBinding | undefined {
  return masonNodeBindings.get(view);
}

/** True when `value` is a non-null, non-array plain object record. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Safely parse a JSON string (or accept an already-parsed value) and validate
 * it against a runtime type guard — zero unchecked `JSON.parse(...) as T` casts.
 */
export function parseJsonSafe<T>(
  raw: unknown,
  guard: (v: unknown) => v is T,
): T | null {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return guard(parsed) ? parsed : null;
}

/** Safely parse a JSON string (or object) into a validated plain record, or `null`. */
export function parseJsonRecord(raw: unknown): Record<string, unknown> | null {
  return parseJsonSafe(raw, isPlainObject);
}
