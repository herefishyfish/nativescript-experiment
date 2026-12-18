// Unmodified legacy suite from @nativescript/core: apps/automated/src/connectivity/connectivity-tests.ts
// >> connectivity-require
import * as connectivity from '@nativescript/core/connectivity';
// << connectivity-require

export const test_DummyTestForSnippetOnly0 = function () {
  // >> connectivity-type
  const connectionType = connectivity.getConnectionType();
  switch (connectionType) {
    case connectivity.connectionType.none:
      break;
    case connectivity.connectionType.wifi:
      break;
    case connectivity.connectionType.mobile:
      break;
  }
  // << connectivity-type
};

export const test_DummyTestForSnippetOnly1 = function () {
  // >> connectivity-monitoring
  connectivity.startMonitoring(function onConnectionTypeChanged(newConnectionType: number) {
    switch (newConnectionType) {
      case connectivity.connectionType.none:
        break;
      case connectivity.connectionType.wifi:
        break;
      case connectivity.connectionType.mobile:
        break;
    }
  });
  connectivity.stopMonitoring();
  // << connectivity-monitoring
};
