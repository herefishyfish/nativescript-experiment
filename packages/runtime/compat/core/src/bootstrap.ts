/**
 * Explicit side-effecting bootstrap module for `@ns-experiment/compat`.
 *
 * Installs the 5 global prototype & registry extensions (`bind`, gestures,
 * animations, touch manager, and Mason HTML elements) idempotently.
 * Importing `@ns-experiment/compat/bootstrap` (or the root `@ns-experiment/compat`
 * barrel) triggers `bootstrapCompat()`, while subpath consumers importing pure
 * modules (e.g. `./view`, `./css/css-colors`, `./mason-web`) avoid these global
 * side effects completely.
 */

import { ensureViewBaseBindingSupport } from './builder/binding-builder.js';
import { ensureViewGestureSupport } from './gestures.js';
import { ensureViewAnimationSupport } from './animation.js';
import { ensureViewTouchManagerSupport } from './touch-manager.js';
import { ensureMasonHtmlElementsRegistered } from './web/html-elements.js';

let bootstrapped = false;

export function bootstrapCompat(): void {
  if (bootstrapped) {
    return;
  }
  bootstrapped = true;
  ensureViewBaseBindingSupport();
  ensureViewGestureSupport();
  ensureViewAnimationSupport();
  ensureViewTouchManagerSupport();
  ensureMasonHtmlElementsRegistered();
}

bootstrapCompat();
