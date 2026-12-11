import * as TKUnit from '../tk-unit';
import {
  Device,
  DeviceType,
  Screen,
  isAndroid,
  isDesktop,
  isIOS,
  isLinux,
  isMacOS,
  isMobile,
  isWindows,
  platformNames,
  resetPlatformInfo,
  setPlatformInfo,
} from '@ns-experiment/core';

export function tearDown() {
  resetPlatformInfo();
}

export function test_platform_flags() {
  setPlatformInfo({ device: { os: platformNames.android, deviceType: DeviceType.Phone } });
  TKUnit.assertEqual(Device.os, 'Android');
  TKUnit.assertTrue(isAndroid);
  TKUnit.assertTrue(isMobile);
  TKUnit.assertFalse(isIOS);

  setPlatformInfo({ device: { os: platformNames.ios, deviceType: DeviceType.Phone } });
  TKUnit.assertEqual(Device.os, 'iOS');
  TKUnit.assertTrue(isIOS);
  TKUnit.assertTrue(isMobile);

  setPlatformInfo({ device: { os: platformNames.macos, deviceType: DeviceType.Desktop } });
  TKUnit.assertTrue(isMacOS);
  TKUnit.assertTrue(isDesktop);

  setPlatformInfo({ device: { os: platformNames.windows, deviceType: DeviceType.Desktop } });
  TKUnit.assertTrue(isWindows);
  TKUnit.assertTrue(isDesktop);

  setPlatformInfo({ device: { os: platformNames.linux, deviceType: DeviceType.Desktop } });
  TKUnit.assertTrue(isLinux);
  TKUnit.assertTrue(isDesktop);
}

export function test_device_screen() {
  TKUnit.assert(Device.model, 'Device model not initialized.');
  TKUnit.assert(Device.manufacturer, 'Device manufacturer not initialized.');
  TKUnit.assert(Device.deviceType, 'Device type not initialized.');
  TKUnit.assert(Device.uuid, 'Device UUID not initialized.');
  TKUnit.assert(Device.language, 'Preferred language not initialized.');
  TKUnit.assert(Device.region, 'Preferred region not initialized.');
  TKUnit.assert(Device.os, 'OS not initialized.');
  TKUnit.assert(Device.osVersion, 'OS version not initialized.');
  TKUnit.assert(Device.sdkVersion, 'SDK version not initialized.');

  setPlatformInfo({ screen: { widthPixels: 1200, heightPixels: 2400, scale: 3 } });
  TKUnit.assertEqual(Screen.mainScreen.widthPixels, 1200);
  TKUnit.assertEqual(Screen.mainScreen.heightPixels, 2400);
  TKUnit.assertEqual(Screen.mainScreen.scale, 3);
  TKUnit.assertEqual(Screen.mainScreen.widthDIPs, 400);
  TKUnit.assertEqual(Screen.mainScreen.heightDIPs, 800);
}
