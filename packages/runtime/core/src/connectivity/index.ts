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
let activeProvider: ConnectivityProvider = defaultProvider;

export function setConnectivityProvider(
  provider: ConnectivityProvider | undefined,
): void {
  activeProvider.stopMonitoring();
  activeProvider = provider ?? defaultProvider;
}

export function getConnectivityProvider(): ConnectivityProvider {
  return activeProvider;
}

export function setConnectionType(next: ConnectionTypeValue): void {
  defaultProvider.setConnectionType(next);
}

export function resetConnectivity(): void {
  activeProvider.stopMonitoring();
  defaultProvider.reset();
  activeProvider = defaultProvider;
}

export function getConnectionType(): ConnectionTypeValue {
  return activeProvider.getConnectionType();
}

export function startMonitoring(
  connectionTypeChangedCallback: ConnectionTypeChangedCallback,
): void {
  if (typeof connectionTypeChangedCallback !== 'function') {
    throw new TypeError('startMonitoring requires a callback function.');
  }
  activeProvider.startMonitoring(connectionTypeChangedCallback);
}

export function stopMonitoring(): void {
  activeProvider.stopMonitoring();
}

export const Connectivity = {
  connectionType,
  getConnectionType,
  startMonitoring,
  stopMonitoring,
  setConnectivityProvider,
  getConnectivityProvider,
  setConnectionType,
  resetConnectivity,
} as const;
