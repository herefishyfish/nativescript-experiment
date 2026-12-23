import { Dialogs } from '@nativescript/angular';
import type { CanDeactivateFn } from '@angular/router';

export interface HasUnsavedDraft {
  hasUnsavedDraft(): boolean;
  getDraftSummary?(): string;
}

/**
 * Real Angular Router `canDeactivate` guard wired to `@ns-experiment/core` `Dialogs.confirm`.
 * Triggered both on in-app navigation AND on Android hardware/gesture Back press.
 */
export const unsavedIssueDraftGuard: CanDeactivateFn<HasUnsavedDraft> = async (component) => {
  if (!component || typeof component.hasUnsavedDraft !== 'function') {
    return true;
  }
  if (!component.hasUnsavedDraft()) {
    return true;
  }
  const detail = component.getDraftSummary?.();
  return Dialogs.confirm({
    title: 'Discard Issue Draft?',
    message: detail
      ? `You have unsaved changes (${detail}). Discard this draft and leave?`
      : 'You have unsaved changes in this issue draft. Discard and leave?',
    okButtonText: 'Discard',
    cancelButtonText: 'Keep Editing',
  });
};
