import { afterEach, describe, expect, it } from 'vitest';
import {
  CSSHelper,
  CssState,
  Frame,
  GridLayout,
  ItemSpec,
  Page,
  ProxyViewContainer,
  PseudoClassHandler,
  SplitView,
  View,
  WindowsNativeWindow,
  _getStyleProperties,
  applyAllNativeSetters,
  backgroundColorProperty,
  colorProperty,
  ensureGtk,
  findCurrentWindow,
  fromAstNode,
  getCurrentWindow,
  getWindowBounds,
  getWindowOrientation,
  isWindowsWinUIRuntime,
  marginProperty,
  opacityProperty,
  parseCSSShadow,
  perspectiveProperty,
  releaseWindow,
  setActiveNativeWindow,
  setPrimaryWindow,
  splitRoleProperty,
  textShadowProperty,
  unsetValue,
  valueProperty,
  viewForWidget,
} from '../src/index.js';
import {
  AbortController,
  AbortSignal,
  Application,
  Color,
  ImageSource,
  Utils,
  type AndroidBitmapLike,
  type NativeScriptConfig,
} from '@ns-experiment/core';

function installMockWinUI() {
  class MockChildren {
    readonly items: unknown[] = [];
    get Size(): number {
      return this.items.length;
    }
    GetAt(i: number): unknown {
      return this.items[i];
    }
    Append(el: unknown): void {
      this.items.push(el);
    }
    InsertAt(i: number, el: unknown): void {
      this.items.splice(i, 0, el);
    }
    RemoveAt(i: number): void {
      this.items.splice(i, 1);
    }
    IndexOf(el: unknown): { index: number; returnValue: boolean } {
      const idx = this.items.indexOf(el);
      return { index: idx, returnValue: idx !== -1 };
    }
  }

  class MockDefs {
    readonly items: unknown[] = [];
    Clear(): void {
      this.items.length = 0;
    }
    Append(def: unknown): void {
      this.items.push(def);
    }
  }

  const gridMeta = new WeakMap<object, Record<string, number>>();
  class MockGrid {
    readonly Children = new MockChildren();
    readonly RowDefinitions = new MockDefs();
    readonly ColumnDefinitions = new MockDefs();
    Opacity = 1;
    Visibility = 0;
    Background: unknown = null;
    static SetRow(el: object, v: number) {
      gridMeta.set(el, { ...(gridMeta.get(el) ?? {}), row: v });
    }
    static SetColumn(el: object, v: number) {
      gridMeta.set(el, { ...(gridMeta.get(el) ?? {}), col: v });
    }
    static SetRowSpan(el: object, v: number) {
      gridMeta.set(el, { ...(gridMeta.get(el) ?? {}), rowSpan: v });
    }
    static SetColumnSpan(el: object, v: number) {
      gridMeta.set(el, { ...(gridMeta.get(el) ?? {}), colSpan: v });
    }
    static getMeta(el: object) {
      return gridMeta.get(el);
    }
  }

  class MockWindow {
    Title = '';
    Content: unknown = null;
    Bounds = { Width: 1280, Height: 720 };
    activated = false;
    Activate() {
      this.activated = true;
    }
    Close() {}
  }

  class MockSolidColorBrush {
    constructor(public readonly Color: { A: number; R: number; G: number; B: number }) {}
  }

  (globalThis as Record<string, unknown>)['Microsoft'] = {
    UI: {
      Xaml: {
        Window: MockWindow,
        Visibility: { Visible: 0, Collapsed: 1 },
        GridUnitType: { Auto: 0, Pixel: 1, Star: 2 },
        GridLengthHelper: {
          FromValueAndType: (value: number, type: number) => ({ Value: value, GridUnitType: type }),
        },
        Controls: {
          Grid: MockGrid,
          RowDefinition: class {
            Height: unknown;
          },
          ColumnDefinition: class {
            Width: unknown;
          },
        },
        Media: {
          SolidColorBrush: MockSolidColorBrush,
        },
      },
    },
  };

  return { MockGrid, MockWindow, MockSolidColorBrush };
}

function uninstallMockWinUI() {
  const win = findCurrentWindow();
  if (win) releaseWindow(win);
  setActiveNativeWindow(null);
  delete (globalThis as Record<string, unknown>)['Microsoft'];
  delete (globalThis as Record<string, unknown>)['__nsOwnedWindow'];
}

describe('Dyad migration compatibility & WinUI 3 host support', () => {
  afterEach(() => {
    uninstallMockWinUI();
  });

  it('exposes Color.windows, Color.windowsArgb, and Color.fromWindowsColor', () => {
    const c = new Color('#336699');
    expect(c.windows).toEqual({ A: 255, R: 0x33, G: 0x66, B: 0x99 });
    expect(c.windowsArgb).toBe(c.argb);
    const roundTrip = Color.fromWindowsColor({ A: 128, R: 10, G: 20, B: 30 });
    expect(roundTrip.a).toBe(128);
    expect(roundTrip.r).toBe(10);
    expect(roundTrip.g).toBe(20);
    expect(roundTrip.b).toBe(30);
  });

  it('provides AbortController, AbortSignal, and NativeScriptConfig type', () => {
    const ctrl = new AbortController();
    expect(ctrl.signal).toBeInstanceOf(AbortSignal);
    expect(ctrl.signal.aborted).toBe(false);
    ctrl.abort();
    expect(ctrl.signal.aborted).toBe(true);

    const cfg: NativeScriptConfig = {
      id: 'com.example.dyad',
      appPath: 'src',
      bundler: 'webpack',
      uncaughtErrorPolicy: 'report',
    };
    expect(cfg.id).toBe('com.example.dyad');

    // ImageSource.resize accepts boolean filter flag and AndroidBitmapLike exposes getPixel
    const bmp: AndroidBitmapLike = {
      getWidth: () => 100,
      getHeight: () => 50,
      getPixel: () => 0xff112233,
    };
    const img = new ImageSource(bmp);
    const resized = img.resize(32, true);
    expect(resized.width).toBe(32);
    expect(resized.height).toBe(16);
    expect(img.android?.getPixel(0, 0)).toBe(0xff112233);

    // Application.getRootView defaults to any (assignable to View without cast)
    const root = new View();
    Application.setRootView(root);
    const fetched: View | undefined = Application.getRootView();
    expect(fetched).toBe(root);
    Application.setRootView(undefined);

    // Application.android Observable event methods & activity*Event constants
    Application.setPlatformHost('android', { platform: 'android' });
    const androidApp = Application.android!;
    expect(androidApp.activityBackPressedEvent).toBe('activityBackPressed');
    expect(androidApp.activityResultEvent).toBe('activityResult');
    expect(androidApp.activityCreatedEvent).toBe('activityCreated');
    expect(androidApp.activityDestroyedEvent).toBe('activityDestroyed');
    expect(androidApp.activityStartedEvent).toBe('activityStarted');
    expect(androidApp.activityPausedEvent).toBe('activityPaused');
    expect(androidApp.activityResumedEvent).toBe('activityResumed');
    expect(androidApp.activityStoppedEvent).toBe('activityStopped');
    expect(androidApp.saveActivityStateEvent).toBe('saveActivityState');
    expect(androidApp.activityNewIntentEvent).toBe('activityNewIntent');
    expect(androidApp.activityRequestPermissionsEvent).toBe('activityRequestPermissions');

    let backHandled = 0;
    const onBack = (args: { cancel?: boolean }) => {
      backHandled++;
      args.cancel = true;
    };
    androidApp.on!(androidApp.activityBackPressedEvent!, onBack);
    const backEv = { eventName: 'activityBackPressed', object: Application, cancel: false };
    Application.notify(backEv);
    expect(backHandled).toBe(1);
    expect(backEv.cancel).toBe(true);
    androidApp.off!(androidApp.activityBackPressedEvent!, onBack);
    Application.notify({ eventName: 'activityBackPressed', object: Application });
    expect(backHandled).toBe(1);
    Application.setPlatformHost('android', undefined);

    // ViewBase.cssType is writable (Angular/MasonKit component host elements)
    root.cssType = 'DP-COLLECTION-PAGE';
    expect(root.cssType).toBe('dp-collection-page');

    // Utils.queueMacrotask / dataSerialize / dataDeserialize
    expect(typeof Utils.queueMacrotask).toBe('function');
    expect(Utils.dataSerialize({ a: 1 })).toEqual({ a: 1 });
    expect(Utils.dataDeserialize({ a: 1 })).toEqual({ a: 1 });

    // ViewBase MasonKit hooks: addSinglePseudoClass, _addViewCore, _addViewToNativeVisualTree, _parentChanged, onResumeNativeUpdates
    const hookEvents: string[] = [];
    class CustomContainer extends View {
      override _addViewToNativeVisualTree(c: View, idx?: number): boolean {
        hookEvents.push(`attach:${c.id}:${idx}`);
        return super._addViewToNativeVisualTree(c, idx);
      }
      override _removeViewFromNativeVisualTree(c: View): void {
        hookEvents.push(`detach:${c.id}`);
        super._removeViewFromNativeVisualTree(c);
      }
    }
    class HookChild extends View {
      override _parentChanged(oldP: unknown): void {
        hookEvents.push(`parentChanged:${oldP ? 'removed' : 'added'}`);
      }
      override onResumeNativeUpdates(): void {
        hookEvents.push('resume');
      }
    }
    const container = new CustomContainer();
    const proxyHost = new ProxyViewContainer();
    const hookChild = new HookChild();
    hookChild.id = 'hc1';
    hookChild.addSinglePseudoClass('hover');
    expect(hookChild.cssPseudoClasses.has('hover')).toBe(true);
    hookChild.deleteSinglePseudoClass('hover');
    expect(hookChild.cssPseudoClasses.has('hover')).toBe(false);
    hookChild._setDefaultPaddings({});
    hookChild._resetValue();
    hookChild._inheritStyleScope(undefined);

    proxyHost.addChild(hookChild);
    container.addChild(proxyHost);
    container._setupAsRootView();
    expect(hookEvents).toContain('parentChanged:added');
    expect(hookEvents).toContain('attach:hc1:0');
    expect(hookEvents).toContain('resume');
    proxyHost.removeChild(hookChild);
    expect(hookEvents).toContain('detach:hc1');
    expect(hookEvents).toContain('parentChanged:removed');

    // Lightweight non-ViewBase child (e.g. MasonKit TextNode) inside _children must not crash lifecycle
    const spanLike = new View();
    (spanLike._children as unknown[]).push({ kind: 'TextNode', data: 'hello' });
    expect(() => spanLike._setupAsRootView()).not.toThrow();
    expect(() => spanLike.onLoaded()).not.toThrow();
    expect(() => spanLike.onUnloaded()).not.toThrow();
    expect(() => spanLike._tearDownUI(true)).not.toThrow();

    // Direct Style setters resolve CSS var(--...) without throwing before tokens are applied,
    // and dynamically update once ancestor tokens are set.
    const themeRoot = new GridLayout();
    const themedChild = new View();
    themeRoot.addChild(themedChild);
    expect(() => {
      themedChild.style.color = 'var(--theme-accent-color)';
      themedChild.style.fontSize = 'var(--fontsize)';
    }).not.toThrow();
    themeRoot.style.setUnscopedCssVariable('--theme-accent-color', '#ff3366');
    themeRoot.style.setUnscopedCssVariable('--fontsize', '16');
    expect(themedChild.style.color?.hex).toBe('#FF3366');
    expect(themedChild.style.fontSize).toBe(16);
  });

  it('exposes CSSHelper.createSelector, fromAstNode, CssState, and parseCSSShadow', () => {
    const v = new View();
    v.className = 'card active';
    const sel = CSSHelper.createSelector('.card.active');
    expect(sel.match(v)).toBe(true);
    expect(CSSHelper.createSelector('.other').match(v)).toBe(false);

    const ast = fromAstNode({
      type: 'rule',
      selectors: ['.card'],
      declarations: [{ type: 'declaration', property: 'color', value: 'red' }],
    });
    expect(ast.declarations).toEqual([{ property: 'color', value: 'red' }]);

    const state = new CssState(v);
    expect(typeof CssState.prototype.updateMatch).toBe('function');
    expect(typeof CssState.prototype.updateDynamicState).toBe('function');
    expect(typeof CssState.prototype.onUnloaded).toBe('function');
    state.onLoaded();
    state.onUnloaded();

    const shadow = parseCSSShadow('inset 2px 4px 8px 1px #112233');
    expect(shadow).not.toBeNull();
    expect(shadow?.inset).toBe(true);
    expect(shadow?.offsetX).toEqual({ value: 2, unit: 'px' });
    expect(shadow?.offsetY).toEqual({ value: 4, unit: 'px' });
    expect(shadow?.blurRadius).toEqual({ value: 8, unit: 'px' });
    expect(shadow?.spreadRadius).toEqual({ value: 1, unit: 'px' });
    expect(shadow?.color?.r).toBe(0x11);
  });

  it('exposes PseudoClassHandler, SplitView, _getStyleProperties, applyAllNativeSetters, and property descriptors', () => {
    const calls: boolean[] = [];
    class TestView extends View {
      onHover(subscribe: boolean) {
        calls.push(subscribe);
      }
    }
    PseudoClassHandler('hover')(TestView.prototype, 'onHover', Object.getOwnPropertyDescriptor(TestView.prototype, 'onHover')!);
    const tv = new TestView();
    (tv as unknown as Record<string, (s: boolean) => void>)[':hover']!(true);
    (tv as unknown as Record<string, (s: boolean) => void>)[':hover']!(true);
    (tv as unknown as Record<string, (s: boolean) => void>)[':hover']!(false);
    expect(calls).toEqual([true, false]);

    const sv = new SplitView();
    const child = new View();
    SplitView.setRole(child, 'secondary');
    expect(SplitView.getRole(child)).toBe('secondary');
    expect(splitRoleProperty.name).toBe('splitRole');
    expect(sv.displayMode).toBe('automatic');

    const styleProps = _getStyleProperties();
    expect(styleProps.length).toBeGreaterThan(20);
    expect(styleProps).toContain(textShadowProperty);
    expect(styleProps).toContain(perspectiveProperty);
    expect(valueProperty.name).toBe('value');

    expect(() => applyAllNativeSetters(tv)).not.toThrow();
    expect(ensureGtk()).toBeNull();
    expect(viewForWidget({})).toBeUndefined();

    // CssProperty / CoercibleProperty / ShorthandProperty MasonKit metadata: cssLocalName, sourceKey, keyframe
    expect(opacityProperty.cssLocalName).toBe('opacity');
    expect(opacityProperty.keyframe).toBe('keyframe:opacity');
    expect(backgroundColorProperty.cssLocalName).toBe('background-color');
    expect(backgroundColorProperty.keyframe).toBe('keyframe:backgroundColor');
    expect(marginProperty.cssLocalName).toBe('margin');

    const parent = new GridLayout();
    const leaf = new View();
    parent.addChild(leaf);
    colorProperty.setCssValue(leaf, '#ff0000');
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBe(2); // Css
    leaf.color = '#00ff00';
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBe(3); // Local
    (leaf.style as Record<string, unknown>)[colorProperty.keyframe] = '#0000ff';
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBe(4); // Keyframe
    (leaf.style as Record<string, unknown>)[colorProperty.keyframe] = unsetValue;
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBe(3); // Restored Local
    leaf.color = unsetValue as unknown as string;
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBe(2); // Restored Css
    colorProperty.setCssValue(leaf, unsetValue);
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBeUndefined(); // Default
    parent.color = '#123456';
    expect((leaf.style as Record<symbol, number>)[colorProperty.sourceKey]).toBe(1); // Inherited
  });

  it('creates WinUI 3 native Grids, mounts children via Panel.Children, and resolves getNativeWindow()', () => {
    const { MockGrid, MockWindow } = installMockWinUI();
    expect(isWindowsWinUIRuntime()).toBe(true);

    const win = getCurrentWindow();
    expect(win).toBeInstanceOf(MockWindow);
    setPrimaryWindow(win);
    const nativeWin = new WindowsNativeWindow(win, 'primary', true);
    setActiveNativeWindow(nativeWin);

    expect(getWindowBounds(win)).toEqual({ Width: 1280, Height: 720 });
    expect(getWindowOrientation(win)).toBe('landscape');

    const grid = new GridLayout();
    grid.addRow(new ItemSpec(48, 'pixel'));
    grid.addRow(new ItemSpec(1, 'star'));
    grid.addColumn(new ItemSpec(1, 'star'));

    const proxy = new ProxyViewContainer();
    const child = new View();
    child.row = 1;
    child.col = 0;
    child.opacity = 0.5;
    child.visibility = 'collapse';
    proxy.addChild(child);
    grid.addChild(proxy);

    grid._nativeWindow = nativeWin;
    grid._setupAsRootView();

    expect(grid.nativeViewProtected).toBeInstanceOf(MockGrid);
    const nativeGrid = grid.nativeViewProtected as InstanceType<typeof MockGrid>;
    expect(nativeGrid.RowDefinitions.items.length).toBe(2);
    expect(nativeGrid.ColumnDefinitions.items.length).toBe(1);
    expect(nativeGrid.Children.items).toContain(child.nativeViewProtected);
    expect((child.nativeViewProtected as InstanceType<typeof MockGrid>).Opacity).toBe(0.5);
    expect((child.nativeViewProtected as InstanceType<typeof MockGrid>).Visibility).toBe(1);
    expect(child.getNativeWindow()?.windows?.window).toBe(win);

    // Frame + Page mounting on WinUI 3
    const frame = new Frame();
    const page = new Page();
    const content = new View();
    page.content = content;
    frame._setupAsRootView();
    frame.navigate({ create: () => page });

    const frameGrid = frame.nativeViewProtected as InstanceType<typeof MockGrid>;
    const pageGrid = page.nativeViewProtected as InstanceType<typeof MockGrid>;
    expect(frameGrid.Children.items).toContain(pageGrid);
    expect(pageGrid.Children.items).toContain(content.nativeViewProtected);
  });
});
