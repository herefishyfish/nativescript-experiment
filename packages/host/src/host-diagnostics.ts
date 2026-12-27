import {
  DisplayMode,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  createDefaultLayoutEngine,
  createKernel,
  getActiveWireRegistry,
  setRoot,
  setStyleF32,
  setStyleI32,
  setWidgetStringProp,
  syncWireRegistry,
  type Kernel,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  MASON_VIEW_STYLE_PROPS,
  type AndroidGlobalBindings,
  type AndroidRuntimeBridge,
  type IosGlobalBindings,
  type IosRuntimeBridge,
} from './protocol.js';

export interface NsLayoutBenchmarkResult {
  readonly nodeCount: number;
  readonly sabCommands: number;
  readonly jsElapsedMs: number;
  readonly cmdsPerMs: number;
  readonly napiElapsedMs: number | null;
  readonly napiDrained: number;
  readonly isNativeUiBackend: boolean;
}

export interface RunLayoutBenchmarkOptions {
  readonly nodeCount: number;
  readonly viewport: Readonly<{ width: number; height: number }>;
  readonly nativeAddon?: NativeKernelAddon | null | undefined;
  readonly layout?: LayoutEngine | null | undefined;
  readonly isNativeUiBackend?: boolean | undefined;
}

export function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Emits a structured verification log to Android `Log.i`/`Log.e` (when present) and `console`. */
export function logVerify(tag: string, message: string, isError = false): void {
  const line = `[${tag}] ${message}`;
  const g = globalThis as unknown as AndroidGlobalBindings;
  const androidLog = g.android?.util?.Log;
  if (androidLog) {
    if (isError) androidLog.e(tag, line);
    else androidLog.i(tag, line);
  }
  if (isError) console.error(line);
  else console.log(line);
}

/** Safely reads registered native layout backend names from an Android or iOS runtime bridge. */
export function readRegisteredBackendNames(
  runtime:
    | Pick<AndroidRuntimeBridge, 'getRegisteredBackendNames'>
    | Pick<IosRuntimeBridge, 'getRegisteredBackendNames'>
    | null,
): string[] {
  if (!runtime?.getRegisteredBackendNames) return [];
  try {
    const raw = runtime.getRegisteredBackendNames();
    const out: string[] = [];
    if (raw && typeof raw.length === 'number') {
      for (let i = 0; i < raw.length; i++) {
        const name = raw[i];
        if (typeof name === 'string' && name.length > 0) out.push(name);
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Resolves the active `AndroidRuntimeBridge` from an explicit override or Android globals. */
export function resolveAndroidRuntime(
  explicit?: AndroidRuntimeBridge | null,
): AndroidRuntimeBridge | null {
  if (explicit) return explicit;
  const g = globalThis as unknown as AndroidGlobalBindings;
  const nsApp = g.com?.tns?.NativeScriptApplication?.getInstance();
  const runtimeFactory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
  if (nsApp && runtimeFactory) return runtimeFactory.getInstance(nsApp);
  return null;
}

/** Resolves the active `IosRuntimeBridge` from an explicit override or `globalThis.NsIosRuntime.shared`. */
export function resolveIosRuntime(
  explicit?: IosRuntimeBridge | null,
): IosRuntimeBridge | null {
  if (explicit) return explicit;
  const g = globalThis as unknown as IosGlobalBindings;
  const raw = g.NsIosRuntime?.shared;
  if (typeof raw === 'function') {
    return raw() ?? null;
  }
  return raw ?? null;
}

/** Syncs the active kernel wire registry from `runtime.wireManifestJson()` when not yet initialized. */
export function syncIosWireManifest(runtime: IosRuntimeBridge): void {
  if (getActiveWireRegistry() !== null || typeof runtime.wireManifestJson !== 'function') {
    return;
  }
  const raw = runtime.wireManifestJson();
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed !== '' && trimmed !== '{}') {
      syncWireRegistry(trimmed);
    }
  }
}

/** Applies canonical root container flex/size/overflow styles and registers the kernel root. */
export function initRootNodeStyles(
  kernel: Kernel,
  rootId: NodeId,
  viewport: Readonly<{ width: number; height: number }>,
): void {
  setRoot(kernel, rootId);
  setStyleI32(kernel, rootId, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, rootId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, rootId, StyleProp.WIDTH, viewport.width, StyleUnit.POINTS);
  setStyleF32(kernel, rootId, StyleProp.HEIGHT, viewport.height, StyleUnit.POINTS);
  setStyleF32(kernel, rootId, StyleProp.MIN_WIDTH, 0, StyleUnit.POINTS);
  setStyleF32(kernel, rootId, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setWidgetStringProp(kernel, rootId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, rootId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'hidden');
}

/** Runs an off-screen C11 N-API smoke check verifying 5 SAB commands drain & compute exact layout. */
export function verifyNativeNapiFlush(nativeAddon: NativeKernelAddon | null): boolean {
  if (!nativeAddon) return true;
  const nativeKernel = createKernel({
    nativeAddon,
    useNativeUiBackend: false,
    initialNodeId: 50000,
  });
  try {
    const root = nativeKernel.createNode(WidgetOpcode.VIEW);
    nativeKernel.setStyleF32(root, StyleProp.WIDTH, 360, StyleUnit.POINTS);
    nativeKernel.setStyleF32(root, StyleProp.HEIGHT, 640, StyleUnit.POINTS);
    nativeKernel.setRoot(root);
    nativeKernel.computeLayout(root, 360, 640);
    const drained = nativeKernel.flush();
    const rect = nativeKernel.getBoundingClientRect(root);
    return drained === 5 && Math.round(rect.width) === 360 && Math.round(rect.height) === 640;
  } finally {
    nativeKernel.destroy();
  }
}

/** Runs the standardized JS + optional off-screen N-API layout benchmark. */
export function runLayoutBenchmark(options: RunLayoutBenchmarkOptions): NsLayoutBenchmarkResult {
  const { nodeCount, viewport, nativeAddon = null, isNativeUiBackend = false } = options;
  const width = Math.max(320, viewport.width);
  const height = Math.max(640, viewport.height);

  const populateAndFlush = (targetKernel: Kernel): number => {
    let total = 0;
    const bRoot = targetKernel.createNode(WidgetOpcode.VIEW);
    targetKernel.setStyleF32(bRoot, StyleProp.WIDTH, width, StyleUnit.POINTS);
    targetKernel.setStyleF32(bRoot, StyleProp.HEIGHT, height, StyleUnit.POINTS);
    targetKernel.setStyleF32(bRoot, StyleProp.GAP, 6, StyleUnit.POINTS);
    targetKernel.setRoot(bRoot);

    const rows = Math.max(1, Math.floor(nodeCount / 5));
    let created = 1;
    for (let r = 0; r < rows && created < nodeCount; r++) {
      const row = targetKernel.createNode(WidgetOpcode.VIEW);
      created++;
      targetKernel.setStyleI32(row, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      targetKernel.setStyleF32(row, StyleProp.HEIGHT, 32, StyleUnit.POINTS);
      targetKernel.setStyleF32(row, StyleProp.GAP, 4, StyleUnit.POINTS);
      targetKernel.appendChild(bRoot, row);

      const cols = Math.min(4, nodeCount - created);
      for (let c = 0; c < cols; c++) {
        const cell = targetKernel.createNode(c % 2 === 0 ? WidgetOpcode.VIEW : WidgetOpcode.TEXT);
        created++;
        targetKernel.setStyleF32(cell, StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
        targetKernel.setStyleF32(cell, StyleProp.HEIGHT, 28, StyleUnit.POINTS);
        targetKernel.appendChild(row, cell);
      }
      if (r > 0 && r % 60 === 0) total += targetKernel.flush();
    }
    targetKernel.computeLayout(bRoot, width, height);
    total += targetKernel.flush();
    return total;
  };

  const benchKernel = createKernel({
    layout: options.layout !== undefined ? options.layout : createDefaultLayoutEngine(),
    capacity: 8192,
    initialNodeId: 100000,
  });

  const t0 = nowMs();
  let sabCommands = 0;
  try {
    sabCommands = populateAndFlush(benchKernel);
  } finally {
    benchKernel.destroy();
  }
  const jsElapsedMs = Math.max(0.01, nowMs() - t0);
  const cmdsPerMs = Math.round(sabCommands / jsElapsedMs);

  let napiElapsedMs: number | null = null;
  let napiDrained = 0;
  if (nativeAddon) {
    const napiKernel = createKernel({
      nativeAddon,
      useNativeUiBackend: false,
      capacity: 8192,
      initialNodeId: 200000,
    });
    const n0 = nowMs();
    try {
      napiDrained = populateAndFlush(napiKernel);
    } finally {
      napiKernel.destroy();
    }
    napiElapsedMs = Math.max(0.01, nowMs() - n0);
  }

  return {
    nodeCount,
    sabCommands,
    jsElapsedMs,
    cmdsPerMs,
    napiElapsedMs,
    napiDrained,
    isNativeUiBackend,
  };
}

/** Attaches an Android Activity root container and wires layout-change viewport updates. */
export function attachActivityRootContainer(
  runtime: AndroidRuntimeBridge,
  activity: unknown,
): void {
  const container = runtime.attachRootContainer(activity) as
    | {
        setFitsSystemWindows?: (fits: boolean) => void;
        addOnLayoutChangeListener?: (listener: unknown) => void;
        getWidth?: () => number;
        getHeight?: () => number;
        getPaddingLeft?: () => number;
        getPaddingRight?: () => number;
        getPaddingTop?: () => number;
        getPaddingBottom?: () => number;
        _nsViewportListener?: unknown;
      }
    | null
    | undefined;
  if (!container) return;
  try {
    container.setFitsSystemWindows?.(true);
  } catch {
    // Ignore on headless mocks.
  }
  const updateViewportFromView = (v: Record<string, unknown> | null | undefined): void => {
    try {
      const getNum = (fnName: string, propName: string): number => {
        const fn = v?.[fnName];
        if (typeof fn === 'function') return Number((fn as () => unknown)());
        return Number(v?.[propName] ?? 0);
      };
      const usableW = getNum('getWidth', 'width') - getNum('getPaddingLeft', 'paddingLeft') - getNum('getPaddingRight', 'paddingRight');
      const usableH = getNum('getHeight', 'height') - getNum('getPaddingTop', 'paddingTop') - getNum('getPaddingBottom', 'paddingBottom');
      if (usableW > 0 && usableH > 0) {
        const density = Math.max(1, Number(runtime.getDensity?.() ?? 1));
        runtime.updateViewportSizeDp?.(usableW / density, usableH / density);
      }
    } catch {
      // Ignore layout measurement failures on mocked hosts.
    }
  };
  try {
    const g = globalThis as unknown as AndroidGlobalBindings;
    const LayoutListenerCtor = g.android?.view?.View?.OnLayoutChangeListener;
    if (container.addOnLayoutChangeListener) {
      const impl = {
        onLayoutChange(v: unknown): void {
          updateViewportFromView(v as Record<string, unknown>);
        },
      };
      const listener = LayoutListenerCtor ? new LayoutListenerCtor(impl) : impl;
      container._nsViewportListener = listener;
      container.addOnLayoutChangeListener(listener);
    }
    updateViewportFromView(container as unknown as Record<string, unknown>);
  } catch {
    // Ignore on headless mocks.
  }
}
