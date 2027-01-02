/**
 * `@nativescript/core/ui/gestures`-compatible gesture types, enums, event data
 * interfaces, `toString`/`fromString` converters, `GesturesObserver`, `observe`,
 * and `View` gesture observer wiring (`getGestureObservers`, `observe`, comma-
 * separated event/gesture registration on `View.prototype`).
 *
 * Thin barrel re-exporting focused submodules under `./gestures/`.
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import type { GesturesObserver } from './gestures/observer.js';
import type { GestureEventData, GestureTypes } from './gestures/types.js';
import { ensureViewGestureSupport } from './gestures/view-wiring.js';

export {
  GestureEvents,
  GestureStateTypes,
  GestureTypes,
  SwipeDirection,
  TouchAction,
  fromString,
  toString,
  type GestureEventData,
  type GestureEventDataWithState,
  type GesturesObserverDefinition,
  type PanGestureEventData,
  type PinchGestureEventData,
  type Pointer,
  type RotationGestureEventData,
  type SwipeGestureEventData,
  type TapGestureEventData,
  type TouchGestureEventData,
} from './gestures/types.js';

export {
  GesturesObserver,
  GesturesObserverBase,
  observe,
} from './gestures/observer.js';

export { ensureViewGestureSupport } from './gestures/view-wiring.js';

ensureViewGestureSupport();

declare module './view.js' {
  interface View {
    getGestureObservers(type: GestureTypes): Array<GesturesObserver> | undefined;
    observe(
      type: GestureTypes,
      callback: (args: GestureEventData) => void,
      thisArg?: unknown,
    ): void;
  }
}
