import * as TKUnit from '../tk-unit';
import {
  Application,
  Device,
  platformNames,
  resetPlatformInfo,
  setPlatformInfo,
} from '@ns-experiment/core';

export function setUp() {
  Application.reset();
  resetPlatformInfo();
}

export function tearDown() {
  Application.reset();
  resetPlatformInfo();
}

export function testInitialized() {
  setPlatformInfo({ device: { os: platformNames.android } });
  Application.setPlatformHost('android', { platform: 'android', context: {} });
  if (Device.os === platformNames.android) {
    TKUnit.assert(Application.android, 'Application android host not properly initialized');
  }

  setPlatformInfo({ device: { os: platformNames.ios } });
  Application.setPlatformHost('ios', { platform: 'ios', nativeApp: {} });
  if (Device.os === platformNames.ios) {
    TKUnit.assert(Application.ios, 'Application ios host not properly initialized');
  }
}

export function testDisplayedEvent() {
  let isDisplayedEventFired = false;
  Application.on(Application.displayedEvent, () => {
    isDisplayedEventFired = true;
  });
  Application.run({ moduleName: 'app-root' });
  TKUnit.assert(isDisplayedEventFired, 'application.displayedEvent not fired');
}

export function testOrientation() {
  TKUnit.assert(Application.orientation(), 'Orientation not initialized.');
  let observed: string | undefined;
  Application.on(Application.orientationChangedEvent, (args) => {
    observed = (args as { newValue?: string }).newValue;
  });
  Application.setOrientation('landscape');
  TKUnit.assertEqual(Application.orientation(), 'landscape');
  TKUnit.assertEqual(observed, 'landscape');
}

export function testSystemAppearanceAndLifecycle() {
  const seen: string[] = [];
  Application.on(Application.suspendEvent, () => seen.push('suspend'));
  Application.on(Application.resumeEvent, () => seen.push('resume'));
  Application.on(Application.systemAppearanceChangedEvent, (args) => {
    seen.push(`appearance:${(args as { newValue?: string }).newValue}`);
  });

  Application.notify({ eventName: Application.suspendEvent, object: Application });
  Application.notify({ eventName: Application.resumeEvent, object: Application });
  Application.setSystemAppearance('dark');

  TKUnit.assertArrayMatches(seen, ['suspend', 'resume', 'appearance:dark']);
}
