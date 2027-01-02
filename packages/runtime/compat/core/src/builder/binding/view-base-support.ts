/**
 * Idempotent installation of `@nativescript/core`-compatible `bindingContext`
 * inheritance, `bind`/`unbind`, `getViewById`, `eachDescendant`, `eachChildView`,
 * `page`, `_addView`, `_removeView`, `typeName`, `cssType`, and `_emit` onto
 * `ViewBase.prototype`.
 */

import { ensureViewGestureSupport } from '../../gestures.js';
import { getInheritedProperties } from '../../properties.js';
import { View, ViewBase } from '../../view.js';
import {
  PENDING_PARENT_BC,
  attachParentBindingContextListener,
  bindViewProperty,
  bindingContextProperty,
  getHostInternals,
  unbindViewProperty,
} from './runtime.js';
import type { BindingOptions } from './types.js';

let viewBaseSupportInstalled = false;

export function ensureViewBaseBindingSupport(): void {
  if (viewBaseSupportInstalled) {
    return;
  }
  viewBaseSupportInstalled = true;

  ensureViewGestureSupport();

  const proto = ViewBase.prototype as unknown as Record<string, unknown>;

  if (!('bindingContext' in proto)) {
    bindingContextProperty.register(ViewBase);
  }

  if (!('typeName' in proto)) {
    Object.defineProperty(proto, 'typeName', {
      configurable: true,
      get(this: ViewBase): string {
        return this.constructor?.name ?? '';
      },
    });
  }

  if (!('cssType' in proto)) {
    Object.defineProperty(proto, 'cssType', {
      configurable: true,
      get(this: ViewBase): string {
        return (this.constructor?.name ?? '').toLowerCase();
      },
    });
  }

  if (typeof proto['eachChildView'] !== 'function') {
    proto['eachChildView'] = function eachChildView(
      this: ViewBase,
      callback: (child: View) => boolean,
    ): void {
      this.eachChild((child) => {
        if (child instanceof View) {
          return callback(child);
        }
        return true;
      });
    };
  }

  if (typeof proto['bind'] !== 'function') {
    proto['bind'] = function bind(
      this: ViewBase,
      options: BindingOptions,
      source?: unknown,
    ): void {
      bindViewProperty(this, options, arguments.length >= 2, source);
    };
  }

  if (typeof proto['unbind'] !== 'function') {
    proto['unbind'] = function unbind(this: ViewBase, property: string): void {
      unbindViewProperty(this, property);
    };
  }

  if (typeof proto['eachDescendant'] !== 'function') {
    proto['eachDescendant'] = function eachDescendant(
      this: ViewBase,
      callback: (child: ViewBase) => boolean,
    ): void {
      let stopped = false;
      const visit = (node: ViewBase): void => {
        node.eachChild((child) => {
          if (stopped) return false;
          if (callback(child) === false) {
            stopped = true;
            return false;
          }
          visit(child);
          return !stopped;
        });
      };
      visit(this);
    };
  }

  if (typeof proto['getViewById'] !== 'function') {
    proto['getViewById'] = function getViewById<T extends ViewBase = ViewBase>(
      this: ViewBase,
      id: string,
    ): T | undefined {
      if (this.id === id) {
        return this as unknown as T;
      }
      let found: ViewBase | undefined;
      this.eachDescendant((child) => {
        if (child.id === id) {
          found = child;
          return false;
        }
        return true;
      });
      return found as T | undefined;
    };
  }

  if (!('page' in proto)) {
    Object.defineProperty(proto, 'page', {
      configurable: true,
      get(this: ViewBase): unknown {
        let cursor: ViewBase | null = this.parent;
        while (cursor) {
          if ((cursor as { _isPage?: boolean })._isPage) {
            return cursor;
          }
          cursor = cursor.parent;
        }
        return undefined;
      },
    });
  }

  if (typeof proto['_addView'] !== 'function') {
    proto['_addView'] = function _addView(
      this: ViewBase,
      view: ViewBase,
      atIndex?: number,
    ): void {
      if (!view) {
        throw new Error('Expecting a valid View instance.');
      }
      if (view.parent === this) return;
      if (view.parent) {
        view.parent._removeView(view);
      }
      view.parent = this;

      const viewHost = getHostInternals(view);
      if (viewHost[PENDING_PARENT_BC]) {
        attachParentBindingContextListener(view);
      }

      for (const inheritedProp of getInheritedProperties(this)) {
        inheritedProp.propagateToChild(this, view);
      }

      if (this._isAddedToNativeVisualTree) {
        view._setupUI(this.kernelHost, atIndex);
        if (this.isLoaded) {
          view.onLoaded();
        }
      }
    };
  }

  if (typeof proto['_removeView'] !== 'function') {
    proto['_removeView'] = function _removeView(this: ViewBase, view: ViewBase): void {
      if (!view || view.parent !== this) return;
      if (view._isAddedToNativeVisualTree) {
        view._tearDownUI(true);
      } else if (view.isLoaded) {
        view.onUnloaded();
      }
      view.parent = null;
    };
  }

  if (typeof proto['_emit'] !== 'function') {
    proto['_emit'] = function _emit(this: ViewBase, eventNames: string): void {
      const events = eventNames.split(',');
      for (const raw of events) {
        const eventName = raw.trim();
        if (eventName) {
          this.notify({ eventName, object: this });
        }
      }
    };
  }
}

/** Standalone helper matching `@nativescript/core` `eachDescendant(view, callback)`. */
export function eachDescendant(view: ViewBase, callback: (child: ViewBase) => boolean): void {
  ensureViewBaseBindingSupport();
  view.eachDescendant(callback);
}

/** Standalone helper matching `@nativescript/core` `getViewById(view, id)`. */
export function getViewById<T extends ViewBase = ViewBase>(
  view: ViewBase,
  id: string,
): T | undefined {
  ensureViewBaseBindingSupport();
  return view.getViewById<T>(id);
}
