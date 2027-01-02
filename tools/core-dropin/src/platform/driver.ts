/**
 * Open/Closed platform lifecycle driver contract & registry for `tools/core-dropin`.
 *
 * Adding a new target platform requires only implementing `DropinPlatformDriver`
 * and registering it via `registerPlatformDriver(...)` — zero edits to `index.ts`.
 */

import type { ApplicationRunEntry } from '@ns-experiment/core/application';

export type AndroidSuperFn = (...args: unknown[]) => unknown;

export interface AndroidActivityCallbacks {
  onCreate(
    activity: unknown,
    savedInstanceState: unknown,
    intent: unknown,
    superFunc: AndroidSuperFn,
  ): void;
  onNewIntent(
    activity: unknown,
    intent: unknown,
    superSetIntentFunc: AndroidSuperFn,
    superFunc: AndroidSuperFn,
  ): void;
  onSaveInstanceState(activity: unknown, outState: unknown, superFunc: AndroidSuperFn): void;
  onStart(activity: unknown, superFunc: AndroidSuperFn): void;
  onPause?(activity: unknown, superFunc: AndroidSuperFn): void;
  onStop(activity: unknown, superFunc: AndroidSuperFn): void;
  onPostResume(activity: unknown, superFunc: AndroidSuperFn): void;
  onDestroy(activity: unknown, superFunc: AndroidSuperFn): void;
  onBackPressed(activity: unknown, superFunc: AndroidSuperFn): void;
  onRequestPermissionsResult(
    activity: unknown,
    requestCode: number,
    permissions: unknown,
    grantResults: unknown,
    superFunc?: AndroidSuperFn,
  ): void;
  onActivityResult(
    activity: unknown,
    requestCode: number,
    resultCode: number,
    data: unknown,
    superFunc: AndroidSuperFn,
  ): void;
  resetActivityContent(activity: unknown): void;
  getRootView(): unknown;
}

export type ActivityCallbacksInstaller = (activity: unknown) => void;

export interface DropinPlatformDriver {
  readonly id: string;
  isActive(): boolean;
  canResetRootView?(): boolean;
  init(): void;
  run(entry: ApplicationRunEntry): void;
  resetRootView(entry?: string | ApplicationRunEntry): unknown;
}

const registeredDrivers: DropinPlatformDriver[] = [];
let fallbackDriver: DropinPlatformDriver | null = null;
let activityCallbacksInstaller: ActivityCallbacksInstaller | null = null;

export function registerActivityCallbacksInstaller(installer: ActivityCallbacksInstaller): void {
  activityCallbacksInstaller = installer;
}

export function setActivityCallbacks(activity: unknown): void {
  if (activityCallbacksInstaller === null) {
    throw new Error('No DropinPlatformDriver activity callbacks installer is registered.');
  }
  activityCallbacksInstaller(activity);
}

export function registerPlatformDriver(driver: DropinPlatformDriver): void {
  const existingIdx = registeredDrivers.findIndex((d) => d.id === driver.id);
  if (existingIdx !== -1) {
    registeredDrivers[existingIdx] = driver;
    return;
  }
  registeredDrivers.push(driver);
}

export function registerFallbackPlatformDriver(driver: DropinPlatformDriver): void {
  fallbackDriver = driver;
}

export function getRegisteredPlatformDrivers(): readonly DropinPlatformDriver[] {
  return registeredDrivers;
}

function findRegisteredDriver(
  predicate: (driver: DropinPlatformDriver) => boolean,
): DropinPlatformDriver {
  for (let i = 0; i < registeredDrivers.length; i++) {
    const driver = registeredDrivers[i]!;
    if (predicate(driver)) {
      return driver;
    }
  }
  if (fallbackDriver !== null) {
    return fallbackDriver;
  }
  throw new Error('No DropinPlatformDriver is registered.');
}

export function resolveActivePlatformDriver(): DropinPlatformDriver {
  return findRegisteredDriver((driver) => driver.isActive());
}

export function resolveResetPlatformDriver(): DropinPlatformDriver {
  return findRegisteredDriver((driver) =>
    driver.canResetRootView ? driver.canResetRootView() : driver.isActive(),
  );
}

export function initActivePlatformDriver(): DropinPlatformDriver {
  const active = resolveActivePlatformDriver();
  active.init();
  return active;
}
