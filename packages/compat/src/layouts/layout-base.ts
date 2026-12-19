/**
 * Base class for multi-child `@nativescript/core`-compatible layout containers.
 * Zero MasonKit dependency: delegates to Android `NsLegacyLayoutGroup` on Android
 * and pure-TS headless layout in Node/Vitest.
 */

import { Property, booleanConverter } from '../properties.js';
import { View, type ViewBase } from '../view.js';

export const clipToBoundsProperty = new Property<LayoutBase, boolean>({
  name: 'clipToBounds',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export class LayoutBase extends View {
  declare clipToBounds: boolean;

  readonly isLayoutContainer = true;

  getChildIndex(view: ViewBase): number {
    return this._children.indexOf(view);
  }

  removeChildren(): void {
    while (this._children.length > 0) {
      const last = this._children[this._children.length - 1]!;
      this.removeChild(last);
    }
  }

  eachLayoutChild(callback: (child: View, isLast: boolean) => void): void {
    const viewChildren: View[] = [];
    for (const child of this._children) {
      if (child instanceof View) {
        viewChildren.push(child);
      }
    }
    const lastIndex = viewChildren.length - 1;
    for (let i = 0; i < viewChildren.length; i++) {
      callback(viewChildren[i]!, i === lastIndex);
    }
  }

  [clipToBoundsProperty.setNative](value: boolean): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostClip(this.nodeId, value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setClip(this._sabNodeId, value);
      return;
    }
    const native = this._nativeView as
      | { setClipChildren?: (c: boolean) => void; setClipToPadding?: (c: boolean) => void }
      | undefined;
    native?.setClipChildren?.(value);
    native?.setClipToPadding?.(value);
  }
}

clipToBoundsProperty.register(LayoutBase);
