/**
 * `@nativescript/core`-compatible single-child `ContentView` container.
 * Uses `org.nativescript.experiment.NsContentView` on Android and pure-TS layout headlessly.
 */

import { View, resolveDimensionPx, type ViewBase } from '../view.js';
import { getAndroidExperimentNamespace } from './android-legacy.js';
import { alignChildX, alignChildY, clampMinMax, isViewCollapsed } from './layout-utils.js';

export class ContentView extends View {
  private _content: ViewBase | null = null;

  /**
   * Whether an auto-height child stretches to fill `ContentView`'s height.
   * `ScrollView` overrides this to `false` so scrollable content keeps its intrinsic size.
   */
  protected _stretchContentVertically = true;

  get content(): ViewBase | null {
    return this._content;
  }

  set content(value: ViewBase | null | undefined) {
    const next = value ?? null;
    if (this._content === next) {
      return;
    }
    if (this._content !== null) {
      this.removeChild(this._content);
    }
    this._content = next;
    if (next !== null) {
      this.addChild(next);
    }
  }

  get layoutView(): ViewBase | null {
    return this._content;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidExperimentNamespace()?.NsContentView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  protected override _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    const native = this.nativeViewProtected as
      | { setContent?: (c: unknown) => void; addView?: (c: unknown, i?: number) => void }
      | undefined;
    if (native && typeof native.setContent === 'function') {
      native.setContent(child.nativeViewProtected ?? null);
      return;
    }
    super._attachChildNativeView(child, atIndex);
  }

  protected override _detachChildNativeView(child: ViewBase): void {
    const native = this.nativeViewProtected as
      | { setContent?: (c: unknown) => void; removeView?: (c: unknown) => void }
      | undefined;
    if (native && typeof native.setContent === 'function') {
      native.setContent(null);
      return;
    }
    super._detachChildNativeView(child);
  }

  override addChild(child: ViewBase): void {
    if (this._content !== null && this._content !== child) {
      this.removeChild(this._content);
    }
    this._content = child;
    super.addChild(child);
  }

  override removeChild(child: ViewBase): void {
    if (this._content === child) {
      this._content = null;
    }
    super.removeChild(child);
  }

  protected override _measureContent(availW: number, availH: number): { width: number; height: number } {
    const child = this._content;
    if (!(child instanceof View) || isViewCollapsed(child)) {
      return { width: 0, height: 0 };
    }
    const measured = child._measure(
      Number.isFinite(availW) ? Math.max(0, availW - child.marginLeft - child.marginRight) : Number.NaN,
      Number.isFinite(availH) ? Math.max(0, availH - child.marginTop - child.marginBottom) : Number.NaN,
    );
    return {
      width: measured.width + child.marginLeft + child.marginRight,
      height: measured.height + child.marginTop + child.marginBottom,
    };
  }

  protected override _layoutChildren(width: number, height: number): void {
    const child = this._content;
    if (!(child instanceof View)) {
      return;
    }
    if (isViewCollapsed(child)) {
      child._zeroSubtreeRects();
      return;
    }

    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);

    const availW = Math.max(0, innerW - child.marginLeft - child.marginRight);
    const availH = Math.max(0, innerH - child.marginTop - child.marginBottom);

    const explicitW = resolveDimensionPx(child.width, availW);
    const explicitH = resolveDimensionPx(child.height, availH);

    const measured =
      explicitW === null || explicitH === null
        ? child._measure(
            explicitW ?? availW,
            explicitH ?? (this._stretchContentVertically ? availH : Number.NaN),
          )
        : null;

    const childW =
      explicitW !== null
        ? clampMinMax(explicitW, child.minWidth, child.maxWidth, availW)
        : child.horizontalAlignment === 'stretch'
          ? clampMinMax(availW, child.minWidth, child.maxWidth, availW)
          : (measured?.width ?? 0);

    const childH =
      explicitH !== null
        ? clampMinMax(explicitH, child.minHeight, child.maxHeight, availH)
        : this._stretchContentVertically && child.verticalAlignment === 'stretch'
          ? clampMinMax(availH, child.minHeight, child.maxHeight, availH)
          : (measured?.height ?? 0);

    const x = alignChildX(padL, innerW, childW, child.marginLeft, child.marginRight, child.horizontalAlignment);
    const y = alignChildY(padT, innerH, childH, child.marginTop, child.marginBottom, child.verticalAlignment);
    child._arrange(x, y, childW, childH);
  }
}
