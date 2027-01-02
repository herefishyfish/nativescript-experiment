import type { App, Component } from '@vue/runtime-core';
import { getActiveWireRegistry, getDefaultLayoutBackendId, setDefaultLayoutBackend } from '@ns-experiment/kernel';
import {
  logVerify,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  verifyNativeNapiFlush,
} from '@ns-experiment/host';
import type { NsVueElement } from './renderer.js';
import {
  createNsVueHostContext,
  type CreateNsVueHostContextOptions,
  type NsVueHostContext,
} from './runtime.js';

export const VERIFY_TAG = 'NS_EXPERIMENT_VUE_ANDROID';

let lastBootstrappedContext: NsVueHostContext | null = null;

export function getActiveNsVueHostContext(): NsVueHostContext | null {
  return lastBootstrappedContext;
}

export interface RunNativeScriptVueAppOptions extends CreateNsVueHostContextOptions {
  hostContext?: NsVueHostContext | undefined;
  props?: Record<string, unknown> | undefined;
  configureApp?: ((app: App<NsVueElement>, host: NsVueHostContext) => void) | undefined;
  headless?: boolean | undefined;
}

/** Idiomatic NativeScript Vue 3 entry point hiding kernel, MasonKit, N-API, and Android plumbing. */
export function runNativeScriptVueApp(
  rootComponent: Component,
  options: RunNativeScriptVueAppOptions = {},
): NsVueHostContext | null {
  const explicitDriver = options.hostContext?.driver ?? options.driver ?? null;

  if (explicitDriver) {
    if (!options.hostContext && getActiveWireRegistry() === null) {
      explicitDriver.syncWireRegistry?.();
    }
    const hostContext =
      options.hostContext ??
      createNsVueHostContext({ ...options, driver: explicitDriver });
    lastBootstrappedContext = hostContext;
    hostContext.mount(rootComponent, options.props, options.configureApp);
    return hostContext;
  }

  const androidRuntime = resolveAndroidRuntime(
    options.hostContext?.androidRuntime ?? options.androidRuntime,
  );
  if (!androidRuntime && !options.headless && !options.hostContext) return null;

  if (options.backend !== undefined) setDefaultLayoutBackend(options.backend, androidRuntime);

  const registeredBackends = readRegisteredBackendNames(androidRuntime);
  if (androidRuntime && !options.hostContext) {
    const napiOk = androidRuntime.installNapiBindings();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      VERIFY_TAG,
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  }

  const hostContext =
    options.hostContext ??
    createNsVueHostContext({ ...options, backend: undefined, androidRuntime });
  lastBootstrappedContext = hostContext;

  try {
    hostContext.mount(rootComponent, options.props, options.configureApp);

    if (androidRuntime) {
      const rootRect = hostContext.getRect(hostContext.root.id);
      const nodeCount = hostContext.getActiveNodeCount();
      const mountOk =
        rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && androidRuntime.verifyRenderedTree();
      const backendLabel = hostContext.isNativeNapiBackend
        ? registeredBackends.length > 0
          ? `napi-${registeredBackends.join('+')}`
          : 'napi-native'
        : 'js-fallback';

      logVerify(
        VERIFY_TAG,
        `${mountOk ? 'PASS' : 'FAIL'} vue_mount backend=${backendLabel} root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} nodes=${nodeCount} drained=${hostContext.totalFlushed} flushUs=${hostContext.lastFlushUs}`,
        !mountOk,
      );

      const beforeCount = hostContext.flushCount;
      hostContext.flush();
      const flushOk = hostContext.flushCount > beforeCount && hostContext.totalFlushed > 0;
      logVerify(
        VERIFY_TAG,
        `${flushOk ? 'PASS' : 'FAIL'} vue_reactive_flush flushCount=${hostContext.flushCount} totalDrained=${hostContext.totalFlushed} flushUs=${hostContext.lastFlushUs}`,
        !flushOk,
      );

      const napiFlushOk = verifyNativeNapiFlush(hostContext.nativeAddon);
      const nativeTreeOk = androidRuntime.verifyRenderedTree() && napiFlushOk;
      androidRuntime.emitVerificationLog(VERIFY_TAG);
      logVerify(
        VERIFY_TAG,
        `${nativeTreeOk ? 'PASS' : 'FAIL'} native_render_tree nodes=${nodeCount} backends=[${registeredBackends.join(',')}] napi=${hostContext.nativeAddon !== null} napi_ui=${hostContext.isNativeNapiBackend} napi_flush=${napiFlushOk}`,
        !nativeTreeOk,
      );
      logVerify(
        VERIFY_TAG,
        `${mountOk && flushOk && nativeTreeOk ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`,
        !(mountOk && flushOk && nativeTreeOk),
      );
    }

    return hostContext;
  } catch (err) {
    logVerify(
      VERIFY_TAG,
      `FAIL bootstrap_error ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
      true,
    );
    throw err;
  }
}
