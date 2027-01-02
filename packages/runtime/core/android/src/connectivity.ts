import {
  connectionType,
  type ConnectionTypeChangedCallback,
  type ConnectionTypeValue,
  type ConnectivityProvider,
} from '@ns-experiment/core';
import {
  isObjectOrFunction,
  readCoreNamespaceMember,
  readProperty,
  resolveAndroidContext,
  type AndroidCoreGlobalScope,
} from './globals.js';

export const ANDROID_CONNECTIVITY_BRIDGE_CLASS =
  'org.nativescript.experiment.core.NsAndroidConnectivityBridge' as const;

export interface AndroidConnectivityCallbackImpl {
  onConnectionTypeChanged(connectionType: number): void;
}

export interface AndroidConnectivityCallbackCtor {
  new (impl: AndroidConnectivityCallbackImpl): unknown;
}

/**
 * TypeScript mirror of `org.nativescript.experiment.core.NsAndroidConnectivityBridge`.
 */
export interface AndroidConnectivityBridge {
  getConnectionType(context: unknown): number;
  startMonitoring(context: unknown, callback: unknown): boolean | void;
  stopMonitoring(): void;
}

export interface AndroidConnectivityOptions {
  bridge?: AndroidConnectivityBridge | undefined;
  context?: unknown;
  scope?: AndroidCoreGlobalScope | typeof globalThis | undefined;
}

export function isAndroidConnectivityBridge(value: unknown): value is AndroidConnectivityBridge {
  if (!isObjectOrFunction(value)) {
    return false;
  }
  return (
    typeof readProperty(value, 'getConnectionType') === 'function' &&
    typeof readProperty(value, 'startMonitoring') === 'function' &&
    typeof readProperty(value, 'stopMonitoring') === 'function'
  );
}

export function resolveAndroidConnectivityBridge(
  scope: AndroidCoreGlobalScope | typeof globalThis = globalThis,
): AndroidConnectivityBridge | undefined {
  const overrideCandidate = readProperty(scope, '__nsAndroidConnectivityBridge');
  if (isAndroidConnectivityBridge(overrideCandidate)) {
    return overrideCandidate;
  }
  const liveBridge = readCoreNamespaceMember(scope, 'NsAndroidConnectivityBridge');
  return isAndroidConnectivityBridge(liveBridge) ? liveBridge : undefined;
}

export function toConnectionTypeValue(raw: number): ConnectionTypeValue {
  switch (Math.trunc(Number(raw))) {
    case connectionType.wifi:
      return connectionType.wifi;
    case connectionType.mobile:
      return connectionType.mobile;
    case connectionType.ethernet:
      return connectionType.ethernet;
    case connectionType.bluetooth:
      return connectionType.bluetooth;
    case connectionType.vpn:
      return connectionType.vpn;
    default:
      return connectionType.none;
  }
}

function resolveCallbackCtor(
  scope: AndroidCoreGlobalScope | typeof globalThis,
): AndroidConnectivityCallbackCtor | undefined {
  const raw = readCoreNamespaceMember(scope, 'NsConnectivityCallback');
  return typeof raw === 'function' ? (raw as AndroidConnectivityCallbackCtor) : undefined;
}

export function createAndroidConnectivityProvider(
  options: AndroidConnectivityOptions = {},
): ConnectivityProvider | undefined {
  const scope = options.scope ?? globalThis;
  const bridge = options.bridge ?? resolveAndroidConnectivityBridge(scope);
  if (!bridge) {
    return undefined;
  }

  const getContext = (): unknown => resolveAndroidContext(scope, options.context);

  return {
    getConnectionType(): ConnectionTypeValue {
      try {
        return toConnectionTypeValue(bridge.getConnectionType(getContext()));
      } catch {
        return connectionType.none;
      }
    },

    startMonitoring(callback: ConnectionTypeChangedCallback): void {
      if (typeof callback !== 'function') {
        throw new TypeError('startMonitoring requires a callback function.');
      }
      const impl: AndroidConnectivityCallbackImpl = {
        onConnectionTypeChanged(nextType: number): void {
          callback(toConnectionTypeValue(nextType));
        },
      };
      const CallbackCtor = resolveCallbackCtor(scope);
      const nativeCallback = CallbackCtor ? new CallbackCtor(impl) : impl;
      bridge.startMonitoring(getContext(), nativeCallback);
    },

    stopMonitoring(): void {
      bridge.stopMonitoring();
    },
  };
}
