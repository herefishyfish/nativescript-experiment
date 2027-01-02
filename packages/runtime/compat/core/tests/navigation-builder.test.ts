import { afterEach, describe, expect, it } from 'vitest';
import {
  Builder,
  ModuleNameResolver,
  ParserEventType,
  QualifierMatcher,
  XmlParser,
  _setResolver,
  bindingConstants,
  findMatch,
  getBindingOptions,
  registerModule,
  sanitizeModuleName,
  splitPlatform,
  stripQualifiers,
  unregisterModule,
  type ParserEvent,
  type PlatformContext,
} from '../src/builder/index.js';
import {
  CoreTypes,
  CubicBezierAnimationCurve,
  Enums,
  FixedLength,
  Length,
  PercentLength,
  setDisplayDensity,
} from '../src/core-types.js';
import {
  Button,
  GridLayout,
  Label,
  StackLayout,
  View,
  clearElementRegistry,
  createAndroidNativeViewBridge,
  fromObject,
  installNativeViewBridge,
  mountAndroidLegacyRoot,
} from '../src/index.js';
import {
  ActionBar,
  ActionItem,
  Frame,
  NavigationButton,
  Page,
  Placeholder,
  ProxyViewContainer,
  TabView,
  TabViewItem,
  frameStack,
  type CreateViewEventData,
  type NavigatedData,
  type SelectedIndexChangedEventData,
} from '../src/navigation/index.js';

const registeredTestModules: string[] = [];

function registerTestMod(name: string, loader: (n: string) => unknown): void {
  registeredTestModules.push(name);
  registerModule(name, loader);
}

afterEach(() => {
  for (const mod of registeredTestModules) {
    unregisterModule(mod);
  }
  registeredTestModules.length = 0;
  _setResolver(undefined);
  setDisplayDensity(null);
  Length.setRootFontSize(16);
  clearElementRegistry();
  installNativeViewBridge(null);
  while (frameStack.length > 0) {
    frameStack.pop()!._isInFrameStack = false;
  }
  delete (globalThis as Record<string, unknown>)['org'];
  delete (globalThis as Record<string, unknown>)['android'];
});

function rectOf(view: View) {
  const loc = view.getLocationInWindow();
  const size = view.getActualSize();
  return { x: loc.x, y: loc.y, width: size.width, height: size.height };
}

/* ============================================================================
 * 1. CoreTypes, Length, FixedLength, PercentLength
 * ============================================================================ */

describe('CoreTypes, Length, and PercentLength', () => {
  it('exposes CoreTypes namespaces, validators, parsers, AnimationCurve, and Enums', () => {
    expect(CoreTypes.HorizontalAlignment.left).toBe('left');
    expect(CoreTypes.HorizontalAlignment.center).toBe('center');
    expect(CoreTypes.HorizontalAlignment.right).toBe('right');
    expect(CoreTypes.HorizontalAlignment.stretch).toBe('stretch');
    expect(CoreTypes.HorizontalAlignment.isValid('center')).toBe(true);
    expect(CoreTypes.HorizontalAlignment.isValid('bogus')).toBe(false);
    expect(CoreTypes.HorizontalAlignment.parse('CENTER')).toBe('center');
    expect(() => CoreTypes.HorizontalAlignment.parse('bogus')).toThrow();

    expect(CoreTypes.VerticalAlignment.top).toBe('top');
    expect(CoreTypes.VerticalAlignment.middle).toBe('middle');
    expect(CoreTypes.VerticalAlignment.bottom).toBe('bottom');
    expect(CoreTypes.VerticalAlignment.stretch).toBe('stretch');
    expect(CoreTypes.VerticalAlignment.parse('center')).toBe('middle');

    expect(CoreTypes.Visibility.visible).toBe('visible');
    expect(CoreTypes.Visibility.hidden).toBe('hidden');
    expect(CoreTypes.Visibility.collapse).toBe('collapse');
    expect(CoreTypes.Visibility.parse('collapsed')).toBe('collapse');

    expect(CoreTypes.Orientation.horizontal).toBe('horizontal');
    expect(CoreTypes.Orientation.vertical).toBe('vertical');
    expect(CoreTypes.FontWeight.bold).toBe('bold');
    expect(CoreTypes.FontWeight.semiBold).toBe('600');
    expect(CoreTypes.TextAlignment.justify).toBe('justify');
    expect(CoreTypes.ImageStretch.aspectFit).toBe('aspectFit');
    expect(CoreTypes.Stretch.aspectFill).toBe('aspectFill');
    expect(CoreTypes.DeviceType.Phone).toBe('Phone');
    expect(CoreTypes.DeviceType.Tablet).toBe('Tablet');
    expect(CoreTypes.Dock.bottom).toBe('bottom');
    expect(CoreTypes.FontAttributes.Bold).toBe(1);
    expect(CoreTypes.FontAttributes.Italic).toBe(2);

    const curve = CoreTypes.AnimationCurve.cubicBezier(0.25, 0.1, 0.25, 1);
    expect(curve).toBeInstanceOf(CubicBezierAnimationCurve);
    expect(curve).toMatchObject({ x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 });
    expect(Enums.Visibility.collapse).toBe('collapse');
    expect(Enums.Stretch.fill).toBe('fill');
  });

  it('Length & FixedLength parse, equals, convertToString, toDevicePixels, and zero', () => {
    expect(Length.zero).toEqual({ value: 0, unit: 'px' });
    expect(Length.parse('auto')).toBe('auto');
    expect(Length.parse('24')).toBe(24);
    expect(Length.parse('24dip')).toBe(24);
    expect(Length.parse('16px')).toEqual({ unit: 'px', value: 16 });
    expect(Length.parse('-8px')).toEqual({ unit: 'px', value: -8 });
    expect(Length.parse('2rem')).toBe(32);

    Length.setRootFontSize(20);
    expect(Length.getRootFontSize()).toBe(20);
    expect(Length.parse('1.5rem')).toBe(30);

    expect(Length.equals('auto', 'auto')).toBe(true);
    expect(Length.equals('auto', 'initial')).toBe(true);
    expect(Length.equals(10, { unit: 'dip', value: 10 })).toBe(true);
    expect(Length.equals({ unit: 'px', value: 10 }, { unit: 'px', value: 10 })).toBe(true);
    expect(Length.equals({ unit: 'px', value: 10 }, 10)).toBe(false);
    expect(Length.equals(Length.zero, { unit: 'px', value: 0 })).toBe(true);

    expect(Length.convertToString('auto')).toBe('auto');
    expect(Length.convertToString(42)).toBe('42');
    expect(Length.convertToString({ unit: 'px', value: 12 })).toBe('12px');
    expect(Length.convertToString({ unit: 'dip', value: 8 })).toBe('8dip');

    setDisplayDensity(2);
    expect(Length.toDevicePixels(10)).toBe(20);
    expect(Length.toDevicePixels({ unit: 'dip', value: 15 })).toBe(30);
    expect(Length.toDevicePixels({ unit: 'px', value: 15 })).toBe(15);
    expect(Length.toDevicePixels('auto', -1)).toBe(-1);
    expect(Number.isNaN(Length.toDevicePixels('auto'))).toBe(true);
    expect(FixedLength.toDevicePixels(12)).toBe(24);
  });

  it('PercentLength parses %, px, dip, throws on invalid strings, and passes unsupported types through', () => {
    expect(PercentLength.parse('4px')).toEqual({ unit: 'px', value: 4 });
    expect(PercentLength.parse('-4px')).toEqual({ unit: 'px', value: -4 });
    expect(PercentLength.parse('4%')).toEqual({ unit: '%', value: 0.04 });
    expect(PercentLength.parse('17%')).toEqual({ unit: '%', value: 0.17 });
    expect(PercentLength.parse('-27%')).toEqual({ unit: '%', value: -0.27 });
    expect(PercentLength.parse('auto')).toBe('auto');

    for (const bad of ['-l??%', 'qre%', 'undefinedpx', 'undefined', '-frog%', '%']) {
      expect(() => PercentLength.parse(bad)).toThrow();
    }

    const passthroughObj = { baz: true };
    expect(PercentLength.parse(null as any)).toBeNull();
    expect(PercentLength.parse(undefined as any)).toBeUndefined();
    expect(PercentLength.parse(passthroughObj as any)).toBe(passthroughObj);

    expect(PercentLength.convertToString({ unit: '%', value: 0.5 })).toBe('50%');
    expect(PercentLength.convertToString({ unit: '%', value: 0.29 })).toBe('29%');
    expect(PercentLength.equals({ unit: '%', value: 0.5 }, { unit: '%', value: 0.5 })).toBe(true);
    expect(PercentLength.equals({ unit: '%', value: 0.5 }, 0.5)).toBe(false);

    setDisplayDensity(2);
    expect(PercentLength.toDevicePixels({ unit: '%', value: 0.25 }, 0, 400)).toBe(100);
    expect(PercentLength.toDevicePixels('auto', -2, 400)).toBe(-2);
  });
});

/* ============================================================================
 * 2. Frame, Page, BackStack, and Navigation Lifecycle Events
 * ============================================================================ */

describe('Frame navigation stack and Page lifecycle', () => {
  it('tracks Frame.topmost(), Frame.getFrameById(), and multi-frame ordering', () => {
    const f1 = new Frame();
    f1.id = 'initialFrame';
    f1.navigate(() => new Page());

    expect(Frame.topmost()).toBe(f1);
    expect(Frame.getFrameById('initialFrame')).toBe(f1);

    const f2 = new Frame();
    f2.id = 'newFrame';
    f2.navigate(() => new Page());

    expect(Frame.topmost()).toBe(f2);
    expect(Frame.getFrameById('newFrame')).toBe(f2);

    f1.navigate(() => new Page());
    expect(Frame.topmost()).toBe(f1);
    expect(Frame._stack()).toHaveLength(2);

    f1._removeFromFrameStack();
    expect(Frame.topmost()).toBe(f2);
  });

  it('executes exact Page lifecycle sequence on forward and back navigation', () => {
    const frame = new Frame();
    frame._setupUI(null);
    frame.onLoaded();

    const events: string[] = [];

    const page1 = new Page();
    page1.id = 'p1';
    page1.on(Page.navigatingToEvent, (e: NavigatedData) =>
      events.push(`p1:navigatingTo(back=${e.isBackNavigation})`),
    );
    page1.on(Page.loadedEvent, () => {
      events.push(`p1:loaded(isCurrent=${frame.currentPage === page1})`);
    });
    page1.on(Page.navigatedToEvent, (e: NavigatedData) =>
      events.push(`p1:navigatedTo(back=${e.isBackNavigation},isCurrent=${frame.currentPage === page1})`),
    );
    page1.on(Page.navigatingFromEvent, (e: NavigatedData) =>
      events.push(`p1:navigatingFrom(back=${e.isBackNavigation})`),
    );
    page1.on(Page.unloadedEvent, () => events.push('p1:unloaded'));
    page1.on(Page.navigatedFromEvent, (e: NavigatedData) =>
      events.push(`p1:navigatedFrom(back=${e.isBackNavigation})`),
    );

    const ctx2 = { itemId: 42 };
    const page2 = new Page();
    page2.id = 'p2';
    page2.on(Page.navigatingToEvent, (e: NavigatedData) => {
      expect(e.context).toBe(ctx2);
      events.push(`p2:navigatingTo(back=${e.isBackNavigation})`);
    });
    page2.on(Page.loadedEvent, () => {
      events.push(`p2:loaded(isCurrent=${frame.currentPage === page2})`);
    });
    page2.on(Page.navigatedToEvent, (e: NavigatedData) => {
      expect(e.context).toBe(ctx2);
      events.push(`p2:navigatedTo(back=${e.isBackNavigation},isCurrent=${frame.currentPage === page2})`);
    });
    page2.on(Page.navigatingFromEvent, (e: NavigatedData) =>
      events.push(`p2:navigatingFrom(back=${e.isBackNavigation})`),
    );
    page2.on(Page.unloadedEvent, () => events.push('p2:unloaded'));
    page2.on(Page.navigatedFromEvent, (e: NavigatedData) =>
      events.push(`p2:navigatedFrom(back=${e.isBackNavigation})`),
    );

    frame.navigate(() => page1);
    expect(frame.currentPage).toBe(page1);
    expect(page1.frame).toBe(frame);
    expect(frame.canGoBack()).toBe(false);

    frame.navigate({ create: () => page2, context: ctx2, bindingContext: { hello: 'world' } });
    expect(frame.currentPage).toBe(page2);
    expect(page2.navigationContext).toBe(ctx2);
    expect(page2.bindingContext).toEqual({ hello: 'world' });
    expect(frame.backStack).toHaveLength(1);
    expect(frame.canGoBack()).toBe(true);

    frame.goBack();
    expect(frame.currentPage).toBe(page1);
    expect(frame.backStack).toHaveLength(0);
    expect(page2.parent).toBeUndefined();
    expect(page2.frame).toBeNull();
    expect(page2.navigationContext).toBeUndefined();

    expect(events).toEqual([
      'p1:navigatingTo(back=false)',
      'p1:loaded(isCurrent=false)',
      'p1:navigatedTo(back=false,isCurrent=true)',
      'p1:navigatingFrom(back=false)',
      'p2:navigatingTo(back=false)',
      'p2:loaded(isCurrent=false)',
      'p1:unloaded',
      'p1:navigatedFrom(back=false)',
      'p2:navigatedTo(back=false,isCurrent=true)',
      'p2:navigatingFrom(back=true)',
      'p1:navigatingTo(back=true)',
      'p1:loaded(isCurrent=false)',
      'p2:unloaded',
      'p2:navigatedFrom(back=true)',
      'p1:navigatedTo(back=true,isCurrent=true)',
    ]);
  });

  it('handles clearHistory, backstackVisible: false, goBack(entry), and replacePage', () => {
    const frame = new Frame();
    const p1 = new Page();
    const pHidden = new Page();
    const p3 = new Page();
    const p4 = new Page();

    frame.navigate({ create: () => p1, clearHistory: true });
    frame.navigate({ create: () => pHidden, backstackVisible: false });
    frame.navigate(() => p3);
    frame.navigate(() => p4);

    // pHidden was skipped from backStack and detached
    expect(frame.backStack.map((b) => b.resolvedPage)).toEqual([p1, p3]);
    expect(pHidden.parent).toBeUndefined();
    expect(pHidden.frame).toBeNull();

    // Jump directly back to backStack[0] (p1)
    frame.goBack(frame.backStack[0]);
    expect(frame.currentPage).toBe(p1);
    expect(frame.canGoBack()).toBe(false);
    expect(p3.parent).toBeUndefined();
    expect(p4.parent).toBeUndefined();

    // replacePage preserves backStack depth
    const p2 = new Page();
    const p2Replaced = new Page();
    frame.navigate(() => p2);
    expect(frame.backStack).toHaveLength(1);
    frame.replacePage({ create: () => p2Replaced });
    expect(frame.currentPage).toBe(p2Replaced);
    expect(frame.backStack).toHaveLength(1);
    expect(p2.parent).toBeUndefined();

    // clearHistory wipes backStack and detaches old pages
    const pFresh = new Page();
    frame.navigate({ create: () => pFresh, clearHistory: true });
    expect(frame.backStack).toHaveLength(0);
    expect(frame.canGoBack()).toBe(false);
    expect(p1.parent).toBeUndefined();
    expect(p2Replaced.parent).toBeUndefined();
  });

  it('Page applies css / addCss / addCssFile rules to matching descendants', () => {
    registerTestMod('styles/page.css', () => '.highlight { font-size: 22; }');

    const page = new Page();
    const lbl = new Label();
    lbl.id = 'hero';
    lbl.className = 'highlight';
    page.content = lbl;

    page.css = '#hero { color: #ff0000; }';
    page.addCssFile('styles/page.css');

    expect(lbl.color).toBe('#ff0000');
    expect(lbl.fontSize).toBe(22);
    expect(page.getCssFiles()).toEqual(['styles/page.css']);
  });

  it('hosts Frame -> Page on mock Android NsContentView with zero MasonKit', () => {
    const contentHistory: unknown[] = [];
    class MockNsContentView {
      content: unknown = null;
      addView() {}
      removeView() {}
      setContent(child: unknown) {
        this.content = child;
        contentHistory.push(child);
      }
    }
    class MockTextView {
      text = '';
      setText(t: string) {
        this.text = t;
      }
    }
    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: { experiment: { NsContentView: MockNsContentView } },
    };
    (globalThis as Record<string, unknown>)['android'] = {
      widget: { TextView: MockTextView },
    };

    const mockContext = {};
    const runtime = {
      getHostContext: () => mockContext,
      registerHostedView: () => 1,
      setLegacyRootView: () => {},
    };
    installNativeViewBridge(createAndroidNativeViewBridge(runtime));

    const frame = new Frame();
    const p1 = new Page();
    const l1 = new Label();
    l1.text = 'Screen 1';
    p1.content = l1;

    const p2 = new Page();
    const l2 = new Label();
    l2.text = 'Screen 2';
    p2.content = l2;

    frame.navigate(() => p1);
    mountAndroidLegacyRoot(frame, runtime);

    expect(frame.nativeViewProtected).toBeInstanceOf(MockNsContentView);
    expect((frame.nativeViewProtected as MockNsContentView).content).toBe(p1.nativeViewProtected);
    expect((l1.nativeViewProtected as MockTextView).text).toBe('Screen 1');

    frame.navigate(() => p2);
    expect((frame.nativeViewProtected as MockNsContentView).content).toBe(p2.nativeViewProtected);
    expect((l2.nativeViewProtected as MockTextView).text).toBe('Screen 2');
    expect(contentHistory.length).toBeGreaterThanOrEqual(2);
  });
});

/* ============================================================================
 * 3. ActionBar, TabView, ProxyViewContainer, Placeholder
 * ============================================================================ */

describe('ActionBar, TabView, ProxyViewContainer, and Placeholder', () => {
  it('ActionBar manages title, navigationButton, titleView, actionItems, and _isEmpty()', () => {
    const page = new Page();
    const bar = page.actionBar;
    expect(bar._isEmpty()).toBe(true);
    expect(() => {
      (bar as any).actionItems = null;
    }).toThrow('actionItems property is read-only');

    bar.title = 'Home';
    expect(bar._isEmpty()).toBe(false);

    const navBtn = new NavigationButton();
    navBtn.text = 'Back';
    bar.navigationButton = navBtn;
    expect(navBtn.actionBar).toBe(bar);
    expect(navBtn.page).toBe(page);

    const item1 = new ActionItem();
    item1.text = 'Share';
    const item2 = new ActionItem();
    item2.text = 'Hidden';
    item2.visibility = 'collapse';
    bar.actionItems.addItem(item1);
    bar.actionItems.addItem(item2);

    expect(bar.actionItems.getItems()).toHaveLength(2);
    expect(bar.actionItems.getVisibleItems()).toEqual([item1]);
    expect(bar.actionItems.getItemAt(0)).toBe(item1);
    expect(item1.page).toBe(page);

    let tapped = 0;
    item1.on(ActionItem.tapEvent, () => tapped++);
    item1._raiseTap();
    expect(tapped).toBe(1);

    const titleBtn = new Button();
    titleBtn.text = 'Custom Title';
    bar.titleView = titleBtn;
    expect(bar.titleView).toBe(titleBtn);
    expect(bar._childrenCount).toBe(1);

    bar.actionItems.removeItem(item2);
    expect(bar.actionItems.getItems()).toEqual([item1]);
    expect(item2.actionBar).toBeUndefined();
  });

  it('TabView coerces selectedIndex, emits selectedIndexChanged, and syncs nested Frame.topmost()', () => {
    const tabView = new TabView();
    expect(tabView.selectedIndex).toBe(-1);

    const f0 = new Frame();
    f0.id = 'tab0-frame';
    f0.navigate(() => new Page());
    const f1 = new Frame();
    f1.id = 'tab1-frame';
    f1.navigate(() => new Page());

    const t0 = new TabViewItem();
    t0.title = 'First';
    t0.view = f0;
    const t1 = new TabViewItem();
    t1.title = 'Second';
    t1.view = f1;

    const changes: Array<{ oldIndex: number; newIndex: number }> = [];
    tabView.on(TabView.selectedIndexChangedEvent, (e: SelectedIndexChangedEventData) => {
      changes.push({ oldIndex: e.oldIndex, newIndex: e.newIndex });
    });

    tabView.items = [t0, t1];
    expect(tabView.selectedIndex).toBe(0);
    expect(tabView._selectedView).toBe(f0);
    expect(Frame.topmost()).toBe(f0);

    tabView.selectedIndex = 99; // clamped to max index 1
    expect(tabView.selectedIndex).toBe(1);
    expect(tabView._selectedView).toBe(f1);
    expect(Frame.topmost()).toBe(f1);
    expect(changes).toEqual([
      { oldIndex: -1, newIndex: 0 },
      { oldIndex: 0, newIndex: 1 },
    ]);

    expect(() => {
      t0.view = new Label();
    }).toThrow();
  });

  it('ProxyViewContainer forwards native children in exact order and proxies layout properties', () => {
    class MockGroup {
      readonly children: MockView[] = [];
      addView(v: MockView, idx?: number) {
        if (idx !== undefined && idx >= 0 && idx <= this.children.length) {
          this.children.splice(idx, 0, v);
        } else {
          this.children.push(v);
        }
      }
      removeView(v: MockView) {
        const i = this.children.indexOf(v);
        if (i !== -1) this.children.splice(i, 1);
      }
      setOrientation() {}
    }
    class MockView {
      text = '';
      setText(t: string) {
        this.text = t;
      }
    }
    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: { experiment: { NsStackLayout: MockGroup } },
    };
    (globalThis as Record<string, unknown>)['android'] = {
      widget: { Button: MockView },
    };

    const runtime = {
      getHostContext: () => ({}),
      registerHostedView: () => 1,
      setLegacyRootView: () => {},
    };
    installNativeViewBridge(createAndroidNativeViewBridge(runtime));

    const makeBtn = (label: string) => {
      const b = new Button();
      b.text = label;
      return b;
    };

    const outer = new StackLayout();
    const proxy = new ProxyViewContainer();
    expect(proxy.createNativeView()).toBeUndefined();
    expect(proxy.ios).toBeNull();
    expect(proxy.android).toBeNull();
    expect(proxy.isLayoutRequested).toBe(false);

    outer.addChild(makeBtn('1'));
    outer.addChild(proxy);
    proxy.addChild(makeBtn('2'));
    const b4 = makeBtn('4');
    proxy.addChild(b4);
    outer.addChild(makeBtn('5'));

    mountAndroidLegacyRoot(outer, runtime);
    const nativeGroup = outer.nativeViewProtected as MockGroup;
    expect(nativeGroup.children.map((c) => c.text)).toEqual(['1', '2', '4', '5']);

    // Insert inside attached proxy
    const b3 = makeBtn('3');
    proxy.insertChild(b3, 1);
    expect(nativeGroup.children.map((c) => c.text)).toEqual(['1', '2', '3', '4', '5']);

    // Remove child of attached proxy
    proxy.removeChild(b3);
    expect(nativeGroup.children.map((c) => c.text)).toEqual(['1', '2', '4', '5']);

    // Remove proxy from parent -> removes its proxied children from native parent
    outer.removeChild(proxy);
    expect(nativeGroup.children.map((c) => c.text)).toEqual(['1', '5']);

    // Layout property proxying respects child explicit overrides
    const gridProxy = new ProxyViewContainer();
    const c1 = new Button();
    gridProxy.addChild(c1);
    (gridProxy as any).row = 2;
    expect(c1.row).toBe(2);

    const c2 = new Button();
    gridProxy.addChild(c2);
    expect(c2.row).toBe(2);

    c1.row = 0; // explicit override on child
    (gridProxy as any).row = 3;
    expect(c1.row).toBe(0);
    expect(c2.row).toBe(3);
  });

  it('Placeholder dispatches creatingViewEvent and tolerates missing handler', () => {
    const p1 = new Placeholder();
    const fakeNative = { kind: 'CustomAndroidSurface' };
    let receivedEvent = false;
    p1.on(Placeholder.creatingViewEvent, (args: CreateViewEventData) => {
      receivedEvent = true;
      args.view = fakeNative;
    });
    p1._setupUI(null);
    expect(receivedEvent).toBe(true);
    expect(p1.nativeViewProtected).toBe(fakeNative);

    // Without handler: should not throw and nativeViewProtected remains undefined
    const p2 = new Placeholder();
    expect(() => p2._setupUI(null)).not.toThrow();
    expect(p2.nativeViewProtected).toBeUndefined();
  });
});

/* ============================================================================
 * 4. XmlParser, Binding Builder, and Builder XML-to-View Trees
 * ============================================================================ */

describe('XmlParser, binding-builder, and Builder', () => {
  it('XmlParser handles attributes, entities, unicode surrogates, namespaces, CDATA, comments, and errors', () => {
    let emptyAttrs: Record<string, string> | undefined = { dummy: '1' };
    const p1 = new XmlParser((e) => {
      if (e.eventType === ParserEventType.StartElement) emptyAttrs = e.attributes;
    });
    p1.parse('<element/>');
    expect(emptyAttrs).toBeUndefined();

    let textData = '';
    let attrData = '';
    const p2 = new XmlParser((e) => {
      if (e.eventType === ParserEventType.Text) textData = e.data ?? '';
      if (e.eventType === ParserEventType.StartElement && e.attributes) {
        attrData = e.attributes['text'] ?? '';
      }
    });
    p2.parse('<Label text="&lt;&gt;&quot;&amp;&apos;&#x1f923;&#x2713;">&lt;ok&gt;&#x1f923;&#x2713;</Label>');
    expect(attrData).toBe('<>"&\'\uD83E\uDD23\u2713');
    expect(textData).toBe('<ok>\uD83E\uDD23\u2713');

    const nsEvents: ParserEvent[] = [];
    const p3 = new XmlParser((e) => nsEvents.push(e), undefined, true);
    p3.parse('<root xmlns="urn:default" xmlns:c="urn:custom"><!--hi--><c:item><![CDATA[<raw>]]></c:item></root>');
    expect(nsEvents[0]!.namespace).toBe('urn:default');
    expect(nsEvents[1]!.eventType).toBe(ParserEventType.Comment);
    expect(nsEvents[1]!.data).toBe('hi');
    expect(nsEvents[2]!.prefix).toBe('c');
    expect(nsEvents[2]!.namespace).toBe('urn:custom');
    expect(nsEvents[2]!.elementName).toBe('item');
    expect(nsEvents[3]!.eventType).toBe(ParserEventType.CDATA);
    expect(nsEvents[3]!.data).toBe('<raw>');

    let parseError: Error | undefined;
    const p4 = new XmlParser(
      () => {},
      (err) => {
        parseError = err;
      },
    );
    p4.parse('<element></otherElement>');
    expect(parseError).toBeInstanceOf(Error);
  });

  it('getBindingOptions parses simple, expression, positional, and named bindings', () => {
    expect(getBindingOptions('text', 'myProp')).toEqual({
      targetProperty: 'text',
      sourceProperty: 'myProp',
      twoWay: true,
    });

    expect(getBindingOptions('text', 'count + 1')).toEqual({
      targetProperty: 'text',
      sourceProperty: bindingConstants.bindingValueKey,
      expression: 'count + 1',
      twoWay: true,
    });

    expect(getBindingOptions('text', 'price, format(price, "$"), false')).toEqual({
      targetProperty: 'text',
      sourceProperty: 'price',
      expression: 'format(price, "$")',
      twoWay: false,
    });

    expect(
      getBindingOptions('text', 'sourceProperty=name, expression=name + "!", twoWay=false'),
    ).toEqual({
      targetProperty: 'text',
      sourceProperty: 'name',
      expression: 'name + "!"',
      twoWay: false,
    });
  });

  it('Builder.parse builds real compat layout/widget trees, runs layout, and propagates bindingContext', () => {
    let taps = 0;
    const page = Builder.parse(
      `
      <Page>
        <Page.actionBar>
          <ActionBar title="{{ headerTitle }}">
            <NavigationButton text="{{ navText }}" />
            <ActionBar.actionItems>
              <ActionItem text="{{ shareText }}" tap="{{ onActionTap }}" />
            </ActionBar.actionItems>
            <ActionBar.titleView>
              <Button id="titleBtn" text="{{ titleBtnText }}" />
            </ActionBar.titleView>
          </ActionBar>
        </Page.actionBar>
        <GridLayout id="grid" rows="50, *" columns="100, *">
          <StackLayout id="sidebar" row="0" col="0" rowSpan="2">
            <Label id="greeting" text="{{ first + ' ' + last }}" />
          </StackLayout>
          <Button id="cta" row="1" col="1" text="{{ buttonLabel }}" tap="onCtaTap" />
        </GridLayout>
      </Page>
    `,
      {
        onCtaTap: () => {
          taps++;
        },
      },
    ) as Page;

    expect(page).toBeInstanceOf(Page);
    const grid = page.getViewById<GridLayout>('grid')!;
    const sidebar = page.getViewById<StackLayout>('sidebar')!;
    const greeting = page.getViewById<Label>('greeting')!;
    const cta = page.getViewById<Button>('cta')!;
    const titleBtn = page.actionBar.titleView as Button;

    expect(grid).toBeInstanceOf(GridLayout);
    expect(sidebar).toBeInstanceOf(StackLayout);
    expect(greeting).toBeInstanceOf(Label);
    expect(cta).toBeInstanceOf(Button);
    expect(titleBtn).toBeInstanceOf(Button);

    // Pure-TS layout works directly on XML-built tree
    page.layout(0, 0, 300, 200);
    expect(rectOf(sidebar)).toEqual({ x: 0, y: 0, width: 100, height: 200 });
    expect(rectOf(cta)).toEqual({ x: 100, y: 50, width: 200, height: 150 });

    // Static event handler from exports
    cta._emitTap();
    expect(taps).toBe(1);

    // bindingContext inheritance + Observable reactivity + event binding
    let actionTapCount = 0;
    const vm = fromObject({
      headerTitle: 'Dashboard',
      navText: 'Back',
      shareText: 'Share',
      titleBtnText: 'Center',
      first: 'Ada',
      last: 'Lovelace',
      buttonLabel: 'Go',
      onActionTap: () => {
        actionTapCount++;
      },
    });
    page.bindingContext = vm;

    expect(page.actionBar.title).toBe('Dashboard');
    expect(page.actionBar.navigationButton?.text).toBe('Back');
    expect(page.actionBar.actionItems.getItemAt(0)?.text).toBe('Share');
    expect(titleBtn.text).toBe('Center');
    expect(greeting.text).toBe('Ada Lovelace');
    expect(cta.text).toBe('Go');

    page.actionBar.actionItems.getItemAt(0)!._raiseTap();
    expect(actionTapCount).toBe(1);

    // Observable updates propagate reactively
    vm.set('first', 'Grace');
    vm.set('last', 'Hopper');
    vm.set('headerTitle', 'Updated');
    expect(greeting.text).toBe('Grace Hopper');
    expect(page.actionBar.title).toBe('Updated');

    // Two-way binding updates source Observable
    cta.text = 'Clicked';
    expect(vm.get('buttonLabel')).toBe('Clicked');
  });

  it('Builder.parse supports lowercase kebab-case tags, short titleView, and parseMultipleTemplates', () => {
    const tabRoot = Builder.parse(`
      <tab-view>
        <tab-view-item id="tvi" title="Tab 1">
          <label id="tvi-lbl" text="Hello Tabs" />
        </tab-view-item>
      </tab-view>
    `) as TabView;

    expect(tabRoot).toBeInstanceOf(TabView);
    const tvi = tabRoot.getViewById<TabViewItem>('tvi');
    const lbl = tabRoot.getViewById<Label>('tvi-lbl');
    expect(tvi).toBeInstanceOf(TabViewItem);
    expect(lbl).toBeInstanceOf(Label);
    expect(lbl?.text).toBe('Hello Tabs');

    const shortBarPage = Builder.parse(
      '<Page><Page.actionBar><ActionBar><Button text="Quick"/></ActionBar></Page.actionBar></Page>',
    ) as Page;
    expect(shortBarPage.actionBar.titleView).toBeInstanceOf(Button);
    expect((shortBarPage.actionBar.titleView as Button).text).toBe('Quick');

    const templates = Builder.parseMultipleTemplates(`
      <template key="header"><Label text="H"/></template>
      <template key="row"><Button text="R"/></template>
    `);
    expect(templates).toHaveLength(2);
    expect(templates[0]!.key).toBe('header');
    expect((templates[0]!.createView() as Label).text).toBe('H');
    expect(templates[1]!.key).toBe('row');
    expect((templates[1]!.createView() as Button).text).toBe('R');
  });

  it('Builder.createViewFromEntry and Builder.load resolve XML/JS/CSS modules with qualifiers', () => {
    _setResolver(
      new ModuleNameResolver({
        width: 640,
        height: 360,
        os: 'android',
        deviceType: CoreTypes.DeviceType.Phone,
      }),
    );

    let fired = false;
    registerTestMod('views/detail.xml', () => '<Page><Label id="lbl" text="wrong"/></Page>');
    registerTestMod(
      'views/detail.land.xml',
      () => '<Page><Button id="btn" class="accent" text="landscape" tap="onTap"/></Page>',
    );
    registerTestMod('views/detail.css', () => '.accent { color: red; }');
    registerTestMod('views/detail.land.css', () => '.accent { color: green; }');
    registerTestMod('views/detail', () => ({
      onTap: () => {
        fired = true;
      },
    }));

    const page = Builder.createViewFromEntry({ moduleName: '~/views/detail' }) as Page;
    expect(page).toBeInstanceOf(Page);
    expect(page._moduleName).toBe('views/detail');
    const btn = page.getViewById<Button>('btn')!;
    expect(btn).toBeInstanceOf(Button);
    expect(btn._moduleName).toBeUndefined();
    expect(btn.text).toBe('landscape');
    expect(btn.color).toBe('green');
    btn._emitTap();
    expect(fired).toBe(true);

    // Frame.navigate('views/detail') delegates through Builder.createViewFromEntry
    const frame = new Frame();
    frame.navigate('/views/detail');
    expect(frame.currentPage).toBeInstanceOf(Page);
    expect((frame.currentPage!.getViewById('btn') as Button).text).toBe('landscape');

    // Missing module throws
    expect(() => Builder.createViewFromEntry({ moduleName: 'views/nonexistent' })).toThrow();

    // Builder.load by string
    const loaded = Builder.load('views/detail');
    expect(loaded).toBeInstanceOf(Page);
  });
});

/* ============================================================================
 * 5. QualifierMatcher and ModuleNameResolver
 * ============================================================================ */

describe('QualifierMatcher and ModuleNameResolver', () => {
  const androidPhonePortrait: PlatformContext = {
    width: 360,
    height: 640,
    deviceType: CoreTypes.DeviceType.Phone,
    os: 'android',
  };
  const androidPhoneLandscape: PlatformContext = {
    width: 640,
    height: 360,
    deviceType: CoreTypes.DeviceType.Phone,
    os: 'android',
  };
  const androidTabletPortrait: PlatformContext = {
    width: 600,
    height: 960,
    deviceType: CoreTypes.DeviceType.Tablet,
    os: 'android',
  };
  const iPhonePortrait: PlatformContext = {
    width: 320,
    height: 480,
    deviceType: CoreTypes.DeviceType.Phone,
    os: 'ios',
  };

  it('findMatch respects platform, orientation, minWH/minW/minH, specificity, and priority', () => {
    expect(
      findMatch('test', '.xml', ['test.xml', 'test.ios.xml', 'test.android.xml'], androidPhonePortrait),
    ).toBe('test.android.xml');
    expect(
      findMatch('test', '.xml', ['test.xml', 'test.ios.xml', 'test.android.xml'], iPhonePortrait),
    ).toBe('test.ios.xml');
    expect(findMatch('test', '.xml', ['test.xml', 'test.ios.xml'], androidPhonePortrait)).toBe(
      'test.xml',
    );

    // Closest minWH fit
    expect(
      findMatch(
        'test',
        '.xml',
        ['test.xml', 'test.minWH400.xml', 'test.minWH500.xml', 'test.minWH600.xml', 'test.minWH700.xml'],
        androidTabletPortrait,
      ),
    ).toBe('test.minWH600.xml');

    // Priority order: minWH > minW > minH > orientation > platform
    expect(
      findMatch(
        'test',
        '.xml',
        [
          'test.xml',
          'test.android.xml',
          'test.port.xml',
          'test.minH600.xml',
          'test.minW600.xml',
          'test.minWH600.xml',
        ],
        androidTabletPortrait,
      ),
    ).toBe('test.minWH600.xml');

    // Combined qualifiers outrank single qualifier
    expect(
      findMatch(
        'test',
        '.xml',
        ['test.xml', 'test.android.xml', 'test.android.port.xml'],
        androidPhonePortrait,
      ),
    ).toBe('test.android.port.xml');

    // Empty and null extension
    expect(findMatch('test', '', ['test', 'other'], androidTabletPortrait)).toBe('test');
    expect(findMatch('test', null, ['test', 'other'], androidTabletPortrait)).toBe('test');
  });

  it('splitPlatform, stripQualifiers, sanitizeModuleName, and ModuleNameResolver caching', () => {
    expect(splitPlatform('page.android.xml')).toEqual({ path: 'page.xml', platform: 'android' });
    expect(splitPlatform('page.ios.css')).toEqual({ path: 'page.css', platform: 'ios' });
    expect(splitPlatform('page.xml')).toEqual({ path: 'page.xml', platform: undefined });
    expect(stripQualifiers('app/main.minWH600.android.land.xml')).toBe('app/main.xml');
    expect(QualifierMatcher.splitPlatform('foo.android.ts').platform).toBe('android');

    expect(sanitizeModuleName('./xml-declaration/mainPage.xml')).toBe('./xml-declaration/mainPage');
    expect(sanitizeModuleName('~/views/home.ts')).toBe('views/home');
    expect(sanitizeModuleName('/views/home.css')).toBe('views/home');
    expect(sanitizeModuleName('app/views/main.page')).toBe('app/views/main.page');

    let providerCalls = 0;
    const resolver = new ModuleNameResolver(androidPhoneLandscape, () => {
      providerCalls++;
      return ['pages/test.xml', 'pages/test.land.xml', 'pages/test.minWH600.xml'];
    });
    expect(resolver.resolveModuleName('pages/test', 'xml')).toBe('pages/test.land.xml');
    expect(resolver.resolveModuleName('pages/test', 'xml')).toBe('pages/test.land.xml');
    expect(providerCalls).toBe(1); // cached

    resolver.clearCache();
    expect(resolver.resolveModuleName('pages/test', 'xml')).toBe('pages/test.land.xml');
    expect(providerCalls).toBe(2);
  });
});
