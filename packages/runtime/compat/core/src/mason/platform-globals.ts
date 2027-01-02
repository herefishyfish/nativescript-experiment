/**
 * Typed boundary module quarantining ALL `globalThis` native bridge discovery
 * and legacy raw-native-global method-name normalization across Windows WinUI 3,
 * Android, iOS/macOS, and Linux GTK4.
 *
 * Zero `globalThis as Record<string, any>` casts — every lookup is guarded through
 * explicit platform environment interfaces and runtime type checks, and raw Android/iOS
 * bridge aliases are normalized once here so `transports/android-batch.ts` and
 * `transports/ios-batch.ts` consume strictly canonical contracts.
 */

import { viewState } from '../view/view-types.js';
import type {
  MasonBatchAndroidBridge,
  MasonBatchIOSBridge,
  MasonBatchLinuxBridge,
  MasonBridgeEventCallback,
  MasonRectLike,
  MasonWinUIBridge,
} from './types.js';

export interface WinUIGlobalEnv {
  NativeScript?: {
    Experiment?: {
      Mason?: {
        NsMasonBatchWinUIBackend?: MasonWinUIBridge;
      };
    };
  };
}

export interface AndroidDisplayMetricsLike {
  density?: number;
}

export interface AndroidResourcesLike {
  getDisplayMetrics?: () => AndroidDisplayMetricsLike | null | undefined;
}

export interface AndroidScrollChangeListenerCtor {
  new (impl: {
    onScrollChange(v: unknown, scrollX: number, scrollY: number): void;
  }): unknown;
}

export interface AndroidBatchEventListenerCtor {
  new (impl: {
    onEvent(nodeId: number, evType: string, json: string): void;
  }): unknown;
}

/** Raw Android global bridge shape (supports Kotlin 5-arg ByteBuffer proxy, execBytes, and legacy aliases). */
export interface RawAndroidBatchBridge {
  shared?: RawAndroidBatchBridge;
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
  getRect?(nodeId: number, out?: Float32Array): boolean | MasonRectLike | null;
  setRoot?(nodeId: number): void;
  setEventListener?(listener: unknown): void;
  setEventCallback?(cb: MasonBridgeEventCallback | null): void;
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  clear?(): void;
}

/** Raw iOS/macOS global bridge shape (supports legacy Objective-C/Swift selector aliases). */
export interface RawIOSBatchBridge {
  shared?: RawIOSBatchBridge;
  exec?(commands: Uint8Array, strings?: Uint8Array): number;
  execute?(commands: Uint8Array, strings?: Uint8Array): number;
  executeCommandsStrings?(commands: unknown, strings: unknown): number;
  getView?(nodeId: number): unknown;
  viewForNodeId?(nodeId: number): unknown;
  registerForeignView?(nodeIdOrView: unknown, viewOrNodeId?: unknown): void;
  getRect?(nodeId: number): MasonRectLike | ArrayLike<number> | null;
  getRectForNodeId?(nodeId: number): {
    origin?: { x: number; y: number };
    size?: { width: number; height: number };
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  } | null;
  setRoot?(nodeId: number): void;
  setEventCallback?(cb: MasonBridgeEventCallback | null): void;
  onEvent?: ((nodeId: number, eventType: string, payload: unknown) => void) | null;
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
}

export interface AndroidGlobalEnv {
  __nsAndroidContext?: unknown;
  __nsApplication?: {
    android?: {
      foregroundActivity?: unknown;
      startActivity?: unknown;
      context?: unknown;
    };
  };
  Application?: {
    android?: {
      foregroundActivity?: unknown;
      startActivity?: unknown;
      context?: unknown;
    };
  };
  __nsMasonAndroidBatch?: RawAndroidBatchBridge;
  org?: {
    nativescript?: {
      mason?: {
        NsMasonBatchAndroid?: RawAndroidBatchBridge;
        masonkit?: {
          BatchEventListener?: AndroidBatchEventListenerCtor;
        };
      };
    };
  };
  android?: {
    content?: {
      res?: {
        Resources?: {
          getSystem?: () => AndroidResourcesLike | null | undefined;
        };
      };
    };
    view?: {
      View?: {
        OnScrollChangeListener?: AndroidScrollChangeListenerCtor;
      };
    };
  };
}

export interface LinuxBatchBridgeCapabilities extends MasonBatchLinuxBridge {
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  getScrollOffset?(nodeId: number): { x: number; y: number } | ArrayLike<number> | null;
}

export interface LinuxGtkGlobalEnv {
  __nsMasonLinuxBatch?: LinuxBatchBridgeCapabilities;
  MasonLinuxBatchBridge?: LinuxBatchBridgeCapabilities;
}

export interface IOSGlobalEnv {
  __nsMasonIOSBatch?: RawIOSBatchBridge;
  NsMasonBatchIOS?: RawIOSBatchBridge;
  MasonBatchExecutor?: RawIOSBatchBridge;
}

export interface AndroidNativeViewLike {
  getLocationInWindow?: (out: number[]) => void;
  getWidth?: () => number;
  getHeight?: () => number;
  getResources?: () => AndroidResourcesLike | null | undefined;
  setPointerCapture?: (pointerId: number) => boolean;
  releasePointerCapture?: (pointerId: number) => void;
}

export interface IOSNativeViewLike {
  bounds?: { origin?: { x: number; y: number }; size?: { width: number; height: number } };
  convertRectToView?: (
    rect: unknown,
    toView: unknown,
  ) => { origin?: { x: number; y: number }; size?: { width: number; height: number } } | null;
  setPointerCapture?: (pointerId: number) => boolean | void;
  releasePointerCapture?: (pointerId: number) => void;
}

interface NativeScriptArrayConstructor {
  create?: (type: string, length: number) => number[];
}

function getWinUIEnv(): WinUIGlobalEnv {
  return globalThis as WinUIGlobalEnv;
}

function getAndroidEnv(): AndroidGlobalEnv {
  return globalThis as AndroidGlobalEnv;
}

function getLinuxEnv(): LinuxGtkGlobalEnv {
  return globalThis as LinuxGtkGlobalEnv;
}

function getIOSEnv(): IOSGlobalEnv {
  return globalThis as IOSGlobalEnv;
}

function toDirectSlice(u8: Uint8Array): Uint8Array {
  return u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8 : u8.slice();
}

function toRectLikeFromObject(
  raw: {
    origin?: { x: number; y: number };
    size?: { width: number; height: number };
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    left?: number;
    top?: number;
    right?: number;
    bottom?: number;
  },
  scaleDivisor = 1,
): MasonRectLike {
  const div = scaleDivisor > 0 ? scaleDivisor : 1;
  if (raw.origin && raw.size) {
    return {
      x: (Number(raw.origin.x) || 0) / div,
      y: (Number(raw.origin.y) || 0) / div,
      width: (Number(raw.size.width) || 0) / div,
      height: (Number(raw.size.height) || 0) / div,
    };
  }
  const x = Number(raw.x ?? raw.left ?? 0) || 0;
  const y = Number(raw.y ?? raw.top ?? 0) || 0;
  const width =
    raw.width !== undefined
      ? Number(raw.width) || 0
      : raw.right !== undefined
        ? Math.max(0, (Number(raw.right) || 0) - x)
        : 0;
  const height =
    raw.height !== undefined
      ? Number(raw.height) || 0
      : raw.bottom !== undefined
        ? Math.max(0, (Number(raw.bottom) || 0) - y)
        : 0;
  return { x: x / div, y: y / div, width: width / div, height: height / div };
}

function isWinUIBridgeCandidate(raw: MasonWinUIBridge | undefined): boolean {
  return Boolean(
    raw && (typeof raw.ExecBatch === 'function' || typeof raw.ExecBatchSlice === 'function'),
  );
}

function unwrapWinUIBridgeCandidate(raw: MasonWinUIBridge | undefined): MasonWinUIBridge | null {
  if (!raw) return null;
  // On @nativescript/windows DotNetBridge, NsMasonBatchWinUIBackend is a class/type proxy
  // whose bridge methods are `public static`, while `.Instance` is an instance proxy whose
  // traps fail with `isStatic: false`. Prefer `raw` directly whenever it exposes `ExecBatch`
  // or `ExecBatchSlice`; only fall back to `raw.Instance` for explicit mock instance holders.
  if (isWinUIBridgeCandidate(raw)) {
    return raw;
  }
  const inst = raw.Instance;
  return inst && isWinUIBridgeCandidate(inst) ? inst : null;
}

export function resolveWinUIBridge(): MasonWinUIBridge | null {
  const batchRaw = getWinUIEnv().NativeScript?.Experiment?.Mason?.NsMasonBatchWinUIBackend;
  return unwrapWinUIBridgeCandidate(batchRaw);
}

/** Returns `'modular'` when Windows resolves `NsMasonBatchWinUIBackend`, or `null`. */
export function getResolvedWinUIMasonBackendName(): 'modular' | null {
  return resolveWinUIBridge() !== null ? 'modular' : null;
}

export function resolveAndroidContext(): unknown {
  if (viewState.activeSetupContext) return viewState.activeSetupContext;
  if (viewState.nativeViewBridge?.platform === 'android' && viewState.nativeViewBridge.context) {
    return viewState.nativeViewBridge.context;
  }
  const env = getAndroidEnv();
  if (env.__nsAndroidContext) return env.__nsAndroidContext;
  const app = env.__nsApplication ?? env.Application;
  const androidApp = app?.android;
  return androidApp?.foregroundActivity ?? androidApp?.startActivity ?? androidApp?.context ?? null;
}

export function resolveAndroidBatchEventListenerCtor(): AndroidBatchEventListenerCtor | null {
  const ctor = getAndroidEnv().org?.nativescript?.mason?.masonkit?.BatchEventListener;
  return typeof ctor === 'function' ? ctor : null;
}

export function resolveAndroidScrollListenerCtor(): AndroidScrollChangeListenerCtor | null {
  const ctor = getAndroidEnv().android?.view?.View?.OnScrollChangeListener;
  return typeof ctor === 'function' ? ctor : null;
}

export function resolveAndroidDisplayDensity(nativeView?: AndroidNativeViewLike | null): number {
  let density = Number(nativeView?.getResources?.()?.getDisplayMetrics?.()?.density);
  if (!Number.isFinite(density) || density <= 0) {
    density = Number(
      getAndroidEnv().android?.content?.res?.Resources?.getSystem?.()?.getDisplayMetrics?.()?.density,
    );
  }
  return Number.isFinite(density) && density > 0 ? density : 1;
}

export function createAndroidIntArray2(): number[] {
  const nsArray = Array as NativeScriptArrayConstructor;
  return typeof nsArray.create === 'function' ? nsArray.create('int', 2) : [0, 0];
}

const normalizedAndroidBridgeCache = new WeakMap<RawAndroidBatchBridge, MasonBatchAndroidBridge>();

/**
 * Boundary adapter normalizing raw Android native/Kotlin globals (`exec` 5-arg ByteBuffer,
 * `execBytes`, `getRectArray`, `getRect(id, out)`, `setEventListener`, native view
 * measurement & pointer capture) into ONE canonical `MasonBatchAndroidBridge`.
 */
function normalizeAndroidBatchBridge(raw: RawAndroidBatchBridge): MasonBatchAndroidBridge {
  const cached = normalizedAndroidBridgeCache.get(raw);
  if (cached) return cached;

  const adapter: MasonBatchAndroidBridge = {
    exec(commands, strings) {
      const ctx = raw.context ?? resolveAndroidContext();
      // NativeScript Android V8 marshals JS Uint8Array directly to java.nio.ByteBuffer (zero-copy)
      // for NsMasonBatchAndroid.exec(ctx, ByteBuffer, Int, ByteBuffer?, Int). Java method proxies
      // report .length === 0, so presence of `execBytes` alongside `exec` identifies the 5-arg bridge.
      const useNativeByteBufferExec =
        Boolean(ctx) &&
        typeof raw.exec === 'function' &&
        (typeof raw.execBytes === 'function' || raw.exec.length >= 3);
      if (useNativeByteBufferExec) {
        const cmdBuf = toDirectSlice(commands);
        const strBuf = strings.byteLength > 0 ? toDirectSlice(strings) : null;
        return raw.exec!(ctx, cmdBuf, cmdBuf.byteLength, strBuf, strBuf ? strBuf.byteLength : 0);
      }
      if (typeof raw.exec === 'function') {
        return raw.exec(commands, strings);
      }
      if (ctx && typeof raw.execBytes === 'function') {
        const cmdBuf = toDirectSlice(commands);
        const strBuf = strings.byteLength > 0 ? toDirectSlice(strings) : null;
        return raw.execBytes(ctx, cmdBuf, cmdBuf.byteLength, strBuf, strBuf ? strBuf.byteLength : 0);
      }
      return 0;
    },
    getView(nodeId) {
      return raw.getView?.(nodeId);
    },
    registerForeignView(nodeId, nativeView) {
      raw.registerForeignView?.(nodeId, nativeView);
    },
    setRoot(nodeId) {
      raw.setRoot?.(nodeId);
    },
    getRect(nodeId) {
      const native = raw.getView?.(nodeId) as AndroidNativeViewLike | null | undefined;
      const density = resolveAndroidDisplayDensity(native);
      if (
        native &&
        typeof native.getLocationInWindow === 'function' &&
        typeof native.getWidth === 'function' &&
        typeof native.getHeight === 'function'
      ) {
        const w = Number(native.getWidth()) || 0;
        const h = Number(native.getHeight()) || 0;
        if (w > 0 || h > 0) {
          const loc = createAndroidIntArray2();
          native.getLocationInWindow(loc);
          const leftPx = Number(loc[0]) || 0;
          const topPx = Number(loc[1]) || 0;
          return { x: leftPx / density, y: topPx / density, width: w / density, height: h / density };
        }
      }
      if (typeof raw.getRectArray === 'function') {
        const arr = raw.getRectArray(nodeId);
        if (arr && arr.length >= 4) {
          return {
            x: (Number(arr[0]) || 0) / density,
            y: (Number(arr[1]) || 0) / density,
            width: (Number(arr[2]) || 0) / density,
            height: (Number(arr[3]) || 0) / density,
          };
        }
      }
      if (typeof raw.getRect === 'function') {
        const out = new Float32Array(4);
        const r = raw.getRect(nodeId, out);
        if (r === true) {
          return {
            x: out[0]! / density,
            y: out[1]! / density,
            width: out[2]! / density,
            height: out[3]! / density,
          };
        }
        if (r && typeof r === 'object') {
          return toRectLikeFromObject(r, density);
        }
      }
      return null;
    },
    setPointerCapture(nodeId, pointerId) {
      if (typeof raw.setPointerCapture === 'function') {
        return Boolean(raw.setPointerCapture(nodeId, pointerId));
      }
      const native = raw.getView?.(nodeId) as AndroidNativeViewLike | null | undefined;
      if (native && typeof native.setPointerCapture === 'function') {
        return Boolean(native.setPointerCapture(pointerId));
      }
      return false;
    },
    releasePointerCapture(nodeId, pointerId) {
      if (typeof raw.releasePointerCapture === 'function') {
        raw.releasePointerCapture(nodeId, pointerId);
        return;
      }
      const native = raw.getView?.(nodeId) as AndroidNativeViewLike | null | undefined;
      native?.releasePointerCapture?.(pointerId);
    },
    setEventCallback(cb) {
      if (typeof raw.setEventCallback === 'function') {
        raw.setEventCallback(cb);
      } else if (typeof raw.setEventListener === 'function') {
        if (!cb) {
          raw.setEventListener(null);
          return;
        }
        const Ctor = resolveAndroidBatchEventListenerCtor();
        const handler = {
          onEvent(nodeId: number, evType: string, json: string) {
            cb(nodeId, evType, json);
          },
        };
        raw.setEventListener(Ctor ? new Ctor(handler) : handler);
      }
    },
  };

  normalizedAndroidBridgeCache.set(raw, adapter);
  return adapter;
}

export function resolveAndroidBatchBridge(): MasonBatchAndroidBridge | null {
  const env = getAndroidEnv();
  const candidate = env.__nsMasonAndroidBatch ?? env.org?.nativescript?.mason?.NsMasonBatchAndroid;
  if (!candidate) return null;
  const rawBridge =
    typeof candidate.exec === 'function' || typeof candidate.execBytes === 'function'
      ? candidate
      : candidate.shared &&
          (typeof candidate.shared.exec === 'function' ||
            typeof candidate.shared.execBytes === 'function')
        ? candidate.shared
        : null;
  if (!rawBridge) return null;
  if (typeof rawBridge.execBytes === 'function' && !rawBridge.context && !resolveAndroidContext()) {
    return null;
  }
  return normalizeAndroidBatchBridge(rawBridge);
}

export interface NormalizedLinuxBatchBridge extends MasonBatchLinuxBridge {
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  getScrollOffset?(nodeId: number): { x: number; y: number } | null;
}

const normalizedLinuxBridgeCache = new WeakMap<
  LinuxBatchBridgeCapabilities,
  NormalizedLinuxBatchBridge
>();

export function resolveLinuxBatchBridge(): NormalizedLinuxBatchBridge | null {
  const env = getLinuxEnv();
  const candidate = env.__nsMasonLinuxBatch ?? env.MasonLinuxBatchBridge;
  if (!candidate || typeof candidate.exec !== 'function' || candidate.isDestroyed === true) {
    return null;
  }
  const rawGetScrollOffset = candidate.getScrollOffset;
  if (typeof rawGetScrollOffset !== 'function') {
    return candidate as NormalizedLinuxBatchBridge;
  }
  const cached = normalizedLinuxBridgeCache.get(candidate);
  if (cached) {
    return cached;
  }
  const normalized: NormalizedLinuxBatchBridge = {
    exec: (commands, strings) => candidate.exec(commands, strings),
    ...(candidate.getWidget ? { getWidget: (id) => candidate.getWidget!(id) } : {}),
    ...(candidate.registerForeign
      ? { registerForeign: (id, w) => candidate.registerForeign!(id, w) }
      : {}),
    ...(candidate.getRect ? { getRect: (id) => candidate.getRect!(id) } : {}),
    ...(candidate.setEventCallback
      ? { setEventCallback: (cb) => candidate.setEventCallback!(cb) }
      : {}),
    ...(candidate.setPointerCapture
      ? { setPointerCapture: (id, pid) => Boolean(candidate.setPointerCapture!(id, pid)) }
      : {}),
    ...(candidate.releasePointerCapture
      ? { releasePointerCapture: (id, pid) => candidate.releasePointerCapture!(id, pid) }
      : {}),
    getScrollOffset(nodeId: number) {
      const raw = rawGetScrollOffset.call(candidate, nodeId);
      if (!raw) return null;
      if ('length' in raw && raw.length >= 2) {
        return { x: Number(raw[0]) || 0, y: Number(raw[1]) || 0 };
      }
      if ('x' in raw && 'y' in raw) {
        return { x: Number(raw.x) || 0, y: Number(raw.y) || 0 };
      }
      return null;
    },
  };
  normalizedLinuxBridgeCache.set(candidate, normalized);
  return normalized;
}

const normalizedIOSBridgeCache = new WeakMap<RawIOSBatchBridge, MasonBatchIOSBridge>();

/**
 * Boundary adapter normalizing raw iOS/macOS Objective-C/Swift bridge globals
 * (`exec`/`execute`/`executeCommandsStrings`, `getView`/`viewForNodeId`,
 * `getRect`/`getRectForNodeId`/`convertRectToView`, `setEventCallback`/`onEvent`,
 * native view pointer capture) into ONE canonical `MasonBatchIOSBridge`.
 */
function normalizeIOSBatchBridge(raw: RawIOSBatchBridge): MasonBatchIOSBridge {
  const cached = normalizedIOSBridgeCache.get(raw);
  if (cached) return cached;

  const resolveView = (nodeId: number): unknown =>
    raw.getView?.(nodeId) ?? raw.viewForNodeId?.(nodeId);

  const adapter: MasonBatchIOSBridge = {
    exec(commands, strings) {
      if (typeof raw.exec === 'function') return raw.exec(commands, strings);
      if (typeof raw.execute === 'function') return raw.execute(commands, strings);
      if (typeof raw.executeCommandsStrings === 'function') {
        return raw.executeCommandsStrings(commands, strings);
      }
      return 0;
    },
    getView(nodeId) {
      return resolveView(nodeId);
    },
    registerForeignView(nodeId, nativeView) {
      raw.registerForeignView?.(nodeId, nativeView);
    },
    setRoot(nodeId) {
      raw.setRoot?.(nodeId);
    },
    getRect(nodeId) {
      const nativeView = resolveView(nodeId) as IOSNativeViewLike | null | undefined;
      if (nativeView && typeof nativeView.convertRectToView === 'function' && nativeView.bounds) {
        try {
          const winRect = nativeView.convertRectToView(nativeView.bounds, null);
          if (winRect?.origin && winRect?.size && (winRect.size.width > 0 || winRect.size.height > 0)) {
            return {
              x: winRect.origin.x,
              y: winRect.origin.y,
              width: winRect.size.width,
              height: winRect.size.height,
            };
          }
        } catch (err: unknown) {
          console.warn(
            '[NsMasonBatchIOS] convertRectToView failed; falling back to bridge getRect:',
            err,
          );
        }
      }
      if (typeof raw.getRect === 'function') {
        const r = raw.getRect(nodeId);
        if (r && 'length' in r && r.length >= 4) {
          return {
            x: Number(r[0]) || 0,
            y: Number(r[1]) || 0,
            width: Number(r[2]) || 0,
            height: Number(r[3]) || 0,
          };
        }
        if (r && typeof r === 'object') {
          return toRectLikeFromObject(r as MasonRectLike);
        }
      }
      if (typeof raw.getRectForNodeId === 'function') {
        const r = raw.getRectForNodeId(nodeId);
        if (r) {
          return toRectLikeFromObject(r);
        }
      }
      return null;
    },
    setPointerCapture(nodeId, pointerId) {
      if (typeof raw.setPointerCapture === 'function') {
        return Boolean(raw.setPointerCapture(nodeId, pointerId));
      }
      const nativeView = resolveView(nodeId) as IOSNativeViewLike | null | undefined;
      if (nativeView && typeof nativeView.setPointerCapture === 'function') {
        try {
          const res = nativeView.setPointerCapture(pointerId);
          return res === undefined ? true : Boolean(res);
        } catch (err: unknown) {
          console.warn('[NsMasonBatchIOS] setPointerCapture failed:', err);
          return false;
        }
      }
      return false;
    },
    releasePointerCapture(nodeId, pointerId) {
      if (typeof raw.releasePointerCapture === 'function') {
        raw.releasePointerCapture(nodeId, pointerId);
        return;
      }
      const nativeView = resolveView(nodeId) as IOSNativeViewLike | null | undefined;
      if (nativeView && typeof nativeView.releasePointerCapture === 'function') {
        try {
          nativeView.releasePointerCapture(pointerId);
        } catch (err: unknown) {
          console.warn('[NsMasonBatchIOS] releasePointerCapture failed:', err);
        }
      }
    },
    setEventCallback(cb) {
      if (typeof raw.setEventCallback === 'function') {
        raw.setEventCallback(cb);
      } else if ('onEvent' in raw) {
        raw.onEvent = cb
          ? (nodeId, evType, payload) => {
              const json = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
              cb(nodeId, evType, json);
            }
          : null;
      }
    },
  };

  normalizedIOSBridgeCache.set(raw, adapter);
  return adapter;
}

export function resolveIOSBatchBridge(): MasonBatchIOSBridge | null {
  const env = getIOSEnv();
  const raw = env.__nsMasonIOSBatch ?? env.NsMasonBatchIOS ?? env.MasonBatchExecutor;
  if (!raw) return null;
  const hasExec = (b: RawIOSBatchBridge | undefined): boolean =>
    Boolean(
      b &&
        (typeof b.exec === 'function' ||
          typeof b.execute === 'function' ||
          typeof b.executeCommandsStrings === 'function'),
    );
  const candidate = hasExec(raw) ? raw : raw.shared && hasExec(raw.shared) ? raw.shared : null;
  return candidate ? normalizeIOSBatchBridge(candidate) : null;
}
