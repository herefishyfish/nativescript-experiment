/**
 * Open/Closed platform lifecycle driver contract & registry for `tools/core-dropin`.
 *
 * Adding a new target platform requires only implementing `DropinPlatformDriver`
 * and registering it via `registerPlatformDriver(...)` — zero edits to `index.ts`.
 */

import type { ApplicationRunEntry } from '@ns-experiment/core/application';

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

export function resolveActivePlatformDriver(): DropinPlatformDriver {
  for (let i = 0; i < registeredDrivers.length; i++) {
    const driver = registeredDrivers[i]!;
    if (driver.isActive()) {
      return driver;
    }
  }
  if (fallbackDriver !== null) {
    return fallbackDriver;
  }
  throw new Error('No DropinPlatformDriver is registered.');
}

export function resolveResetPlatformDriver(): DropinPlatformDriver {
  for (let i = 0; i < registeredDrivers.length; i++) {
    const driver = registeredDrivers[i]!;
    const canReset = driver.canResetRootView ? driver.canResetRootView() : driver.isActive();
    if (canReset) {
      return driver;
    }
  }
  if (fallbackDriver !== null) {
    return fallbackDriver;
  }
  throw new Error('No DropinPlatformDriver is registered.');
}

export function initActivePlatformDriver(): DropinPlatformDriver {
  const active = resolveActivePlatformDriver();
  active.init();
  return active;
}
