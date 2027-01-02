import type { CommandProducer, CommandRingBuffer, Rect } from '@ns-experiment/kernel';

export type DesktopHostPlatform = 'windows' | 'linux' | 'macos';

export interface DesktopHostDescriptor {
  readonly platform: DesktopHostPlatform;
  readonly defaultAddonPath: string;
  readonly defaultTitle: string;
  readonly defaultDarkBg: string;
  readonly defaultLightBg: string;
  readonly defaultDisplayBackend: string;
  readonly addonCandidates?: readonly string[];
  readonly buildHint?: string;
  readonly defaultDarkTextColor?: string | number;
  readonly defaultLightTextColor?: string | number;
  readonly defaultDarkAccentColor?: string | number;
  readonly defaultLightAccentColor?: string | number;
  readonly defaultActivityAccentColor?: string | number;
}

export interface DesktopHostEvent {
  type:
    | 'tap'
    | 'hover'
    | 'textChange'
    | 'checkedChange'
    | 'valueChange'
    | 'scroll'
    | 'resize'
    | 'focus'
    | 'blur'
    | 'close'
    | 'nodeValue'
    | 'anim:start'
    | 'anim:finish'
    | 'anim:cancel'
    | 'gesture';
  nodeId: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  eventName?: string;
  animId?: number;
  checked?: boolean;
  value?: number;
  scrollX?: number;
  scrollY?: number;
  gestureType?: number;
  gestureName?: string;
  state?: number;
  deltaX?: number;
  deltaY?: number;
  scale?: number;
  rotation?: number;
  direction?: number;
}

export type DesktopPointerPhase = 'down' | 'move' | 'up' | 'cancel';

export interface DesktopTreeNodeDump {
  nodeId: number;
  parentId: number;
  testId: string;
  label: string;
  role: string;
  text: string;
  className: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  gestureMask: number;
  children: DesktopTreeNodeDump[];
}

export interface DesktopWindowOptions {
  title?: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  darkMode?: boolean;
  backgroundColor?: string | number;
  hidden?: boolean;
  frameIntervalMs?: number;
  addonPath?: string;
}

export interface DesktopRuntimeStats {
  totalCommandsFlushed: number;
  lastFlushCommands: number;
  lastFlushMs: number;
  lastLayoutMs: number;
  lastRenderMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  droppedFrames: number;
  cssRebuildCount: number;
  cssRebuildMs: number;
  totalFlushes: number;
  frameCount: number;
  nodeCount: number;
  width: number;
  height: number;
  dpiScale: number;
  displayBackend: string;
  measureCalls: number;
  measureCacheHits: number;
  flattenedNodes: number;
  layoutEngine: 'mason' | string;
}

export interface DesktopTextMetrics {
  width: number;
  height: number;
}

export interface DesktopNodeA11y {
  enabled: boolean;
  hidden: boolean;
  role: number;
  state: number;
  liveRegion: number;
  heading: boolean;
  label: string;
  hint: string;
  value: string;
  identifier: string;
  nativeApplied: boolean;
}

export interface DesktopNodeVisualState {
  opacity: number;
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
  rotate: number;
  backgroundColor: number;
}

export interface DesktopDialogOptions {
  kind?: 'alert' | 'confirm' | undefined;
  title?: string | undefined;
  message?: string | undefined;
  okButtonText?: string | undefined;
  cancelButtonText?: string | undefined;
}

export interface DesktopDialogResult {
  confirmed: boolean;
  nativeShown: boolean;
  backend: string;
}

export interface DesktopNativeHostStatsRaw {
  open: boolean;
  nodeCount: number;
  frameCount: number;
  width: number;
  height: number;
  dpiScale: number;
  lastLayoutMs: number;
  lastFlushMs?: number;
  lastRenderMs?: number;
  p50FrameMs?: number;
  p95FrameMs?: number;
  p99FrameMs?: number;
  maxFrameMs?: number;
  droppedFrames?: number;
  cssRebuildCount?: number;
  cssRebuildMs?: number;
  totalFlushes?: number;
  displayBackend?: string;
  measureCalls?: number;
  measureCacheHits?: number;
  flattenedNodes?: number;
  layoutEngine?: string;
}

export interface DesktopNativeHostAddon {
  createWindow(options?: {
    title?: string;
    width?: number;
    height?: number;
    minWidth?: number;
    minHeight?: number;
    darkMode?: boolean;
    backgroundColor?: number;
    hidden?: boolean;
  }): unknown;
  destroyWindow(handle: unknown): void;
  flushRing(handle: unknown, ringBytes: Uint8Array | SharedArrayBuffer): number;
  pumpEvents(handle: unknown): {
    open: boolean;
    events: DesktopHostEvent[];
    stats: DesktopNativeHostStatsRaw;
  };
  pollEvents?(handle: unknown): DesktopHostEvent[];
  render(handle: unknown): void;
  setTitle(handle: unknown, title: string): void;
  setDarkMode(handle: unknown, dark: boolean): void;
  resize(handle: unknown, width: number, height: number): void;
  getStats(handle: unknown): DesktopNativeHostStatsRaw;
  getNodeRect(handle: unknown, nodeId: number): Rect | undefined;
  measureText(
    handle: unknown,
    text: string,
    fontSize: number,
    fontFamily?: string,
    fontWeight?: number,
    italic?: boolean,
    maxWidth?: number,
  ): DesktopTextMetrics;
  captureScreenshot(handle: unknown, pngPath: string): boolean;
  captureBurstFrames?(handle: unknown, count: number, intervalMs: number, outDir: string): string[];
  dumpTreeJson?(handle: unknown): string;
  setAnimatorDurationScale?(handle: unknown, scale: number): void;
  getAnimatorDurationScale?(handle: unknown): number;
  simulateClick(handle: unknown, x: number, y: number): void;
  simulateMove(handle: unknown, x: number, y: number): void;
  simulateScroll(handle: unknown, x: number, y: number, deltaY: number, deltaX?: number): void;
  simulateText(handle: unknown, text: string): void;
  simulateKey(handle: unknown, keyCode: number): void;
  simulatePointer?(handle: unknown, phase: DesktopPointerPhase | number, x: number, y: number, pointerId?: number): void;
  simulateDrag?(handle: unknown, x1: number, y1: number, x2: number, y2: number, steps?: number, durationMs?: number): void;
  simulateSwipe?(handle: unknown, x1: number, y1: number, x2: number, y2: number, durationMs?: number): void;
  simulateLongPress?(handle: unknown, x: number, y: number): void;
  /** Optional real native OS view class introspection (e.g. `"Button"`, `"Edit"`, `"GtkButton"`). */
  getNativeViewClass?(handle: unknown, nodeId: number): string | undefined;
  /** Optional native platform view handle lookup (`HWND` / `GtkWidget*`). */
  getNativeViewHandle?(handle: unknown, nodeId: number): unknown;
  /** Optional dynamic widget plugin registration & wire-registry handshake. */
  registerDynamicWidget?(handle: unknown, name: string, spec?: unknown): number;
  syncWireRegistry?(handle: unknown, json?: string): string;
  getWireRegistryJson?(handle: unknown): string;
  /** Optional lazy native accessibility introspection (returns undefined for unannotated nodes). */
  getNodeA11y?(handle: unknown, nodeId: number): DesktopNodeA11y | undefined;
  /** Optional visual/transform state introspection for verifying native NSA1 animations. */
  getNodeVisualState?(handle: unknown, nodeId: number): DesktopNodeVisualState | undefined;
  /** Optional active native animation count. */
  getActiveAnimationCount?(handle: unknown): number;
  /** Optional native OS modal dialog (`MessageBoxW` / `GtkAlertDialog`). */
  showDialog?(handle: unknown, options: DesktopDialogOptions): DesktopDialogResult;
  /** Optional dark-mode query. */
  isDarkMode?(handle: unknown): boolean;
}

export interface DesktopRuntime {
  readonly platform: DesktopHostPlatform;
  readonly ring: CommandRingBuffer;
  readonly producer: CommandProducer;
  readonly width: number;
  readonly height: number;
  readonly isOpen: boolean;
  readonly addonPath: string;
  flush(): number;
  /** Flush an external SAB `CommandRingBuffer` directly into the native desktop engine. */
  flushRing(ringBytes: Uint8Array | SharedArrayBuffer): number;
  pumpEvents(): boolean;
  render(): void;
  setTitle(title: string): void;
  setDarkMode(dark: boolean): void;
  resize(width: number, height: number): void;
  measureText(
    text: string,
    fontSize: number,
    options?: { fontFamily?: string; fontWeight?: number; italic?: boolean; maxWidth?: number },
  ): DesktopTextMetrics;
  getNodeRect(nodeId: number): Rect | null;
  getNativeViewClass?(nodeId: number): string | null;
  getNativeViewHandle?(nodeId: number): unknown | null;
  getNodeA11y?(nodeId: number): DesktopNodeA11y | null;
  getNodeVisualState?(nodeId: number): DesktopNodeVisualState | null;
  getActiveAnimationCount?(): number;
  showDialog?(options: DesktopDialogOptions): DesktopDialogResult;
  readonly isDarkMode?: boolean;
  getWireRegistryJson?(): string | null;
  syncWireRegistry?(json?: string): string | null;
  registerDynamicWidget?(name: string, spec?: unknown): number;
  onEvent(listener: (event: DesktopHostEvent) => void): () => void;
  onDarkModeChange?(listener: (dark: boolean) => void): () => void;
  getStats(): DesktopRuntimeStats;
  captureScreenshot(pngPath: string): void;
  captureBurstFrames?(count: number, intervalMs: number, outDir: string): string[];
  dumpTreeJson?(): string;
  setAnimatorDurationScale?(scale: number): void;
  getAnimatorDurationScale?(): number;
  simulateClick(x: number, y: number): void;
  simulateMove(x: number, y: number): void;
  simulateScroll(x: number, y: number, deltaY: number, deltaX?: number): void;
  simulateText(text: string): void;
  simulateKey(keyCode: number): void;
  simulatePointer?(phase: DesktopPointerPhase, x: number, y: number, pointerId?: number): void;
  simulateDrag?(x1: number, y1: number, x2: number, y2: number, steps?: number, durationMs?: number): void;
  simulateSwipe?(x1: number, y1: number, x2: number, y2: number, durationMs?: number): void;
  simulateLongPress?(x: number, y: number): void;
  waitFrames(frames?: number): Promise<void>;
  runUntilClosed(): Promise<void>;
  close(): void;
}

export interface DesktopPlatformDriverOptions {
  /** Close the underlying `DesktopRuntime` window when `driver.destroy()` is called. Default: `false`. */
  readonly ownsRuntime?: boolean | undefined;
  /** Automatically call `runtime.render()` after flushing non-empty SAB batches. Default: `true`. */
  readonly autoRenderOnFlush?: boolean | undefined;
}

/** Cross-package desktop host bridge consumed by `@ns-experiment/core` (`Application` & `Dialogs`). */
export interface DesktopHostBridge {
  readonly platform: DesktopHostPlatform;
  readonly runtime: DesktopRuntime;
  getSystemAppearance(): 'light' | 'dark';
  getOrientation(): 'portrait' | 'landscape';
  showDialog(options: DesktopDialogOptions): DesktopDialogResult;
  mountRootView?(rootView: unknown): void;
}

export interface DesktopApplicationTarget {
  setPlatformHost(
    platform: DesktopHostPlatform,
    host:
      | {
          readonly platform: DesktopHostPlatform;
          nativeApp?: unknown;
          foregroundWindow?: unknown;
          orientation?: () => 'portrait' | 'landscape' | 'unknown';
          systemAppearance?: () => 'light' | 'dark';
        }
      | undefined,
  ): void;
  setSystemAppearance(appearance: 'light' | 'dark', notifyListeners?: boolean): void;
  setOrientation(orientation: 'portrait' | 'landscape' | 'unknown', notifyListeners?: boolean): void;
  notifyExit(data?: Record<string, unknown>): void;
  on?(eventName: string, callback: (args: { rootView?: unknown }) => void): void;
  off?(eventName: string, callback?: (args: { rootView?: unknown }) => void): void;
}

export interface RegisterDesktopApplicationHostOptions {
  /** Optional explicit `@ns-experiment/core` `Application` instance (auto-discovered if omitted). */
  readonly application?: DesktopApplicationTarget | undefined;
  /** Optional hook invoked when `Application.run(...)` initializes a root view on desktop. */
  readonly onRootView?: ((rootView: unknown) => void) | undefined;
}
