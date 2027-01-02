export const connectionType = {
  none: 0,
  wifi: 1,
  mobile: 2,
  ethernet: 3,
  bluetooth: 4,
  vpn: 5,
} as const;

export type ConnectionTypeValue =
  (typeof connectionType)[keyof typeof connectionType];

export type ConnectionTypeChangedCallback = (
  newConnectionType: ConnectionTypeValue,
) => void;

export interface ConnectivityProvider {
  getConnectionType(): ConnectionTypeValue;
  startMonitoring(callback: ConnectionTypeChangedCallback): void;
  stopMonitoring(): void;
}

function isConnectivityProvider(value: unknown): value is ConnectivityProvider {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    typeof rec['getConnectionType'] === 'function' &&
    typeof rec['startMonitoring'] === 'function' &&
    typeof rec['stopMonitoring'] === 'function'
  );
}

function getGlobalConnectivityProvider(): ConnectivityProvider | null {
  const raw: unknown = Reflect.get(globalThis, '__nsConnectivity');
  return isConnectivityProvider(raw) ? raw : null;
}

class DefaultConnectivityProvider implements ConnectivityProvider {
  private _current: ConnectionTypeValue = connectionType.wifi;
  private _callback: ConnectionTypeChangedCallback | undefined;

  getConnectionType(): ConnectionTypeValue {
    return this._current;
  }

  setConnectionType(next: ConnectionTypeValue): void {
    if (this._current === next) {
      return;
    }
    this._current = next;
    this._callback?.(next);
  }

  startMonitoring(callback: ConnectionTypeChangedCallback): void {
    this._callback = callback;
  }

  stopMonitoring(): void {
    this._callback = undefined;
  }

  reset(): void {
    this._current = connectionType.wifi;
    this._callback = undefined;
  }
}

const defaultProvider = new DefaultConnectivityProvider();
let customProvider: ConnectivityProvider | null = null;
let platformProvider: ConnectivityProvider | null = null;
let monitoredProvider: ConnectivityProvider | null = null;

function resolveProvider(): ConnectivityProvider {
  if (customProvider !== null) {
    return customProvider;
  }
  if (platformProvider !== null) {
    return platformProvider;
  }
  const globalBridge = getGlobalConnectivityProvider();
  if (globalBridge !== null) {
    return globalBridge;
  }
  return defaultProvider;
}

function stopActiveMonitoring(): void {
  const current = monitoredProvider ?? resolveProvider();
  monitoredProvider = null;
  current.stopMonitoring();
}

/**
 * Registers a native OS connectivity provider (called by platform packages such as
 * `@ns-experiment/core-{android,ios,windows,linux}`). Checked platform-first unless
 * an explicit override is installed via `setConnectivityProvider(...)`.
 */
export function registerPlatformConnectivityProvider(
  provider: ConnectivityProvider | null,
): void {
  if (customProvider === null) {
    stopActiveMonitoring();
  }
  platformProvider = provider;
}

export function getPlatformConnectivityProvider(): ConnectivityProvider | null {
  return platformProvider;
}

export function setConnectivityProvider(
  provider: ConnectivityProvider | undefined,
): void {
  stopActiveMonitoring();
  customProvider = provider ?? null;
}

export function getConnectivityProvider(): ConnectivityProvider {
  return resolveProvider();
}

export function setConnectionType(next: ConnectionTypeValue): void {
  defaultProvider.setConnectionType(next);
}

export function resetConnectivity(): void {
  stopActiveMonitoring();
  defaultProvider.reset();
  customProvider = null;
  platformProvider = null;
}

export function getConnectionType(): ConnectionTypeValue {
  return resolveProvider().getConnectionType();
}

export function startMonitoring(
  connectionTypeChangedCallback: ConnectionTypeChangedCallback,
): void {
  if (typeof connectionTypeChangedCallback !== 'function') {
    throw new TypeError('startMonitoring requires a callback function.');
  }
  const provider = resolveProvider();
  if (monitoredProvider !== null && monitoredProvider !== provider) {
    monitoredProvider.stopMonitoring();
  }
  monitoredProvider = provider;
  provider.startMonitoring(connectionTypeChangedCallback);
}

export function stopMonitoring(): void {
  stopActiveMonitoring();
}

export const Connectivity = {
  connectionType,
  getConnectionType,
  startMonitoring,
  stopMonitoring,
  registerPlatformConnectivityProvider,
  getPlatformConnectivityProvider,
  setConnectivityProvider,
  getConnectivityProvider,
  setConnectionType,
  resetConnectivity,
} as const;
