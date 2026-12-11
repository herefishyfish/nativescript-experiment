import { describe, expect, it, vi } from 'vitest';
import {
  CoercibleProperty,
  CssProperty,
  InheritedProperty,
  Property,
  ViewBase,
  booleanConverter,
  unsetValue,
  type PropertyChangeData,
} from '../src/index.js';

describe('Property system', () => {
  it('supports defaultValue, booleanConverter, [getDefault], [setNative], and native sync on load', () => {
    const nativeLog: string[] = [];
    const changedSpy = vi.fn();

    const enabledProperty = new Property<ToggleView, boolean>({
      name: 'enabled',
      defaultValue: true,
      valueConverter: booleanConverter,
      valueChanged: changedSpy,
    });

    class ToggleView extends ViewBase {
      declare enabled: boolean;

      [enabledProperty.getDefault](): boolean {
        nativeLog.push('getDefault');
        return true;
      }

      [enabledProperty.setNative](value: boolean): void {
        nativeLog.push(`setNative:${String(value)}`);
      }
    }
    enabledProperty.register(ToggleView);

    const view = new ToggleView();
    expect(view.enabled).toBe(true);
    expect(enabledProperty.isSet(view)).toBe(false);

    // Setting before _setupUI stores value and calls valueChanged, but defers [setNative]
    (view as unknown as { enabled: string }).enabled = 'false';
    expect(view.enabled).toBe(false);
    expect(changedSpy).toHaveBeenCalledWith(view, true, false);
    expect(nativeLog).toEqual([]);

    // _setupUI creates nativeView and flushes set properties via [getDefault] + [setNative]
    view._setupUI(null);
    expect(nativeLog).toEqual(['getDefault', 'setNative:false']);

    // Native-originated change updates backing value without re-entering [setNative]
    const changeEvents: PropertyChangeData[] = [];
    view.on<PropertyChangeData>('enabledChange', (e) => changeEvents.push(e));
    enabledProperty.nativeValueChange(view, true);
    expect(view.enabled).toBe(true);
    expect(nativeLog).toEqual(['getDefault', 'setNative:false']);
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0]?.origin).toBe('native');

    // Resetting via unsetValue restores native default
    (view as unknown as { enabled: unknown }).enabled = unsetValue;
    expect(view.enabled).toBe(true);
    expect(enabledProperty.isSet(view)).toBe(false);
    expect(nativeLog).toEqual(['getDefault', 'setNative:false', 'setNative:true']);

    // Invalid boolean string throws
    expect(() => booleanConverter('maybe')).toThrow();
    // Duplicate registration throws
    expect(() => enabledProperty.register(ToggleView)).toThrow();
  });

  it('supports CoercibleProperty dynamic coercion and re-coercion', () => {
    const maxProp = new Property<SliderView, number>({
      name: 'maxValue',
      defaultValue: 100,
      valueChanged: (target) => valueProp.coerce(target),
    });
    const valueProp = new CoercibleProperty<SliderView, number>({
      name: 'value',
      defaultValue: 0,
      coerceValue: (target, value) => Math.max(0, Math.min(target.maxValue, value)),
    });

    class SliderView extends ViewBase {
      declare maxValue: number;
      declare value: number;
      nativeApplied: number[] = [];

      [valueProp.setNative](v: number): void {
        this.nativeApplied.push(v);
      }
    }
    maxProp.register(SliderView);
    valueProp.register(SliderView);

    const slider = new SliderView();
    slider._setupUI(null);

    slider.value = 150;
    expect(slider.value).toBe(100);
    expect(slider.nativeApplied).toEqual([100]);

    // Lowering maxValue re-coerces value from its uncoerced 150 down to 50
    slider.maxValue = 50;
    expect(slider.value).toBe(50);
    expect(slider.nativeApplied).toEqual([100, 50]);

    // Raising maxValue back to 200 re-coerces original uncoerced 150!
    slider.maxValue = 200;
    expect(slider.value).toBe(150);
    expect(slider.nativeApplied).toEqual([100, 50, 150]);
  });

  it('supports CssProperty precedence (local overrides CSS; reset falls back to CSS)', () => {
    const tintProp = new CssProperty<ThemedView, string>({
      name: 'tintColor',
      cssName: 'tint-color',
      defaultValue: 'black',
    });

    class ThemedView extends ViewBase {
      declare tintColor: string;
      declare ['tint-color']: string;
    }
    tintProp.register(ThemedView);

    const view = new ThemedView();
    tintProp.setCssValue(view, 'blue');
    expect(view.tintColor).toBe('blue');
    expect(view['tint-color']).toBe('blue');

    // Local write overrides CSS
    view.tintColor = 'red';
    expect(view.tintColor).toBe('red');

    // CSS updates while local is set do not clobber local
    tintProp.setCssValue(view, 'green');
    expect(view.tintColor).toBe('red');

    // Resetting local falls back to the latest CSS value
    (view as unknown as { tintColor: unknown }).tintColor = unsetValue;
    expect(view.tintColor).toBe('green');
  });

  it('supports InheritedProperty propagation to existing and newly attached children', () => {
    const fontScaleProp = new InheritedProperty<ScaledView, number>({
      name: 'fontScale',
      defaultValue: 1,
    });

    class ScaledView extends ViewBase {
      declare fontScale: number;
    }
    fontScaleProp.register(ScaledView);

    const root = new ScaledView();
    const childA = new ScaledView();
    const childB = new ScaledView();
    const grandChild = new ScaledView();

    root.addChild(childA);
    childA.addChild(grandChild);

    // Override childB locally before attaching
    childB.fontScale = 2.5;
    root.addChild(childB);

    // Propagates down to childA and grandChild, skips locally overridden childB
    root.fontScale = 1.5;
    expect(childA.fontScale).toBe(1.5);
    expect(grandChild.fontScale).toBe(1.5);
    expect(childB.fontScale).toBe(2.5);

    // Newly attached child automatically inherits parent's value
    const lateChild = new ScaledView();
    root.addChild(lateChild);
    expect(lateChild.fontScale).toBe(1.5);
  });
});
