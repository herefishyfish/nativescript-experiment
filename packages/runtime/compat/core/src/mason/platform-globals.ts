/**
 * Typed boundary module quarantining ALL `globalThis` native bridge discovery
 * across Windows WinUI 3, Android, iOS/macOS, and Linux GTK4.
 *
 * Zero `globalThis as Record<string, any>` casts — every lookup is guarded through
 * explicit platform environment interfaces and runtime type checks.
 */

import { viewState } from '../view/view-types.js';
import type {
  MasonBatchAndroidBridge,
  MasonBatchIOSBridge,
  MasonBatchLinuxBridge,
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
  __nsMasonAndroidBatch?: MasonBatchAndroidBridge;
  org?: {
    nativescript?: {
      mason?: {
        NsMasonBatchAndroid?: MasonBatchAndroidBridge;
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

export interface LinuxGtkGlobalEnv {
  __nsMasonLinuxBatch?: MasonBatchLinuxBridge;
  MasonLinuxBatchBridge?: MasonBatchLinuxBridge;
}

export interface IOSGlobalEnv {
  __nsMasonIOSBatch?: MasonBatchIOSBridge;
  NsMasonBatchIOS?: MasonBatchIOSBridge;
  MasonBatchExecutor?: MasonBatchIOSBridge;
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

export function resolveAndroidBatchBridge(): MasonBatchAndroidBridge | null {
  const env = getAndroidEnv();
  const candidate = env.__nsMasonAndroidBatch ?? env.org?.nativescript?.mason?.NsMasonBatchAndroid;
  if (!candidate) return null;
  const bridge =
    typeof candidate.exec === 'function' || typeof candidate.execBytes === 'function'
      ? candidate
      : candidate.shared &&
          (typeof candidate.shared.exec === 'function' ||
            typeof candidate.shared.execBytes === 'function')
        ? candidate.shared
        : null;
  if (!bridge) return null;
  if (typeof bridge.execBytes === 'function' && !bridge.context && !resolveAndroidContext()) {
    return null;
  }
  return bridge;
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

export function resolveLinuxBatchBridge(): MasonBatchLinuxBridge | null {
  const env = getLinuxEnv();
  const candidate = env.__nsMasonLinuxBatch ?? env.MasonLinuxBatchBridge;
  if (!candidate || typeof candidate.exec !== 'function' || candidate.isDestroyed === true) {
    return null;
  }
  return candidate;
}

export function resolveIOSBatchBridge(): MasonBatchIOSBridge | null {
  const env = getIOSEnv();
  const raw = env.__nsMasonIOSBatch ?? env.NsMasonBatchIOS ?? env.MasonBatchExecutor;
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
