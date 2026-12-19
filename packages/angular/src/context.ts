import { InjectionToken, type ApplicationRef } from '@angular/core';
import {
  WidgetOpcode,
  decodeSlabUtf8,
  type HostAdapter,
  type Kernel,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import type {
  NsAngularNode,
  NsAngularRenderer,
  NsAngularRendererFactory,
} from './renderer.js';

export const OP_WIDGET_SCROLL = WidgetOpcode.SCROLL;
export const OP_WIDGET_INPUT = WidgetOpcode.INPUT;
export const OP_WIDGET_BUTTON = WidgetOpcode.BUTTON;
export const OP_WIDGET_SWITCH = WidgetOpcode.SWITCH;
export const OP_WIDGET_SLIDER = WidgetOpcode.SLIDER;

export const INPUT_WIDGET_PROPS = Object.freeze({
  TEXT: 1,
  HINT: 2,
  KEYBOARD_TYPE: 3,
  SECURE: 4,
  EDITABLE: 5,
  MAX_LENGTH: 6,
  FOCUS: 7,
  FONT_SIZE: 8,
  COLOR: 9,
  HINT_COLOR: 10,
});

export const SWITCH_WIDGET_PROPS = Object.freeze({
  CHECKED: 1,
  ENABLED: 2,
  COLOR: 3,
  OFF_COLOR: 4,
});

export const SLIDER_WIDGET_PROPS = Object.freeze({
  VALUE: 1,
  MIN_VALUE: 2,
  MAX_VALUE: 3,
  STEP: 4,
  ENABLED: 5,
  COLOR: 6,
});

/**
 * Widget prop IDs on `WidgetOpcode.VIEW` (`0xA0`) synchronized with Android C11/Kotlin
 * Rust MasonKit bridge (#103):
 * - Numeric (`setWidgetProp`): `1=CORNER_RADIUS(f32 dp)`, `2=BORDER_WIDTH(f32 dp)`, `3=BORDER_COLOR(0xRRGGBBAA)`
 * - Universal CSS string props (`setWidgetStringProp`, zero-copy SAB slab): `100..112`
 */
export const MASON_VIEW_STYLE_PROPS = Object.freeze({
  BORDER_RADIUS: 1,
  BORDER_WIDTH: 2,
  BORDER_COLOR: 3,
  GRID_TEMPLATE_COLUMNS: 100,
  GRID_TEMPLATE_ROWS: 101,
  GRID_COLUMN: 102,
  GRID_ROW: 103,
  BOX_SHADOW: 104,
  BACKGROUND: 105,
  BORDER_RADIUS_STR: 106,
  BORDER_STR: 107,
  OVERFLOW_X: 108,
  OVERFLOW_Y: 109,
  GRID_AUTO_FLOW: 110,
  GRID_AUTO_ROWS: 111,
  GRID_AUTO_COLUMNS: 112,
});

/** Structural surface of Kotlin `org.nativescript.experiment.NsAndroidRuntime`. */
export interface AndroidRuntimeBridge {
  installNapiBindings(): boolean;
  attachRootContainer(activity: unknown): unknown;
  setRootNodeId(nodeId: number): void;
  createView(nodeId: number, widgetOpcode: number, flags: number): void;
  destroyView(nodeId: number): void;
  attachChild(parentId: number, childId: number, index: number): void;
  detachChild(parentId: number, childId: number): void;
  applyFrame(nodeId: number, x: number, y: number, width: number, height: number): void;
  dispatchHostOp(opcode: number, propId: number, nodeId: number, arg0: number, arg1: number): void;
  dispatchHostOpStr?: (opcode: number, propId: number, nodeId: number, value: string) => void;
  onWidgetProp(opcode: number, nodeId: number, propId: number, arg0: number, arg1: number): void;
  onWidgetStringPropStr(opcode: number, nodeId: number, propId: number, value: string): void;
  verifyRenderedTree(): boolean;
  snapshotStateJson(): string;
  emitVerificationLog(tag?: string): void;
  // Interactive UX methods
  getDensity?: () => number;
  getViewportWidthDp?: () => number;
  getViewportHeightDp?: () => number;
  setViewportListener?: (listener: unknown) => void;
  setUiEventListener?: (listener: unknown) => void;
  setNodeClickable?: (nodeId: number, clickable: boolean) => void;
  setBackPressListener?: (listener: unknown) => void;
  dispatchBackPressed?: () => boolean;
  // Pluggable layout backend selection & diagnostics
  setDefaultBackend?: (backendId: number) => void;
  getDefaultBackendId?: () => number;
  getRegisteredBackendNames?: () => readonly string[] | ArrayLike<string>;
  hasBackend?: (backendId: number) => boolean;
}

/**
 * Adapts `org.nativescript.experiment.NsAndroidRuntime` to `@ns-experiment/kernel`'s
 * `HostAdapter` + `WidgetHandler` contracts for View (`0xA0`), Text (`0xA1`),
 * Image (`0xA2`), Scroll (`0xA3`), and Button (`0xAA`).
 *
 * Used only as the headless / JS fallback when the native C11 N-API UI kernel
 * (`ns_kernel_create_ui` / `ns_kernel_flush`) is not active.
 */
export function createAndroidHostBindings(runtime: AndroidRuntimeBridge): {
  host: HostAdapter;
  widgets: Record<number, WidgetHandler>;
} {
  const host: HostAdapter = {
    createView(nodeId, widgetOpcode, flags) {
      runtime.createView(nodeId, widgetOpcode, flags);
    },
    destroyView(nodeId) {
      runtime.destroyView(nodeId);
    },
    attachChild(parentId, childId, index) {
      runtime.attachChild(parentId, childId, index);
    },
    detachChild(parentId, childId) {
      runtime.detachChild(parentId, childId);
    },
    applyFrame(nodeId, rect) {
      runtime.applyFrame(nodeId, rect.x, rect.y, rect.width, rect.height);
    },
    dispatchOp(opcode, nodeId, propId, arg0, arg1, slabBytes) {
      if (slabBytes !== undefined) {
        runtime.dispatchHostOpStr?.(opcode, propId, nodeId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.dispatchHostOp(opcode, propId, nodeId, arg0, arg1);
      }
    },
  };

  const makeWidgetHandler = (opcode: number): WidgetHandler => {
    return (nodeId, propId, arg0, arg1, slabBytes) => {
      if (slabBytes !== undefined) {
        runtime.onWidgetStringPropStr(opcode, nodeId, propId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.onWidgetProp(opcode, nodeId, propId, arg0, arg1);
      }
    };
  };

  return {
    host,
    widgets: {
      [WidgetOpcode.VIEW]: makeWidgetHandler(WidgetOpcode.VIEW),
      [WidgetOpcode.TEXT]: makeWidgetHandler(WidgetOpcode.TEXT),
      [WidgetOpcode.IMAGE]: makeWidgetHandler(WidgetOpcode.IMAGE),
      [OP_WIDGET_SCROLL]: makeWidgetHandler(OP_WIDGET_SCROLL),
      [OP_WIDGET_INPUT]: makeWidgetHandler(OP_WIDGET_INPUT),
      [OP_WIDGET_BUTTON]: makeWidgetHandler(OP_WIDGET_BUTTON),
      [OP_WIDGET_SWITCH]: makeWidgetHandler(OP_WIDGET_SWITCH),
      [OP_WIDGET_SLIDER]: makeWidgetHandler(OP_WIDGET_SLIDER),
    },
  };
}

export interface NsLayoutBenchmarkResult {
  readonly nodeCount: number;
  readonly sabCommands: number;
  readonly jsElapsedMs: number;
  readonly cmdsPerMs: number;
  readonly napiElapsedMs: number | null;
  readonly napiDrained: number;
  readonly isNativeUiBackend: boolean;
}

/**
 * Injectable host runtime context hiding `@ns-experiment/kernel`, MasonKit, and
 * `NsAndroidRuntime` behind `@ns-experiment/angular` while still allowing diagnostics
 * and benchmark screens to query live layout rects, SAB counters, and N-API timing.
 */
export interface NsHostContext {
  readonly kernel: Kernel;
  readonly factory: NsAngularRendererFactory;
  readonly renderer: NsAngularRenderer;
  readonly root: NsAngularNode;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  /** True when UI frames flush in ONE single C11 N-API `ns_kernel_flush()` call. */
  readonly isNativeNapiBackend: boolean;
  readonly viewport: { width: number; height: number };
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  appRef: ApplicationRef | null;
  getRect(nodeId: NodeId): Rect;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

export const NS_HOST_CONTEXT = new InjectionToken<NsHostContext>('NS_HOST_CONTEXT');
