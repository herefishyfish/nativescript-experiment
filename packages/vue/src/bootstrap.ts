import type { App, Component } from '@vue/runtime-core';
import { getDefaultLayoutBackendId, setDefaultLayoutBackend } from '@ns-experiment/kernel';
import {
  logVerify,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  resolveIosRuntime,
  syncIosWireManifest,
  verifyNativeNapiFlush,
} from '@ns-experiment/host';
import type { NsVueElement } from './renderer.js';
import {
  createNsVueHostContext,
  type CreateNsVueHostContextOptions,
  type NsVueHostContext,
} from './runtime.js';

export const VERIFY_TAG = 'NS_EXPERIMENT_VUE_ANDROID';
export const VERIFY_TAG_IOS = 'NS_EXPERIMENT_VUE_IOS';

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

/** Idiomatic NativeScript Vue 3 entry point hiding kernel, MasonKit, N-API, and native plumbing. */
export function runNativeScriptVueApp(
  rootComponent: Component,
  options: RunNativeScriptVueAppOptions = {},
): NsVueHostContext | null {
  const androidRuntime = resolveAndroidRuntime(
    options.hostContext?.androidRuntime ?? options.androidRuntime,
  );
  const iosRuntime = androidRuntime
    ? null
    : resolveIosRuntime(options.hostContext?.iosRuntime ?? options.iosRuntime);
  if (!androidRuntime && !iosRuntime && !options.headless && !options.hostContext) return null;

  if (options.backend !== undefined) {
    const resolvedBackendId = setDefaultLayoutBackend(options.backend, androidRuntime);
    if (iosRuntime && typeof iosRuntime.setDefaultBackend === 'function') {
      iosRuntime.setDefaultBackend(resolvedBackendId);
    }
  }

  const verifyTag = iosRuntime ? VERIFY_TAG_IOS : VERIFY_TAG;
  const activeRuntime = androidRuntime ?? iosRuntime;
  const registeredBackends = readRegisteredBackendNames(activeRuntime);
  if (androidRuntime && !options.hostContext) {
    const napiOk = androidRuntime.installNapiBindings();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      verifyTag,
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  } else if (iosRuntime && !options.hostContext) {
    const napiOk = iosRuntime.installNapiBindings();
    syncIosWireManifest(iosRuntime);
    const defaultBackendId = iosRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      verifyTag,
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  }

  const hostContext =
    options.hostContext ??
    createNsVueHostContext({ ...options, backend: undefined, androidRuntime, iosRuntime });
  lastBootstrappedContext = hostContext;

  try {
    hostContext.mount(rootComponent, options.props, options.configureApp);

    if (activeRuntime) {
      const rootRect = hostContext.getRect(hostContext.root.id);
      const nodeCount = hostContext.getActiveNodeCount();
      const mountOk =
        rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && activeRuntime.verifyRenderedTree();
      const backendLabel = hostContext.isNativeNapiBackend
        ? registeredBackends.length > 0
          ? `napi-${registeredBackends.join('+')}`
          : 'napi-native'
        : 'js-fallback';

      logVerify(
        verifyTag,
        `${mountOk ? 'PASS' : 'FAIL'} vue_mount backend=${backendLabel} root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} nodes=${nodeCount} drained=${hostContext.totalFlushed} flushUs=${hostContext.lastFlushUs}`,
        !mountOk,
      );

      const beforeCount = hostContext.flushCount;
      hostContext.flush();
      const flushOk = hostContext.flushCount > beforeCount && hostContext.totalFlushed > 0;
      logVerify(
        verifyTag,
        `${flushOk ? 'PASS' : 'FAIL'} vue_reactive_flush flushCount=${hostContext.flushCount} totalDrained=${hostContext.totalFlushed} flushUs=${hostContext.lastFlushUs}`,
        !flushOk,
      );

      const napiFlushOk = verifyNativeNapiFlush(hostContext.nativeAddon);
      const nativeTreeOk = activeRuntime.verifyRenderedTree() && napiFlushOk;
      activeRuntime.emitVerificationLog(verifyTag);
      logVerify(
        verifyTag,
        `${nativeTreeOk ? 'PASS' : 'FAIL'} native_render_tree nodes=${nodeCount} backends=[${registeredBackends.join(',')}] napi=${hostContext.nativeAddon !== null} napi_ui=${hostContext.isNativeNapiBackend} napi_flush=${napiFlushOk}`,
        !nativeTreeOk,
      );
      logVerify(
        verifyTag,
        `${mountOk && flushOk && nativeTreeOk ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`,
        !(mountOk && flushOk && nativeTreeOk),
      );
    }

    return hostContext;
  } catch (err) {
    logVerify(
      verifyTag,
      `FAIL bootstrap_error ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
      true,
    );
    throw err;
  }
}
