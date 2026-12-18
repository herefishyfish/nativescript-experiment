/**
 * `@nativescript/core`-compatible `Placeholder` view with `creatingViewEvent`.
 *
 * Allows callers to supply an arbitrary native view handle via `args.view` in the
 * `creatingView` event handler, or remain `undefined` without crashing when no
 * listener is attached.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import type { EventData } from '../observable.js';
import { View } from '../view.js';

ensureViewBaseBindingSupport();

export interface CreateViewEventData extends EventData {
  view: unknown;
  context: unknown;
}

export class Placeholder extends View {
  static readonly creatingViewEvent = 'creatingView';

  override createNativeView(): unknown {
    const args: CreateViewEventData = {
      eventName: Placeholder.creatingViewEvent,
      object: this,
      view: undefined,
      context: this._context,
    };
    this.notify(args);
    return args.view;
  }
}
