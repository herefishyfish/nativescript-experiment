import {
  WidgetOpcode,
  decodeSlabUtf8,
  type HostAdapter,
  type WidgetHandler,
} from '@ns-experiment/kernel';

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
 * Rust MasonKit bridge:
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
  getDensity?: () => number;
  getViewportWidthDp?: () => number;
  getViewportHeightDp?: () => number;
  setViewportListener?: (listener: unknown) => void;
  setUiEventListener?: (listener: unknown) => void;
  setNodeClickable?: (nodeId: number, clickable: boolean) => void;
  setBackPressListener?: (listener: unknown) => void;
  dispatchBackPressed?: () => boolean;
  setDefaultBackend?: (backendId: number) => void;
  getDefaultBackendId?: () => number;
  getRegisteredBackendNames?: () => readonly string[] | ArrayLike<string>;
  hasBackend?: (backendId: number) => boolean;
}

/**
 * Adapts `org.nativescript.experiment.NsAndroidRuntime` to `@ns-experiment/kernel`'s
 * `HostAdapter` + `WidgetHandler` contracts for View (`0xA0`), Text (`0xA1`),
 * Image (`0xA2`), Scroll (`0xA3`), Input (`0xA4`), Button (`0xAA`), Switch (`0xAB`),
 * and Slider (`0xAC`).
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
