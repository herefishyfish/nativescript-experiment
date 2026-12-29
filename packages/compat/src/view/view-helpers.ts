/**
 * Standalone tree-traversal helpers (`eachDescendant`, `getViewById`) and Android
 * Drawable utilities (`AndroidHelper`).
 */

import { parseCssColorValue, type CssColorLike } from '../css/style.js';
import type { ViewBase } from './view-base.js';

/**
 * Method decorator matching `@nativescript/core`'s `PseudoClassHandler(...pseudoClasses)`
 * (used by `@triniwiz/nativescript-masonkit` to subscribe to `:hover`, `:active`, `:focus`, etc.).
 */
export function PseudoClassHandler(...pseudoClasses: string[]): MethodDecorator {
  const stateEventNames = pseudoClasses.map((s) => `:${s}`);
  return (target: object, propertyKey: string | symbol): void => {
    const subscribeKey = Symbol(`${String(propertyKey)}_flag`);
    const onSubscribe = function (this: Record<string | symbol, any>, subscribe: boolean): void {
      if (subscribe != Boolean(this[subscribeKey])) {
        this[subscribeKey] = subscribe;
        const handler = this[propertyKey];
        if (typeof handler === 'function') {
          handler.call(this, subscribe);
        }
      }
    };
    const proto = target as Record<string, unknown>;
    for (let i = 0; i < stateEventNames.length; i++) {
      proto[stateEventNames[i]!] = onSubscribe;
    }
  };
}

/**
 * Traverse every descendant of `view` in depth-first order.
 * Mirrors `@nativescript/core`'s standalone `eachDescendant(view, callback)` export.
 */
export function eachDescendant(view: ViewBase, callback: (child: ViewBase) => boolean): void {
  if (!view || typeof view.eachDescendant !== 'function') {
    return;
  }
  view.eachDescendant(callback);
}

/**
 * Find the first view matching `id` starting at `view` and traversing its descendants.
 * Mirrors `@nativescript/core`'s standalone `getViewById(view, id)` export.
 */
export function getViewById<T extends ViewBase = ViewBase>(
  view: ViewBase,
  id: string,
): T | undefined {
  if (!view || typeof view.getViewById !== 'function') {
    return undefined;
  }
  return view.getViewById<T>(id);
}

/**
 * Android native View/Drawable helper matching `@nativescript/core/ui/core/view`'s `AndroidHelper`.
 */
export const AndroidHelper = {
  getCopyOrDrawable(drawable: any, resources: any): any {
    if (drawable) {
      const constantState = drawable.getConstantState?.();
      if (constantState) {
        try {
          return constantState.newDrawable(resources);
        } catch {
          return constantState.newDrawable();
        }
      }
    }
    return drawable;
  },

  getDrawableColor(drawable: any): CssColorLike | undefined {
    if (!drawable) {
      return undefined;
    }
    try {
      const g = globalThis as Record<string, any>;
      const ColorDrawable = g.android?.graphics?.drawable?.ColorDrawable;
      const GradientDrawable = g.android?.graphics?.drawable?.GradientDrawable;
      const StateListDrawable = g.android?.graphics?.drawable?.StateListDrawable;
      const LayerDrawable = g.android?.graphics?.drawable?.LayerDrawable;

      if (ColorDrawable && drawable instanceof ColorDrawable) {
        const argb = Number(drawable.getColor());
        return parseCssColorValue(argb);
      }
      if (GradientDrawable && drawable instanceof GradientDrawable) {
        const csl = drawable.getColor?.();
        if (csl && typeof csl.getDefaultColor === 'function') {
          return parseCssColorValue(Number(csl.getDefaultColor()));
        }
      }
      if (StateListDrawable && drawable instanceof StateListDrawable) {
        const current = drawable.getCurrent?.();
        if (current && current !== drawable) {
          return AndroidHelper.getDrawableColor(current);
        }
      }
      if (LayerDrawable && drawable instanceof LayerDrawable) {
        const count = Number(drawable.getNumberOfLayers?.() ?? 0);
        for (let i = count - 1; i >= 0; i--) {
          const found = AndroidHelper.getDrawableColor(drawable.getDrawable(i));
          if (found !== undefined) {
            return found;
          }
        }
      }
      if (typeof drawable.getColor === 'function') {
        const c = drawable.getColor();
        if (typeof c === 'number') {
          return parseCssColorValue(c);
        }
        if (c && typeof c.getDefaultColor === 'function') {
          return parseCssColorValue(Number(c.getDefaultColor()));
        }
      }
    } catch {
      // ignore
    }
    return undefined;
  },
};
