import { afterEach, describe, expect, it } from 'vitest';
import {
  CssAnimationProperty,
  CssScope,
  FlexboxLayout,
  GridLayout,
  InheritedCssProperty,
  Label,
  Page,
  Property,
  ScrollView,
  StackLayout,
  Style,
  TabView,
  TabViewItem,
  View,
  backgroundInternalProperty,
  clearTaggedAdditionalCSS,
  fontInternalProperty,
  getInheritedProperties,
  getRegisteredProperties,
  setActiveCssScope,
  unsetValue,
} from '../src/index.js';

afterEach(() => {
  clearTaggedAdditionalCSS();
});

describe('Wave 8 pure-JS hot-path reclaim regressions', () => {
  it('coalesces backgroundInternal and fontInternal setNative calls on mount, shorthand writes, and _batchUpdate', () => {
    class CounterView extends View {
      bgSetNativeCount = 0;
      bgRedrawCount = 0;
      fontSetNativeCount = 0;

      [backgroundInternalProperty.setNative](value: unknown): void {
        this.bgSetNativeCount++;
        super[backgroundInternalProperty.setNative](value);
      }

      [fontInternalProperty.setNative](value: unknown): void {
        this.fontSetNativeCount++;
        super[fontInternalProperty.setNative](value);
      }

      override _redrawNativeBackground(value?: unknown): void {
        this.bgRedrawCount++;
        super._redrawNativeBackground(value);
      }
    }

    const v = new CounterView();
    v.backgroundColor = '#3B82F6';
    v.borderWidth = 2;
    v.borderColor = '#1E293B';
    v.borderRadius = 8;
    v.fontSize = 18;
    v.fontWeight = 'bold';

    // Lazy getters materialize snapshots even before mount
    expect((v as any).backgroundInternal).toMatchObject({
      color: '#3B82F6',
      borderTopWidth: 2,
      borderBottomWidth: 2,
      borderTopColor: '#1E293B',
      borderTopLeftRadius: 8,
    });
    expect((v as any).fontInternal).toMatchObject({
      fontSize: 18,
      fontWeight: 'bold',
    });
    expect(v.bgSetNativeCount).toBe(0);
    expect(v.fontSetNativeCount).toBe(0);

    // Mount flushes each composite once
    v._setupUI(null);
    expect(v.bgSetNativeCount).toBe(1);
    expect(v.bgRedrawCount).toBe(1);
    expect(v.fontSetNativeCount).toBe(1);

    // Empty _batchUpdate triggers zero flushes
    v._batchUpdate(() => {});
    expect(v.bgSetNativeCount).toBe(1);
    expect(v.fontSetNativeCount).toBe(1);

    // Shorthand borderWidth write on mounted view coalesces 4 edges into 1 call
    v.borderWidth = 4;
    expect(v.bgSetNativeCount).toBe(2);
    expect(v.bgRedrawCount).toBe(2);
    expect(v.fontSetNativeCount).toBe(1);

    // Equivalent color write (hex vs named) is a no-op
    v.borderColor = 'red';
    expect(v.bgSetNativeCount).toBe(3);
    v.borderColor = '#ff0000';
    expect(v.bgSetNativeCount).toBe(3);

    // Font update inside _batchUpdate only flushes fontInternal
    v._batchUpdate(() => {
      v.fontSize = 24;
      v.fontStyle = 'italic';
    });
    expect(v.bgSetNativeCount).toBe(3);
    expect(v.fontSetNativeCount).toBe(2);

    // Detach and re-mount re-syncs composite state once
    v._tearDownUI(true);
    v._setupUI(null);
    expect(v.bgSetNativeCount).toBe(4);
    expect(v.fontSetNativeCount).toBe(3);
  });

  it('coalesces mounted Android padding and margin shorthand mutations into a single native call', () => {
    const paddingCalls: Array<[number, number, number, number]> = [];
    const layoutParamCalls: Array<[number, number, number, number]> = [];

    class MockParent extends StackLayout {
      override createNativeView(): unknown {
        return {
          addView() {},
          removeView() {},
          setOrientation() {},
          applyChildLayoutParams(
            _c: unknown,
            _wPx: number,
            _hPx: number,
            _wPct: number,
            _hPct: number,
            mL: number,
            mT: number,
            mR: number,
            mB: number,
          ) {
            layoutParamCalls.push([mL, mT, mR, mB]);
          },
        };
      }
    }

    class MockChild extends StackLayout {
      override createNativeView(): unknown {
        return {
          setOrientation() {},
          setPadding(l: number, t: number, r: number, b: number) {
            paddingCalls.push([l, t, r, b]);
          },
          requestLayout() {},
        };
      }
    }

    const parent = new MockParent();
    const child = new MockChild();
    child.padding = 4;
    child.margin = 2;
    parent.addChild(child);
    parent._setupUI(null);

    expect(paddingCalls).toEqual([[4, 4, 4, 4]]);
    expect(layoutParamCalls).toEqual([[2, 2, 2, 2]]);

    paddingCalls.length = 0;
    layoutParamCalls.length = 0;

    // Live mounted shorthand mutations must each trigger only 1 native call (not 4)
    child.padding = 10;
    expect(paddingCalls).toEqual([[10, 10, 10, 10]]);

    child.margin = '1 2 3 4';
    expect(layoutParamCalls).toEqual([[4, 1, 2, 3]]);
  });

  it('propagates CssScope dynamically when attached after views exist and clears on detach', () => {
    const page = new Page();
    const stack = new StackLayout();
    const lbl = new Label();
    lbl.className = 'accent';

    // Build tree before setting page CSS
    stack.addChild(lbl);
    page.content = stack;

    // Adding CSS dynamically propagates scope to existing descendants
    page.css = '.accent { color: #ff0000; font-size: 20; }';
    expect(lbl.fontSize).toBe(20);
    expect(String(lbl.color)).toMatch(/#ff0000/i);

    // Newly added child under deep container inherits cached scope in O(1)
    const lbl2 = new Label();
    lbl2.className = 'accent';
    stack.addChild(lbl2);
    expect(lbl2.fontSize).toBe(20);

    // Detaching stack clears propagated scope so a brand-new child added while detached is not styled
    page.content = null;
    const lbl3 = new Label();
    lbl3.className = 'accent';
    stack.addChild(lbl3);
    expect(lbl3.fontSize).toBe(14);

    // Re-attaching applies page CSS to lbl3
    page.content = stack;
    expect(lbl3.fontSize).toBe(20);

    // Explicit setActiveCssScope updates descendants too
    const standalone = new StackLayout();
    const inner = new Label();
    inner.className = 'custom';
    standalone.addChild(inner);
    const scope = new CssScope('.custom { font-size: 28; }');
    setActiveCssScope(standalone, scope);
    const inner2 = new Label();
    inner2.className = 'custom';
    standalone.addChild(inner2);
    expect(inner2.fontSize).toBe(28);
  });

  it('syncs tracked _setNativeProps accurately across unsetValue, re-set, CssAnimationProperty, and dynamic Property registration', () => {
    const dynamicProp = new Property<View, string>({
      name: 'wave8Dynamic',
      defaultValue: 'init',
    });
    const synced: string[] = [];

    class CustomView extends View {
      declare wave8Dynamic: string;
      [dynamicProp.setNative](v: string): void {
        synced.push(v);
      }
    }
    dynamicProp.register(CustomView);

    const animProp = new CssAnimationProperty<CustomView, number>({
      name: 'wave8Anim',
      cssName: 'wave8-anim',
      defaultValue: 0,
    });
    const animSynced: number[] = [];
    (CustomView.prototype as any)[animProp.setNative] = function (v: number) {
      animSynced.push(v);
    };
    animProp.register(Style);

    const v = new CustomView();
    expect(getRegisteredProperties(v).some((p) => p.name === 'wave8Dynamic')).toBe(true);

    // Set -> unset -> mount should not sync unset prop
    v.wave8Dynamic = 'first';
    v.wave8Dynamic = unsetValue as unknown as string;
    v._setupUI(null);
    expect(synced).toEqual([]);

    // Teardown -> set again -> remount must sync new value + CssAnimationProperty
    v._tearDownUI(true);
    v.wave8Dynamic = 'second';
    (v.style as any).wave8Anim = 42;
    v._setupUI(null);
    expect(synced).toEqual(['second']);
    expect(animSynced).toEqual([42]);
  });

  it('propagates inherited properties and resets them cleanly on detach', () => {
    const inheritedTag = new InheritedCssProperty<View, string>({
      name: 'wave8Tag',
      cssName: 'wave8-tag',
      defaultValue: 'none',
    });
    inheritedTag.register(View);

    const parent = new StackLayout();
    const child = new FlexboxLayout();
    const grandChild = new GridLayout();
    child.addChild(grandChild);

    expect(getInheritedProperties(parent).some((p) => p.key === inheritedTag.key)).toBe(true);

    (parent as any).wave8Tag = 'alpha';
    parent.addChild(child);
    expect((child as any).wave8Tag).toBe('alpha');
    expect((grandChild as any).wave8Tag).toBe('alpha');

    parent.removeChild(child);
    expect((child as any).wave8Tag).toBe('none');
    expect((grandChild as any).wave8Tag).toBe('none');
  });

  it('preserves ScrollView cross-axis MATCH_PARENT layout params fix', () => {
    const g = globalThis as Record<string, any>;
    const prevAndroid = g.android;

    class MockScrollView {
      addView() {}
      removeView() {}
    }
    class MockHScrollView {
      addView() {}
      removeView() {}
    }
    class MockFrameLayoutParams {
      constructor(
        public width: number,
        public height: number,
      ) {}
      setMargins() {}
    }

    g.android = {
      widget: {
        ScrollView: MockScrollView,
        HorizontalScrollView: MockHScrollView,
        FrameLayout: { LayoutParams: MockFrameLayoutParams },
      },
    };

    try {
      let appliedLp: MockFrameLayoutParams | null = null;
      class TestScroll extends ScrollView {
        override createNativeView(): unknown {
          return new MockScrollView();
        }
      }
      class TestChild extends StackLayout {
        override createNativeView(): unknown {
          return {
            setOrientation() {},
            getLayoutParams() {
              return appliedLp;
            },
            setLayoutParams(lp: MockFrameLayoutParams) {
              appliedLp = lp;
            },
            requestLayout() {},
          };
        }
      }

      const scroll = new TestScroll();
      const child = new TestChild();
      scroll.content = child;
      scroll._setupUI(null);

      // Vertical ScrollView: width stays MATCH_PARENT (-1), height stays WRAP_CONTENT (-2)
      expect(appliedLp).not.toBeNull();
      expect(appliedLp!.width).toBe(-1);
      expect(appliedLp!.height).toBe(-2);
    } finally {
      g.android = prevAndroid;
    }
  });

  it('propagates and clears CssScope through eachChild-overriding containers (TabView -> TabViewItem)', () => {
    const page = new Page();
    const tv = new TabView();
    const item = new TabViewItem();
    const stack = new StackLayout();
    const lbl1 = new Label();
    lbl1.className = 'accent';
    stack.addChild(lbl1);
    item.view = stack;
    tv.items = [item];
    page.content = tv;

    page.css = '.accent { font-size: 24; }';
    expect(lbl1.fontSize).toBe(24);

    // Detaching TabView must clear _activeCssScope and viewActiveScope down through TabViewItem -> StackLayout
    page.content = null;
    const lbl2 = new Label();
    lbl2.className = 'accent';
    stack.addChild(lbl2);
    expect(lbl2.fontSize).toBe(14);

    // Setting styleScope directly on TabView propagates through TabViewItem to stack
    tv.styleScope = new CssScope('.accent { font-size: 28; }');
    const lbl3 = new Label();
    lbl3.className = 'accent';
    stack.addChild(lbl3);
    expect(lbl3.fontSize).toBe(28);
  });

  it('clears stale _activeCssScope and viewActiveScope when styleScope is cleared to undefined', () => {
    const box = new StackLayout();
    box.css = '.x { font-size: 30; }';
    const c1 = new Label();
    c1.className = 'x';
    box.addChild(c1);
    expect(c1.fontSize).toBe(30);

    box.styleScope = undefined;
    const c2 = new Label();
    c2.className = 'x';
    box.addChild(c2);
    expect(c2.fontSize).toBe(14);
  });

  it('updates backgroundInternal/fontInternal after explicit assignment + caches getDefault on custom overrides', () => {
    const bgSeen: unknown[] = [];
    const fontSeen: unknown[] = [];
    let bgGetDefaultCalls = 0;
    let fontGetDefaultCalls = 0;

    class CustomCompositeView extends View {
      [backgroundInternalProperty.getDefault](): unknown {
        bgGetDefaultCalls++;
        return { defaultBg: true };
      }
      [backgroundInternalProperty.setNative](v: unknown): void {
        bgSeen.push(v);
      }
      [fontInternalProperty.getDefault](): unknown {
        fontGetDefaultCalls++;
        return { defaultFont: true };
      }
      [fontInternalProperty.setNative](v: unknown): void {
        fontSeen.push(v);
      }
    }

    const v = new CustomCompositeView();
    (v as any).backgroundInternal = { color: '#ff0000' };
    v.backgroundColor = '#00ff00';
    expect((v as any).backgroundInternal).toMatchObject({ color: '#00ff00' });

    (v as any).fontInternal = { fontSize: 12 };
    v.fontSize = 26;
    expect((v as any).fontInternal).toMatchObject({ fontSize: 26 });

    v._setupUI(null);
    expect(bgGetDefaultCalls).toBe(1);
    expect(fontGetDefaultCalls).toBe(1);
    expect(v[backgroundInternalProperty.defaultValueKey]).toEqual({ defaultBg: true });
    expect(v[fontInternalProperty.defaultValueKey]).toEqual({ defaultFont: true });
    expect(bgSeen).toHaveLength(1);
    expect(bgSeen[0]).toMatchObject({ color: '#00ff00' });
    expect(fontSeen).toHaveLength(1);
    expect(fontSeen[0]).toMatchObject({ fontSize: 26 });

    // Second mutation does not re-invoke getDefault
    v.backgroundColor = '#0000ff';
    v.fontSize = 30;
    expect(bgGetDefaultCalls).toBe(1);
    expect(fontGetDefaultCalls).toBe(1);
    expect(bgSeen).toHaveLength(2);
    expect(bgSeen[1]).toMatchObject({ color: '#0000ff' });
    expect(fontSeen).toHaveLength(2);
    expect(fontSeen[1]).toMatchObject({ fontSize: 30 });
  });
});
