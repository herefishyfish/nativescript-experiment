/**
 * Android on-device `layout-helper` replacement for `apps/automated-android`,
 * using standard `android.widget.Button` and our pure-Kotlin `NsLegacyLayouts`
 * (`org.nativescript.experiment.NsStackLayout` / `NsGridLayout`) instead of the
 * removed legacy `widgets-release.aar` (`org.nativescript.widgets.*`).
 */
import { Button, GridLayout, StackLayout, Utils } from '@nativescript/core';
import * as TKUnit from './tk-unit-android';

declare const android: any;
declare const org: any;

const DELTA = 0.1;

export interface MeasuredView {
  widthMeasureSpec: number;
  heightMeasureSpec: number;
  measureWidth: number;
  measureHeight: number;
  measured: boolean;
  arranged: boolean;
  measureCount: number;
  arrangeCount: number;
  layoutWidth: number;
  layoutHeight: number;
  layoutLeft: number;
  layoutTop: number;
}

let NativeButtonCtor: any = null;
function getNativeButtonCtor(): any {
  if (!NativeButtonCtor) {
    NativeButtonCtor = android.widget.Button.extend({
      onMeasure(widthMeasureSpec: number, heightMeasureSpec: number) {
        this.super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        if (this.owner) {
          this.owner.widthMeasureSpec = widthMeasureSpec;
          this.owner.heightMeasureSpec = heightMeasureSpec;
          this.owner.measureCount++;
        }
      },
      onLayout(changed: boolean, left: number, top: number, right: number, bottom: number) {
        this.super.onLayout(changed, left, top, right, bottom);
        if (this.owner) {
          this.owner.arrangeCount++;
        }
      },
    });
  }
  return NativeButtonCtor;
}

let NativeStackLayoutCtor: any = null;
function getNativeStackLayoutCtor(): any {
  if (!NativeStackLayoutCtor) {
    NativeStackLayoutCtor = org.nativescript.experiment.NsStackLayout.extend({
      onMeasure(widthMeasureSpec: number, heightMeasureSpec: number) {
        this.super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        if (this.owner) {
          this.owner.widthMeasureSpec = widthMeasureSpec;
          this.owner.heightMeasureSpec = heightMeasureSpec;
          this.owner.measureCount++;
        }
      },
      onLayout(changed: boolean, left: number, top: number, right: number, bottom: number) {
        this.super.onLayout(changed, left, top, right, bottom);
        if (this.owner) {
          this.owner.arrangeCount++;
        }
      },
    });
  }
  return NativeStackLayoutCtor;
}

let NativeGridLayoutCtor: any = null;
function getNativeGridLayoutCtor(): any {
  if (!NativeGridLayoutCtor) {
    NativeGridLayoutCtor = org.nativescript.experiment.NsGridLayout.extend({
      onMeasure(widthMeasureSpec: number, heightMeasureSpec: number) {
        this.super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        if (this.owner) {
          this.owner.widthMeasureSpec = widthMeasureSpec;
          this.owner.heightMeasureSpec = heightMeasureSpec;
          this.owner.measureCount++;
        }
      },
      onLayout(changed: boolean, left: number, top: number, right: number, bottom: number) {
        this.super.onLayout(changed, left, top, right, bottom);
        if (this.owner) {
          this.owner.arrangeCount++;
        }
      },
    });
  }
  return NativeGridLayoutCtor;
}

export class MyButton extends Button implements MeasuredView {
  public measureCount = 0;
  public arrangeCount = 0;
  public widthMeasureSpec = Number.NaN;
  public heightMeasureSpec = Number.NaN;

  public override createNativeView(): any {
    const Ctor = getNativeButtonCtor();
    const view = new Ctor(this._context);
    view.owner = this;
    return view;
  }

  public override initNativeView(): void {
    super.initNativeView();
    if (this.nativeViewProtected) {
      (this.nativeViewProtected as any).owner = this;
    }
  }

  public override disposeNativeView(): void {
    if (this.nativeViewProtected) {
      (this.nativeViewProtected as any).owner = undefined;
    }
    super.disposeNativeView();
  }

  public get measureWidth(): number {
    return Utils.layout.getMeasureSpecSize(this.widthMeasureSpec);
  }
  public get measureHeight(): number {
    return Utils.layout.getMeasureSpecSize(this.heightMeasureSpec);
  }
  public get measured(): boolean {
    return this.measureCount > 0;
  }
  public get arranged(): boolean {
    return this.arrangeCount > 0;
  }
  public get layoutWidth(): number {
    return (this.nativeViewProtected as any)?.getWidth?.() ?? 0;
  }
  public get layoutHeight(): number {
    return (this.nativeViewProtected as any)?.getHeight?.() ?? 0;
  }
  public get layoutLeft(): number {
    return (this.nativeViewProtected as any)?.getLeft?.() ?? 0;
  }
  public get layoutTop(): number {
    return (this.nativeViewProtected as any)?.getTop?.() ?? 0;
  }
}

export class MyStackLayout extends StackLayout implements MeasuredView {
  public measureCount = 0;
  public arrangeCount = 0;
  public widthMeasureSpec = Number.NaN;
  public heightMeasureSpec = Number.NaN;

  public override createNativeView(): any {
    const Ctor = getNativeStackLayoutCtor();
    const view = new Ctor(this._context);
    view.owner = this;
    return view;
  }

  public override initNativeView(): void {
    super.initNativeView();
    if (this.nativeViewProtected) {
      (this.nativeViewProtected as any).owner = this;
    }
  }

  public override disposeNativeView(): void {
    if (this.nativeViewProtected) {
      (this.nativeViewProtected as any).owner = undefined;
    }
    super.disposeNativeView();
  }

  public get measureWidth(): number {
    return Utils.layout.getMeasureSpecSize(this.widthMeasureSpec);
  }
  public get measureHeight(): number {
    return Utils.layout.getMeasureSpecSize(this.heightMeasureSpec);
  }
  public get measured(): boolean {
    return this.measureCount > 0;
  }
  public get arranged(): boolean {
    return this.arrangeCount > 0;
  }
  public get layoutWidth(): number {
    return (this.nativeViewProtected as any)?.getWidth?.() ?? 0;
  }
  public get layoutHeight(): number {
    return (this.nativeViewProtected as any)?.getHeight?.() ?? 0;
  }
  public get layoutLeft(): number {
    return (this.nativeViewProtected as any)?.getLeft?.() ?? 0;
  }
  public get layoutTop(): number {
    return (this.nativeViewProtected as any)?.getTop?.() ?? 0;
  }
}

export class MyGridLayout extends GridLayout implements MeasuredView {
  public measureCount = 0;
  public arrangeCount = 0;
  public widthMeasureSpec = Number.NaN;
  public heightMeasureSpec = Number.NaN;

  public override createNativeView(): any {
    const Ctor = getNativeGridLayoutCtor();
    const view = new Ctor(this._context);
    view.owner = this;
    return view;
  }

  public override initNativeView(): void {
    super.initNativeView();
    if (this.nativeViewProtected) {
      (this.nativeViewProtected as any).owner = this;
    }
  }

  public override disposeNativeView(): void {
    if (this.nativeViewProtected) {
      (this.nativeViewProtected as any).owner = undefined;
    }
    super.disposeNativeView();
  }

  public get measureWidth(): number {
    return Utils.layout.getMeasureSpecSize(this.widthMeasureSpec);
  }
  public get measureHeight(): number {
    return Utils.layout.getMeasureSpecSize(this.heightMeasureSpec);
  }
  public get measured(): boolean {
    return this.measureCount > 0;
  }
  public get arranged(): boolean {
    return this.arrangeCount > 0;
  }
  public get layoutWidth(): number {
    return (this.nativeViewProtected as any)?.getWidth?.() ?? 0;
  }
  public get layoutHeight(): number {
    return (this.nativeViewProtected as any)?.getHeight?.() ?? 0;
  }
  public get layoutLeft(): number {
    return (this.nativeViewProtected as any)?.getLeft?.() ?? 0;
  }
  public get layoutTop(): number {
    return (this.nativeViewProtected as any)?.getTop?.() ?? 0;
  }
}

export function assertMeasure(view: MeasuredView, width: number, height: number, name?: string): void {
  const prefix = name ? `[${name}]` : '';
  TKUnit.assertAreClose(view.measureWidth, width, DELTA, `${prefix}width`);
  TKUnit.assertAreClose(view.measureHeight, height, DELTA, `${prefix}height`);
}

export function assertLayout(
  view: MeasuredView,
  left: number,
  top: number,
  width: number,
  height: number,
  name?: string,
): void {
  const prefix = name ? `[${name}]` : '';
  TKUnit.assertAreClose(view.layoutLeft, left, DELTA, `${prefix}left`);
  TKUnit.assertAreClose(view.layoutTop, top, DELTA, `${prefix}top`);
  TKUnit.assertAreClose(view.layoutWidth, width, DELTA, `${prefix}width`);
  TKUnit.assertAreClose(view.layoutHeight, height, DELTA, `${prefix}height`);
}

export function dp(value: number): number {
  return Utils.layout.toDeviceIndependentPixels(value);
}

export function dip(value: number): number {
  return Utils.layout.toDevicePixels(value);
}
