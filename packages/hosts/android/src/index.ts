import {
  ANDROID_HOST_WIDGET_OPCODES,
  attachActivityRootContainer,
  createAndroidHostBindings,
  createAndroidPlatformDriver as createHostAndroidPlatformDriver,
  createKernelHostRuntime,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  type AndroidGlobalBindings,
  type AndroidPlatformDriverOptions,
  type AndroidRuntimeBridge,
  type CreateKernelHostRuntimeOptions,
  type KernelHostRuntime,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
} from '@ns-experiment/host';
import { Opcode } from '@ns-experiment/kernel';

export {
  ANDROID_HOST_WIDGET_OPCODES,
  attachActivityRootContainer,
  createAndroidHostBindings,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  type AndroidGlobalBindings,
  type AndroidPlatformDriverOptions,
  type AndroidRuntimeBridge,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
};

/**
 * Canonical Android host wire opcodes supported natively by `packages/hosts/android`'s
 * `NsAndroidRuntime.kt` and `ns_android_napi_bridge.c` (`NS_BATCH_*` 1-call JNI bridge).
 */
export const ANDROID_LAYOUT_WIRE_OPCODES = Object.freeze({
  LAYOUT_SET_F32: Opcode.LAYOUT_SET_F32,
  LAYOUT_SET_I32: Opcode.LAYOUT_SET_I32,
  LAYOUT_SET_EDGES_F32: Opcode.LAYOUT_SET_EDGES_F32,
  LAYOUT_RESET_STYLE: Opcode.LAYOUT_RESET_STYLE,
  LAYOUT_SET_STR: Opcode.LAYOUT_SET_STR,
  APPLY_CSS_BLOCK: Opcode.APPLY_CSS_BLOCK,
});

/**
 * Creates a `PlatformHostDriver` for Android backed by Kotlin `NsAndroidRuntime`
 * (and optional C11 N-API bridge `globalThis.__nsExperimentNativeKernel`).
 *
 * If `androidRuntime` is omitted, automatically resolves `NsAndroidRuntime.getInstance(...)`
 * from Android globals via `resolveAndroidRuntime()`.
 */
export function createAndroidPlatformDriver(
  androidRuntime?: AndroidRuntimeBridge | null,
  options?: AndroidPlatformDriverOptions,
): PlatformHostDriver {
  const resolved = resolveAndroidRuntime(androidRuntime);
  if (!resolved) {
    throw new Error(
      '[@ns-experiment/host-android] No AndroidRuntimeBridge available. ' +
        'Pass an explicit NsAndroidRuntime instance or run inside @nativescript/android.',
    );
  }
  return createHostAndroidPlatformDriver(resolved, options);
}

export interface CreateAndroidKernelHostRuntimeOptions
  extends Omit<CreateKernelHostRuntimeOptions, 'driver'> {
  readonly androidRuntime?: AndroidRuntimeBridge | null | undefined;
  readonly driverOptions?: AndroidPlatformDriverOptions | undefined;
}

/**
 * Convenience helper that creates an Android `PlatformHostDriver` and boots a unified
 * `KernelHostRuntime` on top of it (usable identically across React, Vue, Angular,
 * Solid, XML, and Compat).
 */
export function createAndroidKernelHostRuntime(
  options: CreateAndroidKernelHostRuntimeOptions = {},
): KernelHostRuntime {
  const { androidRuntime, driverOptions, ...rest } = options;
  const driver = createAndroidPlatformDriver(androidRuntime, {
    ...(options.nativeAddon !== undefined ? { nativeAddon: options.nativeAddon } : {}),
    ...driverOptions,
  });
  return createKernelHostRuntime({
    ...rest,
    driver,
  });
}

export {
  ANDROID_HOST_CAPABILITIES,
  ANDROID_MASON_CAPABILITIES,
  HOST_CAPABILITIES,
} from './capabilities.js';
