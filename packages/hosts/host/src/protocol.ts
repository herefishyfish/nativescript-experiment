import {
  WidgetOpcode,
  decodeSlabUtf8,
  type HostAdapter,
  type NativeKernelAddon,
  type Rect,
  type WidgetHandler,
  type WireRegistryHandshake,
} from '@ns-experiment/kernel';

/* ============================================================================
 * Canonical Widget Opcodes (0xA0..0xFF)
 * ============================================================================ */

export const OP_WIDGET_VIEW = WidgetOpcode.VIEW;
export const OP_WIDGET_TEXT = WidgetOpcode.TEXT;
export const OP_WIDGET_IMAGE = WidgetOpcode.IMAGE;
export const OP_WIDGET_SCROLL = WidgetOpcode.SCROLL;
export const OP_WIDGET_INPUT = WidgetOpcode.INPUT;
export const OP_WIDGET_LIST = 0xa5 as const;
export const OP_WIDGET_CANVAS = 0xa6 as const;
export const OP_WIDGET_NAVIGATION = 0xa7 as const;
export const OP_WIDGET_GESTURES = 0xa8 as const;
export const OP_WIDGET_ANIMATIONS = 0xa9 as const;
export const OP_WIDGET_BUTTON = WidgetOpcode.BUTTON;
export const OP_WIDGET_SWITCH = WidgetOpcode.SWITCH;
export const OP_WIDGET_SLIDER = WidgetOpcode.SLIDER;
export const OP_WIDGET_DYNAMIC = WidgetOpcode.DYNAMIC;

/** Returns true when a widget opcode aggregates child `#text` content into prop 1. */
export function isTextAggregatingOpcode(opcode: number): boolean {
  return opcode === WidgetOpcode.TEXT || opcode === WidgetOpcode.BUTTON;
}

/* ============================================================================
 * Canonical Widget Property ID Tables
 * ============================================================================ */

export const TEXT_WIDGET_PROPS = Object.freeze({
  TEXT: 1,
  FONT_SIZE: 2,
  COLOR: 3,
  TEXT_ALIGN: 4,
  MAX_LINES: 5,
  FONT_WEIGHT: 6,
  FONT_ITALIC: 7,
  TEXT_WRAP: 8,
  FONT_FAMILY: 9,
});

export const IMAGE_WIDGET_PROPS = Object.freeze({
  SRC: 1,
  STRETCH: 2,
  TINT_COLOR: 3,
});

export const SCROLL_WIDGET_PROPS = Object.freeze({
  ORIENTATION: 1,
});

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

export const CANVAS_WIDGET_PROPS = Object.freeze({
  WIDTH: 1,
  HEIGHT: 2,
  PIXEL_RATIO: 3,
  CONTEXT_TYPE: 4,
  REQUEST_FRAME: 5,
});

export const GESTURE_WIDGET_PROPS = Object.freeze({
  ENABLE_RECOGNIZER: 1,
  DISABLE_RECOGNIZER: 2,
});

export const GESTURE_TYPE_IDS = Object.freeze({
  TAP: 1,
  DOUBLE_TAP: 2,
  LONG_PRESS: 3,
  PAN: 4,
  PINCH: 5,
  SWIPE: 6,
  ROTATION: 7,
});

/**
 * Widget prop IDs on `WidgetOpcode.VIEW` (`0xA0`) synchronized with the native
 * C11/Kotlin Rust MasonKit bridge:
 * - Numeric (`setWidgetProp`): `1=BORDER_RADIUS(f32 dp)`, `2=BORDER_WIDTH(f32 dp)`, `3=BORDER_COLOR(0xRRGGBBAA)`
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

/** Unified namespace grouping all built-in widget property ID tables. */
export const WIDGET_PROPS = Object.freeze({
  TEXT: TEXT_WIDGET_PROPS,
  IMAGE: IMAGE_WIDGET_PROPS,
  SCROLL: SCROLL_WIDGET_PROPS,
  INPUT: INPUT_WIDGET_PROPS,
  SWITCH: SWITCH_WIDGET_PROPS,
  SLIDER: SLIDER_WIDGET_PROPS,
  CANVAS: CANVAS_WIDGET_PROPS,
  GESTURE: GESTURE_WIDGET_PROPS,
  GESTURE_TYPE_IDS,
  MASON_VIEW: MASON_VIEW_STYLE_PROPS,
});

/* ============================================================================
 * Canonical Default Tag -> Opcode Map
 * ============================================================================ */

export const DEFAULT_TAG_OPCODES: Readonly<Record<string, number>> = Object.freeze({
  // Canonical @ns-experiment primitive tags
  'ns-view': WidgetOpcode.VIEW,
  'ns-text': WidgetOpcode.TEXT,
  'ns-image': WidgetOpcode.IMAGE,
  'ns-scroll': WidgetOpcode.SCROLL,
  'ns-input': WidgetOpcode.INPUT,
  'ns-button': WidgetOpcode.BUTTON,
  'ns-switch': WidgetOpcode.SWITCH,
  'ns-slider': WidgetOpcode.SLIDER,
  'ns-canvas': OP_WIDGET_CANVAS,
  'ns-gestures': OP_WIDGET_GESTURES,
  'ns-dynamic': WidgetOpcode.DYNAMIC,

  // Container / View & semantic HTML elements (0xA0)
  view: WidgetOpcode.VIEW,
  View: WidgetOpcode.VIEW,
  div: WidgetOpcode.VIEW,
  main: WidgetOpcode.VIEW,
  section: WidgetOpcode.VIEW,
  header: WidgetOpcode.VIEW,
  footer: WidgetOpcode.VIEW,
  nav: WidgetOpcode.VIEW,
  article: WidgetOpcode.VIEW,
  aside: WidgetOpcode.VIEW,
  stack: WidgetOpcode.VIEW,

  // Legacy NativeScript container layouts & navigation shells (0xA0)
  StackLayout: WidgetOpcode.VIEW,
  stacklayout: WidgetOpcode.VIEW,
  'stack-layout': WidgetOpcode.VIEW,
  FlexboxLayout: WidgetOpcode.VIEW,
  flexboxlayout: WidgetOpcode.VIEW,
  'flexbox-layout': WidgetOpcode.VIEW,
  GridLayout: WidgetOpcode.VIEW,
  gridlayout: WidgetOpcode.VIEW,
  'grid-layout': WidgetOpcode.VIEW,
  WrapLayout: WidgetOpcode.VIEW,
  wraplayout: WidgetOpcode.VIEW,
  'wrap-layout': WidgetOpcode.VIEW,
  DockLayout: WidgetOpcode.VIEW,
  docklayout: WidgetOpcode.VIEW,
  'dock-layout': WidgetOpcode.VIEW,
  AbsoluteLayout: WidgetOpcode.VIEW,
  absolutelayout: WidgetOpcode.VIEW,
  'absolute-layout': WidgetOpcode.VIEW,
  ContentView: WidgetOpcode.VIEW,
  contentview: WidgetOpcode.VIEW,
  'content-view': WidgetOpcode.VIEW,
  Page: WidgetOpcode.VIEW,
  page: WidgetOpcode.VIEW,
  ActionBar: WidgetOpcode.VIEW,
  actionbar: WidgetOpcode.VIEW,
  'action-bar': WidgetOpcode.VIEW,
  Frame: WidgetOpcode.VIEW,
  frame: WidgetOpcode.VIEW,
  TabView: WidgetOpcode.VIEW,
  tabview: WidgetOpcode.VIEW,
  'tab-view': WidgetOpcode.VIEW,
  TabViewItem: WidgetOpcode.VIEW,
  tabviewitem: WidgetOpcode.VIEW,
  'tab-view-item': WidgetOpcode.VIEW,
  Repeater: WidgetOpcode.VIEW,
  repeater: WidgetOpcode.VIEW,

  // Text elements (0xA1)
  text: WidgetOpcode.TEXT,
  Text: WidgetOpcode.TEXT,
  label: WidgetOpcode.TEXT,
  Label: WidgetOpcode.TEXT,
  span: WidgetOpcode.TEXT,
  Span: WidgetOpcode.TEXT,
  p: WidgetOpcode.TEXT,
  h1: WidgetOpcode.TEXT,
  h2: WidgetOpcode.TEXT,
  h3: WidgetOpcode.TEXT,
  h4: WidgetOpcode.TEXT,
  h5: WidgetOpcode.TEXT,
  h6: WidgetOpcode.TEXT,

  // Image elements (0xA2)
  image: WidgetOpcode.IMAGE,
  Image: WidgetOpcode.IMAGE,
  img: WidgetOpcode.IMAGE,
  Img: WidgetOpcode.IMAGE,

  // Scroll containers (0xA3)
  scroll: WidgetOpcode.SCROLL,
  Scroll: WidgetOpcode.SCROLL,
  ScrollView: WidgetOpcode.SCROLL,
  scrollview: WidgetOpcode.SCROLL,
  'scroll-view': WidgetOpcode.SCROLL,

  // Native Form Controls (0xA4 Input, 0xAB Switch, 0xAC Slider)
  input: WidgetOpcode.INPUT,
  Input: WidgetOpcode.INPUT,
  TextField: WidgetOpcode.INPUT,
  textfield: WidgetOpcode.INPUT,
  'text-field': WidgetOpcode.INPUT,
  TextView: WidgetOpcode.INPUT,
  textview: WidgetOpcode.INPUT,
  'text-view': WidgetOpcode.INPUT,
  switch: WidgetOpcode.SWITCH,
  Switch: WidgetOpcode.SWITCH,
  slider: WidgetOpcode.SLIDER,
  Slider: WidgetOpcode.SLIDER,

  // Interactive Button (0xAA)
  button: WidgetOpcode.BUTTON,
  Button: WidgetOpcode.BUTTON,
  NavigationButton: WidgetOpcode.BUTTON,
  navigationbutton: WidgetOpcode.BUTTON,
  'navigation-button': WidgetOpcode.BUTTON,
  ActionItem: WidgetOpcode.BUTTON,
  actionitem: WidgetOpcode.BUTTON,
  'action-item': WidgetOpcode.BUTTON,

  // Extended widget opcodes
  list: OP_WIDGET_LIST,
  List: OP_WIDGET_LIST,
  canvas: OP_WIDGET_CANVAS,
  Canvas: OP_WIDGET_CANVAS,
  navigation: OP_WIDGET_NAVIGATION,
  Navigation: OP_WIDGET_NAVIGATION,
  gestures: OP_WIDGET_GESTURES,
  Gestures: OP_WIDGET_GESTURES,
  animations: OP_WIDGET_ANIMATIONS,
  Animations: OP_WIDGET_ANIMATIONS,
  dynamic: WidgetOpcode.DYNAMIC,
  Dynamic: WidgetOpcode.DYNAMIC,
});

/* ============================================================================
 * Platform-Agnostic Host Driver Contract (Android, Windows, Linux, macOS, iOS)
 * ============================================================================ */

export type HostPlatform =
  | 'android'
  | 'ios'
  | 'windows'
  | 'linux'
  | 'macos'
  | 'headless'
  | (string & {});

export interface PlatformHostViewport {
  readonly width: number;
  readonly height: number;
}

export interface PlatformHostUiEvent {
  readonly nodeId: number;
  readonly eventName: string;
  readonly value?: unknown;
  readonly text?: string;
  readonly x?: number;
  readonly y?: number;
  readonly scrollX?: number;
  readonly scrollY?: number;
}

export interface PlatformHostCapabilities {
  /** True when the host supports native AndroidX Fragment navigation (`"ns/FragmentHost"`). */
  readonly fragmentHost?: boolean | undefined;
  /** Optional host-specific root container attachment (e.g. Android `Activity`). */
  readonly attachRootContainer?: ((container: unknown) => void) | undefined;
  /** Optional subtree layout trigger for hosted pages (e.g. Fragment pages). */
  readonly layoutSubtreeRoot?: ((nodeId: number, widthDp: number, heightDp: number) => void) | undefined;
  /** Real native OS view class introspection (e.g. `"Button"`, `"Edit"`, `"GtkButton"`, `"android.widget.Button"`). */
  readonly getNativeViewClass?: ((nodeId: number) => string | null) | undefined;
  /** Optional native platform view handle lookup. */
  readonly getNativeView?: ((nodeId: number) => unknown | null) | undefined;
}

/**
 * Platform-agnostic host driver uniting Android (`createAndroidPlatformDriver`),
 * Windows & Linux (`createDesktopPlatformDriver`), and future iOS/macOS hosts behind
 * ONE `createKernelHostRuntime({ driver })` entry point.
 */
export interface PlatformHostDriver {
  readonly platform: HostPlatform;

  /**
   * Direct zero-copy SAB command ring flush into the native platform engine.
   * When present, `createKernelHostRuntime({ driver })` drives the native platform
   * directly through the SAB ring with zero JS tree diffing.
   */
  flushRing?(ringBytes: Uint8Array): number;

  /** Synchronously query a node's computed layout rectangle in logical pixels / dp. */
  getBoundingClientRect?(nodeId: number): Rect | null;

  /** Optional JS-side `HostAdapter` + `WidgetHandler` fallback when no native SAB consumer is attached. */
  createHostBindings?(extraWidgetOpcodes?: readonly number[]): {
    host: HostAdapter;
    widgets: Record<number, WidgetHandler>;
  };

  /** Optional native kernel N-API addon (e.g. Android NDK `libns_kernel_napi.so`). */
  readonly nativeAddon?: NativeKernelAddon | null | undefined;

  /** Optional legacy Android bridge handle (only set by `createAndroidPlatformDriver`). */
  readonly androidRuntime?: AndroidRuntimeBridge | null | undefined;

  /** Current host viewport dimensions in logical pixels / dp. */
  getViewport(): PlatformHostViewport | null;

  /** Subscribe to viewport resize events. Returns an unsubscribe callback. */
  onViewportChange?(listener: (width: number, height: number) => void): () => void;

  /** Notify the native host of the active root `NodeId`. */
  setRootNodeId?(rootId: number): void;

  /** Mark a node as clickable / tap-enabled on the native platform view. */
  setNodeClickable?(nodeId: number, clickable: boolean): void;

  /** Subscribe to discrete UI events (`tap`, `hover`, `focus`, `blur`). Returns an unsubscribe callback. */
  onUiEvent?(listener: (event: PlatformHostUiEvent) => void): () => void;

  /** Subscribe to value/text/checked/scroll/custom node events. Returns an unsubscribe callback. */
  onNodeValueEvent?(
    listener: (nodeId: number, eventName: string, rawValue: string) => void,
  ): () => void;

  /** Subscribe to native animation lifecycle events (`anim:start`, `anim:finish`, `anim:cancel`). */
  onAnimationEvent?(
    listener: (eventName: string, nodeId: number, rawAnimId: unknown) => void,
  ): () => void;

  /** Install or clear the platform back-press / back-navigation handler. */
  setBackPressHandler?(handler: (() => void) | null): void;

  /** Wire registry handshake JSON provider (compatible with `syncWireRegistry(driver)`). */
  getWireRegistryJson?(): string | null;

  /** Synchronize the active `@ns-experiment/kernel` dynamic wire registry against this driver. */
  syncWireRegistry?(): WireRegistryHandshake | null;

  /** Layout backend configuration & introspection. */
  setDefaultBackend?(backendId: number): void;
  getDefaultBackendId?(): number;
  getRegisteredBackendNames?(): readonly string[];

  /** Optional bootstrap & verification hooks. */
  installNapiBindings?(): boolean;
  verifyRenderedTree?(): boolean;
  emitVerificationLog?(tag?: string): void;

  /** Optional platform-specific capabilities (`fragmentHost`, `attachRootContainer`, view introspection). */
  readonly capabilities?: PlatformHostCapabilities | undefined;

  /** Detach listeners and optionally release owned native host resources. */
  destroy?(): void;
}

/* ============================================================================
 * Android Native Bridge Interfaces & Host Adapter
 * ============================================================================ */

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
  updateViewportSizeDp?: (widthDp: number, heightDp: number) => void;
  setViewportListener?: (listener: unknown) => void;
  setUiEventListener?: (listener: unknown) => void;
  setNodeClickable?: (nodeId: number, clickable: boolean) => void;
  setBackPressListener?: (listener: unknown) => void;
  dispatchBackPressed?: () => boolean;
  getActivity?: () => unknown | null;
  getFragmentActivity?: () => unknown | null;
  getNativeView?: (nodeId: number) => unknown | null;
  detachNativeViewFromParent?: (nodeId: number) => unknown | null;
  layoutSubtreeRoot?: (nodeId: number, widthDp: number, heightDp: number) => void;
  registerSubtreeRoot?: (nodeId: number) => void;
  unregisterSubtreeRoot?: (nodeId: number) => void;
  hasFragmentHostSupport?: () => boolean;
  getFragmentBackStackCount?: () => number;
  emitNodeValueEvent?: (nodeId: number, eventName: string, value: string) => void;
  setDefaultBackend?: (backendId: number) => void;
  getDefaultBackendId?: () => number;
  getRegisteredBackendNames?: () => readonly string[] | ArrayLike<string>;
  hasBackend?: (backendId: number) => boolean;
  getWireRegistryJson?: () => string | null;
}

/** Structural surface of Android / NativeScript runtime globals on `globalThis`. */
export interface AndroidGlobalBindings {
  __nsExperimentNativeKernel?: NativeKernelAddon & { ns_kernel_abi_version?: () => number };
  android?: {
    util?: {
      Log?: { i(tag: string, msg: string): number; e(tag: string, msg: string): number };
    };
    view?: {
      View?: {
        OnLayoutChangeListener?: new (impl: { onLayoutChange(v: unknown): void }) => unknown;
      };
    };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance(): unknown };
    };
  };
  java?: {
    lang?: {
      Runnable?: new (impl: { run(): void }) => unknown;
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: {
          getInstance(context: unknown): AndroidRuntimeBridge;
          getInstanceOrNull?: () => AndroidRuntimeBridge | null;
        };
        NsUiEventListener?: new (impl: {
          onNodeEvent(nodeId: number, eventName: string): void;
          onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
        }) => unknown;
        NsViewportListener?: new (impl: {
          onViewportChanged(widthDp: number, heightDp: number): void;
        }) => unknown;
      };
    };
  };
}

/** Complete canonical set of widget opcodes wired by `createAndroidHostBindings`. */
export const ANDROID_HOST_WIDGET_OPCODES: readonly number[] = Object.freeze([
  WidgetOpcode.VIEW,
  WidgetOpcode.TEXT,
  WidgetOpcode.IMAGE,
  OP_WIDGET_SCROLL,
  OP_WIDGET_INPUT,
  OP_WIDGET_LIST,
  OP_WIDGET_CANVAS,
  OP_WIDGET_NAVIGATION,
  OP_WIDGET_GESTURES,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_SWITCH,
  OP_WIDGET_SLIDER,
  WidgetOpcode.DYNAMIC,
]);

/**
 * Adapts `org.nativescript.experiment.NsAndroidRuntime` to `@ns-experiment/kernel`'s
 * `HostAdapter` + `WidgetHandler` contracts for all canonical widget opcodes, including
 * `VIEW` (`0xA0`), `TEXT` (`0xA1`), `IMAGE` (`0xA2`), `SCROLL` (`0xA3`), `INPUT` (`0xA4`),
 * `LIST` (`0xA5`), `CANVAS` (`0xA6`), `NAVIGATION` (`0xA7`), `GESTURES` (`0xA8`),
 * `ANIMATIONS` (`0xA9`), `BUTTON` (`0xAA`), `SWITCH` (`0xAB`), `SLIDER` (`0xAC`),
 * and `DYNAMIC` (`0xFF`).
 */
export function createAndroidHostBindings(
  runtime: AndroidRuntimeBridge,
  extraOpcodes?: readonly number[],
): {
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

  const widgets: Record<number, WidgetHandler> = {};
  for (const opcode of ANDROID_HOST_WIDGET_OPCODES) {
    widgets[opcode] = makeWidgetHandler(opcode);
  }
  if (extraOpcodes) {
    for (const opcode of extraOpcodes) {
      const normalized = opcode & 0xff;
      if (!widgets[normalized]) {
        widgets[normalized] = makeWidgetHandler(normalized);
      }
    }
  }

  return { host, widgets };
}
