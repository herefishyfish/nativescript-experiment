/**
 * Headless / test fallback `DropinPlatformDriver` for `Application.run` and
 * `Application.resetRootView` in `tools/core-dropin`.
 */

import { Application, type ApplicationRunEntry } from '@ns-experiment/core/application';
import type { DropinPlatformDriver } from './driver.js';

export type HeadlessRunFn = (entry?: string | ApplicationRunEntry) => void;
export type HeadlessResetRootViewFn = (entry?: string | ApplicationRunEntry) => unknown;

const originalApplicationRun: HeadlessRunFn = Application.run.bind(Application);
const originalApplicationResetRootView: HeadlessResetRootViewFn =
  Application.resetRootView.bind(Application);

export function runHeadlessApplication(
  originalRun: HeadlessRunFn,
  normalized: ApplicationRunEntry,
): void {
  originalRun(normalized);
}

export function resetHeadlessRootView(
  originalResetRootView: HeadlessResetRootViewFn,
  entry?: string | ApplicationRunEntry,
): unknown {
  return originalResetRootView(entry);
}

export const headlessPlatformDriver: DropinPlatformDriver = {
  id: 'headless',
  isActive(): boolean {
    return true;
  },
  init(): void {
    // Headless runtime requires no native platform slot initialization.
  },
  run(normalized: ApplicationRunEntry): void {
    runHeadlessApplication(originalApplicationRun, normalized);
  },
  resetRootView(entry?: string | ApplicationRunEntry): unknown {
    return resetHeadlessRootView(originalApplicationResetRootView, entry);
  },
};
