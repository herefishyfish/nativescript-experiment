import { describe, expect, it, vi } from 'vitest';
import {
  CoercibleProperty,
  CssProperty,
  InheritedCssProperty,
  InheritedProperty,
  Label,
  Property,
  ShorthandProperty,
  StackLayout,
  View,
  ViewBase,
  booleanConverter,
  colorProperty,
  fontSizeProperty,
  marginProperty,
  marginTopProperty,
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

  it('supports InheritedCssProperty 4-level precedence (local > css > inherited > default), kebab alias, and [setNative]', () => {
    const accentProp = new InheritedCssProperty<StyledNode, string>({
      name: 'accentColor',
      cssName: 'accent-color',
      defaultValue: 'black',
    });

    class StyledNode extends ViewBase {
      declare accentColor: string;
      declare ['accent-color']: string;
      nativeApplied: string[] = [];

      [accentProp.getDefault](): string {
        return 'black';
      }

      [accentProp.setNative](value: string): void {
        this.nativeApplied.push(value);
      }
    }
    accentProp.register(StyledNode);

    const root = new StyledNode();
    const mid = new StyledNode();
    const leaf = new StyledNode();
    root.addChild(mid);
    mid.addChild(leaf);

    // Mount all so [setNative] fires live
    root._setupUI(null);

    // 1. CSS value on root propagates down to mid and leaf
    accentProp.setCssValue(root, 'navy');
    expect(root.accentColor).toBe('navy');
    expect(root['accent-color']).toBe('navy');
    expect(mid.accentColor).toBe('navy');
    expect(leaf.accentColor).toBe('navy');
    expect(leaf.nativeApplied).toEqual(['navy']);

    // 2. CSS override on mid blocks root's inherited value and propagates to leaf
    accentProp.setCssValue(mid, 'teal');
    expect(mid.accentColor).toBe('teal');
    expect(leaf.accentColor).toBe('teal');
    expect(leaf.nativeApplied).toEqual(['navy', 'teal']);

    // 3. Local override on mid takes precedence over CSS and propagates to leaf
    mid.accentColor = 'crimson';
    expect(mid.accentColor).toBe('crimson');
    expect(leaf.accentColor).toBe('crimson');

    // 4. Updating root while mid has local/CSS overrides does NOT clobber mid or leaf,
    //    but updates mid's cached inherited value for future fallback!
    root.accentColor = 'purple';
    expect(root.accentColor).toBe('purple');
    expect(mid.accentColor).toBe('crimson');
    expect(leaf.accentColor).toBe('crimson');

    // 5. Unsetting local on mid falls back to mid's CSS ('teal') and propagates to leaf
    (mid as unknown as { accentColor: unknown }).accentColor = unsetValue;
    expect(mid.accentColor).toBe('teal');
    expect(leaf.accentColor).toBe('teal');

    // 6. Unsetting CSS on mid falls back to root's latest inherited value ('purple')!
    accentProp.setCssValue(mid, unsetValue);
    expect(mid.accentColor).toBe('purple');
    expect(leaf.accentColor).toBe('purple');

    // 7. Unsetting local on root falls back to root's CSS ('navy') and propagates down
    (root as unknown as { accentColor: unknown }).accentColor = unsetValue;
    expect(root.accentColor).toBe('navy');
    expect(mid.accentColor).toBe('navy');
    expect(leaf.accentColor).toBe('navy');

    // 8. Unsetting CSS on root resets root, mid, and leaf to defaultValue ('black')
    accentProp.setCssValue(root, unsetValue);
    expect(root.accentColor).toBe('black');
    expect(mid.accentColor).toBe('black');
    expect(leaf.accentColor).toBe('black');
    expect(leaf.nativeApplied.at(-1)).toBe('black');

    // 9. Newly attached child inherits current active value; reparenting resets when new parent is unset
    root.accentColor = 'gold';
    const newcomer = new StyledNode();
    root.addChild(newcomer);
    expect(newcomer.accentColor).toBe('gold');
    newcomer._setupUI(null);
    expect(newcomer.nativeApplied).toEqual(['gold']);

    const blankParent = new StyledNode();
    blankParent.addChild(newcomer);
    expect(newcomer.accentColor).toBe('black');
  });

  it('propagates built-in View InheritedCssProperty (color, fontSize) to nested Label native hooks', () => {
    const appliedColors: number[] = [];
    const appliedSizes: number[] = [];

    class CapturingLabel extends Label {
      override createNativeView(): unknown {
        return {
          setTextColor(argb: number) {
            appliedColors.push(argb);
          },
          setTextSize(size: number) {
            appliedSizes.push(size);
          },
        };
      }
    }

    const stack = new StackLayout();
    const label = new CapturingLabel();
    stack.addChild(label);

    colorProperty.setCssValue(stack, '#ff00aa');
    fontSizeProperty.setCssValue(stack, 20);
    expect(label.color).toBe('#ff00aa');
    expect(label.fontSize).toBe(20);

    stack._setupUI(null);
    // 0xRRGGBBAA = 0xFF00AAFF -> Android ARGB 0xFFFF00AA = -65366
    expect(appliedColors).toEqual([(0xffff00aa | 0)]);
    expect(appliedSizes).toEqual([20]);

    stack._tearDownUI(true);
  });

  it('supports ShorthandProperty splitting, getter synthesis, CSS precedence, unsetValue, and [setNative]', () => {
    const topProp = new CssProperty<BoxView, number>({
      name: 'borderTopWidth',
      cssName: 'border-top-width',
      defaultValue: 0,
    });
    const rightProp = new CssProperty<BoxView, number>({
      name: 'borderRightWidth',
      cssName: 'border-right-width',
      defaultValue: 0,
    });
    const bottomProp = new CssProperty<BoxView, number>({
      name: 'borderBottomWidth',
      cssName: 'border-bottom-width',
      defaultValue: 0,
    });
    const leftProp = new CssProperty<BoxView, number>({
      name: 'borderLeftWidth',
      cssName: 'border-left-width',
      defaultValue: 0,
    });

    const borderWidthProp = new ShorthandProperty<BoxView, string | number>({
      name: 'borderWidth',
      cssName: 'border-width',
      subProperties: [topProp, rightProp, bottomProp, leftProp],
      getter(this: BoxView) {
        if (
          this.borderTopWidth === this.borderRightWidth &&
          this.borderTopWidth === this.borderBottomWidth &&
          this.borderTopWidth === this.borderLeftWidth
        ) {
          return this.borderTopWidth;
        }
        return `${this.borderTopWidth} ${this.borderRightWidth} ${this.borderBottomWidth} ${this.borderLeftWidth}`;
      },
      converter(value) {
        const parts =
          typeof value === 'number'
            ? [value]
            : value
                .trim()
                .split(/\s+/)
                .map((s) => Number.parseFloat(s));
        const [t, r, b, l] =
          parts.length === 1
            ? [parts[0]!, parts[0]!, parts[0]!, parts[0]!]
            : parts.length === 2
              ? [parts[0]!, parts[1]!, parts[0]!, parts[1]!]
              : [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 0];
        return [
          [topProp, t],
          [rightProp, r],
          [bottomProp, b],
          [leftProp, l],
        ];
      },
    });

    class BoxView extends ViewBase {
      declare borderTopWidth: number;
      declare borderRightWidth: number;
      declare borderBottomWidth: number;
      declare borderLeftWidth: number;
      declare borderWidth: string | number;
      declare ['border-width']: string | number;
      shorthandNativeLog: Array<string | number> = [];

      [borderWidthProp.getDefault](): string | number {
        return 0;
      }

      [borderWidthProp.setNative](value: string | number): void {
        this.shorthandNativeLog.push(value);
      }
    }
    topProp.register(BoxView);
    rightProp.register(BoxView);
    bottomProp.register(BoxView);
    leftProp.register(BoxView);
    borderWidthProp.register(BoxView);

    const box = new BoxView();
    // Defer before _setupUI
    box['border-width'] = '2 4';
    expect(box.borderTopWidth).toBe(2);
    expect(box.borderRightWidth).toBe(4);
    expect(box.borderBottomWidth).toBe(2);
    expect(box.borderLeftWidth).toBe(4);
    expect(box.borderWidth).toBe('2 4 2 4');
    expect(box.shorthandNativeLog).toEqual([]);

    // Flush on _setupUI
    box._setupUI(null);
    expect(box.shorthandNativeLog).toEqual(['2 4 2 4']);

    // Reset local, apply CSS shorthand, override one sub-property locally
    (box as unknown as { borderWidth: unknown }).borderWidth = unsetValue;
    expect(box.borderWidth).toBe(0);
    expect(box.shorthandNativeLog).toEqual(['2 4 2 4', 0]);

    box.borderTopWidth = 10;
    borderWidthProp.setCssValue(box, '1 2 3 4');
    // Local borderTopWidth=10 is preserved; other 3 edges come from CSS shorthand
    expect(box.borderTopWidth).toBe(10);
    expect(box.borderRightWidth).toBe(2);
    expect(box.borderBottomWidth).toBe(3);
    expect(box.borderLeftWidth).toBe(4);
    expect(box.borderWidth).toBe('10 2 3 4');

    // Unsetting local borderTopWidth falls back to CSS shorthand's top value (1)
    (box as unknown as { borderTopWidth: unknown }).borderTopWidth = unsetValue;
    expect(box.borderTopWidth).toBe(1);
    expect(box.borderWidth).toBe('1 2 3 4');
  });

  it('splits View.margin and View.padding ShorthandProperty into edge properties with CSS fallback', () => {
    const view = new View();
    view.marginTop = 12;
    marginProperty.setCssValue(view, '4 8');
    expect(view.marginTop).toBe(12);
    expect(view.marginRight).toBe(8);
    expect(view.marginBottom).toBe(4);
    expect(view.marginLeft).toBe(8);
    expect(view.margin).toBe('12 8 4 8');

    (view as unknown as { marginTop: unknown }).marginTop = unsetValue;
    expect(marginTopProperty.isSet(view)).toBe(true);
    expect(view.marginTop).toBe(4);
    expect(view.margin).toBe('4 8 4 8');

    view.padding = 16;
    expect(view.paddingTop).toBe(16);
    expect(view.paddingRight).toBe(16);
    expect(view.paddingBottom).toBe(16);
    expect(view.paddingLeft).toBe(16);
    expect(view.padding).toBe(16);
  });
});
