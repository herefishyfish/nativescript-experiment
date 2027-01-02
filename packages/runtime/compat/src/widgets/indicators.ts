import { AndroidVisibility, colorToAndroidArgb } from '../layouts/index.js';
import { CoercibleProperty, Property, booleanConverter } from '../properties.js';
import { StandardSabOpcode, StandardWidgetProp, markSabBuiltin } from '../sab-android.js';
import { View, colorProperty } from '../view.js';
import { getAndroidGlobals } from './shared.js';

/* ============================================================================
 * Progress & ActivityIndicator
 * ============================================================================ */

export const progressValueProperty = new CoercibleProperty<Progress, number>({
  name: 'value',
  defaultValue: 0,
  coerceValue: (target, value) => {
    if (value < 0) return 0;
    return Math.min(value, target.maxValue);
  },
  valueConverter: (v) => Number.parseInt(v, 10),
});

export const progressMaxValueProperty = new Property<Progress, number>({
  name: 'maxValue',
  defaultValue: 100,
  valueChanged: (target) => {
    progressValueProperty.coerce(target);
  },
  valueConverter: (v) => Number.parseInt(v, 10),
});

export class Progress extends View {
  declare value: number;
  declare maxValue: number;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const androidNs = getAndroidGlobals();
      const Ctor = androidNs?.widget?.ProgressBar;
      if (typeof Ctor === 'function') {
        const horizAttr = androidNs?.R?.attr?.progressBarStyleHorizontal;
        if (horizAttr !== undefined) {
          return new Ctor(this._context, null, horizAttr);
        }
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setMax?: (max: number) => void; setProgress?: (p: number) => void }
      | undefined;
    native?.setMax?.(this.maxValue);
    native?.setProgress?.(this.value);
  }

  [progressValueProperty.getDefault](): number {
    return 0;
  }

  [progressMaxValueProperty.getDefault](): number {
    return 100;
  }

  [progressMaxValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.PROGRESS,
        StandardWidgetProp.SLIDER_MAX,
        value,
      );
      return;
    }
    const native = this.nativeViewProtected as { setMax?: (max: number) => void } | undefined;
    native?.setMax?.(value);
  }

  [progressValueProperty.setNative](value: number): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetF32(
        this._sabNodeId,
        StandardSabOpcode.PROGRESS,
        StandardWidgetProp.SLIDER_VALUE,
        value,
      );
      return;
    }
    const native = this.nativeViewProtected as { setProgress?: (p: number) => void } | undefined;
    native?.setProgress?.(value);
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.PROGRESS,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

progressValueProperty.register(Progress);
progressMaxValueProperty.register(Progress);
(Progress.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.PROGRESS;
markSabBuiltin(Progress.prototype.createNativeView);
markSabBuiltin(Progress.prototype.initNativeView);

export const busyProperty = new Property<ActivityIndicator, boolean>({
  name: 'busy',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export class ActivityIndicator extends View {
  declare busy: boolean;

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.ProgressBar;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (this._sabNodeId !== 0 && !this._sabHosted) {
      return;
    }
    const native = this.nativeViewProtected as
      | { setIndeterminate?: (v: boolean) => void; setVisibility?: (vis: number) => void }
      | undefined;
    native?.setIndeterminate?.(true);
    native?.setVisibility?.(this.busy ? AndroidVisibility.VISIBLE : AndroidVisibility.INVISIBLE);
  }

  [busyProperty.getDefault](): boolean {
    return false;
  }

  [busyProperty.setNative](value: boolean): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setWidgetProp(
        this._sabNodeId,
        StandardSabOpcode.ACTIVITY_INDICATOR,
        StandardWidgetProp.BUSY,
        value ? 1 : 0,
      );
      return;
    }
    const native = this.nativeViewProtected as { setVisibility?: (vis: number) => void } | undefined;
    native?.setVisibility?.(value ? AndroidVisibility.VISIBLE : AndroidVisibility.INVISIBLE);
  }

  [colorProperty.setNative](value: string | number | undefined): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (value !== undefined) {
        this._sabSession.setWidgetProp(
          this._sabNodeId,
          StandardSabOpcode.ACTIVITY_INDICATOR,
          StandardWidgetProp.COLOR_TINT,
          colorToAndroidArgb(value),
        );
      }
    }
  }
}

busyProperty.register(ActivityIndicator);
(ActivityIndicator.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.ACTIVITY_INDICATOR;
markSabBuiltin(ActivityIndicator.prototype.createNativeView);
markSabBuiltin(ActivityIndicator.prototype.initNativeView);
