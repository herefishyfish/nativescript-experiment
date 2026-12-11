import * as TKUnit from '../tk-unit';
import {
  connectionType,
  getConnectionType,
  resetConnectivity,
  setConnectionType,
  setConnectivityProvider,
  startMonitoring,
  stopMonitoring,
  type ConnectionTypeValue,
} from '@ns-experiment/core/connectivity';

export function setUp() {
  resetConnectivity();
}

export function tearDown() {
  resetConnectivity();
}

export function test_connectionType_constants() {
  TKUnit.assertEqual(connectionType.none, 0);
  TKUnit.assertEqual(connectionType.wifi, 1);
  TKUnit.assertEqual(connectionType.mobile, 2);
  TKUnit.assertEqual(connectionType.ethernet, 3);
  TKUnit.assertEqual(connectionType.bluetooth, 4);
  TKUnit.assertEqual(connectionType.vpn, 5);
}

export function test_getConnectionType_and_monitoring() {
  const seen: ConnectionTypeValue[] = [];
  startMonitoring((next) => {
    seen.push(next);
  });

  setConnectionType(connectionType.mobile);
  TKUnit.assertEqual(getConnectionType(), connectionType.mobile);
  setConnectionType(connectionType.none);
  TKUnit.assertEqual(getConnectionType(), connectionType.none);

  stopMonitoring();
  setConnectionType(connectionType.wifi);
  TKUnit.assertArrayMatches(seen, [connectionType.mobile, connectionType.none]);
}

export function test_custom_connectivity_provider() {
  let cb: ((t: ConnectionTypeValue) => void) | undefined;
  setConnectivityProvider({
    getConnectionType: () => connectionType.ethernet,
    startMonitoring(listener) {
      cb = listener;
    },
    stopMonitoring() {
      cb = undefined;
    },
  });

  const observed: ConnectionTypeValue[] = [];
  startMonitoring((t) => observed.push(t));
  TKUnit.assertEqual(getConnectionType(), connectionType.ethernet);
  cb?.(connectionType.vpn);
  stopMonitoring();
  TKUnit.assertArrayMatches(observed, [connectionType.vpn]);
}
