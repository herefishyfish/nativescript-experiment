/**
 * Cross-platform headless Rust Mason v2 compat views, `MasonV2HostAdapter`
 * (Android SAB, Windows WinUI 3, Linux GTK4, Desktop Node-API SAB, and Headless),
 * semantic HTML elements with UA defaults, and DOM-compat geometry & pointer APIs.
 *
 * ZERO `@triniwiz/nativescript-masonkit` dependency.
 */

import { LayoutBase } from './layouts/layout-base.js';
import type { CompatKernelHost } from './kernel-host.js';
import {
  MASON_BATCH_HEADER_SIZE,
  MASON_BATCH_MAGIC,
  MASON_BATCH_VERSION,
  MasonBatchAriaProp,
  MasonBatchEncoder,
  MasonBatchEventMask,
  MasonBatchInputProp,
  MasonBatchNodeFlag,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonBatchPseudoState,
  MasonBatchScrollExtra,
  MasonBatchScrollFlag,
  computeMasonPseudoMask,
  decodeMasonBatch,
  mapAriaAttrToBatchProp,
  mapMasonOpcodeToBatchKind,
  translateMasonV2EventMaskToBatch,
  type DecodedBatchCommand,
  type DecodedMasonBatch,
  type MasonBatchAriaPropValue,
  type MasonBatchInputPropValue,
  type MasonBatchNodeKindValue,
  type MasonBatchOpcodeValue,
  type MasonBatchResult,
} from './mason-batch-encoder.js';
import {
  buildMasonCssBlock,
  clearMasonCssCache,
  flushPendingMasonCssSyncs,
  queueMasonCssSync,
  registerMasonV2CssSyncSink,
  syncMasonViewCssNow,
  type MasonCssSyncMode,
} from './mason-v2-css.js';
import {
  BUTTON_STYLE,
  MASON_UA_TAG_STYLES,
  applyUaCss,
  getMasonPreflight,
  setMasonPreflight,
} from './css/ua-styles.js';
import { Property, booleanConverter } from './properties.js';
import {
  BACKEND_MASON,
  MasonImageProp,
  MasonInputProp,
  MasonSabOpcode,
  MasonTextProp,
  getActiveStandardSabSession,
  markSabBuiltin,
  type StandardSabSession,
} from './sab-android.js';
import { View, type ViewBase } from './view.js';
import { defineAriaProperties, registerMasonAriaBatchSink } from './web/aria.js';
import { notifyMasonLayoutChange } from './web/observers.js';
import { attachWinUIChild, detachWinUIChild, isWinUIPanel } from './windows-winui.js';

export {
  MASON_BATCH_HEADER_SIZE,
  MASON_BATCH_MAGIC,
  MASON_BATCH_VERSION,
  MasonBatchAriaProp,
  MasonBatchEncoder,
  MasonBatchEventMask,
  MasonBatchInputProp,
  MasonBatchNodeFlag,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonBatchPseudoState,
  MasonBatchScrollExtra,
  MasonBatchScrollFlag,
  computeMasonPseudoMask,
  decodeMasonBatch,
  mapAriaAttrToBatchProp,
  mapMasonOpcodeToBatchKind,
  translateMasonV2EventMaskToBatch,
  type DecodedBatchCommand,
  type DecodedMasonBatch,
  type MasonBatchAriaPropValue,
  type MasonBatchInputPropValue,
  type MasonBatchNodeKindValue,
  type MasonBatchOpcodeValue,
  type MasonBatchResult,
};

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

export {
  buildMasonCssBlock,
  clearMasonCssCache,
  flushPendingMasonCssSyncs,
  queueMasonCssSync,
  syncMasonViewCssNow,
  type MasonCssSyncMode,
};

/** Extended Mason v2 widget opcode for multiline `<textarea>` (`0xA5`). */
export const MASON_OPCODE_TEXTAREA = 0xa5 as const;

/** Shared event subscription bitmask used by WinUI 3 and Linux GTK4 Mason v2 bridges. */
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

/* ============================================================================
 * DOM-Compat Geometry (`MasonDOMRect`) & W3C Pointer Events
 * ============================================================================ */

export interface MasonRectInit {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

/** DOM-compatible bounding rectangle in DIPs / CSS pixels. */
export class MasonDOMRect {
  constructor(
    public x = 0,
    public y = 0,
    public width = 0,
    public height = 0,
  ) {}

  static fromRect(rect: MasonRectInit = {}): MasonDOMRect {
    const x = rect.x ?? rect.left ?? 0;
    const y = rect.y ?? rect.top ?? 0;
    const width =
      rect.width ?? (rect.right !== undefined ? Math.max(0, rect.right - x) : 0);
    const height =
      rect.height ?? (rect.bottom !== undefined ? Math.max(0, rect.bottom - y) : 0);
    return new MasonDOMRect(x, y, width, height);
  }

  get left(): number {
    return Math.min(this.x, this.x + this.width);
  }

  get top(): number {
    return Math.min(this.y, this.y + this.height);
  }

  get right(): number {
    return Math.max(this.x, this.x + this.width);
  }

  get bottom(): number {
    return Math.max(this.y, this.y + this.height);
  }

  toJSON(): {
    x: number;
    y: number;
    width: number;
    height: number;
    top: number;
    right: number;
    bottom: number;
    left: number;
  } {
    const { x, y, width, height, top, right, bottom, left } = this;
    return { x, y, width, height, top, right, bottom, left };
  }
}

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
}

/* ============================================================================
 * Cross-Platform `MasonV2HostAdapter` & Native Bridge Contracts
 * ============================================================================ */

export type MasonV2HostKind =
  | 'android-sab'
  | 'android-batch'
  | 'windows-winui'
  | 'linux-gtk4'
  | 'ios-batch'
  | 'desktop-kernel'
  | 'headless';

export interface MasonInputNativeProps {
  text: string;
  hint: string;
  editable: boolean;
  secure: boolean;
  multiline: boolean;
  rows: number;
}

export interface MasonV2HostAdapter {
  readonly kind: MasonV2HostKind;
  isAvailable(): boolean;
  createNode(view: View, opcode: number): number;
  adoptForeignView?(view: View, nativeElement: unknown): number;
  destroyNode(view: View, nodeId: number): void;
  getNativeView(view: View, nodeId: number): unknown;
  appendChild(parent: View, parentId: number, child: View, childId: number): void;
  insertChild(parent: View, parentId: number, child: View, childId: number, index: number): void;
  removeChild(parent: View, parentId: number, child: View, childId: number): void;
  setRoot?(view: View, nodeId: number): void;
  applyCssBlock(view: View, nodeId: number, cssBlock: string): void;
  setOpacity(view: View, nodeId: number, opacity: number): void;
  setClip(view: View, nodeId: number, clip: boolean): void;
  setTransform(
    view: View,
    nodeId: number,
    tx: number,
    ty: number,
    sx: number,
    sy: number,
    rotateDeg: number,
  ): void;
  setText(view: View, nodeId: number, text: string): void;
  setFontFamily(view: View, nodeId: number, fontFamily: string): void;
  setImageSrc(view: View, nodeId: number, src: string): void;
  setImageStretch(view: View, nodeId: number, stretch: string): void;
  setScrollOptions(view: View, nodeId: number, orientation: string, showIndicator: boolean): void;
  scrollTo(view: View, nodeId: number, x: number, y: number, animated: boolean): void;
  getScrollOffset(view: View, nodeId: number): { x: number; y: number } | null;
  setInputProps(view: View, nodeId: number, props: MasonInputNativeProps): void;
  setInputText(view: View, nodeId: number, text: string): void;
  setInputHint(view: View, nodeId: number, hint: string): void;
  focusNode?(view: View, nodeId: number): void;
  blurNode?(view: View, nodeId: number): void;
  getBoundingRect(view: View, nodeId: number): MasonDOMRect | null;
  setPointerCapture(view: View, nodeId: number, pointerId: number): boolean;
  releasePointerCapture(view: View, nodeId: number, pointerId: number): void;
  enableEvents(view: View, nodeId: number, eventMask: number): void;
  setPseudoState?(view: View, nodeId: number, pseudoMask: number): void;
  setAria?(view: View, nodeId: number, propId: number, value: string): void;
  flushBatch?(): number;
}

/** Exact C# WinUI 3 modular batch bridge (`NsMasonBatchWinUIBackend`) exposed via `@nativescript/windows` DotNetBridge. */
export interface MasonV2WinUIBridge {
  Instance?: MasonV2WinUIBridge;
  ExecBatch?(cmdBytes: Uint8Array, strBytes: Uint8Array): number;
  ExecBatchSlice?(cmdBytes: Uint8Array, cmdLen: number, strBytes: Uint8Array, strLen: number): number;
  FlushBatch?(): number;
  CreateNode?(opcode: number): number;
  AdoptForeignElement?(nativeElement: unknown): number;
  DestroyNode?(nodeId: number): void;
  GetNativeView?(nodeId: number): unknown;
  GetNativeElement?(nodeId: number): unknown;
  AppendChild?(parentId: number, childId: number): void;
  InsertChild?(parentId: number, childId: number, index: number): void;
  RemoveChild?(parentId: number, childId: number): void;
  SetRoot?(nodeId: number): void;
  MarkDirty?(nodeId: number): void;
  ApplyCssBlock?(nodeId: number, cssBlock: string): void;
  SetOpacity?(nodeId: number, opacity: number): void;
  SetClip?(nodeId: number, clip: boolean): void;
  SetTransform?(nodeId: number, tx: number, ty: number, sx: number, sy: number, rotateDeg: number): void;
  SetText?(nodeId: number, text: string): void;
  SetFontFamily?(nodeId: number, fontFamily: string): void;
  SetImageSrc?(nodeId: number, src: string): void;
  SetImageStretch?(nodeId: number, stretch: string): void;
  SetScrollOptions?(nodeId: number, orientation: string, showIndicator: boolean): void;
  ScrollTo?(nodeId: number, x: number, y: number, animated: boolean): void;
  GetScrollOffset?(nodeId: number): ArrayLike<number> | null;
  GetScrollOffsetJson?(nodeId: number): string;
  SetInputProps?(
    nodeId: number,
    text: string,
    hint: string,
    editable: boolean,
    secure: boolean,
    multiline: boolean,
    rows: number,
  ): void;
  SetInputText?(nodeId: number, text: string): void;
  SetInputHint?(nodeId: number, hint: string): void;
  FocusNode?(nodeId: number): void;
  BlurNode?(nodeId: number): void;
  GetRect?(nodeId: number): ArrayLike<number> | null;
  GetBoundingRectJson?(nodeId: number): string;
  SetPointerCapture?(nodeId: number, pointerId: number): boolean;
  ReleasePointerCapture?(nodeId: number, pointerId: number): void;
  SetEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  EnableEvents?(nodeId: number, eventMask: number): void;
  SetEventMask?(nodeId: number, eventMask: number): void;
  SetPseudoState?(nodeId: number, pseudoMask: number): void;
  SetAria?(nodeId: number, propId: number, value: string): void;
  CaptureRootPng?(pngPath: string): string;
  DumpTreeJson?(): string;
  SimulateEvent?(nodeId: number, eventType: string, payloadJson: string): boolean;
}

/** Modular Android `MASON_BATCH_PROTOCOL v1` bridge (`org.nativescript.mason.NsMasonBatchAndroid`). */
export interface MasonBatchAndroidBridge {
  shared?: MasonBatchAndroidBridge;
  context?: unknown;
  exec?(...args: unknown[]): number;
  execBytes?(
    context: unknown,
    cmdBytes: Uint8Array,
    cmdLen?: number,
    strBytes?: Uint8Array | null,
    strLen?: number,
  ): number;
  getView?(nodeId: number): unknown;
  registerForeignView?(nodeId: number, nativeView: unknown): void;
  getRectArray?(nodeId: number): ArrayLike<number> | null;
  getRect?(nodeId: number, out?: Float32Array): boolean | { x: number; y: number; width: number; height: number } | null;
  setEventListener?(listener: unknown): void;
  setEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  clear?(): void;
}

/** Modular Linux `MASON_BATCH_PROTOCOL v1` bridge (`MasonLinuxBatchBridge` / `libmasonkit.so`). */
export interface MasonBatchLinuxBridge {
  exec(commands: Uint8Array, strings?: Uint8Array): number;
  getWidget?(nodeId: number): unknown;
  registerForeign?(nodeId: number, widget: unknown): boolean;
  getRect?(nodeId: number): { x: number; y: number; width: number; height: number } | null;
  setEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  isDestroyed?: boolean;
}

/** Modular iOS/macOS `MASON_BATCH_PROTOCOL v1` bridge (`NsMasonBatchIOS` / `MasonBatchExecutor`). */
export interface MasonBatchIOSBridge {
  shared?: MasonBatchIOSBridge;
  exec?(commands: Uint8Array, strings?: Uint8Array): number;
  execute?(commands: Uint8Array, strings?: Uint8Array): number;
  executeCommandsStrings?(commands: unknown, strings: unknown): number;
  getView?(nodeId: number): unknown;
  viewForNodeId?(nodeId: number): unknown;
  registerForeignView?(nodeIdOrView: unknown, viewOrNodeId?: unknown): void;
  getRect?(nodeId: number): { x: number; y: number; width: number; height: number } | ArrayLike<number> | null;
  getRectForNodeId?(nodeId: number): { origin?: { x: number; y: number }; size?: { width: number; height: number }; x?: number; y?: number; width?: number; height?: number } | null;
  setEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  onEvent?: ((nodeId: number, eventType: string, payload: unknown) => void) | null;
}

/** Structured JS wrapper or FFI facade for Linux GTK4 `libns_mason_v2_gtk4.so`. */
export interface MasonV2LinuxBridge {
  createNode(opcode: number): number;
  adoptWidget?(gtkWidget: unknown): number;
  destroyNode(nodeId: number): void;
  getWidget?(nodeId: number): unknown;
  appendChild(parentId: number, childId: number): void;
  insertChild(parentId: number, childId: number, index: number): void;
  removeChild(parentId: number, childId: number): void;
  setRoot?(nodeId: number): void;
  markDirty?(nodeId: number): void;
  layoutRoot?(rootId: number, width: number, height: number): void;
  applyCssBlock(nodeId: number, cssBlock: string): void;
  setOpacity?(nodeId: number, opacity: number): void;
  setClip?(nodeId: number, clip: boolean): void;
  setTransform?(nodeId: number, tx: number, ty: number, sx: number, sy: number, rotDeg: number): void;
  setText?(nodeId: number, text: string): void;
  setFontFamily?(nodeId: number, fontFamily: string): void;
  setImageSrc?(nodeId: number, src: string): void;
  setImageStretch?(nodeId: number, stretch: string): void;
  setScrollOptions?(nodeId: number, orientation: string, showIndicator: boolean): void;
  scrollTo?(nodeId: number, x: number, y: number, animated: boolean): void;
  getScrollOffset?(nodeId: number): { x: number; y: number } | null;
  setInputProps?(
    nodeId: number,
    text: string,
    hint: string,
    editable: boolean,
    secure: boolean,
    multiline: boolean,
    rows: number,
  ): void;
  setInputText?(nodeId: number, text: string): void;
  setInputHint?(nodeId: number, hint: string): void;
  focusNode?(nodeId: number): void;
  blurNode?(nodeId: number): void;
  getRect?(nodeId: number): { x: number; y: number; width: number; height: number } | null;
  setPointerCapture?(nodeId: number, pointerId: number): boolean | number;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  setEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  enableEvents?(nodeId: number, eventMask: number): void;
}

/* ---- Per-view adapter attachment state ---- */

interface MasonNodeBinding {
  adapter: MasonV2HostAdapter;
  nodeId: number;
  foreign?: boolean;
}

const masonNodeBindings = new WeakMap<ViewBase, MasonNodeBinding>();
const activePointerCaptures = new WeakMap<ViewBase, Set<number>>();

function getMasonBinding(view: ViewBase): MasonNodeBinding | undefined {
  return masonNodeBindings.get(view);
}

function isWinUIBridgeCandidate(raw: MasonV2WinUIBridge | undefined): boolean {
  return Boolean(
    raw &&
      (typeof raw.ExecBatch === 'function' ||
        typeof raw.ExecBatchSlice === 'function' ||
        typeof raw.CreateNode === 'function'),
  );
}

function unwrapWinUIBridgeCandidate(raw: MasonV2WinUIBridge | undefined): MasonV2WinUIBridge | null {
  if (!raw) return null;
  // On @nativescript/windows DotNetBridge, NsMasonBatchWinUIBackend is a class/type proxy
  // whose bridge methods are `public static`, while `.Instance` is an instance proxy
  // whose property trap returns callable functions that fail with `isStatic: false`.
  // Prefer `raw` directly whenever it exposes `ExecBatch` or `CreateNode`; only fall back to
  // `raw.Instance` for explicit mock instance holders that do not expose static methods on `raw`.
  if (isWinUIBridgeCandidate(raw)) {
    return raw;
  }
  const inst = raw.Instance;
  return inst && isWinUIBridgeCandidate(inst) ? inst : null;
}

/** Returns `'modular'` when Windows resolves `NsMasonBatchWinUIBackend`, or `null`. */
export function getResolvedWinUIMasonBackendName(): 'modular' | null {
  return resolveWinUIBridge() !== null ? 'modular' : null;
}

function resolveWinUIBridge(): MasonV2WinUIBridge | null {
  const g = globalThis as Record<string, any>;
  const batchRaw = g['NativeScript']?.Experiment?.MasonV2?.NsMasonBatchWinUIBackend as
    | MasonV2WinUIBridge
    | undefined;
  return unwrapWinUIBridgeCandidate(batchRaw);
}

function resolveAndroidContext(): unknown {
  const g = globalThis as Record<string, any>;
  if (g['__nsAndroidContext']) return g['__nsAndroidContext'];
  const app = g['__nsApplication'] ?? g['Application'];
  const androidApp = app?.android;
  return androidApp?.foregroundActivity ?? androidApp?.startActivity ?? androidApp?.context ?? null;
}

function resolveAndroidBatchBridge(): MasonBatchAndroidBridge | null {
  const g = globalThis as Record<string, any>;
  const direct = g['__nsMasonAndroidBatch'] as MasonBatchAndroidBridge | undefined;
  const candidate =
    direct ??
    (g['org']?.nativescript?.mason?.NsMasonBatchAndroid as MasonBatchAndroidBridge | undefined);
  if (!candidate) return null;
  const bridge =
    typeof candidate.exec === 'function' || typeof candidate.execBytes === 'function'
      ? candidate
      : candidate.shared &&
          (typeof candidate.shared.exec === 'function' || typeof candidate.shared.execBytes === 'function')
        ? candidate.shared
        : null;
  if (!bridge) return null;
  // Kotlin static NsMasonBatchAndroid requires an Android Context unless a JS 2-arg facade is installed.
  if (
    typeof bridge.execBytes === 'function' &&
    typeof bridge.exec !== 'function' &&
    !bridge.context &&
    !resolveAndroidContext()
  ) {
    return null;
  }
  return bridge;
}

function resolveLinuxBatchBridge(): MasonBatchLinuxBridge | null {
  const g = globalThis as Record<string, any>;
  const candidate = (g['__nsMasonLinuxBatch'] ?? g['MasonLinuxBatchBridge']) as
    | MasonBatchLinuxBridge
    | undefined;
  if (!candidate || typeof candidate.exec !== 'function' || candidate.isDestroyed === true) {
    return null;
  }
  return candidate;
}

function resolveIOSBatchBridge(): MasonBatchIOSBridge | null {
  const g = globalThis as Record<string, any>;
  const raw = (g['__nsMasonIOSBatch'] ?? g['NsMasonBatchIOS'] ?? g['MasonBatchExecutor']) as
    | MasonBatchIOSBridge
    | undefined;
  if (!raw) return null;
  const hasExec = (b: MasonBatchIOSBridge | undefined): boolean =>
    Boolean(
      b &&
        (typeof b.exec === 'function' ||
          typeof b.execute === 'function' ||
          typeof b.executeCommandsStrings === 'function'),
    );
  if (hasExec(raw)) return raw;
  return raw.shared && hasExec(raw.shared) ? raw.shared : null;
}

function mapStretchToObjectFit(stretch: string): string {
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

function computeScrollFlags(orientation: string, showIndicator: boolean): number {
  const o = (orientation || 'vertical').trim().toLowerCase();
  let flags = 0;
  if (o === 'horizontal' || o === 'both') flags |= MasonBatchScrollFlag.ScrollX;
  if (o !== 'horizontal') flags |= MasonBatchScrollFlag.ScrollY;
  if (showIndicator) flags |= MasonBatchScrollFlag.ShowIndicator;
  return flags;
}

const DEFAULT_SCROLL_FLAGS = MasonBatchScrollFlag.ScrollY | MasonBatchScrollFlag.ShowIndicator;

/**
 * Shared 1-crossing JS->Native `MASON_BATCH_PROTOCOL v1` frame queue used across
 * Windows (`NsMasonBatchWinUIBackend`), Android (`NsMasonBatchAndroid`),
 * Linux (`MasonLinuxBatchBridge`), and iOS (`NsMasonBatchIOS`).
 *
 * Accumulates high-frequency tree/style/text/event/pseudo/ARIA mutations into one
 * `MasonBatchEncoder` binary slab and flushes in a single native crossing per microtask
 * or immediately before any synchronous read barrier.
 */
class MasonBatchFrameQueue {
  readonly encoder = new MasonBatchEncoder();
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

  reset(): void {
    this.encoder.reset();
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
    const run = () => {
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
    const count = this.encoder.commandCount;
    let res = 0;
    if (count > 0) {
      const { commands, strings } = this.encoder.finish();
      this.encoder.reset();
      res = this.execFn(commands, strings);
      this.totalFlushes++;
      this.totalCommands += count;
    }
    if (rootId > 0) {
      this.pendingRootId = 0;
      this.onAfterFlush?.(rootId);
    }
    return res;
  }
}

let cachedFlatLinuxEngine: unknown = null;

function resolveLinuxBridge(): MasonV2LinuxBridge | null {
  const g = globalThis as Record<string, any>;
  const structured = g['__nsMasonLinux'] as MasonV2LinuxBridge | undefined;
  if (structured && typeof structured.createNode === 'function') {
    return structured;
  }
  if (typeof g['ns_mason_linux_create'] === 'function' && typeof g['ns_mason_linux_create_node'] === 'function') {
    if (!cachedFlatLinuxEngine) {
      cachedFlatLinuxEngine = g['ns_mason_linux_create']();
    }
    const eng = cachedFlatLinuxEngine;
    const bridge: MasonV2LinuxBridge = {
      createNode: (op) => g['ns_mason_linux_create_node'](eng, op),
      destroyNode: (id) => g['ns_mason_linux_destroy_node']?.(eng, id),
      appendChild: (p, c) => g['ns_mason_linux_append_child']?.(eng, p, c),
      insertChild: (p, c, idx) => g['ns_mason_linux_insert_child']?.(eng, p, c, idx),
      removeChild: (p, c) => g['ns_mason_linux_remove_child']?.(eng, p, c),
      setRoot: (id) => g['ns_mason_linux_set_root']?.(eng, id),
      markDirty: (id) => g['ns_mason_linux_mark_dirty']?.(eng, id),
      layoutRoot: (id, w, h) => g['ns_mason_linux_layout_root']?.(eng, id, w, h),
      applyCssBlock: (id, css) => g['ns_mason_linux_apply_css_block']?.(eng, id, css),
      setOpacity: (id, o) => g['ns_mason_linux_set_opacity']?.(eng, id, o),
      setClip: (id, c) => g['ns_mason_linux_set_clip']?.(eng, id, c ? 1 : 0),
      setTransform: (id, tx, ty, sx, sy, rot) =>
        g['ns_mason_linux_set_transform']?.(eng, id, tx, ty, sx, sy, rot),
      setText: (id, t) => g['ns_mason_linux_set_text']?.(eng, id, t),
      setFontFamily: (id, f) => g['ns_mason_linux_set_font_family']?.(eng, id, f),
      setImageSrc: (id, s) => g['ns_mason_linux_set_image_src']?.(eng, id, s),
      setImageStretch: (id, s) => g['ns_mason_linux_set_image_stretch']?.(eng, id, s),
      setScrollOptions: (id, o, show) =>
        g['ns_mason_linux_set_scroll_options']?.(eng, id, o, show ? 1 : 0),
      scrollTo: (id, x, y, anim) => g['ns_mason_linux_scroll_to']?.(eng, id, x, y, anim ? 1 : 0),
      setInputProps: (id, text, hint, editable, secure, multiline, rows) =>
        g['ns_mason_linux_set_input_props']?.(
          eng,
          id,
          text,
          hint,
          editable ? 1 : 0,
          secure ? 1 : 0,
          multiline ? 1 : 0,
          rows,
        ),
      setInputText: (id, t) => g['ns_mason_linux_set_input_text']?.(eng, id, t),
      setInputHint: (id, h) => g['ns_mason_linux_set_input_hint']?.(eng, id, h),
      focusNode: (id) => g['ns_mason_linux_focus_node']?.(eng, id),
      blurNode: (id) => g['ns_mason_linux_blur_node']?.(eng, id),
      releasePointerCapture: (id, pid) =>
        g['ns_mason_linux_release_pointer_capture']?.(eng, id, pid),
      setEventCallback: (cb) => g['ns_mason_linux_set_event_callback']?.(eng, cb, null),
      enableEvents: (id, mask) => g['ns_mason_linux_enable_events']?.(eng, id, mask),
    };
    if (typeof g['ns_mason_linux_adopt_widget'] === 'function') {
      bridge.adoptWidget = (w) => g['ns_mason_linux_adopt_widget'](eng, w);
    }
    if (typeof g['ns_mason_linux_get_widget'] === 'function') {
      bridge.getWidget = (id) => g['ns_mason_linux_get_widget'](eng, id);
    }
    if (typeof g['ns_mason_linux_get_scroll_offset'] === 'function') {
      bridge.getScrollOffset = (id) => {
        const out = { x: 0, y: 0 };
        const res = g['ns_mason_linux_get_scroll_offset'](eng, id, out);
        if (res && typeof res === 'object') return res as { x: number; y: number };
        return out;
      };
    }
    if (typeof g['ns_mason_linux_get_rect'] === 'function') {
      bridge.getRect = (id) => {
        const out = { x: 0, y: 0, width: 0, height: 0 };
        const ok = g['ns_mason_linux_get_rect'](eng, id, out);
        return ok === 1 || ok === true ? out : null;
      };
    }
    if (typeof g['ns_mason_linux_set_pointer_capture'] === 'function') {
      bridge.setPointerCapture = (id, pid) =>
        Boolean(g['ns_mason_linux_set_pointer_capture'](eng, id, pid));
    }
    return bridge;
  }
  return null;
}

function parseJsonSafe<T>(raw: unknown): T | null {
  if (raw && typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Shared inbound native event dispatcher for WinUI 3 and Linux GTK4 bridges. */
function dispatchNativeBridgeEvent(
  nodeMap: Map<number, View>,
  nodeId: number,
  eventType: string,
  payloadJson: string,
): void {
  const view = nodeMap.get(nodeId);
  if (!view) return;
  const payload = parseJsonSafe<Record<string, any>>(payloadJson) ?? {};

  if (eventType === 'scroll') {
    const sx = Number(payload['scrollX'] ?? payload['scrollLeft'] ?? payload['x'] ?? 0) || 0;
    const sy = Number(payload['scrollY'] ?? payload['scrollTop'] ?? payload['y'] ?? 0) || 0;
    if (view instanceof MasonScroll) {
      view._onNativeScrollOffset(sx, sy);
    } else {
      view.notify({ eventName: 'scroll', object: view, scrollX: sx, scrollY: sy });
    }
    return;
  }

  if (eventType === 'layoutChanged') {
    const x = Number(payload['x'] ?? 0) || 0;
    const y = Number(payload['y'] ?? 0) || 0;
    const width = Number(payload['width'] ?? 0) || 0;
    const height = Number(payload['height'] ?? 0) || 0;
    view.notify({
      eventName: 'layoutChanged',
      object: view,
      x,
      y,
      width,
      height,
    });
    notifyMasonLayoutChange(view);
    return;
  }

  if (eventType === 'keydown' || eventType === 'keyup') {
    dispatchMasonKeyboardEvent(view, eventType, payload);
    return;
  }

  if (eventType === 'textChange' || eventType === 'input' || eventType === 'returnPress' || eventType === 'submit') {
    const val = typeof payload['value'] === 'string' ? payload['value'] : String(payload['value'] ?? '');
    view._onSabUiEvent(eventType, val);
    return;
  }

  if (eventType === 'focus' || eventType === 'blur') {
    if (eventType === 'focus') view.addPseudoClass('focus');
    else view.deletePseudoClass('focus');
    syncMasonPseudoState(view);
    view.notify({ eventName: eventType, object: view, target: view, currentTarget: view });
    return;
  }

  dispatchMasonPointerEvent(view, eventType, payload as MasonPointerEventPayload);
}

/* ---- Built-in Cross-Platform Adapters ---- */

function createWinUIMasonAdapter(): MasonV2HostAdapter & { resetState(): void } {
  const nodes = new Map<number, View>();
  let wiredBridge: MasonV2WinUIBridge | null = null;

  const queue = new MasonBatchFrameQueue(
    (commands, strings) => {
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
    (rootId) => {
      resolveWinUIBridge()?.SetRoot?.(rootId);
    },
  );

  const canBatch = (b: MasonV2WinUIBridge | null): boolean =>
    Boolean(b && (typeof b.ExecBatch === 'function' || typeof b.ExecBatchSlice === 'function'));

  const ensureWired = (bridge: MasonV2WinUIBridge): void => {
    if (wiredBridge === bridge) return;
    wiredBridge = bridge;
    queue.reset();
    nodes.clear();
    bridge.SetEventCallback?.((nodeId, evType, json) => {
      dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
    });
  };

  const flushIfBatched = (): number => {
    if (queue.encoder.commandCount > 0 || queue.pendingRootId > 0) {
      return queue.flush();
    }
    return 0;
  };

  return {
    kind: 'windows-winui',
    resetState() {
      wiredBridge = null;
      nodes.clear();
      queue.reset();
    },
    isAvailable: () => resolveWinUIBridge() !== null,
    flushBatch: () => flushIfBatched(),
    createNode(view, opcode) {
      const b = resolveWinUIBridge();
      if (!b) return 0;
      ensureWired(b);
      if (canBatch(b)) {
        const id = queue.allocateNodeId();
        nodes.set(id, view);
        queue.encoder.createNode(id, mapMasonOpcodeToBatchKind(opcode));
        queue.schedule();
        return id;
      }
      const id = b.CreateNode?.(opcode) ?? 0;
      if (id > 0) nodes.set(id, view);
      return id;
    },
    adoptForeignView(view, nativeElement) {
      const b = resolveWinUIBridge();
      if (!b || typeof b.AdoptForeignElement !== 'function') return 0;
      ensureWired(b);
      flushIfBatched();
      const id = b.AdoptForeignElement(nativeElement);
      if (id > 0) {
        queue.syncExternalNodeId(id);
        nodes.set(id, view);
      }
      return id;
    },
    destroyNode(_view, nodeId) {
      nodes.delete(nodeId);
      queue.scrollFlags.delete(nodeId);
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.destroyNode(nodeId);
        queue.schedule();
        return;
      }
      b.DestroyNode?.(nodeId);
    },
    getNativeView(_view, nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return undefined;
      flushIfBatched();
      return b.GetNativeView?.(nodeId) ?? b.GetNativeElement?.(nodeId);
    },
    appendChild(_p, parentId, _c, childId) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.insertChild(parentId, childId, -1);
        queue.schedule();
        return;
      }
      b.AppendChild?.(parentId, childId);
    },
    insertChild(_p, parentId, _c, childId, index) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.insertChild(parentId, childId, index);
        queue.schedule();
        return;
      }
      b.InsertChild?.(parentId, childId, index);
    },
    removeChild(_p, parentId, _c, childId) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.removeChild(parentId, childId);
        queue.schedule();
        return;
      }
      b.RemoveChild?.(parentId, childId);
    },
    setRoot(_v, nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.pendingRootId = nodeId;
        queue.schedule();
        return;
      }
      b.SetRoot?.(nodeId);
    },
    applyCssBlock(_v, nodeId, css) {
      if (!css) return;
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.applyCssDecls(nodeId, css);
        queue.schedule();
        return;
      }
      b.ApplyCssBlock?.(nodeId, css);
    },
    setOpacity(_v, nodeId, opacity) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.applyCssDecls(nodeId, `opacity:${opacity};`);
        queue.schedule();
        return;
      }
      b.SetOpacity?.(nodeId, opacity);
    },
    setClip(_v, nodeId, clip) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.applyCssDecls(nodeId, clip ? 'overflow:hidden;' : 'overflow:visible;');
        queue.schedule();
        return;
      }
      b.SetClip?.(nodeId, clip);
    },
    setTransform(_v, nodeId, tx, ty, sx, sy, rot) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.applyCssDecls(
          nodeId,
          `transform:translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sx}, ${sy});`,
        );
        queue.schedule();
        return;
      }
      b.SetTransform?.(nodeId, tx, ty, sx, sy, rot);
    },
    setText(_v, nodeId, text) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setText(nodeId, text ?? '');
        queue.schedule();
        return;
      }
      b.SetText?.(nodeId, text);
    },
    setFontFamily(_v, nodeId, family) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        if (family) {
          queue.encoder.applyCssDecls(nodeId, `font-family:${family};`);
          queue.schedule();
        }
        return;
      }
      b.SetFontFamily?.(nodeId, family);
    },
    setImageSrc(_v, nodeId, src) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setImageSrc(nodeId, src ?? '');
        queue.schedule();
        return;
      }
      b.SetImageSrc?.(nodeId, src);
    },
    setImageStretch(_v, nodeId, stretch) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        if (stretch) {
          queue.encoder.applyCssDecls(nodeId, `object-fit:${mapStretchToObjectFit(stretch)};`);
          queue.schedule();
        }
        return;
      }
      b.SetImageStretch?.(nodeId, stretch);
    },
    setScrollOptions(_v, nodeId, orient, show) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        const flags = computeScrollFlags(orient, show);
        queue.scrollFlags.set(nodeId, flags);
        queue.encoder.setScrollOptions(nodeId, flags, 0, 0, false, false);
        queue.schedule();
        return;
      }
      b.SetScrollOptions?.(nodeId, orient, show);
    },
    scrollTo(_v, nodeId, x, y, animated) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        const flags = queue.scrollFlags.get(nodeId) ?? DEFAULT_SCROLL_FLAGS;
        queue.encoder.setScrollOptions(nodeId, flags, x, y, true, animated);
        queue.schedule();
        return;
      }
      b.ScrollTo?.(nodeId, x, y, animated);
    },
    getScrollOffset(_v, nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return null;
      flushIfBatched();
      if (typeof b.GetScrollOffsetJson === 'function') {
        const raw = b.GetScrollOffsetJson(nodeId);
        const parsed = parseJsonSafe<{ x?: number; y?: number }>(raw);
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
    setInputProps(_v, nodeId, props) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, props.text ?? '');
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, props.hint ?? '');
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Readonly, props.editable ? 0 : 1);
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Secure, props.secure ? 1 : 0);
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Multiline, props.multiline ? 1 : 0);
        queue.schedule();
        return;
      }
      b.SetInputProps?.(
        nodeId,
        props.text,
        props.hint,
        props.editable,
        props.secure,
        props.multiline,
        props.rows,
      );
    },
    setInputText(_v, nodeId, text) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, text ?? '');
        queue.schedule();
        return;
      }
      b.SetInputText?.(nodeId, text);
    },
    setInputHint(_v, nodeId, hint) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, hint ?? '');
        queue.schedule();
        return;
      }
      b.SetInputHint?.(nodeId, hint);
    },
    focusNode(_v, nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 1);
        queue.schedule();
        return;
      }
      b.FocusNode?.(nodeId);
    },
    blurNode(_v, nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 0);
        queue.schedule();
        return;
      }
      b.BlurNode?.(nodeId);
    },
    getBoundingRect(_v, nodeId) {
      const b = resolveWinUIBridge();
      if (!b) return null;
      flushIfBatched();
      if (typeof b.GetBoundingRectJson === 'function') {
        const raw = b.GetBoundingRectJson(nodeId);
        const parsed = parseJsonSafe<MasonRectInit>(raw);
        return parsed ? MasonDOMRect.fromRect(parsed) : null;
      }
      if (typeof b.GetRect === 'function') {
        const r = b.GetRect(nodeId);
        if (r && r.length >= 4) {
          return new MasonDOMRect(
            Number(r[0]) || 0,
            Number(r[1]) || 0,
            Number(r[2]) || 0,
            Number(r[3]) || 0,
          );
        }
      }
      return null;
    },
    setPointerCapture(_v, nodeId, pointerId) {
      const b = resolveWinUIBridge();
      if (!b) return false;
      flushIfBatched();
      return Boolean(b.SetPointerCapture?.(nodeId, pointerId));
    },
    releasePointerCapture(_v, nodeId, pointerId) {
      const b = resolveWinUIBridge();
      if (!b) return;
      flushIfBatched();
      b.ReleasePointerCapture?.(nodeId, pointerId);
    },
    enableEvents(_v, nodeId, mask) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setEventMask(nodeId, translateMasonV2EventMaskToBatch(mask));
        queue.schedule();
        return;
      }
      b.EnableEvents?.(nodeId, mask);
    },
    setPseudoState(_v, nodeId, pseudoMask) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setPseudoState(nodeId, pseudoMask);
        queue.schedule();
        return;
      }
      b.SetPseudoState?.(nodeId, pseudoMask);
    },
    setAria(_v, nodeId, propId, value) {
      const b = resolveWinUIBridge();
      if (!b) return;
      if (canBatch(b)) {
        queue.encoder.setAria(nodeId, propId, value);
        queue.schedule();
        return;
      }
      b.SetAria?.(nodeId, propId, value);
    },
  };
}

function createAndroidBatchMasonAdapter(): MasonV2HostAdapter & { resetState(): void } {
  const nodes = new Map<number, View>();
  let wiredBridge: MasonBatchAndroidBridge | null = null;

  const queue = new MasonBatchFrameQueue((commands, strings) => {
    const b = resolveAndroidBatchBridge();
    if (!b) return 0;
    const ctx = b.context ?? resolveAndroidContext();
    if (ctx && typeof b.execBytes === 'function') {
      return b.execBytes(ctx, commands, commands.byteLength, strings, strings.byteLength);
    }
    if (typeof b.exec === 'function') {
      return ctx && b.exec.length >= 3
        ? b.exec(ctx, commands, commands.byteLength, strings, strings.byteLength)
        : b.exec(commands, strings);
    }
    return 0;
  });

  const ensureWired = (b: MasonBatchAndroidBridge): void => {
    if (wiredBridge === b) return;
    wiredBridge = b;
    queue.reset();
    nodes.clear();
    if (typeof b.setEventCallback === 'function') {
      b.setEventCallback((nodeId, evType, json) => {
        dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
      });
    }
  };

  return {
    kind: 'android-batch',
    resetState() {
      wiredBridge = null;
      nodes.clear();
      queue.reset();
    },
    isAvailable: () => resolveAndroidBatchBridge() !== null,
    flushBatch: () => queue.flush(),
    createNode(view, opcode) {
      const b = resolveAndroidBatchBridge();
      if (!b) return 0;
      ensureWired(b);
      const id = queue.allocateNodeId();
      nodes.set(id, view);
      queue.encoder.createNode(id, mapMasonOpcodeToBatchKind(opcode));
      queue.schedule();
      return id;
    },
    adoptForeignView(view, nativeView) {
      const b = resolveAndroidBatchBridge();
      if (!b || typeof b.registerForeignView !== 'function') return 0;
      ensureWired(b);
      const id = queue.allocateNodeId();
      nodes.set(id, view);
      queue.encoder.createNode(id, MasonBatchNodeKind.Foreign);
      queue.flush();
      b.registerForeignView(id, nativeView);
      return id;
    },
    destroyNode(_v, nodeId) {
      nodes.delete(nodeId);
      queue.scrollFlags.delete(nodeId);
      queue.encoder.destroyNode(nodeId);
      queue.schedule();
    },
    getNativeView(_v, nodeId) {
      const b = resolveAndroidBatchBridge();
      if (!b) return undefined;
      queue.flush();
      return b.getView?.(nodeId);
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
    applyCssBlock(_v, nodeId, css) {
      if (!css) return;
      queue.encoder.applyCssDecls(nodeId, css);
      queue.schedule();
    },
    setOpacity(_v, nodeId, opacity) {
      queue.encoder.applyCssDecls(nodeId, `opacity:${opacity};`);
      queue.schedule();
    },
    setClip(_v, nodeId, clip) {
      queue.encoder.applyCssDecls(nodeId, clip ? 'overflow:hidden;' : 'overflow:visible;');
      queue.schedule();
    },
    setTransform(_v, nodeId, tx, ty, sx, sy, rot) {
      queue.encoder.applyCssDecls(
        nodeId,
        `transform:translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sx}, ${sy});`,
      );
      queue.schedule();
    },
    setText(_v, nodeId, text) {
      queue.encoder.setText(nodeId, text ?? '');
      queue.schedule();
    },
    setFontFamily(_v, nodeId, family) {
      if (!family) return;
      queue.encoder.applyCssDecls(nodeId, `font-family:${family};`);
      queue.schedule();
    },
    setImageSrc(_v, nodeId, src) {
      queue.encoder.setImageSrc(nodeId, src ?? '');
      queue.schedule();
    },
    setImageStretch(_v, nodeId, stretch) {
      if (!stretch) return;
      queue.encoder.applyCssDecls(nodeId, `object-fit:${mapStretchToObjectFit(stretch)};`);
      queue.schedule();
    },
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
    getScrollOffset: () => null,
    setInputProps(_v, nodeId, props) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, props.text ?? '');
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, props.hint ?? '');
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Readonly, props.editable ? 0 : 1);
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Secure, props.secure ? 1 : 0);
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Multiline, props.multiline ? 1 : 0);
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
    focusNode(_v, nodeId) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 1);
      queue.schedule();
    },
    blurNode(_v, nodeId) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 0);
      queue.schedule();
    },
    getBoundingRect(_v, nodeId) {
      const b = resolveAndroidBatchBridge();
      if (!b) return null;
      queue.flush();
      if (typeof b.getRectArray === 'function') {
        const arr = b.getRectArray(nodeId);
        if (arr && arr.length >= 4) {
          return new MasonDOMRect(
            Number(arr[0]) || 0,
            Number(arr[1]) || 0,
            Number(arr[2]) || 0,
            Number(arr[3]) || 0,
          );
        }
      }
      if (typeof b.getRect === 'function') {
        const out = new Float32Array(4);
        const r = b.getRect(nodeId, out);
        if (r === true) {
          return new MasonDOMRect(out[0]!, out[1]!, out[2]!, out[3]!);
        }
        if (r && typeof r === 'object') {
          return MasonDOMRect.fromRect(r);
        }
      }
      return null;
    },
    setPointerCapture: () => true,
    releasePointerCapture() {},
    enableEvents(_v, nodeId, mask) {
      queue.encoder.setEventMask(nodeId, translateMasonV2EventMaskToBatch(mask));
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
}

function createIOSBatchMasonAdapter(): MasonV2HostAdapter & { resetState(): void } {
  const nodes = new Map<number, View>();
  let wiredBridge: MasonBatchIOSBridge | null = null;

  const queue = new MasonBatchFrameQueue((commands, strings) => {
    const b = resolveIOSBatchBridge();
    if (!b) return 0;
    if (typeof b.exec === 'function') return b.exec(commands, strings);
    if (typeof b.execute === 'function') return b.execute(commands, strings);
    if (typeof b.executeCommandsStrings === 'function') {
      return b.executeCommandsStrings(commands, strings);
    }
    return 0;
  });

  const ensureWired = (b: MasonBatchIOSBridge): void => {
    if (wiredBridge === b) return;
    wiredBridge = b;
    queue.reset();
    nodes.clear();
    if (typeof b.setEventCallback === 'function') {
      b.setEventCallback((nodeId, evType, json) => {
        dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
      });
    } else if ('onEvent' in b) {
      b.onEvent = (nodeId, evType, payload) => {
        const json = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
        dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
      };
    }
  };

  return {
    kind: 'ios-batch',
    resetState() {
      wiredBridge = null;
      nodes.clear();
      queue.reset();
    },
    isAvailable: () => resolveIOSBatchBridge() !== null,
    flushBatch: () => queue.flush(),
    createNode(view, opcode) {
      const b = resolveIOSBatchBridge();
      if (!b) return 0;
      ensureWired(b);
      const id = queue.allocateNodeId();
      nodes.set(id, view);
      queue.encoder.createNode(id, mapMasonOpcodeToBatchKind(opcode));
      queue.schedule();
      return id;
    },
    adoptForeignView(view, nativeView) {
      const b = resolveIOSBatchBridge();
      if (!b || typeof b.registerForeignView !== 'function') return 0;
      ensureWired(b);
      const id = queue.allocateNodeId();
      nodes.set(id, view);
      queue.encoder.createNode(id, MasonBatchNodeKind.Foreign);
      queue.flush();
      b.registerForeignView(id, nativeView);
      return id;
    },
    destroyNode(_v, nodeId) {
      nodes.delete(nodeId);
      queue.scrollFlags.delete(nodeId);
      queue.encoder.destroyNode(nodeId);
      queue.schedule();
    },
    getNativeView(_v, nodeId) {
      const b = resolveIOSBatchBridge();
      if (!b) return undefined;
      queue.flush();
      return b.getView?.(nodeId) ?? b.viewForNodeId?.(nodeId);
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
    applyCssBlock(_v, nodeId, css) {
      if (!css) return;
      queue.encoder.applyCssDecls(nodeId, css);
      queue.schedule();
    },
    setOpacity(_v, nodeId, opacity) {
      queue.encoder.applyCssDecls(nodeId, `opacity:${opacity};`);
      queue.schedule();
    },
    setClip(_v, nodeId, clip) {
      queue.encoder.applyCssDecls(nodeId, clip ? 'overflow:hidden;' : 'overflow:visible;');
      queue.schedule();
    },
    setTransform(_v, nodeId, tx, ty, sx, sy, rot) {
      queue.encoder.applyCssDecls(
        nodeId,
        `transform:translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sx}, ${sy});`,
      );
      queue.schedule();
    },
    setText(_v, nodeId, text) {
      queue.encoder.setText(nodeId, text ?? '');
      queue.schedule();
    },
    setFontFamily(_v, nodeId, family) {
      if (!family) return;
      queue.encoder.applyCssDecls(nodeId, `font-family:${family};`);
      queue.schedule();
    },
    setImageSrc(_v, nodeId, src) {
      queue.encoder.setImageSrc(nodeId, src ?? '');
      queue.schedule();
    },
    setImageStretch(_v, nodeId, stretch) {
      if (!stretch) return;
      queue.encoder.applyCssDecls(nodeId, `object-fit:${mapStretchToObjectFit(stretch)};`);
      queue.schedule();
    },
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
    getScrollOffset: () => null,
    setInputProps(_v, nodeId, props) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, props.text ?? '');
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, props.hint ?? '');
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Readonly, props.editable ? 0 : 1);
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Secure, props.secure ? 1 : 0);
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Multiline, props.multiline ? 1 : 0);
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
    focusNode(_v, nodeId) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 1);
      queue.schedule();
    },
    blurNode(_v, nodeId) {
      queue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 0);
      queue.schedule();
    },
    getBoundingRect(_v, nodeId) {
      const b = resolveIOSBatchBridge();
      if (!b) return null;
      queue.flush();
      if (typeof b.getRect === 'function') {
        const r = b.getRect(nodeId);
        if (r && 'length' in r && r.length >= 4) {
          return new MasonDOMRect(
            Number(r[0]) || 0,
            Number(r[1]) || 0,
            Number(r[2]) || 0,
            Number(r[3]) || 0,
          );
        }
        if (r && typeof r === 'object') {
          return MasonDOMRect.fromRect(r as MasonRectInit);
        }
      }
      if (typeof b.getRectForNodeId === 'function') {
        const r = b.getRectForNodeId(nodeId);
        if (r) {
          if (r.origin && r.size) {
            return new MasonDOMRect(r.origin.x, r.origin.y, r.size.width, r.size.height);
          }
          return MasonDOMRect.fromRect(r);
        }
      }
      return null;
    },
    setPointerCapture: () => true,
    releasePointerCapture() {},
    enableEvents(_v, nodeId, mask) {
      queue.encoder.setEventMask(nodeId, translateMasonV2EventMaskToBatch(mask));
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
}

function createLinuxGtk4MasonAdapter(): MasonV2HostAdapter & { resetState(): void } {
  const nodes = new Map<number, View>();
  let wired = false;
  let wiredBatch: MasonBatchLinuxBridge | null = null;

  const batchQueue = new MasonBatchFrameQueue((commands, strings) => {
    const b = resolveLinuxBatchBridge();
    if (!b) return 0;
    return b.exec(commands, strings);
  });

  const ensureWired = (bridge: MasonV2LinuxBridge): void => {
    if (wired) return;
    wired = true;
    bridge.setEventCallback?.((nodeId, evType, json) => {
      dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
    });
  };

  const ensureBatchWired = (bridge: MasonBatchLinuxBridge): void => {
    if (wiredBatch === bridge) return;
    wiredBatch = bridge;
    batchQueue.reset();
    nodes.clear();
    bridge.setEventCallback?.((nodeId, evType, json) => {
      dispatchNativeBridgeEvent(nodes, nodeId, evType, json);
    });
  };

  return {
    kind: 'linux-gtk4',
    resetState() {
      wired = false;
      wiredBatch = null;
      nodes.clear();
      batchQueue.reset();
    },
    isAvailable: () => resolveLinuxBatchBridge() !== null || resolveLinuxBridge() !== null,
    flushBatch() {
      if (resolveLinuxBatchBridge() !== null) {
        return batchQueue.flush();
      }
      return 0;
    },
    createNode(view, opcode) {
      const batch = resolveLinuxBatchBridge();
      if (batch) {
        ensureBatchWired(batch);
        const id = batchQueue.allocateNodeId();
        nodes.set(id, view);
        batchQueue.encoder.createNode(id, mapMasonOpcodeToBatchKind(opcode));
        batchQueue.schedule();
        return id;
      }
      const b = resolveLinuxBridge();
      if (!b) return 0;
      ensureWired(b);
      const id = b.createNode(opcode);
      if (id > 0) nodes.set(id, view);
      return id;
    },
    adoptForeignView(view, gtkWidget) {
      const batch = resolveLinuxBatchBridge();
      if (batch && typeof batch.registerForeign === 'function') {
        ensureBatchWired(batch);
        const id = batchQueue.allocateNodeId();
        nodes.set(id, view);
        batchQueue.encoder.createNode(id, MasonBatchNodeKind.Foreign);
        batchQueue.flush();
        batch.registerForeign(id, gtkWidget);
        return id;
      }
      const b = resolveLinuxBridge();
      if (!b || typeof b.adoptWidget !== 'function') return 0;
      ensureWired(b);
      const id = b.adoptWidget(gtkWidget);
      if (id > 0) nodes.set(id, view);
      return id;
    },
    destroyNode(_view, nodeId) {
      nodes.delete(nodeId);
      batchQueue.scrollFlags.delete(nodeId);
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.destroyNode(nodeId);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.destroyNode(nodeId);
    },
    getNativeView(_view, nodeId) {
      const batch = resolveLinuxBatchBridge();
      if (batch) {
        batchQueue.flush();
        return batch.getWidget?.(nodeId);
      }
      return resolveLinuxBridge()?.getWidget?.(nodeId);
    },
    appendChild(_p, parentId, _c, childId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.insertChild(parentId, childId, -1);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.appendChild(parentId, childId);
    },
    insertChild(_p, parentId, _c, childId, index) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.insertChild(parentId, childId, index);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.insertChild(parentId, childId, index);
    },
    removeChild(_p, parentId, _c, childId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.removeChild(parentId, childId);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.removeChild(parentId, childId);
    },
    setRoot(_v, nodeId) {
      if (resolveLinuxBatchBridge() !== null) return;
      resolveLinuxBridge()?.setRoot?.(nodeId);
    },
    applyCssBlock(_v, nodeId, css) {
      if (resolveLinuxBatchBridge() !== null) {
        if (css) {
          batchQueue.encoder.applyCssDecls(nodeId, css);
          batchQueue.schedule();
        }
        return;
      }
      resolveLinuxBridge()?.applyCssBlock(nodeId, css);
    },
    setOpacity(_v, nodeId, opacity) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.applyCssDecls(nodeId, `opacity:${opacity};`);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setOpacity?.(nodeId, opacity);
    },
    setClip(_v, nodeId, clip) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.applyCssDecls(nodeId, clip ? 'overflow:hidden;' : 'overflow:visible;');
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setClip?.(nodeId, clip);
    },
    setTransform(_v, nodeId, tx, ty, sx, sy, rot) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.applyCssDecls(
          nodeId,
          `transform:translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sx}, ${sy});`,
        );
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setTransform?.(nodeId, tx, ty, sx, sy, rot);
    },
    setText(_v, nodeId, text) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setText(nodeId, text ?? '');
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setText?.(nodeId, text);
    },
    setFontFamily(_v, nodeId, family) {
      if (resolveLinuxBatchBridge() !== null) {
        if (family) {
          batchQueue.encoder.applyCssDecls(nodeId, `font-family:${family};`);
          batchQueue.schedule();
        }
        return;
      }
      resolveLinuxBridge()?.setFontFamily?.(nodeId, family);
    },
    setImageSrc(_v, nodeId, src) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setImageSrc(nodeId, src ?? '');
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setImageSrc?.(nodeId, src);
    },
    setImageStretch(_v, nodeId, stretch) {
      if (resolveLinuxBatchBridge() !== null) {
        if (stretch) {
          batchQueue.encoder.applyCssDecls(nodeId, `object-fit:${mapStretchToObjectFit(stretch)};`);
          batchQueue.schedule();
        }
        return;
      }
      resolveLinuxBridge()?.setImageStretch?.(nodeId, stretch);
    },
    setScrollOptions(_v, nodeId, orient, show) {
      if (resolveLinuxBatchBridge() !== null) {
        const flags = computeScrollFlags(orient, show);
        batchQueue.scrollFlags.set(nodeId, flags);
        batchQueue.encoder.setScrollOptions(nodeId, flags, 0, 0, false, false);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setScrollOptions?.(nodeId, orient, show);
    },
    scrollTo(_v, nodeId, x, y, animated) {
      if (resolveLinuxBatchBridge() !== null) {
        const flags = batchQueue.scrollFlags.get(nodeId) ?? DEFAULT_SCROLL_FLAGS;
        batchQueue.encoder.setScrollOptions(nodeId, flags, x, y, true, animated);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.scrollTo?.(nodeId, x, y, animated);
    },
    getScrollOffset(_v, nodeId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.flush();
        return null;
      }
      return resolveLinuxBridge()?.getScrollOffset?.(nodeId) ?? null;
    },
    setInputProps(_v, nodeId, props) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, props.text ?? '');
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, props.hint ?? '');
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Readonly, props.editable ? 0 : 1);
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Secure, props.secure ? 1 : 0);
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Multiline, props.multiline ? 1 : 0);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setInputProps?.(
        nodeId,
        props.text,
        props.hint,
        props.editable,
        props.secure,
        props.multiline,
        props.rows,
      );
    },
    setInputText(_v, nodeId, text) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Value, 0, text ?? '');
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setInputText?.(nodeId, text);
    },
    setInputHint(_v, nodeId, hint) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Placeholder, 0, hint ?? '');
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.setInputHint?.(nodeId, hint);
    },
    focusNode(_v, nodeId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 1);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.focusNode?.(nodeId);
    },
    blurNode(_v, nodeId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setInputProp(nodeId, MasonBatchInputProp.Focus, 0);
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.blurNode?.(nodeId);
    },
    getBoundingRect(_v, nodeId) {
      const batch = resolveLinuxBatchBridge();
      if (batch) {
        batchQueue.flush();
        const r = batch.getRect?.(nodeId);
        return r ? MasonDOMRect.fromRect(r) : null;
      }
      const r = resolveLinuxBridge()?.getRect?.(nodeId);
      return r ? MasonDOMRect.fromRect(r) : null;
    },
    setPointerCapture(_v, nodeId, pointerId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.flush();
        return true;
      }
      return Boolean(resolveLinuxBridge()?.setPointerCapture?.(nodeId, pointerId));
    },
    releasePointerCapture(_v, nodeId, pointerId) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.flush();
        return;
      }
      resolveLinuxBridge()?.releasePointerCapture?.(nodeId, pointerId);
    },
    enableEvents(_v, nodeId, mask) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setEventMask(nodeId, translateMasonV2EventMaskToBatch(mask));
        batchQueue.schedule();
        return;
      }
      resolveLinuxBridge()?.enableEvents?.(nodeId, mask);
    },
    setPseudoState(_v, nodeId, pseudoMask) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setPseudoState(nodeId, pseudoMask);
        batchQueue.schedule();
      }
    },
    setAria(_v, nodeId, propId, value) {
      if (resolveLinuxBatchBridge() !== null) {
        batchQueue.encoder.setAria(nodeId, propId, value);
        batchQueue.schedule();
      }
    },
  };
}

function createDesktopKernelMasonAdapter(): MasonV2HostAdapter {
  const hostOf = (view: View): (CompatKernelHost<any> & Record<string, any>) | null =>
    (view.kernelHost as (CompatKernelHost<any> & Record<string, any>) | null) ?? null;

  return {
    kind: 'desktop-kernel',
    isAvailable: () => true,
    createNode(view, opcode) {
      const host = hostOf(view);
      if (!host) return 0;
      if (view.nodeId !== 0) return view.nodeId;
      const id = host.createNode(opcode);
      view.nodeId = id;
      return id;
    },
    destroyNode(view, nodeId) {
      hostOf(view)?.destroyNode?.(nodeId);
    },
    getNativeView(view, nodeId) {
      return hostOf(view)?.getNativeView?.(nodeId);
    },
    appendChild(parent, parentId, _child, childId) {
      hostOf(parent)?.appendChild?.(parentId, childId);
    },
    insertChild(parent, parentId, _child, childId, index) {
      const h = hostOf(parent);
      if (!h) return;
      const existing = parent._children[index];
      const beforeId = existing ? getMasonBinding(existing)?.nodeId ?? existing.nodeId : 0;
      if (beforeId && typeof h.insertBefore === 'function') {
        h.insertBefore(parentId, childId, beforeId);
      } else {
        h.appendChild?.(parentId, childId);
      }
    },
    removeChild(parent, parentId, _child, childId) {
      hostOf(parent)?.removeChild?.(parentId, childId);
    },
    applyCssBlock(view, nodeId, css) {
      const h = hostOf(view);
      if (!h) return;
      if (typeof h['applyCssBlock'] === 'function') {
        h['applyCssBlock'](nodeId, css);
      } else if (typeof h['setStyleStr'] === 'function') {
        h['setStyleStr'](nodeId, 0, css);
      }
    },
    setOpacity(view, nodeId, opacity) {
      hostOf(view)?.setHostOpacity?.(nodeId, opacity);
    },
    setClip(view, nodeId, clip) {
      hostOf(view)?.setHostClip?.(nodeId, clip);
    },
    setTransform(view, nodeId, tx, ty, sx, sy, rot) {
      const h = hostOf(view);
      if (typeof h?.['setHostTransform'] === 'function') {
        h['setHostTransform'](nodeId, tx, ty, sx, sy, rot);
      }
    },
    setText(view, nodeId, text) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, view._standardSabOpcode, MasonTextProp.TEXT, text);
      }
    },
    setFontFamily(view, nodeId, family) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, view._standardSabOpcode, MasonTextProp.FONT_FAMILY, family);
      }
    },
    setImageSrc(view, nodeId, src) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, MasonSabOpcode.IMAGE, MasonImageProp.SRC, src);
      }
    },
    setImageStretch(view, nodeId, stretch) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, MasonSabOpcode.IMAGE, MasonImageProp.SCALE_TYPE, stretch);
      }
    },
    setScrollOptions() {},
    scrollTo() {},
    getScrollOffset() {
      return null;
    },
    setInputProps(view, nodeId, props) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, props.text);
        h['setWidgetStr'](nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, props.hint);
      }
    },
    setInputText(view, nodeId, text) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, text);
      }
    },
    setInputHint(view, nodeId, hint) {
      const h = hostOf(view);
      if (typeof h?.['setWidgetStr'] === 'function') {
        h['setWidgetStr'](nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, hint);
      }
    },
    getBoundingRect(view, nodeId) {
      const rect = hostOf(view)?.getLayoutRect?.(nodeId);
      return rect ? MasonDOMRect.fromRect(rect) : null;
    },
    setPointerCapture() {
      return true;
    },
    releasePointerCapture() {},
    enableEvents() {},
  };
}

const HEADLESS_MASON_ADAPTER: MasonV2HostAdapter = {
  kind: 'headless',
  isAvailable: () => true,
  createNode: () => 0,
  destroyNode() {},
  getNativeView: () => undefined,
  appendChild() {},
  insertChild() {},
  removeChild() {},
  applyCssBlock() {},
  setOpacity() {},
  setClip() {},
  setTransform() {},
  setText() {},
  setFontFamily() {},
  setImageSrc() {},
  setImageStretch() {},
  setScrollOptions() {},
  scrollTo() {},
  getScrollOffset: () => null,
  setInputProps() {},
  setInputText() {},
  setInputHint() {},
  getBoundingRect: () => null,
  setPointerCapture: () => true,
  releasePointerCapture() {},
  enableEvents() {},
};

const winuiAdapterSingleton = createWinUIMasonAdapter();
const androidBatchAdapterSingleton = createAndroidBatchMasonAdapter();
const linuxAdapterSingleton = createLinuxGtk4MasonAdapter();
const iosBatchAdapterSingleton = createIOSBatchMasonAdapter();
const desktopKernelAdapterSingleton = createDesktopKernelMasonAdapter();

let customHostAdapter: MasonV2HostAdapter | null = null;

/** Explicitly override the active Mason v2 host adapter (primarily for tests or custom hosts). */
export function setMasonV2HostAdapter(adapter: MasonV2HostAdapter | null): void {
  customHostAdapter = adapter;
  cachedFlatLinuxEngine = null;
  winuiAdapterSingleton.resetState();
  androidBatchAdapterSingleton.resetState();
  linuxAdapterSingleton.resetState();
  iosBatchAdapterSingleton.resetState();
}

/** Flush any queued JS `MASON_BATCH_PROTOCOL v1` mutations synchronously across active native batch bridges. */
export function flushMasonBatchQueue(): number {
  let executed = 0;
  if (customHostAdapter?.flushBatch) {
    executed += customHostAdapter.flushBatch() || 0;
  }
  executed += winuiAdapterSingleton.flushBatch?.() || 0;
  executed += androidBatchAdapterSingleton.flushBatch?.() || 0;
  executed += linuxAdapterSingleton.flushBatch?.() || 0;
  executed += iosBatchAdapterSingleton.flushBatch?.() || 0;
  return executed;
}

/** Synchronous read-barrier wrapper for Windows `CaptureRootPng` — flushes pending JS batch mutations first. */
export function captureMasonRootPng(pngPath: string): string {
  flushPendingMasonCssSyncs();
  flushMasonBatchQueue();
  return resolveWinUIBridge()?.CaptureRootPng?.(pngPath) ?? '';
}

/** Synchronous read-barrier wrapper for Windows `DumpTreeJson` — flushes pending JS batch mutations first. */
export function dumpMasonTreeJson(): string {
  flushPendingMasonCssSyncs();
  flushMasonBatchQueue();
  return resolveWinUIBridge()?.DumpTreeJson?.() ?? '[]';
}

/** Synchronous read-barrier wrapper for Windows `SimulateEvent` — flushes pending JS batch mutations first. */
export function simulateMasonEvent(
  nodeId: number,
  eventType: string,
  payloadJson = '{}',
): boolean {
  flushPendingMasonCssSyncs();
  flushMasonBatchQueue();
  return Boolean(resolveWinUIBridge()?.SimulateEvent?.(nodeId, eventType, payloadJson));
}

/** Auto-detect the active Mason v2 host adapter (Custom -> Android SAB -> Android Batch -> WinUI 3 -> Linux GTK4 -> iOS Batch -> Headless). */
export function getMasonV2HostAdapter(): MasonV2HostAdapter {
  if (customHostAdapter !== null) {
    return customHostAdapter;
  }
  const sab = getActiveStandardSabSession();
  if (sab !== null && sab.hasMasonBackend()) {
    return ANDROID_SAB_PROXY_ADAPTER;
  }
  if (androidBatchAdapterSingleton.isAvailable()) {
    return androidBatchAdapterSingleton;
  }
  if (winuiAdapterSingleton.isAvailable()) {
    return winuiAdapterSingleton;
  }
  if (linuxAdapterSingleton.isAvailable()) {
    return linuxAdapterSingleton;
  }
  if (iosBatchAdapterSingleton.isAvailable()) {
    return iosBatchAdapterSingleton;
  }
  return HEADLESS_MASON_ADAPTER;
}

const ANDROID_SAB_PROXY_ADAPTER: MasonV2HostAdapter = {
  kind: 'android-sab',
  isAvailable: () => {
    const sab = getActiveStandardSabSession();
    return sab !== null && sab.hasMasonBackend();
  },
  createNode: (v) => v._sabNodeId,
  destroyNode() {},
  getNativeView: (v) => v.nativeViewProtected,
  appendChild() {},
  insertChild() {},
  removeChild() {},
  applyCssBlock(v, id, css) {
    v._sabSession?.applyCssBlock(id, css);
  },
  setOpacity(v, id, o) {
    v._sabSession?.setOpacity(id, o);
  },
  setClip(v, id, c) {
    v._sabSession?.setClip(id, c);
  },
  setTransform() {},
  setText(v, id, text) {
    v._sabSession?.setWidgetStr(id, v._standardSabOpcode, MasonTextProp.TEXT, text);
  },
  setFontFamily(v, id, family) {
    v._sabSession?.setWidgetStr(id, v._standardSabOpcode, MasonTextProp.FONT_FAMILY, family);
  },
  setImageSrc(v, id, src) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.IMAGE, MasonImageProp.SRC, src);
  },
  setImageStretch() {},
  setScrollOptions() {},
  scrollTo() {},
  getScrollOffset: () => null,
  setInputProps(v, id, props) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.TEXT, props.text);
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.HINT, props.hint);
    v._sabSession?.setWidgetProp(id, MasonSabOpcode.INPUT, MasonInputProp.EDITABLE, props.editable ? 1 : 0);
    v._sabSession?.setWidgetProp(id, MasonSabOpcode.INPUT, MasonInputProp.SECURE, props.secure ? 1 : 0);
  },
  setInputText(v, id, text) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.TEXT, text);
  },
  setInputHint(v, id, hint) {
    v._sabSession?.setWidgetStr(id, MasonSabOpcode.INPUT, MasonInputProp.HINT, hint);
  },
  getBoundingRect: () => null,
  setPointerCapture: () => true,
  releasePointerCapture() {},
  enableEvents() {},
};

// Connect `mason-v2-css.ts` coalesced CSS sync sink to our cross-platform adapter bindings.
registerMasonV2CssSyncSink({
  canSync(view) {
    const b = masonNodeBindings.get(view);
    return b !== undefined && b.nodeId !== 0;
  },
  applyCssBlock(view, css) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.applyCssBlock(view, b.nodeId, css);
  },
  setOpacity(view, opacity) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setOpacity(view, b.nodeId, opacity);
  },
  setClip(view, clip) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setClip(view, b.nodeId, clip);
  },
  setTransform(view, tx, ty, sx, sy, rot) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setTransform(view, b.nodeId, tx, ty, sx, sy, rot);
  },
  setFontFamily(view, family) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setFontFamily(view, b.nodeId, family);
  },
  handlesInlineClipAndFont(view) {
    const b = masonNodeBindings.get(view);
    return (
      b !== undefined &&
      (b.adapter.kind === 'windows-winui' ||
        b.adapter.kind === 'linux-gtk4' ||
        b.adapter.kind === 'android-batch' ||
        b.adapter.kind === 'ios-batch')
    );
  },
  syncEvents(view) {
    syncMasonAdapterEventMask(view);
  },
  flushBatches() {
    flushMasonBatchQueue();
  },
});

registerMasonAriaBatchSink((view, propId, value) => {
  const b = masonNodeBindings.get(view);
  if (!b || b.nodeId === 0 || !b.adapter.setAria) {
    return false;
  }
  b.adapter.setAria(view as View, b.nodeId, propId, value);
  return true;
});

const lastSyncedPseudoMask = new WeakMap<View, number>();

function syncMasonPseudoState(view: View): void {
  const b = getMasonBinding(view);
  if (!b || b.nodeId === 0 || !b.adapter.setPseudoState) return;
  const mask = computeMasonPseudoMask(view.cssPseudoClasses);
  if ((lastSyncedPseudoMask.get(view) ?? 0) === mask) return;
  lastSyncedPseudoMask.set(view, mask);
  b.adapter.setPseudoState(view, b.nodeId, mask);
}

/* ============================================================================
 * Shared Lifecycle, Geometry & Pointer Helpers for All Mason v2 Views
 * ============================================================================ */

const lastSyncedEventMask = new WeakMap<View, number>();

function computeMasonEventMask(view: View): number {
  let mask = MasonEventMask.NONE;
  if (view.hasListeners('tap') || view.hasListeners('click')) mask |= MasonEventMask.TAP;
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
  const scope = getActiveCssScopeForMason(view);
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
  if (view.hasListeners('layoutChanged') || view instanceof MasonScroll) {
    mask |= MasonEventMask.LAYOUT;
  }
  return mask;
}

function syncMasonAdapterEventMask(view: View): void {
  const b = getMasonBinding(view);
  if (!b || b.nodeId === 0) return;
  const mask = computeMasonEventMask(view);
  const prev = lastSyncedEventMask.get(view) ?? 0;
  if (prev === mask) return;
  lastSyncedEventMask.set(view, mask);
  b.adapter.enableEvents(view, b.nodeId, mask);
}

function resolveLazyMasonNativeView(view: View): unknown {
  const b = masonNodeBindings.get(view);
  if (!b || b.nodeId === 0) return undefined;
  return b.adapter.getNativeView(view, b.nodeId);
}

function getMasonActualSize(
  view: View,
  superGetActualSize: () => { width: number; height: number },
): { width: number; height: number } {
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    const rect = b.adapter.getBoundingRect(view, b.nodeId);
    if (rect && (rect.width > 0 || rect.height > 0)) {
      return { width: rect.width, height: rect.height };
    }
    if (view._nativeView === undefined && b.adapter.kind === 'windows-winui') {
      void view.nativeViewProtected;
    }
  }
  return superGetActualSize();
}

export function measureMasonBoundingRect(view: View): MasonDOMRect {
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    const nativeRect = b.adapter.getBoundingRect(view, b.nodeId);
    if (nativeRect) return nativeRect;
  }

  let left = 0;
  let top = 0;
  if (typeof view.getLocationInWindow === 'function') {
    const loc = view.getLocationInWindow();
    if (loc) {
      left = Number(loc.x) || 0;
      top = Number(loc.y) || 0;
    }
  }

  if (typeof view._getCurrentLayoutBounds === 'function') {
    const bounds = view._getCurrentLayoutBounds();
    if (bounds) {
      const width = Math.max(0, (bounds.right ?? 0) - (bounds.left ?? 0));
      const height = Math.max(0, (bounds.bottom ?? 0) - (bounds.top ?? 0));
      if (width > 0 || height > 0) {
        return new MasonDOMRect(left || bounds.left || 0, top || bounds.top || 0, width, height);
      }
    }
  }

  const actual = typeof view.getActualSize === 'function' ? view.getActualSize() : undefined;
  const width =
    (actual && Number.isFinite(actual.width) && actual.width > 0 ? actual.width : 0) ||
    (typeof view.getMeasuredWidth === 'function' ? view.getMeasuredWidth() : 0) ||
    0;
  const height =
    (actual && Number.isFinite(actual.height) && actual.height > 0 ? actual.height : 0) ||
    (typeof view.getMeasuredHeight === 'function' ? view.getMeasuredHeight() : 0) ||
    0;
  return new MasonDOMRect(left, top, width, height);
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

function dispatchMasonKeyboardEvent(
  view: View,
  eventName: string,
  payload: Record<string, any>,
): void {
  const path = collectBubblePath(view, true);
  const ev: Record<string, any> = {
    eventName,
    object: view,
    currentTarget: view,
    target: view,
    key: typeof payload['key'] === 'string' ? payload['key'] : '',
    code: typeof payload['code'] === 'string' ? payload['code'] : '',
    ctrlKey: Boolean(payload['ctrlKey']),
    shiftKey: Boolean(payload['shiftKey']),
    altKey: Boolean(payload['altKey']),
    metaKey: Boolean(payload['metaKey']),
    value: typeof payload['value'] === 'string' ? payload['value'] : undefined,
    defaultPrevented: false,
    cancelBubble: false,
    preventDefault() {
      this['defaultPrevented'] = true;
    },
    stopPropagation() {
      this['cancelBubble'] = true;
    },
    stopImmediatePropagation() {
      this['cancelBubble'] = true;
    },
  };
  for (let i = 0; i < path.length; i++) {
    const cur = path[i]!;
    ev['currentTarget'] = cur;
    ev['object'] = cur;
    if (cur.hasListeners(eventName)) {
      cur.notify(ev as any);
    }
    if (ev['cancelBubble']) break;
  }
}

/**
 * Dispatch a normalized W3C pointer / mouse / wheel / contextmenu / tap event on a Mason v2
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
  const ev: MasonPointerEvent & { object: View; currentTarget: View; stopImmediatePropagation?: () => void } = {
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
      const ctxEv: MasonPointerEvent & { object: View; currentTarget: View; stopImmediatePropagation?: () => void } = {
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

function masonSetPointerCapture(view: View, pointerId: number): boolean {
  let set = activePointerCaptures.get(view);
  if (!set) {
    set = new Set();
    activePointerCaptures.set(view, set);
  }
  set.add(pointerId);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    return b.adapter.setPointerCapture(view, b.nodeId, pointerId);
  }
  return true;
}

function masonReleasePointerCapture(view: View, pointerId: number): void {
  activePointerCaptures.get(view)?.delete(pointerId);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    b.adapter.releasePointerCapture(view, b.nodeId, pointerId);
  }
}

function masonHasPointerCapture(view: View, pointerId: number): boolean {
  return activePointerCaptures.get(view)?.has(pointerId) ?? false;
}

function masonFocusView(view: View): void {
  view.addPseudoClass('focus');
  syncMasonPseudoState(view);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    b.adapter.focusNode?.(view, b.nodeId);
  }
  if (view._sabSession !== null && view._sabNodeId !== 0 && view._standardSabOpcode === MasonSabOpcode.INPUT) {
    view._sabSession.setWidgetProp(view._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.FOCUS, 1);
  }
  view.notify({ eventName: 'focus', object: view, target: view, currentTarget: view });
}

function masonBlurView(view: View): void {
  view.deletePseudoClass('focus');
  syncMasonPseudoState(view);
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    b.adapter.blurNode?.(view, b.nodeId);
  }
  if (view._sabSession !== null && view._sabNodeId !== 0 && view._standardSabOpcode === MasonSabOpcode.INPUT) {
    view._sabSession.setWidgetProp(view._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.FOCUS, 0);
  }
  view.notify({ eventName: 'blur', object: view, target: view, currentTarget: view });
}

/**
 * Cross-platform `_setupUI` helper shared by all Mason v2 view classes:
 * - Android SAB with `hasMasonBackend() === true` -> delegates directly to `superSetup` (BACKEND_MASON)
 * - Android SAB with `hasMasonBackend() === false` -> degrades gracefully (no BACKEND_MASON opcodes!)
 * - Desktop `CompatKernelHost` -> uses `DesktopKernelMasonAdapter` + `superSetup`
 * - Windows WinUI 3 / Linux GTK4 / Custom adapter -> drives `MasonV2HostAdapter` directly
 * - Headless -> delegates cleanly to `superSetup`
 */
function setupMasonViewUI(
  view: View & { _syncMasonAdapterProps?: (adapter: MasonV2HostAdapter, nodeId: number) => void },
  opcode: number,
  context: CompatKernelHost<any> | null | undefined,
  atIndex: number | undefined,
  superSetup: (ctx?: CompatKernelHost<any> | null, idx?: number) => void,
): void {
  const host = context ?? view.parent?.kernelHost ?? view.kernelHost ?? null;
  const sabSession =
    host === null ? (view.parent?._sabSession ?? getActiveStandardSabSession()) : null;

  // 1. Custom injected adapter (tests or third-party host) takes top priority when explicitly set
  if (customHostAdapter !== null) {
    mountViaAdapter(view, customHostAdapter, opcode, atIndex);
    return;
  }

  // 2. Android SAB path — strictly guarded by `hasMasonBackend()`
  if (sabSession !== null) {
    if (sabSession.hasMasonBackend()) {
      view._sabBackendId = BACKEND_MASON;
      superSetup(context, atIndex);
      return;
    }
    // Host has a StandardSabSession WITHOUT Mason backend: degrade gracefully without pushing BACKEND_MASON!
    view._sabBackendId = 0;
    mountGracefulFallback(view, atIndex);
    return;
  }

  // 3. Desktop Node-API SAB (`CompatKernelHost`)
  if (host !== null) {
    view._widgetOpcode = opcode;
    superSetup(host, atIndex);
    if (view.nodeId !== 0) {
      masonNodeBindings.set(view, { adapter: desktopKernelAdapterSingleton, nodeId: view.nodeId });
      syncMasonViewCssNow(view);
      view._syncMasonAdapterProps?.(desktopKernelAdapterSingleton, view.nodeId);
    }
    return;
  }

  // 4. Native WinUI 3, Android Batch, Linux GTK4, or iOS Batch bridge auto-detection
  const adapter = getMasonV2HostAdapter();
  if (
    adapter.kind === 'windows-winui' ||
    adapter.kind === 'android-batch' ||
    adapter.kind === 'linux-gtk4' ||
    adapter.kind === 'ios-batch'
  ) {
    mountViaAdapter(view, adapter, opcode, atIndex);
    return;
  }

  // 5. Headless / Vitest fallback
  superSetup(context, atIndex);
}

interface MasonCssScopeLike {
  applyToView(v: ViewBase): void;
  mightMatchHover?(v: ViewBase): boolean;
}

function getActiveCssScopeForMason(view: View): MasonCssScopeLike | undefined {
  const fn = (view as unknown as { _getActiveCssScope?: () => MasonCssScopeLike | undefined })
    ._getActiveCssScope;
  return typeof fn === 'function' ? fn.call(view) : undefined;
}

function mountGracefulFallback(view: View, _atIndex?: number): void {
  const scope = getActiveCssScopeForMason(view);
  scope?.applyToView(view);
  view._isAddedToNativeVisualTree = true;
  for (let i = 0; i < view._children.length; i++) {
    const child = view._children[i];
    if (child && typeof child._setupUI === 'function') {
      child._setupUI(null, i);
    }
  }
}

function mountViaAdapter(
  view: View & { _syncMasonAdapterProps?: (adapter: MasonV2HostAdapter, nodeId: number) => void },
  adapter: MasonV2HostAdapter,
  opcode: number,
  atIndex?: number,
): void {
  let binding = masonNodeBindings.get(view);
  if (!binding) {
    const nodeId = adapter.createNode(view, opcode);
    binding = { adapter, nodeId };
    masonNodeBindings.set(view, binding);
    if (nodeId !== 0) {
      if (
        adapter.kind === 'windows-winui' ||
        adapter.kind === 'android-batch' ||
        adapter.kind === 'ios-batch' ||
        (adapter.kind === 'linux-gtk4' && resolveLinuxBatchBridge() !== null)
      ) {
        // Defer GetNativeView lazily until nativeViewProtected / nativeView / windows is actually read
        // so mounting a whole tree completes in ONE single `ExecBatch` crossing!
        view._hasNativeView = true;
      } else {
        const native = adapter.getNativeView(view, nodeId);
        if (native !== undefined) {
          view.nativeViewProtected = native;
          view._hasNativeView = true;
        }
      }
    }
  }

  const scope = getActiveCssScopeForMason(view);
  scope?.applyToView(view);

  if (binding.nodeId !== 0) {
    syncMasonViewCssNow(view);
    view._syncMasonAdapterProps?.(adapter, binding.nodeId);
  }

  // Attach to parent (either another Mason adapter node OR a host WinUI/native container)
  if (view.parent != null && !view._isAddedToNativeVisualTree) {
    const parentBinding = findNearestMasonAncestorBinding(view.parent);
    if (parentBinding && parentBinding.binding.adapter === adapter && parentBinding.binding.nodeId !== 0 && binding.nodeId !== 0) {
      const flatIdx = computeFlattenedMasonIndex(parentBinding.view, view);
      if (flatIdx >= 0) {
        adapter.insertChild(parentBinding.view, parentBinding.binding.nodeId, view, binding.nodeId, flatIdx);
      } else if (atIndex !== undefined && atIndex >= 0) {
        adapter.insertChild(parentBinding.view, parentBinding.binding.nodeId, view, binding.nodeId, atIndex);
      } else {
        adapter.appendChild(parentBinding.view, parentBinding.binding.nodeId, view, binding.nodeId);
      }
    } else if (view.nativeViewProtected !== undefined) {
      const nonProxyParent = findNearestNonProxyParent(view.parent);
      const parentNative = nonProxyParent?.nativeViewProtected;
      if (isWinUIPanel(parentNative)) {
        attachWinUIChild(parentNative, view.nativeViewProtected, atIndex);
      } else if (nonProxyParent) {
        nonProxyParent._addViewToNativeVisualTree(view, atIndex);
      }
    }
  } else if (view.parent == null && binding.nodeId !== 0) {
    adapter.setRoot?.(view, binding.nodeId);
  }

  view._isAddedToNativeVisualTree = true;

  for (let i = 0; i < view._children.length; i++) {
    const child = view._children[i];
    if (!child || typeof child._setupUI !== 'function') continue;
    child._setupUI(null, i);
    // Adopt foreign (non-Mason) child into this Mason adapter container if needed
    if (
      !(child as unknown as { isMasonV2?: boolean }).isMasonV2 &&
      !isProxyContainerView(child) &&
      child instanceof View
    ) {
      attachForeignChildToAdapter(view, binding, child, i);
    }
  }
}

function isProxyContainerView(node: ViewBase | null | undefined): boolean {
  if (!node) return false;
  return (
    (node as unknown as { isProxy?: boolean }).isProxy === true ||
    node.constructor?.name === 'ProxyViewContainer'
  );
}

function findNearestNonProxyParent(start: ViewBase | null | undefined): ViewBase | null {
  let cur: ViewBase | null | undefined = start;
  while (cur) {
    if (!isProxyContainerView(cur)) {
      return cur;
    }
    cur = cur.parent;
  }
  return null;
}

function computeFlattenedMasonIndex(ancestor: ViewBase, targetChild: ViewBase): number {
  let idx = 0;
  let found = false;
  const walk = (node: ViewBase): void => {
    for (let i = 0; i < node._children.length; i++) {
      if (found) return;
      const c = node._children[i];
      if (!c) continue;
      if (c === targetChild) {
        found = true;
        return;
      }
      if (isProxyContainerView(c)) {
        walk(c);
      } else {
        const b = masonNodeBindings.get(c);
        if (b && b.nodeId !== 0 && c._isAddedToNativeVisualTree) {
          idx++;
        }
      }
    }
  };
  walk(ancestor);
  return found ? idx : -1;
}

function findNearestMasonAncestorBinding(
  start: ViewBase | null | undefined,
): { view: View; binding: MasonNodeBinding } | null {
  let cur: ViewBase | null | undefined = start;
  while (cur) {
    const b = masonNodeBindings.get(cur);
    if (b && b.nodeId !== 0) {
      return { view: cur as View, binding: b };
    }
    // Only cross transparent ProxyViewContainers
    if (isProxyContainerView(cur)) {
      cur = cur.parent;
      continue;
    }
    break;
  }
  return null;
}

function attachForeignChildToAdapter(
  parent: View,
  parentBinding: MasonNodeBinding,
  child: View,
  atIndex?: number,
): void {
  if (parentBinding.nodeId === 0 || child.nativeViewProtected === undefined) return;
  const adapter = parentBinding.adapter;
  if (typeof adapter.adoptForeignView !== 'function') return;
  let childBinding = masonNodeBindings.get(child);
  if (!childBinding) {
    const adoptedId = adapter.adoptForeignView(child, child.nativeViewProtected);
    if (adoptedId === 0) return;
    childBinding = { adapter, nodeId: adoptedId, foreign: true };
    masonNodeBindings.set(child, childBinding);
    const css = buildMasonCssBlock(child, 'foreign-layout');
    if (css) adapter.applyCssBlock(child, adoptedId, css);
  }
  if (atIndex !== undefined && atIndex >= 0) {
    adapter.insertChild(parent, parentBinding.nodeId, child, childBinding.nodeId, atIndex);
  } else {
    adapter.appendChild(parent, parentBinding.nodeId, child, childBinding.nodeId);
  }
}

function tearDownMasonAdapter(view: View): void {
  clearMasonCssCache(view);
  activePointerCaptures.delete(view);
  lastSyncedEventMask.delete(view);
  lastSyncedPseudoMask.delete(view);
  const b = masonNodeBindings.get(view);
  if (!b) return;
  masonNodeBindings.delete(view);
  if (view.parent != null && view._nativeView !== undefined && view.parent._nativeView !== undefined) {
    const parentNative = view.parent._nativeView;
    if (isWinUIPanel(parentNative)) {
      detachWinUIChild(parentNative, view._nativeView);
    }
  }
  if (b.nodeId !== 0) {
    b.adapter.destroyNode(view, b.nodeId);
  }
}

/* ============================================================================
 * Reactive Properties
 * ============================================================================ */

export const masonTextProperty = new Property<MasonText, string>({
  name: 'text',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonImageSrcProperty = new Property<MasonImage, unknown>({
  name: 'src',
  defaultValue: undefined,
});

export const masonImageStretchProperty = new Property<MasonImage, string>({
  name: 'stretch',
  defaultValue: 'aspectFit',
  valueConverter: (v) => (v == null ? 'aspectFit' : String(v)),
});

export const masonInputTextProperty = new Property<MasonInput, string>({
  name: 'text',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonInputHintProperty = new Property<MasonInput, string>({
  name: 'hint',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonInputEditableProperty = new Property<MasonInput, boolean>({
  name: 'editable',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const masonInputSecureProperty = new Property<MasonInput, boolean>({
  name: 'secure',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const masonTextAreaTextProperty = new Property<MasonTextArea, string>({
  name: 'text',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonTextAreaHintProperty = new Property<MasonTextArea, string>({
  name: 'hint',
  defaultValue: '',
  valueConverter: (v) => (v == null ? '' : String(v)),
});

export const masonTextAreaEditableProperty = new Property<MasonTextArea, boolean>({
  name: 'editable',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const masonTextAreaRowsProperty = new Property<MasonTextArea, number>({
  name: 'rows',
  defaultValue: 2,
  valueConverter: (v) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : 2;
  },
});

export const masonScrollOrientationProperty = new Property<
  MasonScroll,
  'vertical' | 'horizontal' | 'both'
>({
  name: 'orientation',
  defaultValue: 'vertical',
  valueConverter: (v) => {
    const s = String(v ?? 'vertical').trim().toLowerCase();
    return s === 'horizontal' || s === 'both' ? s : 'vertical';
  },
});

export const masonScrollBarIndicatorVisibleProperty = new Property<MasonScroll, boolean>({
  name: 'scrollBarIndicatorVisible',
  defaultValue: true,
  valueConverter: booleanConverter,
});

/* ============================================================================
 * Core Mason v2 Element Classes
 * ============================================================================ */

/**
 * Cross-platform headless Rust Mason v2 container (`<div>`, `<main>`, `<header>`, `<nav>`,
 * `<section>`, `<footer>`, `<article>`, `<aside>`, `<View>`, etc.).
 */
export class MasonView extends LayoutBase {
  static get preflight(): boolean {
    return getMasonPreflight();
  }

  static set preflight(value: boolean) {
    setMasonPreflight(value);
  }

  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;
  private _inlineTextChild: MasonText | null = null;
  private _directText = '';

  // W3C ARIA & tabIndex properties installed via `defineAriaProperties(MasonView.prototype)`
  declare role: string | null;
  declare ariaLabel: string | null;
  declare ariaLabelledBy: string | null;
  declare ariaHidden: string | null;
  declare ariaDisabled: string | null;
  declare ariaChecked: string | null;
  declare ariaSelected: string | null;
  declare ariaExpanded: string | null;
  declare ariaLive: string | null;
  declare ariaValueNow: string | null;
  declare ariaValueMin: string | null;
  declare ariaValueMax: string | null;
  declare ariaValueText: string | null;
  declare ariaPressed: string | null;
  declare ariaDescription: string | null;
  declare ariaDescribedBy: string | null;
  declare tabIndex: number | null;

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get text(): string {
    return this._directText;
  }

  set text(value: string) {
    const next = value == null ? '' : String(value);
    if (this._directText === next) return;
    this._directText = next;
    const trimmed = next.trim();
    if (trimmed.length === 0) {
      if (this._inlineTextChild && this._inlineTextChild.parent === this) {
        this.removeChild(this._inlineTextChild);
      }
      return;
    }
    if (!this._inlineTextChild) {
      this._inlineTextChild = new MasonText();
    }
    this._inlineTextChild.text = next;
    if (this._inlineTextChild.parent !== this) {
      this.insertChild(this._inlineTextChild, 0);
    }
  }

  get textContent(): string {
    if (masonHtmlHooks) {
      return masonHtmlHooks.getTextContent(this);
    }
    return this.text;
  }

  set textContent(value: string) {
    const next = value == null ? '' : String(value);
    if (masonHtmlHooks) {
      masonHtmlHooks.setTextContent(this, next);
      return;
    }
    this.text = next;
  }

  get innerHTML(): string {
    if (masonHtmlHooks) {
      return masonHtmlHooks.getInnerHtml(this);
    }
    return this.textContent;
  }

  set innerHTML(value: string) {
    const next = value == null ? '' : String(value);
    if (masonHtmlHooks) {
      masonHtmlHooks.setInnerHtml(this, next);
      return;
    }
    this.textContent = next;
  }

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  focus(): void {
    masonFocusView(this);
  }

  blur(): void {
    masonBlurView(this);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener(arg: any, callback?: any, thisArg?: any): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, this._standardSabOpcode, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  override _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    const parentB = getMasonBinding(this);
    if (parentB && parentB.nodeId !== 0) {
      const childB = getMasonBinding(child);
      if (childB && childB.adapter === parentB.adapter && childB.nodeId !== 0) {
        const flatIdx = computeFlattenedMasonIndex(this, child);
        if (flatIdx >= 0) {
          parentB.adapter.insertChild(this, parentB.nodeId, child as View, childB.nodeId, flatIdx);
        } else if (atIndex !== undefined && atIndex >= 0) {
          parentB.adapter.insertChild(this, parentB.nodeId, child as View, childB.nodeId, atIndex);
        } else {
          parentB.adapter.appendChild(this, parentB.nodeId, child as View, childB.nodeId);
        }
        return true;
      }
      if (
        !(child as unknown as { isMasonV2?: boolean }).isMasonV2 &&
        !isProxyContainerView(child) &&
        child instanceof View &&
        child.nativeViewProtected !== undefined
      ) {
        attachForeignChildToAdapter(this, parentB, child, atIndex);
        return true;
      }
    }
    return super._addViewToNativeVisualTree(child, atIndex);
  }

  override _removeViewFromNativeVisualTree(child: ViewBase): void {
    const parentB = getMasonBinding(this);
    const childB = getMasonBinding(child);
    if (parentB && childB && parentB.adapter === childB.adapter && parentB.nodeId !== 0 && childB.nodeId !== 0) {
      parentB.adapter.removeChild(this, parentB.nodeId, child as View, childB.nodeId);
    }
    super._removeViewFromNativeVisualTree(child);
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

(MasonView.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.VIEW;
(MasonView.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = function (
  this: View,
): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonView.prototype.createNativeView);
markSabBuiltin(MasonView.prototype.initNativeView);
defineAriaProperties(MasonView.prototype);

/**
 * Cross-platform headless Rust Mason v2 text element (`<span>`, `<p>`, `<label>`, `<a>`,
 * `<h1>`–`<h6>`, `<code>`, `<pre>`, `<b>`, `<strong>`, `<em>`, `<i>`, `<blockquote>`, `<li>`, `<Text>`).
 */
export class MasonText extends View {
  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;
  declare text: string;

  // W3C ARIA & tabIndex properties installed via `defineAriaProperties(MasonText.prototype)`
  declare role: string | null;
  declare ariaLabel: string | null;
  declare ariaLabelledBy: string | null;
  declare ariaHidden: string | null;
  declare ariaDisabled: string | null;
  declare ariaChecked: string | null;
  declare ariaSelected: string | null;
  declare ariaExpanded: string | null;
  declare ariaLive: string | null;
  declare ariaValueNow: string | null;
  declare ariaValueMin: string | null;
  declare ariaValueMax: string | null;
  declare ariaValueText: string | null;
  declare ariaPressed: string | null;
  declare ariaDescription: string | null;
  declare ariaDescribedBy: string | null;
  declare tabIndex: number | null;

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get textContent(): string {
    return this.text ?? '';
  }

  set textContent(value: string) {
    this.text = value == null ? '' : String(value);
  }

  get innerHTML(): string {
    if (masonHtmlHooks) {
      return masonHtmlHooks.getInnerHtml(this);
    }
    return this.text ?? '';
  }

  set innerHTML(value: string) {
    const next = value == null ? '' : String(value);
    if (masonHtmlHooks) {
      masonHtmlHooks.setInnerHtml(this, next);
      return;
    }
    this.text = next;
  }

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  focus(): void {
    masonFocusView(this);
  }

  blur(): void {
    masonBlurView(this);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  [masonTextProperty.setNative](value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.TEXT, MasonTextProp.TEXT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setText(this, b.nodeId, str);
    }
  }

  _syncMasonAdapterProps(adapter: MasonV2HostAdapter, nodeId: number): void {
    if (masonTextProperty.isSet(this) && this.text) {
      adapter.setText(this, nodeId, this.text);
    }
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener(arg: any, callback?: any, thisArg?: any): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, MasonSabOpcode.TEXT, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    if (masonTextProperty.isSet(this) && this.text) {
      session.setWidgetStr(nodeId, MasonSabOpcode.TEXT, MasonTextProp.TEXT, this.text);
    }
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

(MasonText.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.TEXT;
(MasonText.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = function (
  this: View,
): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonText.prototype.createNativeView);
markSabBuiltin(MasonText.prototype.initNativeView);
masonTextProperty.register(MasonText);
defineAriaProperties(MasonText.prototype);

/**
 * Cross-platform headless Rust Mason v2 image element (`<img>`, `<Img>`).
 */
export class MasonImage extends View {
  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;
  declare src: unknown;
  declare stretch: string;
  declare objectFit: string | undefined;
  loadMode: 'sync' | 'async' = 'async';

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
    if (propName === 'objectFit') {
      const b = getMasonBinding(this);
      if (b && b.nodeId !== 0 && this.objectFit) {
        b.adapter.setImageStretch(this, b.nodeId, String(this.objectFit));
      }
    }
  };

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  private _resolveSrcString(value: unknown): string {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object' && 'android' in (value as object)) {
      const native = this.nativeViewProtected as { setImageBitmap?: (b: unknown) => void } | undefined;
      if (native && typeof native.setImageBitmap === 'function') {
        native.setImageBitmap((value as { android: unknown }).android);
      }
      return '';
    }
    return String(value);
  }

  [masonImageSrcProperty.setNative](value: unknown): void {
    const str = this._resolveSrcString(value);
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.IMAGE, MasonImageProp.SRC, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setImageSrc(this, b.nodeId, str);
    }
  }

  [masonImageStretchProperty.setNative](value: string): void {
    queueMasonCssSync(this, 'stretch');
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setImageStretch(this, b.nodeId, value || 'aspectFit');
    }
  }

  _syncMasonAdapterProps(adapter: MasonV2HostAdapter, nodeId: number): void {
    if (masonImageSrcProperty.isSet(this)) {
      const str = this._resolveSrcString(this.src);
      if (str) adapter.setImageSrc(this, nodeId, str);
    }
    const fitOrStretch = this.objectFit || this.stretch;
    if (fitOrStretch) {
      adapter.setImageStretch(this, nodeId, String(fitOrStretch));
    }
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener(arg: any, callback?: any, thisArg?: any): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, MasonSabOpcode.IMAGE, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    if (masonImageSrcProperty.isSet(this)) {
      const str = this._resolveSrcString(this.src);
      if (str) {
        session.setWidgetStr(nodeId, MasonSabOpcode.IMAGE, MasonImageProp.SRC, str);
      }
    }
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

(MasonImage.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.IMAGE;
(MasonImage.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = function (
  this: View,
): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonImage.prototype.createNativeView);
markSabBuiltin(MasonImage.prototype.initNativeView);
masonImageSrcProperty.register(MasonImage);
masonImageStretchProperty.register(MasonImage);
defineAriaProperties(MasonImage.prototype);

/**
 * Cross-platform headless Rust Mason v2 scroll container (`<scroll>`, `<Scroll>`).
 */
export class MasonScroll extends LayoutBase {
  static readonly scrollEvent = 'scroll';
  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;
  declare orientation: 'vertical' | 'horizontal' | 'both';
  declare scrollBarIndicatorVisible: boolean;
  private _scrollWired = false;
  private _verticalOffset = 0;
  private _horizontalOffset = 0;

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  get verticalOffset(): number {
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      const off = b.adapter.getScrollOffset(this, b.nodeId);
      if (off) {
        this._horizontalOffset = off.x;
        this._verticalOffset = off.y;
        return off.y;
      }
    }
    const sv = this.nativeViewProtected as { getScrollY?: () => number } | undefined;
    if (sv && typeof sv.getScrollY === 'function') {
      return sv.getScrollY() / this._getDensity();
    }
    return this._verticalOffset;
  }

  get horizontalOffset(): number {
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      const off = b.adapter.getScrollOffset(this, b.nodeId);
      if (off) {
        this._horizontalOffset = off.x;
        this._verticalOffset = off.y;
        return off.x;
      }
    }
    const sv = this.nativeViewProtected as { getScrollX?: () => number } | undefined;
    if (sv && typeof sv.getScrollX === 'function') {
      return sv.getScrollX() / this._getDensity();
    }
    return this._horizontalOffset;
  }

  get scrollTop(): number {
    return this.verticalOffset;
  }

  set scrollTop(value: number) {
    this.scrollTo(this._horizontalOffset, value, false);
  }

  get scrollLeft(): number {
    return this.horizontalOffset;
  }

  set scrollLeft(value: number) {
    this.scrollTo(value, this._verticalOffset, false);
  }

  private _getDensity(): number {
    const g = globalThis as Record<string, any>;
    const d = Number(g['android']?.content?.res?.Resources?.getSystem?.()?.getDisplayMetrics?.()?.density);
    return Number.isFinite(d) && d > 0 ? d : 1;
  }

  scrollTo(options: { top?: number; left?: number; behavior?: 'auto' | 'smooth' | 'instant' | string }): void;
  scrollTo(x: number, y: number, animated?: boolean): void;
  scrollTo(
    xOrOptions: number | { top?: number; left?: number; behavior?: 'auto' | 'smooth' | 'instant' | string },
    y?: number,
    animated = false,
  ): void {
    let targetX: number;
    let targetY: number;
    let isAnimated: boolean;
    if (xOrOptions !== null && typeof xOrOptions === 'object') {
      targetX = xOrOptions.left !== undefined ? Number(xOrOptions.left) : this._horizontalOffset;
      targetY = xOrOptions.top !== undefined ? Number(xOrOptions.top) : this._verticalOffset;
      isAnimated = xOrOptions.behavior === 'smooth';
    } else {
      targetX = Number(xOrOptions);
      targetY = Number(y);
      isAnimated = Boolean(animated);
    }
    this._horizontalOffset = Math.max(0, Number.isFinite(targetX) ? targetX : 0);
    this._verticalOffset = Math.max(0, Number.isFinite(targetY) ? targetY : 0);

    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.scrollTo(this, b.nodeId, this._horizontalOffset, this._verticalOffset, isAnimated);
      return;
    }

    const sv = this.nativeViewProtected as
      | { scrollTo?: (x: number, y: number) => void; smoothScrollTo?: (x: number, y: number) => void }
      | undefined;
    if (!sv) return;
    const d = this._getDensity();
    const pxX = Math.round(this._horizontalOffset * d);
    const pxY = Math.round(this._verticalOffset * d);
    if (isAnimated && typeof sv.smoothScrollTo === 'function') {
      sv.smoothScrollTo(pxX, pxY);
    } else if (typeof sv.scrollTo === 'function') {
      sv.scrollTo(pxX, pxY);
    }
  }

  scrollToVerticalOffset(value: number, animated = false): void {
    this.scrollTo(this._horizontalOffset, value, animated);
  }

  scrollToHorizontalOffset(value: number, animated = false): void {
    this.scrollTo(value, this._verticalOffset, animated);
  }

  /** @internal Called by native WinUI 3 / GTK4 scroll callbacks. */
  _onNativeScrollOffset(scrollX: number, scrollY: number): void {
    this._horizontalOffset = scrollX;
    this._verticalOffset = scrollY;
    this.notify({
      eventName: MasonScroll.scrollEvent,
      object: this,
      scrollX,
      scrollY,
    });
  }

  [masonScrollOrientationProperty.setNative](value: 'vertical' | 'horizontal' | 'both'): void {
    queueMasonCssSync(this, 'orientation');
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setScrollOptions(this, b.nodeId, value, this.scrollBarIndicatorVisible);
    }
  }

  [masonScrollBarIndicatorVisibleProperty.setNative](value: boolean): void {
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setScrollOptions(this, b.nodeId, this.orientation, value);
    }
  }

  _syncMasonAdapterProps(adapter: MasonV2HostAdapter, nodeId: number): void {
    adapter.setScrollOptions(this, nodeId, this.orientation, this.scrollBarIndicatorVisible);
    if (this._horizontalOffset > 0 || this._verticalOffset > 0) {
      adapter.scrollTo(this, nodeId, this._horizontalOffset, this._verticalOffset, false);
    }
  }

  private _wireScrollListenerIfNeeded(): void {
    if (this._scrollWired || !this.hasListeners(MasonScroll.scrollEvent)) return;
    if (this._sabNodeId === 0 || this._sabSession === null) return;
    const sv = this.nativeViewProtected as { setOnScrollChangeListener?: (l: unknown) => void } | undefined;
    const g = globalThis as Record<string, any>;
    const ListenerCtor = g['android']?.view?.View?.OnScrollChangeListener;
    if (!sv || typeof sv.setOnScrollChangeListener !== 'function' || typeof ListenerCtor !== 'function') {
      return;
    }
    this._scrollWired = true;
    const owner = this;
    const d = this._getDensity();
    sv.setOnScrollChangeListener(
      new ListenerCtor({
        onScrollChange(_v: unknown, scrollX: number, scrollY: number) {
          owner._onNativeScrollOffset(scrollX / d, scrollY / d);
        },
      }),
    );
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
    if (normalized === MasonScroll.scrollEvent || (typeof normalized === 'string' && normalized.includes('scroll'))) {
      this._wireScrollListenerIfNeeded();
    }
  }

  override removeEventListener(arg: any, callback?: any, thisArg?: any): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, MasonSabOpcode.SCROLL, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  override _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    const parentB = getMasonBinding(this);
    if (parentB && parentB.nodeId !== 0) {
      const childB = getMasonBinding(child);
      if (childB && childB.adapter === parentB.adapter && childB.nodeId !== 0) {
        const flatIdx = computeFlattenedMasonIndex(this, child);
        if (flatIdx >= 0) {
          parentB.adapter.insertChild(this, parentB.nodeId, child as View, childB.nodeId, flatIdx);
        } else if (atIndex !== undefined && atIndex >= 0) {
          parentB.adapter.insertChild(this, parentB.nodeId, child as View, childB.nodeId, atIndex);
        } else {
          parentB.adapter.appendChild(this, parentB.nodeId, child as View, childB.nodeId);
        }
        return true;
      }
      if (
        !(child as unknown as { isMasonV2?: boolean }).isMasonV2 &&
        !isProxyContainerView(child) &&
        child instanceof View &&
        child.nativeViewProtected !== undefined
      ) {
        attachForeignChildToAdapter(this, parentB, child, atIndex);
        return true;
      }
    }
    return super._addViewToNativeVisualTree(child, atIndex);
  }

  override _removeViewFromNativeVisualTree(child: ViewBase): void {
    const parentB = getMasonBinding(this);
    const childB = getMasonBinding(child);
    if (parentB && childB && parentB.adapter === childB.adapter && parentB.nodeId !== 0 && childB.nodeId !== 0) {
      parentB.adapter.removeChild(this, parentB.nodeId, child as View, childB.nodeId);
    }
    super._removeViewFromNativeVisualTree(child);
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    this._wireScrollListenerIfNeeded();
  }

  override _tearDownUI(force?: boolean): void {
    this._scrollWired = false;
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

(MasonScroll.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.SCROLL;
(MasonScroll.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = function (
  this: View,
): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonScroll.prototype.createNativeView);
markSabBuiltin(MasonScroll.prototype.initNativeView);
masonScrollOrientationProperty.register(MasonScroll);
masonScrollBarIndicatorVisibleProperty.register(MasonScroll);
defineAriaProperties(MasonScroll.prototype);

/**
 * Cross-platform headless Rust Mason v2 single-line text input (`<input>`, `<Input>`).
 */
export class MasonInput extends View {
  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;
  declare text: string;
  declare hint: string;
  declare editable: boolean;
  declare secure: boolean;
  private _type = 'text';
  private _readonly = false;
  returnKeyType: 'done' | 'next' | 'go' | 'search' | 'send' = 'done';

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get value(): string {
    return this.text;
  }

  set value(v: string) {
    this.text = v == null ? '' : String(v);
  }

  get placeholder(): string {
    return this.hint;
  }

  set placeholder(v: string) {
    this.hint = v == null ? '' : String(v);
  }

  get type(): string {
    return this._type;
  }

  set type(v: string) {
    const next = String(v ?? 'text').trim().toLowerCase() || 'text';
    this._type = next;
    this.secure = next === 'password';
  }

  get disabled(): boolean {
    return !this.isEnabled;
  }

  set disabled(v: boolean) {
    this.isEnabled = !v;
    syncMasonPseudoState(this);
    this._syncInputNativeState();
  }

  get readonly(): boolean {
    return this._readonly;
  }

  set readonly(v: boolean) {
    this._readonly = Boolean(v);
    this.editable = !this._readonly;
  }

  get readOnly(): boolean {
    return this._readonly;
  }

  set readOnly(v: boolean) {
    this.readonly = v;
  }

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  focus(): void {
    masonFocusView(this);
  }

  blur(): void {
    masonBlurView(this);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  private _syncInputNativeState(): void {
    const effEditable = this.editable && !this._readonly && this.isEnabled;
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.EDITABLE,
        effEditable ? 1 : 0,
      );
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        MasonSabOpcode.INPUT,
        MasonInputProp.SECURE,
        this.secure ? 1 : 0,
      );
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputProps(this, b.nodeId, {
        text: this.text ?? '',
        hint: this.hint ?? '',
        editable: effEditable,
        secure: this.secure,
        multiline: false,
        rows: 1,
      });
    }
  }

  [masonInputTextProperty.setNative](value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputText(this, b.nodeId, str);
    }
  }

  [masonInputHintProperty.setNative](value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputHint(this, b.nodeId, str);
    }
  }

  [masonInputEditableProperty.setNative](): void {
    this._syncInputNativeState();
  }

  [masonInputSecureProperty.setNative](): void {
    this._syncInputNativeState();
  }

  _syncMasonAdapterProps(adapter: MasonV2HostAdapter, nodeId: number): void {
    adapter.setInputProps(this, nodeId, {
      text: this.text ?? '',
      hint: this.hint ?? '',
      editable: this.editable && !this._readonly && this.isEnabled,
      secure: this.secure,
      multiline: false,
      rows: 1,
    });
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === 'textChange' || eventName === 'input') {
      const next = value ?? '';
      if (this.text !== next) {
        this.text = next;
      } else {
        this.notify({ eventName: 'textChange', object: this, value: next });
      }
      this.notify({ eventName: 'input', object: this, value: next });
      return;
    }
    if (eventName === 'returnPress' || eventName === 'submit') {
      this.notify({ eventName: 'returnPress', object: this, value: this.text });
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener(arg: any, callback?: any, thisArg?: any): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, MasonSabOpcode.INPUT, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    session.registerEventTarget(nodeId, this);
    if (masonInputTextProperty.isSet(this) && this.text) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, this.text);
    }
    if (masonInputHintProperty.isSet(this) && this.hint) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, this.hint);
    }
    if (!this.editable || this._readonly || !this.isEnabled) {
      session.setWidgetProp(nodeId, MasonSabOpcode.INPUT, MasonInputProp.EDITABLE, 0);
    }
    if (this.secure) {
      session.setWidgetProp(nodeId, MasonSabOpcode.INPUT, MasonInputProp.SECURE, 1);
    }
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

(MasonInput.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.INPUT;
(MasonInput.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = function (
  this: View,
): void {
  syncMasonAdapterEventMask(this);
};
markSabBuiltin(MasonInput.prototype.createNativeView);
markSabBuiltin(MasonInput.prototype.initNativeView);
masonInputTextProperty.register(MasonInput);
masonInputHintProperty.register(MasonInput);
masonInputEditableProperty.register(MasonInput);
masonInputSecureProperty.register(MasonInput);
defineAriaProperties(MasonInput.prototype);

/**
 * Cross-platform headless Rust Mason v2 multiline text area (`<textarea>`, `<TextArea>`).
 */
export class MasonTextArea extends View {
  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;
  declare text: string;
  declare hint: string;
  declare editable: boolean;
  declare rows: number;
  private _readonly = false;

  override _onMasonStylePropChanged = (propName: string): void => {
    queueMasonCssSync(this, propName);
  };

  get value(): string {
    return this.text;
  }

  set value(v: string) {
    this.text = v == null ? '' : String(v);
  }

  get placeholder(): string {
    return this.hint;
  }

  set placeholder(v: string) {
    this.hint = v == null ? '' : String(v);
  }

  get disabled(): boolean {
    return !this.isEnabled;
  }

  set disabled(v: boolean) {
    this.isEnabled = !v;
    syncMasonPseudoState(this);
    this._syncNativeProps();
  }

  get readonly(): boolean {
    return this._readonly;
  }

  set readonly(v: boolean) {
    this._readonly = Boolean(v);
    this.editable = !this._readonly;
  }

  get readOnly(): boolean {
    return this._readonly;
  }

  set readOnly(v: boolean) {
    this.readonly = v;
  }

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  setPointerCapture(pointerId: number): boolean {
    return masonSetPointerCapture(this, pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    masonReleasePointerCapture(this, pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return masonHasPointerCapture(this, pointerId);
  }

  focus(): void {
    masonFocusView(this);
  }

  blur(): void {
    masonBlurView(this);
  }

  dispatchPointerEvent(eventName: string, payload?: MasonPointerEventPayload): MasonPointerEvent {
    return dispatchMasonPointerEvent(this, eventName, payload);
  }

  private _syncNativeProps(): void {
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputProps(this, b.nodeId, {
        text: this.text ?? '',
        hint: this.hint ?? '',
        editable: this.editable && !this._readonly && this.isEnabled,
        secure: false,
        multiline: true,
        rows: this.rows || 2,
      });
    }
  }

  [masonTextAreaTextProperty.setNative](value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputText(this, b.nodeId, str);
    }
  }

  [masonTextAreaHintProperty.setNative](value: string): void {
    const str = value ?? '';
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setWidgetStr(this._sabNodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, str);
      return;
    }
    const b = getMasonBinding(this);
    if (b && b.nodeId !== 0) {
      b.adapter.setInputHint(this, b.nodeId, str);
    }
  }

  [masonTextAreaEditableProperty.setNative](): void {
    this._syncNativeProps();
  }

  [masonTextAreaRowsProperty.setNative](): void {
    this._syncNativeProps();
  }

  _syncMasonAdapterProps(adapter: MasonV2HostAdapter, nodeId: number): void {
    adapter.setInputProps(this, nodeId, {
      text: this.text ?? '',
      hint: this.hint ?? '',
      editable: this.editable && !this._readonly && this.isEnabled,
      secure: false,
      multiline: true,
      rows: this.rows || 2,
    });
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (eventName === 'textChange' || eventName === 'input') {
      const next = value ?? '';
      if (this.text !== next) {
        this.text = next;
      } else {
        this.notify({ eventName: 'textChange', object: this, value: next });
      }
      this.notify({ eventName: 'input', object: this, value: next });
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.addEventListener(normalized, callback, thisArg, once);
    syncMasonAdapterEventMask(this);
  }

  override removeEventListener(arg: any, callback?: any, thisArg?: any): void {
    const normalized = arg === 'click' ? 'tap' : arg;
    super.removeEventListener(normalized, callback, thisArg);
    syncMasonAdapterEventMask(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, MASON_OPCODE_TEXTAREA, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    syncMasonViewCssNow(this);
    session.registerEventTarget(nodeId, this);
    if (masonTextAreaTextProperty.isSet(this) && this.text) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.TEXT, this.text);
    }
    if (masonTextAreaHintProperty.isSet(this) && this.hint) {
      session.setWidgetStr(nodeId, MasonSabOpcode.INPUT, MasonInputProp.HINT, this.hint);
    }
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}

(MasonTextArea.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.INPUT;
(MasonTextArea.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] =
  function (this: View): void {
    syncMasonAdapterEventMask(this);
  };
(MasonTextArea.prototype as unknown as Record<string, unknown>)['cssType'] = 'textarea';
markSabBuiltin(MasonTextArea.prototype.createNativeView);
markSabBuiltin(MasonTextArea.prototype.initNativeView);
masonTextAreaTextProperty.register(MasonTextArea);
masonTextAreaHintProperty.register(MasonTextArea);
masonTextAreaEditableProperty.register(MasonTextArea);
masonTextAreaRowsProperty.register(MasonTextArea);
defineAriaProperties(MasonTextArea.prototype);

/**
 * Cross-platform Mason v2 button container (`<button>`, `<Button>`).
 * Supports nested children AND direct text, applies browser UA button styles
 * (honoring `MasonView.preflight`), and syncs `disabled` -> `:disabled`.
 */
export class MasonButton extends MasonView {
  constructor() {
    super();
    applyUaCss(this, BUTTON_STYLE);
  }

  get disabled(): boolean {
    return !this.isEnabled;
  }

  set disabled(v: boolean) {
    this.isEnabled = !v;
    syncMasonPseudoState(this);
  }
}
(MasonButton.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.BUTTON;
(MasonButton.prototype as unknown as Record<string, unknown>)['cssType'] = 'button';

/**
 * Cross-platform Mason v2 list container (`<ul>`, `<ol>`, `<Ul>`, `<Ol>`, `<UnorderedList>`, `<OrderedList>`).
 */
export class MasonList extends MasonView {
  readonly ordered: boolean;

  constructor(ordered = false) {
    super();
    this.ordered = ordered;
    applyUaCss(this, MASON_UA_TAG_STYLES[ordered ? 'ol' : 'ul']!);
    applyUaCss(this, {
      'list-style-type': MasonView.preflight ? 'none' : ordered ? 'decimal' : 'disc',
    });
  }
}

export class MasonUl extends MasonList {
  constructor() {
    super(false);
  }
}
(MasonUl.prototype as unknown as Record<string, unknown>)['cssType'] = 'ul';

export class MasonOl extends MasonList {
  constructor() {
    super(true);
  }
}
(MasonOl.prototype as unknown as Record<string, unknown>)['cssType'] = 'ol';

/**
 * Cross-platform Mason v2 void line-break element (`<br>`, `<Br>`).
 */
export class MasonBr extends View {
  readonly isMasonV2 = true;
  override _sabBackendId = BACKEND_MASON;

  get clientWidth(): number {
    return this.getBoundingClientRect().width;
  }

  get clientHeight(): number {
    return this.getBoundingClientRect().height;
  }

  getBoundingClientRect(): MasonDOMRect {
    return measureMasonBoundingRect(this);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    setupMasonViewUI(this, MasonSabOpcode.TEXT, context, atIndex, (ctx, idx) =>
      super._setupUI(ctx, idx),
    );
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    session.setWidgetStr(nodeId, MasonSabOpcode.TEXT, MasonTextProp.TEXT, '\n');
  }

  _syncMasonAdapterProps(adapter: MasonV2HostAdapter, nodeId: number): void {
    adapter.setText(this, nodeId, '\n');
  }

  override _tearDownUI(force?: boolean): void {
    tearDownMasonAdapter(this);
    super._tearDownUI(force);
  }

  protected override _resolveLazyNativeView(): unknown {
    return resolveLazyMasonNativeView(this);
  }

  override getActualSize(): { width: number; height: number } {
    return getMasonActualSize(this, () => super.getActualSize());
  }
}
(MasonBr.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  MasonSabOpcode.TEXT;
(MasonBr.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = function (
  this: View,
): void {
  syncMasonAdapterEventMask(this);
};
(MasonBr.prototype as unknown as Record<string, unknown>)['cssType'] = 'br';
markSabBuiltin(MasonBr.prototype.createNativeView);
markSabBuiltin(MasonBr.prototype.initNativeView);

/* ============================================================================
 * Semantic HTML Subclasses (applying `ua-styles.ts` defaults, honoring `preflight`)
 * ============================================================================ */

function createSemanticTextClass(tag: string): typeof MasonText {
  const ua = MASON_UA_TAG_STYLES[tag];
  class SemanticMasonText extends MasonText {
    constructor() {
      super();
      if (ua) applyUaCss(this, ua);
    }
  }
  (SemanticMasonText.prototype as unknown as Record<string, unknown>)['cssType'] = tag;
  return SemanticMasonText;
}

function createSemanticContainerClass(tag: string): typeof MasonView {
  const ua = MASON_UA_TAG_STYLES[tag];
  class SemanticMasonContainer extends MasonView {
    constructor() {
      super();
      if (ua) applyUaCss(this, ua);
    }
  }
  (SemanticMasonContainer.prototype as unknown as Record<string, unknown>)['cssType'] = tag;
  return SemanticMasonContainer;
}

export const MasonH1 = createSemanticTextClass('h1');
export const MasonH2 = createSemanticTextClass('h2');
export const MasonH3 = createSemanticTextClass('h3');
export const MasonH4 = createSemanticTextClass('h4');
export const MasonH5 = createSemanticTextClass('h5');
export const MasonH6 = createSemanticTextClass('h6');
export const MasonP = createSemanticTextClass('p');
export const MasonCode = createSemanticTextClass('code');
export const MasonPre = createSemanticTextClass('pre');
export const MasonB = createSemanticTextClass('b');
export const MasonStrong = createSemanticTextClass('strong');
export const MasonEm = createSemanticTextClass('em');
export const MasonI = createSemanticTextClass('i');
export const MasonBlockquote = createSemanticTextClass('blockquote');
export const MasonLabel = createSemanticTextClass('label');
export const MasonSmall = createSemanticTextClass('small');
export const MasonMark = createSemanticTextClass('mark');
export const MasonU = createSemanticTextClass('u');
export const MasonS = createSemanticTextClass('s');
export const MasonDel = createSemanticTextClass('del');
export const MasonIns = createSemanticTextClass('ins');
export const MasonKbd = createSemanticTextClass('kbd');
export const MasonSamp = createSemanticTextClass('samp');
export const MasonCite = createSemanticTextClass('cite');
export const MasonHr = createSemanticContainerClass('hr');
export const MasonLi = createSemanticContainerClass('li');
export const MasonFigure = createSemanticContainerClass('figure');
export const MasonFigcaption = createSemanticContainerClass('figcaption');
export const MasonDl = createSemanticContainerClass('dl');
export const MasonDt = createSemanticContainerClass('dt');
export const MasonDd = createSemanticContainerClass('dd');
export const MasonForm = createSemanticContainerClass('form');

/** Semantic HTML anchor `<a>` with `href` property and UA link styles. */
export class MasonA extends MasonText {
  href = '';

  constructor() {
    super();
    applyUaCss(this, MASON_UA_TAG_STYLES['a']!);
  }
}
(MasonA.prototype as unknown as Record<string, unknown>)['cssType'] = 'a';

/* ============================================================================
 * Canonical Element Descriptor Table & Backward-Compatible Angular Registration
 * ============================================================================ */

export interface AngularTextNodeLike {
  text?: string;
  registerTextChange?: (cb: (t: string) => void, owner?: unknown) => void;
  unregisterTextChange?: (owner?: unknown) => void;
}

const textChildrenMap = new WeakMap<ViewBase, AngularTextNodeLike[]>();

function syncJoinedTextNodes(parent: MasonText | MasonView): void {
  const list = textChildrenMap.get(parent);
  if (!list || list.length === 0) {
    parent.text = '';
    return;
  }
  let joined = '';
  for (let i = 0; i < list.length; i++) {
    const t = list[i]?.text;
    if (t) joined += t;
  }
  parent.text = joined;
}

export const masonTextAngularMeta = {
  skipAddToDom: false,
  insertInvisibleNode(parent: MasonText, child: AngularTextNodeLike): void {
    if (!child || typeof child.registerTextChange !== 'function') return;
    let list = textChildrenMap.get(parent);
    if (!list) {
      list = [];
      textChildrenMap.set(parent, list);
    }
    if (!list.includes(child)) {
      list.push(child);
      child.registerTextChange(() => syncJoinedTextNodes(parent), parent);
    }
    syncJoinedTextNodes(parent);
  },
  removeInvisibleNode(parent: MasonText, child: AngularTextNodeLike): void {
    const list = textChildrenMap.get(parent);
    if (!list) return;
    const idx = list.indexOf(child);
    if (idx !== -1) list.splice(idx, 1);
    child?.unregisterTextChange?.(parent);
    syncJoinedTextNodes(parent);
  },
};

export const masonContainerAngularMeta = {
  skipAddToDom: false,
  insertChild(parent: LayoutBase, child: ViewBase, next?: ViewBase): void {
    if (next && typeof parent.getChildIndex === 'function') {
      const idx = parent.getChildIndex(next);
      if (idx > -1) {
        parent.insertChild(child, idx);
        return;
      }
    }
    parent.addChild(child);
  },
  removeChild(parent: LayoutBase, child: ViewBase): void {
    parent.removeChild(child);
  },
  insertInvisibleNode(parent: MasonView, child: AngularTextNodeLike): void {
    if (!child || typeof child.registerTextChange !== 'function') return;
    let list = textChildrenMap.get(parent);
    if (!list) {
      list = [];
      textChildrenMap.set(parent, list);
    }
    if (!list.includes(child)) {
      list.push(child);
      child.registerTextChange(() => syncJoinedTextNodes(parent), parent);
    }
    syncJoinedTextNodes(parent);
  },
  removeInvisibleNode(parent: MasonView, child: AngularTextNodeLike): void {
    const list = textChildrenMap.get(parent);
    if (!list) return;
    const idx = list.indexOf(child);
    if (idx !== -1) list.splice(idx, 1);
    child?.unregisterTextChange?.(parent);
    syncJoinedTextNodes(parent);
  },
};

export interface MasonV2ElementDescriptor {
  readonly tag: string;
  readonly ctor: new () => ViewBase;
  readonly kind: 'container' | 'text' | 'image' | 'scroll' | 'input' | 'void';
  readonly group: 'web' | 'mason';
}

const masonV2ElementsList: MasonV2ElementDescriptor[] = [
  // HTML containers
  { tag: 'div', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'main', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'section', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'header', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'footer', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'nav', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'article', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'aside', ctor: MasonView, kind: 'container', group: 'web' },
  { tag: 'ul', ctor: MasonUl, kind: 'container', group: 'web' },
  { tag: 'ol', ctor: MasonOl, kind: 'container', group: 'web' },
  { tag: 'li', ctor: MasonLi, kind: 'container', group: 'web' },
  { tag: 'hr', ctor: MasonHr, kind: 'container', group: 'web' },
  { tag: 'br', ctor: MasonBr, kind: 'void', group: 'web' },
  { tag: 'button', ctor: MasonButton, kind: 'container', group: 'web' },
  { tag: 'form', ctor: MasonForm, kind: 'container', group: 'web' },
  { tag: 'figure', ctor: MasonFigure, kind: 'container', group: 'web' },
  { tag: 'figcaption', ctor: MasonFigcaption, kind: 'container', group: 'web' },
  { tag: 'dl', ctor: MasonDl, kind: 'container', group: 'web' },
  { tag: 'dt', ctor: MasonDt, kind: 'container', group: 'web' },
  { tag: 'dd', ctor: MasonDd, kind: 'container', group: 'web' },
  // HTML text & semantic phrasing
  { tag: 'span', ctor: MasonText, kind: 'text', group: 'web' },
  { tag: 'p', ctor: MasonP, kind: 'text', group: 'web' },
  { tag: 'label', ctor: MasonLabel, kind: 'text', group: 'web' },
  { tag: 'a', ctor: MasonA, kind: 'text', group: 'web' },
  { tag: 'h1', ctor: MasonH1, kind: 'text', group: 'web' },
  { tag: 'h2', ctor: MasonH2, kind: 'text', group: 'web' },
  { tag: 'h3', ctor: MasonH3, kind: 'text', group: 'web' },
  { tag: 'h4', ctor: MasonH4, kind: 'text', group: 'web' },
  { tag: 'h5', ctor: MasonH5, kind: 'text', group: 'web' },
  { tag: 'h6', ctor: MasonH6, kind: 'text', group: 'web' },
  { tag: 'code', ctor: MasonCode, kind: 'text', group: 'web' },
  { tag: 'pre', ctor: MasonPre, kind: 'text', group: 'web' },
  { tag: 'b', ctor: MasonB, kind: 'text', group: 'web' },
  { tag: 'strong', ctor: MasonStrong, kind: 'text', group: 'web' },
  { tag: 'em', ctor: MasonEm, kind: 'text', group: 'web' },
  { tag: 'i', ctor: MasonI, kind: 'text', group: 'web' },
  { tag: 'blockquote', ctor: MasonBlockquote, kind: 'text', group: 'web' },
  { tag: 'small', ctor: MasonSmall, kind: 'text', group: 'web' },
  { tag: 'mark', ctor: MasonMark, kind: 'text', group: 'web' },
  { tag: 'u', ctor: MasonU, kind: 'text', group: 'web' },
  { tag: 's', ctor: MasonS, kind: 'text', group: 'web' },
  { tag: 'del', ctor: MasonDel, kind: 'text', group: 'web' },
  { tag: 'ins', ctor: MasonIns, kind: 'text', group: 'web' },
  { tag: 'kbd', ctor: MasonKbd, kind: 'text', group: 'web' },
  { tag: 'samp', ctor: MasonSamp, kind: 'text', group: 'web' },
  { tag: 'cite', ctor: MasonCite, kind: 'text', group: 'web' },
  // Media, scroll, input, textarea
  { tag: 'img', ctor: MasonImage, kind: 'image', group: 'web' },
  { tag: 'scroll', ctor: MasonScroll, kind: 'scroll', group: 'web' },
  { tag: 'input', ctor: MasonInput, kind: 'input', group: 'web' },
  { tag: 'textarea', ctor: MasonTextArea, kind: 'input', group: 'web' },
  // Mason PascalCase widget aliases
  { tag: 'View', ctor: MasonView, kind: 'container', group: 'mason' },
  { tag: 'Text', ctor: MasonText, kind: 'text', group: 'mason' },
  { tag: 'Img', ctor: MasonImage, kind: 'image', group: 'mason' },
  { tag: 'Scroll', ctor: MasonScroll, kind: 'scroll', group: 'mason' },
  { tag: 'Input', ctor: MasonInput, kind: 'input', group: 'mason' },
  { tag: 'TextArea', ctor: MasonTextArea, kind: 'input', group: 'mason' },
  { tag: 'Button', ctor: MasonButton, kind: 'container', group: 'mason' },
  { tag: 'Br', ctor: MasonBr, kind: 'void', group: 'mason' },
  { tag: 'Ul', ctor: MasonUl, kind: 'container', group: 'mason' },
  { tag: 'Ol', ctor: MasonOl, kind: 'container', group: 'mason' },
  { tag: 'Li', ctor: MasonLi, kind: 'container', group: 'mason' },
  { tag: 'UnorderedList', ctor: MasonUl, kind: 'container', group: 'mason' },
  { tag: 'OrderedList', ctor: MasonOl, kind: 'container', group: 'mason' },
];

export const MASON_V2_ELEMENTS: readonly MasonV2ElementDescriptor[] = masonV2ElementsList;

/** @internal Append additional Mason v2 HTML element descriptors (e.g. from `web/html-elements.ts`) idempotently. */
export function registerMasonExtraElements(descriptors: readonly MasonV2ElementDescriptor[]): void {
  const existing = new Set(masonV2ElementsList.map((d) => d.tag));
  for (let i = 0; i < descriptors.length; i++) {
    const desc = descriptors[i]!;
    if (!existing.has(desc.tag)) {
      masonV2ElementsList.push(desc);
      existing.add(desc.tag);
    }
  }
}

export type AngularRegisterElementFn = (
  elementName: string,
  resolver: () => new () => any,
  meta?: Record<string, any>,
) => void;

/**
 * Register all cross-platform Mason v2 HTML & Mason elements with `@nativescript/angular`'s
 * `registerElement()`.
 */
export function registerMasonElements(
  registerElementFn: AngularRegisterElementFn,
  options: { mason?: boolean; web?: boolean } = {},
): void {
  const { mason = true, web = true } = options;
  for (let i = 0; i < MASON_V2_ELEMENTS.length; i++) {
    const desc = MASON_V2_ELEMENTS[i]!;
    if (desc.group === 'web' && !web) continue;
    if (desc.group === 'mason' && !mason) continue;
    const meta =
      desc.kind === 'text'
        ? masonTextAngularMeta
        : desc.kind === 'container' || desc.kind === 'scroll'
          ? masonContainerAngularMeta
          : undefined;
    registerElementFn(desc.tag, () => desc.ctor, meta);
  }
}
