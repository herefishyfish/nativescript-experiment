/**
 * Headless / test fallback handlers for `Application.run` and
 * `Application.resetRootView` in `tools/core-dropin`.
 */

import type { ApplicationRunEntry } from '@ns-experiment/core/application';

export type HeadlessRunFn = (entry?: string | ApplicationRunEntry) => void;
export type HeadlessResetRootViewFn = (entry?: string | ApplicationRunEntry) => unknown;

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
