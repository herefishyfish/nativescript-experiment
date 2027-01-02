/**
 * Built-in platform driver registrations for `tools/core-dropin`.
 *
 * Keeps `src/index.ts` closed to modification when adding new target hosts.
 */

import { androidPlatformDriver } from './android.js';
import { registerFallbackPlatformDriver, registerPlatformDriver } from './driver.js';
import { headlessPlatformDriver } from './headless.js';
import { applePlatformDriver } from './ios.js';
import { linuxPlatformDriver } from './linux.js';
import { windowsPlatformDriver } from './windows.js';

registerPlatformDriver(androidPlatformDriver);
registerPlatformDriver(windowsPlatformDriver);
registerPlatformDriver(linuxPlatformDriver);
registerPlatformDriver(applePlatformDriver);
registerFallbackPlatformDriver(headlessPlatformDriver);
