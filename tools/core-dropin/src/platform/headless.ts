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

export const headlessPlatformDriver: DropinPlatformDriver = {
  id: 'headless',
  isActive(): boolean {
    return true;
  },
  init(): void {
    // Headless runtime requires no native platform slot initialization.
  },
  run(normalized: ApplicationRunEntry): void {
    originalApplicationRun(normalized);
  },
  resetRootView(entry?: string | ApplicationRunEntry): unknown {
    return originalApplicationResetRootView(entry);
  },
};
