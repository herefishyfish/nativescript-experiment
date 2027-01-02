import { afterEach, describe, expect, it } from 'vitest';
import {
  BACKEND_MASON,
  CSSHelper,
  CssProperty,
  CssScope,
  CssState,
  Font,
  Frame,
  GestureStateTypes,
  GestureTypes,
  GridLayout,
  InheritedCssProperty,
  ItemSpec,
  MasonImage,
  MasonInput,
  MasonSabOpcode,
  MasonScroll,
  MasonText,
  MasonTextProp,
  MasonView,
  Page,
  ProxyViewContainer,
  PseudoClassHandler,
  SplitView,
  StandardKernelOpcode,
  StandardSabSession,
  Style,
  SwipeDirection,
  View,
  WindowsNativeWindow,
  _getStyleProperties,
  addTaggedAdditionalCSS,
  applyAllNativeSetters,
  applyCssPropertyValue,
  backgroundColorProperty,
  buildMasonCssBlock,
  colorProperty,
  ensureGtk,
  findCurrentWindow,
  flexDirectionProperty,
  flexGrowProperty,
  flushPendingMasonCssSyncs,
  fontFamilyProperty,
  fromAstNode,
  getCurrentWindow,
  getWindowBounds,
  getWindowOrientation,
  heightProperty,
  installStandardSabSession,
  isWindowsWinUIRuntime,
  marginProperty,
  minHeightProperty,
  opacityProperty,
  parseCSSShadow,
  perspectiveProperty,
  registerMasonElements,
  releaseWindow,
  removeTaggedAdditionalCSS,
  setActiveNativeWindow,
  setPrimaryWindow,
  splitRoleProperty,
  textShadowProperty,
  unsetValue,
  valueProperty,
  viewForWidget,
  widthProperty,
} from '../src/index.js';
import { parseWireColorToArgb } from '@ns-experiment/kernel';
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

  it('defaults flexDirectionProperty to row so flex-direction: column fires setNative', () => {
    expect(flexDirectionProperty.defaultValue).toBe('row');

    const calls: string[] = [];
    class FlexProbeView extends View {
      [flexDirectionProperty.setNative](value: string): void {
        calls.push(value);
      }
    }

    const v = new FlexProbeView();
    v._nativeView = {};
    v._hasNativeView = true;

    flexDirectionProperty.setCssValue(v, 'column');
    expect(v.flexDirection).toBe('column');
    expect(calls).toEqual(['column']);

    flexDirectionProperty.setCssValue(v, unsetValue);
    expect(v.flexDirection).toBe('row');
    expect(calls).toEqual(['column', 'row']);
  });

  it('exposes Style.viewRef.get() and adapts CssProperty.overrideHandlers to pass Style', () => {
    const view = new View();
    expect(typeof (view.style.viewRef as WeakRef<View> & { get?: () => View | undefined }).get).toBe(
      'function',
    );
    expect((view.style.viewRef as WeakRef<View> & { get: () => View | undefined }).get()).toBe(view);

    const testFlexProp = new CssProperty<View, string>({
      name: 'testMasonFlexDir',
      cssName: 'test-mason-flex-dir',
      defaultValue: 'row',
    });
    const testFontProp = new InheritedCssProperty<View, string | undefined>({
      name: 'testMasonFontFamily',
      cssName: 'test-mason-font-family',
      defaultValue: undefined,
    });

    class MasonProbeView extends View {}
    testFlexProp.register(MasonProbeView);
    testFontProp.register(MasonProbeView);

    const converterThis: unknown[] = [];
    const changedTargets: unknown[] = [];
    const resolvedViews: unknown[] = [];
    const sourceCodes: unknown[] = [];

    testFlexProp.overrideHandlers({
      valueConverter(value: string) {
        converterThis.push(this);
        return value.trim().toLowerCase();
      },
      valueChanged(target: any, _oldValue: string, _newValue: string) {
        changedTargets.push(target);
        resolvedViews.push(target?.viewRef?.get?.());
        sourceCodes.push(target?.[testFlexProp.sourceKey]);
      },
    });

    let fontChangedCalls = 0;
    testFontProp.overrideHandlers({
      valueChanged(target: any, _oldValue: string | undefined, newValue: string | undefined) {
        fontChangedCalls++;
        expect(target).toBeInstanceOf(Style);
        expect(target.viewRef.get()).toBe(probe);
        const currentFont = target.fontInternal || Font.default;
        const nextFont = currentFont.withFontFamily(newValue as string);
        expect(nextFont.fontFamily).toBe(newValue);
      },
    });

    const probe = new MasonProbeView();
    (probe as any).testMasonFlexDir = '  COLUMN  ';
    expect((probe as any).testMasonFlexDir).toBe('column');
    expect(converterThis[0]).toBe(probe.style);
    expect(changedTargets[0]).toBe(probe.style);
    expect(resolvedViews[0]).toBe(probe);
    expect(sourceCodes[0]).toBe(3);

    testFontProp.setCssValue(probe, 'Line Awesome Free');
    expect((probe as any).testMasonFontFamily).toBe('Line Awesome Free');
    expect(fontChangedCalls).toBe(1);

    testFontProp.setCssValue(probe, unsetValue);
    expect((probe as any).testMasonFontFamily).toBeUndefined();
    expect(fontChangedCalls).toBe(2);
    expect(fontFamilyProperty.isStyleProperty).toBe(true);
  });

  it('loads custom .ttf/.otf fonts in Font.getAndroidTypeface() from app/fonts and assets', () => {
    const g = globalThis as Record<string, any>;
    const prevAndroid = g.android;
    const prevCom = g.com;
    const prevJava = g.java;
    try {
      const existingPaths = new Set(['/data/user/0/app/files/app/fonts/la-solid-900.ttf']);
      const createdFromFile: string[] = [];
      const createdFromAsset: string[] = [];

      g.com = {
        tns: {
          NativeScriptApplication: {
            getInstance: () => ({
              getApplicationContext: () => ({
                getFilesDir: () => ({ getAbsolutePath: () => '/data/user/0/app/files' }),
                getAssets: () => ({ __mockAssets: true }),
              }),
            }),
          },
        },
      };
      g.java = {
        io: {
          File: class MockJavaFile {
            constructor(private readonly p: string) {}
            exists(): boolean {
              return existingPaths.has(this.p);
            }
          },
        },
      };
      g.android = {
        os: { Build: { VERSION: { SDK_INT: 34 } } },
        graphics: {
          Typeface: {
            DEFAULT: { name: 'DEFAULT' },
            SANS_SERIF: { name: 'SANS_SERIF' },
            SERIF: { name: 'SERIF' },
            MONOSPACE: { name: 'MONOSPACE' },
            NORMAL: 0,
            BOLD: 1,
            ITALIC: 2,
            BOLD_ITALIC: 3,
            createFromFile: (p: string) => {
              createdFromFile.push(p);
              return { customFile: p };
            },
            createFromAsset: (_assets: unknown, assetPath: string) => {
              createdFromAsset.push(assetPath);
              if (assetPath === 'app/fonts/Inter-Regular.otf') {
                return { customAsset: assetPath };
              }
              throw new Error('not found');
            },
            create: (base: unknown, weightOrStyle: number, italic?: boolean) => ({
              base,
              weightOrStyle,
              italic,
            }),
          },
        },
      };

      const iconFont = new Font("'la-solid-900', sans-serif", 20, 'normal', 'normal');
      const tf1 = iconFont.getAndroidTypeface() as any;
      const tf2 = new Font('la-solid-900, sans-serif', 24, 'normal', 'normal').getAndroidTypeface() as any;
      expect(tf1.base).toEqual({ customFile: '/data/user/0/app/files/app/fonts/la-solid-900.ttf' });
      expect(tf1.weightOrStyle).toBe(400);
      expect(tf1.italic).toBe(false);
      expect(tf2).toBe(tf1);
      expect(createdFromFile).toEqual(['/data/user/0/app/files/app/fonts/la-solid-900.ttf']);

      const assetFont = new Font('Inter-Regular', 16, 'italic', 'bold');
      const tfAsset = assetFont.getAndroidTypeface() as any;
      expect(tfAsset.base).toEqual({ customAsset: 'app/fonts/Inter-Regular.otf' });
      expect(tfAsset.weightOrStyle).toBe(700);
      expect(tfAsset.italic).toBe(true);
      expect(createdFromAsset).toContain('app/fonts/Inter-Regular.otf');
    } finally {
      if (prevAndroid === undefined) delete g.android;
      else g.android = prevAndroid;
      if (prevCom === undefined) delete g.com;
      else g.com = prevCom;
      if (prevJava === undefined) delete g.java;
      else g.java = prevJava;
    }
  });

  it('detaches ProxyViewContainer children via _removeViewFromNativeVisualTree, _removeView, and guards non-ViewBase children', () => {
    const attached: View[] = [];
    const detached: View[] = [];

    class CustomAncestor extends View {
      override createNativeView(): unknown {
        return { tag: 'ancestor' };
      }
      override _addViewToNativeVisualTree(child: any, _atIndex?: number): boolean {
        attached.push(child);
        return true;
      }
      override _removeViewFromNativeVisualTree(child: any): void {
        detached.push(child);
      }
    }

    class CustomChild extends View {
      override createNativeView(): unknown {
        return { tag: 'child' };
      }
    }

    const ancestor = new CustomAncestor();
    const proxy = new ProxyViewContainer();
    const emptyState = new CustomChild();
    const listFill = new CustomChild();
    // Simulate a non-ViewBase TextNode entry inside a child
    (emptyState._children as unknown[]).push({ nodeType: 3, text: 'Empty' });

    proxy.addChild(emptyState);
    ancestor.addChild(proxy);
    ancestor._setupUI();

    expect(attached).toEqual([emptyState]);
    expect(emptyState._isAddedToNativeVisualTree).toBe(true);

    // 1. Direct _removeViewFromNativeVisualTree (as called by MasonKit _tearDownUI(false))
    proxy._removeViewFromNativeVisualTree(emptyState);
    expect(detached).toEqual([emptyState]);
    expect(emptyState._isAddedToNativeVisualTree).toBe(false);

    // 2. Angular-style _removeView(child) removes from _children and detaches without double-detaching
    proxy._removeView(emptyState);
    expect(proxy._children).toEqual([]);
    expect(detached).toEqual([emptyState]);

    // 3. Re-add and remove via _removeView(child) while mounted -> detaches once and clears _children
    proxy.addChild(listFill);
    expect(attached).toEqual([emptyState, listFill]);
    proxy._removeView(listFill);
    expect(detached).toEqual([emptyState, listFill]);
    expect(proxy._children).toEqual([]);
    expect(listFill._isAddedToNativeVisualTree).toBe(false);
    expect(listFill.parent).toBeUndefined();
  });

  it('closes all open modal views via ViewBase._closeAllModalViewsInternal()', () => {
    const host = new View();
    host._setupUI();

    const closedOrder: string[] = [];
    const modal1 = new View();
    const modal2 = new View();

    host.showModal(modal1, { closeCallback: () => closedOrder.push('m1') });
    modal1.showModal(modal2, { closeCallback: () => closedOrder.push('m2') });

    expect(host._getRootModalViews()).toEqual([modal1, modal2]);
    host._closeAllModalViewsInternal();

    expect(closedOrder).toEqual(['m2', 'm1']);
    expect(host._getRootModalViews()).toEqual([]);
    expect(host.modal).toBeUndefined();
    expect(modal1.modal).toBeUndefined();

    // Idempotent when no modals are open
    expect(() => host._closeAllModalViewsInternal()).not.toThrow();
  });

  it('detaches Android native children via childNative.getParent() when parent wraps an inner contentView', () => {
    const scrollRemoved: unknown[] = [];
    const contentRemoved: unknown[] = [];

    const innerContentView = {
      removeView(v: unknown) {
        contentRemoved.push(v);
      },
    };
    const scrollNative = {
      addView(_v: unknown, _idx?: number) {},
      removeView(v: unknown) {
        scrollRemoved.push(v);
      },
    };
    const makeChildNative = (id: string) => ({
      id,
      getParent: () => innerContentView,
    });

    class MockScroll extends View {
      override createNativeView(): unknown {
        return scrollNative;
      }
    }
    class MockChild extends View {
      constructor(private readonly nativeObj: unknown) {
        super();
      }
      override createNativeView(): unknown {
        return this.nativeObj;
      }
    }

    const scroll = new MockScroll();
    const directChildNative = makeChildNative('direct');
    const directChild = new MockChild(directChildNative);
    const proxy = new ProxyViewContainer();
    const proxiedChildNative = makeChildNative('proxied');
    const proxiedChild = new MockChild(proxiedChildNative);

    scroll.addChild(directChild);
    proxy.addChild(proxiedChild);
    scroll.addChild(proxy);
    scroll._setupUI();

    scroll.removeChild(directChild);
    proxy.removeChild(proxiedChild);

    expect(contentRemoved).toEqual([directChildNative, proxiedChildNative]);
    expect(scrollRemoved).toEqual([]);
  });

  it('implements ViewBase.parentNode returning _templateParent || parent for Angular view removal', () => {
    const parent1 = new View();
    const parent2 = new View();
    const child = new View();

    expect(child.parentNode).toBeUndefined();

    // Normal visual child inherits parentNode from parent
    parent1.addChild(child);
    expect(child.parentNode).toBe(parent1);

    // Removing child and clearing parentNode (as @nativescript/angular ViewUtil.removeChild does)
    parent1.removeChild(child);
    child.parentNode = null;
    expect(child.parentNode).toBeUndefined();

    // Re-attaching to a new parent restores parentNode automatically
    parent2.addChild(child);
    expect(child.parentNode).toBe(parent2);

    // Detached/template node explicitly sets parentNode without native parent
    const detached = new View();
    detached.parentNode = parent1;
    expect(detached.parent).toBeUndefined();
    expect(detached.parentNode).toBe(parent1);
    detached.parentNode = null;
    expect(detached.parentNode).toBeUndefined();
  });

  it('prefers Style-registered plugin CSS properties over View-registered compat properties and honors registerAlongsideCore', () => {
    class PluginStyle extends Style {}
    const masonGapCalls: Array<[unknown, unknown]> = [];
    const pluginGapProp = new CssProperty<PluginStyle, string | undefined>({
      name: 'gap',
      cssName: 'gap',
      defaultValue: undefined,
      valueChanged(target, _oldValue, newValue) {
        masonGapCalls.push([target, newValue]);
      },
    });
    pluginGapProp.register(PluginStyle);

    // Simulate MasonKit registerAlongsideCore on `padding`: routes Mason views to pluginProp, plain views to core
    const isMasonSym = Symbol('test:isMason');
    const masonPaddingCalls: string[] = [];
    const pluginPaddingProp = new CssProperty<PluginStyle, string | undefined>({
      name: 'padding',
      cssName: 'padding',
      defaultValue: undefined,
      valueChanged(_target, _oldValue, newValue) {
        masonPaddingCalls.push(String(newValue));
      },
    });
    const corePaddingDesc = Object.getOwnPropertyDescriptor(Style.prototype, 'padding')!;
    pluginPaddingProp.register(PluginStyle);
    const masonPaddingDesc = Object.getOwnPropertyDescriptor(PluginStyle.prototype, 'padding')!;
    Object.defineProperty(PluginStyle.prototype, 'padding', {
      configurable: true,
      enumerable: true,
      get() {
        const d = (this.view as any)?.[isMasonSym] ? masonPaddingDesc : corePaddingDesc;
        return d.get?.call(this);
      },
      set(val: any) {
        const d = (this.view as any)?.[isMasonSym] ? masonPaddingDesc : corePaddingDesc;
        d.set?.call(this, val);
      },
    });

    class ProbeView extends View {
      constructor(isMason: boolean) {
        super();
        (this as any)[isMasonSym] = isMason;
        this._style = new PluginStyle(this);
      }
    }

    const masonView = new ProbeView(true);
    const plainView = new ProbeView(false);

    // 1. Direct Style-registered `gap` takes precedence over View-registered `gapProperty`
    applyCssPropertyValue(masonView, 'gap', '12', 'css');
    expect(masonGapCalls).toEqual([[masonView.style, '12']]);

    // 2. registerAlongsideCore wrapper dispatches Mason views to pluginPaddingProp and plain views to core padding
    const scope = new CssScope();
    scope.addCss('.card { padding: 14; }');
    masonView.className = 'card';
    plainView.className = 'card';
    scope.apply(masonView);
    scope.apply(plainView);
    expect(masonPaddingCalls).toEqual(['14']);
    expect(plainView.paddingTop).toBe(14);
  });

  it('skips onResumeNativeUpdates before nativeViewProtected exists (prevents M3Slider pre-mount crash)', () => {
    let resumeCalls = 0;
    class SliderLikeView extends View {
      override createNativeView(): unknown {
        return { setValueFrom: () => {} };
      }
      override onResumeNativeUpdates(): void {
        resumeCalls++;
        // Mirrors @nativescript-community/ui-material-slider calling nativeViewProtected.setValueFrom()
        (this.nativeViewProtected as { setValueFrom: () => void }).setValueFrom();
      }
    }

    const slider = new SliderLikeView();
    const scope = new CssScope();
    scope.addCss('.seek { opacity: 0.9; }');
    scope.apply(slider);
    // Setting className triggers CssScope -> _batchUpdate -> _resumeNativeUpdates before _setupUI
    expect(() => {
      slider.className = 'seek';
    }).not.toThrow();
    expect(resumeCalls).toBe(0);

    // Once _setupUI creates nativeViewProtected, onResumeNativeUpdates runs safely
    slider._setupUI();
    expect(resumeCalls).toBe(1);
  });

  it('wires Android OnTouchListener for pan, swipe, and tap+pan coexistence without double-firing tap', () => {
    const g = globalThis as Record<string, any>;
    const prevAndroid = g.android;
    try {
      let touchListener: { onTouch: (v: any, ev: any) => boolean } | null = null;
      let clickListener: { onClick: () => void } | null = null;
      let disallowIntercept: boolean[] = [];

      g.android = {
        view: {
          View: {
            OnTouchListener: class MockOnTouchListener {
              onTouch: (v: any, ev: any) => boolean;
              constructor(impl: { onTouch: (v: any, ev: any) => boolean }) {
                this.onTouch = impl.onTouch;
              }
            },
            OnClickListener: class MockOnClickListener {
              onClick: () => void;
              constructor(impl: { onClick: () => void }) {
                this.onClick = impl.onClick;
              }
            },
          },
        },
      };

      const makeEvent = (action: number, rawX: number, rawY: number) => ({
        getActionMasked: () => action,
        getRawX: () => rawX,
        getRawY: () => rawY,
        getX: () => rawX,
        getY: () => rawY,
      });

      const nativeView = {
        getResources: () => ({ getDisplayMetrics: () => ({ density: 2 }) }),
        getParent: () => ({
          requestDisallowInterceptTouchEvent: (v: boolean) => disallowIntercept.push(v),
        }),
        setOnTouchListener: (l: any) => {
          touchListener = l;
        },
        setOnClickListener: (l: any) => {
          clickListener = l;
        },
      };

      const view = new View();
      const taps: any[] = [];
      const pans: any[] = [];
      const swipes: any[] = [];
      view.addEventListener('tap', (e: any) => taps.push(e));
      view.addEventListener('pan', (e: any) => pans.push(e));
      view._nativeView = nativeView;
      view._hasNativeView = true;
      view.initNativeView();

      expect(touchListener).not.toBeNull();
      expect(clickListener).toBeNull();

      // 1. Quick tap (< 8 dip move) fires tap and NOT pan
      expect(touchListener!.onTouch(nativeView, makeEvent(0, 100, 100))).toBe(true);
      touchListener!.onTouch(nativeView, makeEvent(2, 104, 102));
      touchListener!.onTouch(nativeView, makeEvent(1, 104, 102));
      expect(taps.length).toBe(1);
      expect(pans.length).toBe(0);

      // 2. Drag past touch slop (density 2: 40px = 20 dip, 120px = 60 dip) fires pan began/changed/ended and NO tap
      touchListener!.onTouch(nativeView, makeEvent(0, 100, 200));
      touchListener!.onTouch(nativeView, makeEvent(2, 140, 320));
      touchListener!.onTouch(nativeView, makeEvent(1, 160, 400));
      expect(taps.length).toBe(1);
      expect(pans.map((p) => p.state)).toEqual([
        GestureStateTypes.began,
        GestureStateTypes.changed,
        GestureStateTypes.ended,
      ]);
      expect(pans[1].deltaX).toBe(20);
      expect(pans[1].deltaY).toBe(60);
      expect(pans[2].deltaX).toBe(30);
      expect(pans[2].deltaY).toBe(100);
      expect(disallowIntercept).toEqual([true, false]);

      // 3. Swipe gesture on a swipe-only view
      const swipeView = new View();
      swipeView.addEventListener('swipe', (e: any) => swipes.push(e));
      swipeView._nativeView = nativeView;
      swipeView._hasNativeView = true;
      swipeView.initNativeView();
      touchListener!.onTouch(nativeView, makeEvent(0, 200, 100));
      touchListener!.onTouch(nativeView, makeEvent(1, 60, 104));
      expect(swipes.length).toBe(1);
      expect(swipes[0].direction).toBe(SwipeDirection.left);

      // 4. Pan-only view with native click listener (MasonKit pattern):
      // quick tap forwards DOWN+UP to nativeV.onTouchEvent; drag cancels native touch with ACTION_CANCEL
      const nativeTouchActions: number[] = [];
      let recycled = 0;
      g.android.view.MotionEvent = {
        obtain: (ev: any) => {
          let act = ev.getActionMasked();
          return {
            getActionMasked: () => act,
            setAction: (a: number) => {
              act = a;
            },
            recycle: () => {
              recycled++;
            },
          };
        },
      };
      const masonNativeView = {
        ...nativeView,
        onTouchEvent: (ev: any) => {
          nativeTouchActions.push(ev.getActionMasked());
          return true;
        },
      };
      const masonPanView = new View();
      const masonPans: any[] = [];
      masonPanView.addEventListener('pan', (e: any) => masonPans.push(e));
      masonPanView._nativeView = masonNativeView;
      masonPanView._hasNativeView = true;
      masonPanView.initNativeView();

      // Quick tap -> native receives DOWN(0) and UP(1), no pan
      touchListener!.onTouch(masonNativeView, makeEvent(0, 100, 100));
      touchListener!.onTouch(masonNativeView, makeEvent(1, 102, 100));
      expect(nativeTouchActions).toEqual([0, 1]);
      expect(masonPans.length).toBe(0);

      // Pan drag -> native receives DOWN(0) then synthetic CANCEL(3), NOT UP(1)
      nativeTouchActions.length = 0;
      touchListener!.onTouch(masonNativeView, makeEvent(0, 100, 100));
      touchListener!.onTouch(masonNativeView, makeEvent(2, 160, 100));
      touchListener!.onTouch(masonNativeView, makeEvent(1, 180, 100));
      expect(nativeTouchActions).toEqual([0, 3]);
      expect(recycled).toBe(1);
      expect(masonPans.map((p) => p.state)).toEqual([
        GestureStateTypes.began,
        GestureStateTypes.changed,
        GestureStateTypes.ended,
      ]);

      // 5. Display density is cached once per OnTouchListener (not queried on every ACTION_MOVE)
      let densityLookups = 0;
      const densityNativeView = {
        ...nativeView,
        getResources: () => ({
          getDisplayMetrics: () => {
            densityLookups++;
            return { density: 2 };
          },
        }),
      };
      const densityView = new View();
      densityView.addEventListener('pan', () => {});
      densityView._nativeView = densityNativeView;
      densityView._hasNativeView = true;
      densityView.initNativeView();
      touchListener!.onTouch(densityNativeView, makeEvent(0, 100, 100));
      for (let i = 1; i <= 10; i++) {
        touchListener!.onTouch(densityNativeView, makeEvent(2, 100 + i * 10, 100));
      }
      touchListener!.onTouch(densityNativeView, makeEvent(1, 200, 100));
      expect(densityLookups).toBe(1);

      // 6. ACTION_MOVE pan frames skip getX()/getY() JNI calls and do not hijack vertical scroll ancestors
      let moveGetXCalls = 0;
      let scrollDisallowCalls = 0;
      const scrollableParent = {
        canScrollVertically: () => true,
        requestDisallowInterceptTouchEvent: () => {
          scrollDisallowCalls++;
        },
      };
      const scrollChildNative = {
        getResources: () => ({ getDisplayMetrics: () => ({ density: 2 }) }),
        getParent: () => scrollableParent,
        setOnTouchListener: (l: any) => {
          touchListener = l;
        },
        setOnClickListener: () => {},
      };
      const scrollPanView = new View();
      scrollPanView.addEventListener('pan', () => {});
      scrollPanView._nativeView = scrollChildNative;
      scrollPanView._hasNativeView = true;
      scrollPanView.initNativeView();

      const makeMoveEvent = (action: number, rawX: number, rawY: number) => ({
        getActionMasked: () => action,
        getRawX: () => rawX,
        getRawY: () => rawY,
        getX: () => {
          if (action === 2) moveGetXCalls++;
          return rawX;
        },
        getY: () => {
          if (action === 2) moveGetXCalls++;
          return rawY;
        },
      });
      touchListener!.onTouch(scrollChildNative, makeMoveEvent(0, 100, 100));
      touchListener!.onTouch(scrollChildNative, makeMoveEvent(2, 102, 200));
      touchListener!.onTouch(scrollChildNative, makeMoveEvent(1, 102, 240));
      expect(moveGetXCalls).toBe(0);
      expect(scrollDisallowCalls).toBe(0);
    } finally {
      if (prevAndroid === undefined) delete g.android;
      else g.android = prevAndroid;
    }
  });

  it('defers app CSS on detached subtrees, shares compiled indexed app scope, and coalesces batched setUnscopedCssVariable without tree walks', () => {
    const cssTag = 'perf-regression-test';
    const rules: string[] = [];
    for (let i = 0; i < 200; i++) {
      rules.push(`.rule-${i} { opacity: 0.8; }`);
    }
    rules.push('.perf-card { background-color: #112233; opacity: 0.75; }');
    addTaggedAdditionalCSS(rules.join('\n'), cssTag);

    try {
      // 1. Detached subtree creation allocates 0 per-view CssScopes and defers CSS evaluation
      const container = new GridLayout();
      const children: View[] = [];
      for (let i = 0; i < 100; i++) {
        const v = new View();
        v.className = 'perf-card';
        v.id = `card-${i}`;
        container.addChild(v);
        children.push(v);
      }
      expect(container.styleScope).toBeUndefined();
      expect(children[0]!.styleScope).toBeUndefined();
      expect(children[0]!.opacity).toBe(1);

      // 2. Mounting root applies indexed shared app CSS once cleanly
      container._setupUI();
      expect(container.styleScope).toBeUndefined();
      expect(children[0]!.styleScope).toBeUndefined();
      expect(children[0]!.opacity).toBe(0.75);
      expect(children[99]!.opacity).toBe(0.75);

      // 3. 80 consecutive setUnscopedCssVariable calls perform ZERO synchronous eachDescendant tree walks
      const varChild = children[0]!;
      varChild.style.color = 'var(--perf-accent)';
      let eachDescendantCalls = 0;
      const origEachDescendant = container.eachDescendant.bind(container);
      container.eachDescendant = ((cb: any) => {
        eachDescendantCalls++;
        return origEachDescendant(cb);
      }) as any;

      for (let i = 0; i < 80; i++) {
        container.style.setUnscopedCssVariable(`--tok-${i}`, `#${String(i).padStart(6, '0')}`);
      }
      container.style.setUnscopedCssVariable('--perf-accent', '#44aa88');
      expect(eachDescendantCalls).toBe(0);
      // Reading style.color synchronously flushes only var-bound styles and returns fresh value
      expect(varChild.style.color?.hex).toBe('#44AA88');

      // 4. Mounted parent insertChild applies CSS once inside _setupUI, and playAnimations:true hits viewLastApplied O(1) cache
      let opacitySetNativeCalls = 0;
      class TrackedOpacityView extends View {
        override createNativeView(): unknown {
          return { setAlpha: () => {} };
        }
        [opacityProperty.setNative](_val: number): void {
          opacitySetNativeCalls++;
        }
      }
      container.onLoaded();
      const lateChild = new TrackedOpacityView();
      lateChild.className = 'perf-card';
      container.addChild(lateChild);
      expect(lateChild.opacity).toBe(0.75);
      expect(opacitySetNativeCalls).toBe(1);

      // Re-invoking _onCssStateChange with playAnimations:true (loaded tree) hits O(1) cache without re-writing native
      lateChild._onCssStateChange();
      expect(opacitySetNativeCalls).toBe(1);
    } finally {
      removeTaggedAdditionalCSS(cssTag);
    }
  });

  it('normalizes hyphenated CSS type selectors matching @nativescript/core & MasonKit Angular cssType', () => {
    const scope = new CssScope();
    scope.addCss(`
      dp-virtual-list, dp-virtual-grid { height: 100%; opacity: 0.85; }
      stack-layout { opacity: 0.5; }
    `);

    const masonVirtualList = new View();
    masonVirtualList.cssType = 'dpvirtual-list';
    scope.apply(masonVirtualList);
    expect(masonVirtualList.opacity).toBe(0.85);
    expect(masonVirtualList.height).toBe('100%');

    const hyphenVirtualGrid = new View();
    hyphenVirtualGrid.cssType = 'dp-virtual-grid';
    scope.apply(hyphenVirtualGrid);
    expect(hyphenVirtualGrid.opacity).toBe(0.85);

    const pascalVirtualList = new View();
    pascalVirtualList.cssType = 'DpVirtualList';
    scope.apply(pascalVirtualList);
    expect(pascalVirtualList.opacity).toBe(0.85);

    const stack = new View();
    stack.cssType = 'stacklayout';
    scope.apply(stack);
    expect(stack.opacity).toBe(0.5);
  });

  it('applies CSS before _addViewToNativeVisualTree, resolves CssProperty.isSet(style), and invokes MasonKit foreignProto setters', () => {
    const cssTag = 'foreign-adopt-test';
    addTaggedAdditionalCSS(
      `
      .m-collection-fill { width: 100%; height: 100%; flex-grow: 1; min-height: 0; }
      .m-collection-compact { height: 240; flex-grow: 0; }
      `,
      cssTag,
    );

    try {
      const seenAtAttach: Record<string, unknown> = {};
      const shadowWrites: Array<[string, unknown, boolean]> = [];

      class MockMasonParent extends View {
        override createNativeView(): unknown {
          return { tag: 'mason-div' };
        }
        override _addViewToNativeVisualTree(child: View, _atIndex?: number): boolean {
          // Simulate MasonKit's adoptForeignLayout(child) reading property.isSet(style) on mount
          const style = child.style;
          seenAtAttach['widthIsSet'] = widthProperty.isSet(style as any);
          seenAtAttach['heightIsSet'] = heightProperty.isSet(style as any);
          seenAtAttach['flexGrowIsSet'] = flexGrowProperty.isSet(style as any);
          seenAtAttach['minHeightIsSet'] = minHeightProperty.isSet(style as any);
          seenAtAttach['width'] = style.width;
          seenAtAttach['height'] = style.height;
          seenAtAttach['flexGrow'] = style.flexGrow;

          // Simulate MasonKit installing foreignProto shadow setters on style
          const baseProto = Object.getPrototypeOf(style);
          const shadow = Object.create(baseProto);
          for (const [prop, key] of [
            [heightProperty, 'height'],
            [flexGrowProperty, 'flex-grow'],
          ] as const) {
            const desc = Object.getOwnPropertyDescriptor(Style.prototype, key)!;
            Object.defineProperty(shadow, key, {
              configurable: true,
              enumerable: true,
              get: desc.get,
              set(val: any) {
                desc.set!.call(this, val);
                shadowWrites.push([key, val, prop.isSet(this)]);
              },
            });
          }
          Object.setPrototypeOf(style, shadow);
          return true;
        }
      }

      const parent = new MockMasonParent();
      parent._setupUI();
      parent.onLoaded();

      const foreignChild = new View();
      foreignChild.className = 'm-collection-fill';
      parent.addChild(foreignChild);

      // 1. CSS layout properties were applied BEFORE _addViewToNativeVisualTree ran adoptForeignLayout
      expect(seenAtAttach['widthIsSet']).toBe(true);
      expect(seenAtAttach['heightIsSet']).toBe(true);
      expect(seenAtAttach['flexGrowIsSet']).toBe(true);
      expect(seenAtAttach['minHeightIsSet']).toBe(true);
      expect(seenAtAttach['flexGrow']).toBe(1);

      // 2. Dynamic CSS class switch invokes foreignProto shadow setters with isSet(style) === true
      foreignChild.className = 'm-collection-compact';
      expect(shadowWrites.some(([k, v, isSet]) => k === 'height' && v === '240' && isSet)).toBe(true);
      expect(shadowWrites.some(([k, v, isSet]) => k === 'flex-grow' && v === '0' && isSet)).toBe(true);
    } finally {
      removeTaggedAdditionalCSS(cssTag);
    }
  });

  it('parses transparent, rgb(), and rgba() in parseWireColorToArgb', () => {
    expect(parseWireColorToArgb('transparent')).toBe(0x00000000);
    expect(parseWireColorToArgb('rgb(255, 128, 0)')).toBe(0xffff8000);
    expect(parseWireColorToArgb('rgba(255, 0, 128, 0.5)')).toBe(0x80ff0080);
    expect(parseWireColorToArgb('rgba(16, 32, 48, 0)')).toBe(0x00102030);
    expect(parseWireColorToArgb('#112233')).toBe(0xff112233);
  });

  it('exposes view.android for foreign views on Android even with _sabSession === null and cancels pending MasonKit foreign style sync on tearDownUI', () => {
    const g = globalThis as Record<string, unknown>;
    const prevAndroid = g['android'];
    g['android'] = {};
    try {
      const foreignStyleSym = Symbol('mason:foreignStyle');
      let hasDirty = true;
      let syncSentWithNull = false;

      const parent = new (class extends View {
        override createNativeView(): unknown {
          return { tag: 'mason-div' };
        }
        override _addViewToNativeVisualTree(child: View): boolean {
          // Simulate MasonKit adoptForeignLayout attaching a dirty helper queued for microtask flush
          const helper = {
            view: child,
            resetState() {
              hasDirty = false;
            },
            flush() {
              if (!hasDirty) return;
              if (!this.view.android) {
                syncSentWithNull = true;
              }
            },
          };
          (child as unknown as Record<symbol, unknown>)[foreignStyleSym] = helper;
          return true;
        }
        override _removeViewFromNativeVisualTree(child: View): void {
          // Simulate MasonKit releaseForeignLayout clearing the symbol without resetting dirty state
          (child as unknown as Record<symbol, unknown>)[foreignStyleSym] = undefined;
        }
      })();

      const fakeAndroidNative = { tag: 'android-material-button' };
      const foreignChild = new (class extends View {
        override createNativeView(): unknown {
          return fakeAndroidNative;
        }
      })();

      parent._setupUI();
      parent.addChild(foreignChild);

      // 1. Even with _sabSession === null and nativeViewBridge === null, view.android returns nativeViewProtected on Android
      expect(foreignChild._sabSession).toBeNull();
      expect(foreignChild.android).toBe(fakeAndroidNative);

      // Grab the helper before teardown so we can simulate MasonKit's deferred microtask flush
      const helper = (foreignChild as unknown as Record<symbol, { flush: () => void }>)[
        foreignStyleSym
      ]!;
      expect(helper).toBeDefined();

      // 2. Removing / tearing down the foreign child in the same turn cancels pending dirty sync
      parent.removeChild(foreignChild);
      expect(foreignChild.android).toBeUndefined();
      expect(hasDirty).toBe(false);

      // 3. Deferred microtask flush does NOT invoke syncStyleParts with null view
      helper.flush();
      expect(syncSentWithNull).toBe(false);
    } finally {
      if (prevAndroid === undefined) {
        delete g['android'];
      } else {
        g['android'] = prevAndroid;
      }
    }
  });

  it('registers Mason v2 HTML/Mason elements, emits BACKEND_MASON SAB ops + applyCssBlock + custom fontFamily, and hosts foreign views', () => {
    const registered = new Map<string, { ctor: new () => any; meta: any }>();
    registerMasonElements((tag, resolver, meta) => {
      registered.set(tag, { ctor: resolver(), meta });
    });

    expect(registered.get('div')?.ctor).toBe(MasonView);
    expect(registered.get('span')?.ctor).toBe(MasonText);
    expect(registered.get('img')?.ctor).toBe(MasonImage);
    expect(registered.get('scroll')?.ctor).toBe(MasonScroll);
    expect(registered.get('input')?.ctor).toBe(MasonInput);
    expect(registered.get('main')?.ctor).toBe(MasonView);
    expect(registered.get('header')?.ctor).toBe(MasonView);
    expect(registered.get('nav')?.ctor).toBe(MasonView);

    // Multi-TextNode Angular reconciliation on MasonText
    const span = new MasonText();
    const textMeta = registered.get('span')!.meta;
    let cb1: ((t: string) => void) | undefined;
    const t1 = {
      text: '54 tracks',
      registerTextChange(cb: (t: string) => void) {
        cb1 = cb;
      },
      unregisterTextChange() {},
    };
    const t2 = {
      text: ' · 11 min',
      registerTextChange() {},
      unregisterTextChange() {},
    };
    textMeta.insertInvisibleNode(span, t1);
    textMeta.insertInvisibleNode(span, t2);
    expect(span.text).toBe('54 tracks · 11 min');
    t1.text = '55 tracks';
    cb1?.('55 tracks');
    expect(span.text).toBe('55 tracks · 11 min');

    // Capture SAB ring ops via a mock transport
    const pushed: Array<{ op: number; nodeId: number; a0: number; a1: number; propId: number; str?: string }> = [];
    const ringMock = {
      push(op: number, nodeId: number, a0 = 0, a1 = 0, propId = 0) {
        pushed.push({ op, nodeId, a0, a1, propId });
        return true;
      },
      pushString(op: number, nodeId: number, propId: number, str: string) {
        pushed.push({ op, nodeId, a0: 0, a1: 0, propId, str });
        return true;
      },
      getCount() {
        return pushed.length;
      },
      reset() {},
    };
    const session = new StandardSabSession({
      ring: ringMock as any,
      transport: { flush: () => 0 },
      provider: {
        getHostContext: () => ({}),
        registerHostedView: () => 42,
        hasBackend: (id: number) => id === BACKEND_MASON || id === 1,
      },
    });
    installStandardSabSession(session);

    const cssTag = 'mason-v2-e2e-test';
    addTaggedAdditionalCSS(
      `
      .m-top-bar { display: flex; align-items: center; gap: 12px; border-bottom-width: 1px; border-bottom-color: #334455; }
      .m-icon { font-family: 'Line Awesome Free'; font-size: 20; color: #ffffff; }
      .m-foreign-btn { width: 120px; height: 40px; flex-grow: 1; }
      `,
      cssTag,
    );

    try {
      const root = new MasonView();
      root.className = 'm-top-bar';

      const icon = new MasonText();
      icon.className = 'm-icon';
      icon.text = '\uf04b';
      root.addChild(icon);

      class MockM3Button extends View {
        override createNativeView(): unknown {
          return { tag: 'MaterialButton' };
        }
      }
      const m3Btn = new MockM3Button();
      m3Btn.className = 'm-foreign-btn';
      root.addChild(m3Btn);

      root._setupUI(null);

      // 1. MasonView created on BACKEND_MASON with OP_WIDGET_VIEW (0xA0)
      const rootCreate = pushed.find((p) => p.op === StandardKernelOpcode.CREATE_NODE && p.nodeId === root._sabNodeId);
      expect(rootCreate?.a0).toBe(MasonSabOpcode.VIEW);
      expect((rootCreate?.a1 ?? 0) & 0xff).toBe(BACKEND_MASON);

      // 2. display: flex automatically emits flex-direction: row and border-bottom-style: solid
      const rootCss = pushed.find((p) => p.op === StandardKernelOpcode.APPLY_CSS_BLOCK && p.nodeId === root._sabNodeId);
      expect(rootCss?.str).toContain('display:flex');
      expect(rootCss?.str).toContain('flex-direction:row');
      expect(rootCss?.str).toContain('align-items:center');
      expect(rootCss?.str).toContain('gap:12px');
      expect(rootCss?.str).toContain('border-bottom-width:1px');
      expect(rootCss?.str).toContain('border-bottom-style:solid');
      expect(rootCss?.str).toContain('border-bottom-color:#334455');

      // 3. MasonText emits FONT_FAMILY (propId=7) + TEXT (propId=1) + CSS typography
      const iconFont = pushed.find(
        (p) => p.op === MasonSabOpcode.TEXT && p.nodeId === icon._sabNodeId && p.propId === MasonTextProp.FONT_FAMILY,
      );
      expect(iconFont?.str).toBe('Line Awesome Free');
      const iconText = pushed.find(
        (p) => p.op === MasonSabOpcode.TEXT && p.nodeId === icon._sabNodeId && p.propId === MasonTextProp.TEXT,
      );
      expect(iconText?.str).toBe('\uf04b');

      // 4. Foreign plugin view (M3Button) inside MasonView is adopted onto BACKEND_MASON with foreign-layout CSS only
      expect(m3Btn._sabBackendId).toBe(BACKEND_MASON);
      expect(m3Btn._sabHosted).toBe(true);
      const btnCss = pushed.find((p) => p.op === StandardKernelOpcode.APPLY_CSS_BLOCK && p.nodeId === m3Btn._sabNodeId);
      expect(btnCss?.str).toContain('width:120px');
      expect(btnCss?.str).toContain('height:40px');
      expect(btnCss?.str).toContain('flex-grow:1');

      // 5. Dynamic style mutation coalesces via microtask into a single applyCssBlock
      // and NEVER emits legacy BACKEND_STANDARD HOST_SET_BG_COLOR / LAYOUT_SET_EDGES_F32 ops
      root.style.backgroundColor = '#7b3aec';
      flushPendingMasonCssSyncs();
      root.style.backgroundColor = 'transparent';
      flushPendingMasonCssSyncs();
      const updatedCss = pushed.filter(
        (p) => p.op === StandardKernelOpcode.APPLY_CSS_BLOCK && p.nodeId === root._sabNodeId,
      );
      expect(updatedCss.length).toBeGreaterThanOrEqual(3);
      expect(updatedCss[updatedCss.length - 1]?.str).toContain('background-color:rgba(0,0,0,0)');
      expect(
        pushed.filter(
          (p) => p.op === StandardKernelOpcode.HOST_SET_BG_COLOR && p.nodeId === root._sabNodeId,
        ),
      ).toHaveLength(0);
      expect(
        pushed.filter(
          (p) => p.op === StandardKernelOpcode.LAYOUT_SET_EDGES_F32 && p.nodeId === root._sabNodeId,
        ),
      ).toHaveLength(0);

      // 5b. Angular `[style.display]="'none'"` writes through `view.style.display` -> `displayProperty` -> `applyCssBlock`
      root.style.display = 'none';
      flushPendingMasonCssSyncs();
      const afterHide = pushed.filter(
        (p) => p.op === StandardKernelOpcode.APPLY_CSS_BLOCK && p.nodeId === root._sabNodeId,
      );
      expect(afterHide[afterHide.length - 1]?.str).toContain('display:none');
      root.style.display = 'flex';
      flushPendingMasonCssSyncs();
      const afterShow = pushed.filter(
        (p) => p.op === StandardKernelOpcode.APPLY_CSS_BLOCK && p.nodeId === root._sabNodeId,
      );
      expect(afterShow[afterShow.length - 1]?.str).toContain('display:flex;flex-direction:row');

      // 5c. Explicit `top: 0; left: 0; right: 0; bottom: 0; overflow: hidden;` emits all 4 insets & HOST_SET_CLIP
      const overlay = new MasonView();
      overlay.style.position = 'absolute';
      overlay.style.top = 0;
      overlay.style.left = 0;
      overlay.style.right = 0;
      overlay.style.bottom = 0;
      overlay.style.overflow = 'hidden';
      root.addChild(overlay);
      const overlayCss = pushed.find(
        (p) => p.op === StandardKernelOpcode.APPLY_CSS_BLOCK && p.nodeId === overlay._sabNodeId,
      );
      expect(overlayCss?.str).toContain('position:absolute');
      expect(overlayCss?.str).toContain('top:0px');
      expect(overlayCss?.str).toContain('left:0px');
      expect(overlayCss?.str).toContain('right:0px');
      expect(overlayCss?.str).toContain('bottom:0px');
      const overlayClip = pushed.find(
        (p) => p.op === StandardKernelOpcode.HOST_SET_CLIP && p.nodeId === overlay._sabNodeId,
      );
      expect(overlayClip?.a0).toBe(1);

      // Also sanity-check buildMasonCssBlock standalone
      expect(buildMasonCssBlock(m3Btn, 'foreign-layout')).toContain('width:120px');

      // 6. Touch gestures (pan) on a lazy SAB MasonView materialize nativeViewProtected & wire OnTouchListener
      const g = globalThis as Record<string, any>;
      const prevAndroid = g['android'];
      let attachedTouchListener: unknown = null;
      const materializedView = {
        setOnTouchListener(l: unknown) {
          attachedTouchListener = l;
        },
        setOnClickListener() {},
        setClickable() {},
      };
      g['android'] = {
        view: {
          View: {
            OnTouchListener: class {
              constructor(public impl: any) {}
            },
            OnClickListener: class {
              constructor(public impl: any) {}
            },
          },
        },
      };
      try {
        (session as any).materializeNativeView = () => materializedView;
        const panHost = new MasonView();
        panHost.on(GestureTypes.pan, () => {});
        root.addChild(panHost);
        expect(panHost._nativeView).toBe(materializedView);
        expect(attachedTouchListener).not.toBeNull();
      } finally {
        if (prevAndroid === undefined) delete g['android'];
        else g['android'] = prevAndroid;
      }
    } finally {
      removeTaggedAdditionalCSS(cssTag);
      installStandardSabSession(null);
    }
  });
});
