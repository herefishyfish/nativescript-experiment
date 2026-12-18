import { afterEach, describe, expect, it } from 'vitest';
import {
  Builder,
  clearResolverCache,
  registerModule,
  unregisterModule,
} from '../src/builder/index.js';
import { GestureTypes } from '../src/gestures.js';
import { GridLayout, StackLayout } from '../src/layouts/index.js';
import { Frame, Page } from '../src/navigation/index.js';
import { Observable, ObservableArray, type PropertyChangeData } from '../src/observable.js';
import { Repeater } from '../src/repeater.js';
import { View, installNativeViewBridge } from '../src/view.js';
import {
  ActivityIndicator,
  Button,
  Image,
  Label,
  ListView,
  Progress,
  ScrollView,
  Slider,
  Switch,
  type ItemEventData,
  type ScrollEventData,
} from '../src/widgets.js';

/** Build a valid minimal PNG header with exact `(width, height)` for testing binary decoding. */
function makePngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  // PNG signature
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR length (13)
  bytes.set([0x00, 0x00, 0x00, 0x0d], 8);
  // 'IHDR'
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  // width (big-endian uint32)
  bytes[16] = (width >>> 24) & 0xff;
  bytes[17] = (width >>> 16) & 0xff;
  bytes[18] = (width >>> 8) & 0xff;
  bytes[19] = width & 0xff;
  // height (big-endian uint32)
  bytes[20] = (height >>> 24) & 0xff;
  bytes[21] = (height >>> 16) & 0xff;
  bytes[22] = (height >>> 8) & 0xff;
  bytes[23] = height & 0xff;
  return bytes;
}

const SAMPLE_4X4_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAAXNSR0IArs4c6QAAABxpRE9UAAAAAgAAAAAAAAACAAAAKAAAAAIAAAACAAAARiS4uJEAAAASSURBVBgZYvjPwABHSMz/DAAAAAD//0GWpK0AAAAOSURBVGNgYPiPhBgQAACEvQv1D5y/pAAAAABJRU5ErkJggg==';

const ITEM_TEMPLATES_XML = `
  <template key="red">
    <Label text="red" minHeight="100" maxHeight="100" />
  </template>
  <template key="green">
    <Label text="green" minHeight="100" maxHeight="100" />
  </template>
  <template key="blue">
    <Label text="blue" minHeight="100" maxHeight="100" />
  </template>
`;

describe('Wave 5 ScrollView parity', () => {
  it('supports iosScrollEdgeEffect default/setter and add/removeScrollEdgeContainer for unloaded views', () => {
    const scroll = new ScrollView();
    expect(scroll.iosScrollEdgeEffect).toBe('automatic');

    scroll.iosScrollEdgeEffect = 'none';
    expect(scroll.iosScrollEdgeEffect).toBe('none');
    scroll.iosScrollEdgeEffect = 'soft';
    expect(scroll.iosScrollEdgeEffect).toBe('soft');

    const bar = new Button();
    expect(() => scroll.addScrollEdgeContainer(bar, 'top')).not.toThrow();
    expect(() => scroll.removeScrollEdgeContainer(bar)).not.toThrow();
  });

  it('computes scrollableHeight and scrollableWidth accurately for small and large content', () => {
    const scroll = new ScrollView();
    scroll.orientation = 'vertical';
    scroll.width = { value: 200, unit: 'px' } as unknown as number;
    scroll.height = { value: 300, unit: 'px' } as unknown as number;

    const btn = new Button();
    btn.width = { value: 100, unit: 'px' } as unknown as number;
    btn.height = { value: 100, unit: 'px' } as unknown as number;
    scroll.content = btn;
    scroll.layout(0, 0, 200, 300);

    // Small content -> 0 scrollable extent in both axes
    expect(scroll.scrollableHeight).toBe(0);
    expect(scroll.scrollableWidth).toBe(0);

    // Tall content in vertical orientation -> 500 - 300 = 200
    btn.height = { value: 500, unit: 'px' } as unknown as number;
    expect(scroll.scrollableHeight).toBe(200);
    expect(scroll.scrollableWidth).toBe(0);

    // Wide content in horizontal orientation -> 500 - 200 = 300
    scroll.orientation = 'horizontal';
    btn.width = { value: 500, unit: 'px' } as unknown as number;
    btn.height = { value: 100, unit: 'px' } as unknown as number;
    expect(scroll.scrollableHeight).toBe(0);
    expect(scroll.scrollableWidth).toBe(300);

    // Scroll events and offsets
    const events: Array<{ x: number; y: number }> = [];
    scroll.on<ScrollEventData>(ScrollView.scrollEvent, (e) => {
      events.push({ x: e.scrollX, y: e.scrollY });
    });
    scroll.scrollToHorizontalOffset(120, false);
    expect(scroll.horizontalOffset).toBe(120);
    expect(events).toEqual([{ x: 120, y: 0 }]);
  });
});

describe('Wave 5 Image parity', () => {
  afterEach(() => {
    unregisterModule('ui/image/700x50.png');
    clearResolverCache();
  });

  it('defaults src to undefined and isLoading to false, and preserves imageSource across _setupUI', () => {
    const img = new Image();
    expect(img.src).toBeUndefined();
    expect(img.isLoading).toBe(false);
    expect(img.stretch).toBe('aspectFit');

    const source = { width: 120, height: 80 };
    img.imageSource = source;
    img._setupUI(null);
    expect(img.imageSource).toBe(source);
  });

  it('supports sync and async loadMode for data URIs and cancels stale async loads', async () => {
    const syncImg = new Image();
    syncImg.loadMode = 'sync';
    syncImg.src = SAMPLE_4X4_PNG_DATA_URI;
    expect(syncImg.isLoading).toBe(false);
    expect(syncImg.imageSource?.width).toBe(4);
    expect(syncImg.imageSource?.height).toBe(4);

    const asyncImg = new Image();
    asyncImg.loadMode = 'async';
    asyncImg.src = SAMPLE_4X4_PNG_DATA_URI;
    expect(asyncImg.isLoading).toBe(true);

    const finished = new Promise<boolean>((resolve) => {
      asyncImg.on('isLoadingChange', (args) => {
        resolve((args as PropertyChangeData).value as boolean);
      });
    });
    expect(await finished).toBe(false);
    expect(asyncImg.isLoading).toBe(false);
    expect(asyncImg.imageSource?.width).toBe(4);

    // Resetting src to null before async completion cancels stale load
    const cancelledImg = new Image();
    cancelledImg.loadMode = 'async';
    cancelledImg.src = SAMPLE_4X4_PNG_DATA_URI;
    cancelledImg.src = null;
    await new Promise((r) => setTimeout(r, 15));
    expect(cancelledImg.imageSource).toBeNull();
    expect(cancelledImg.isLoading).toBe(false);
  });

  it('measures res:// icons with positive dimensions and rounds scaled aspectFit dimensions', () => {
    const resImg = new Image();
    resImg.src = 'res://icon';
    expect(resImg.getMeasuredWidth()).toBeGreaterThan(0);
    expect(resImg.getMeasuredHeight()).toBeGreaterThan(0);

    // Register a real 700x50 PNG header and verify aspectFit scaling inside a 320px StackLayout
    const png700x50 = makePngBytes(700, 50);
    registerModule('ui/image/700x50.png', () => png700x50);

    const host = new StackLayout();
    host.width = 320;
    host.height = 320;

    const scaled = new Image();
    scaled.loadMode = 'sync';
    scaled.src = '~/ui/image/700x50.png';
    host.addChild(scaled);
    host.layout(0, 0, 320, 320);

    const expectedHeight = Math.round((50 * 320) / 700); // 23
    expect(scaled.getMeasuredWidth()).toBe(320);
    expect(scaled.getMeasuredHeight()).toBe(expectedHeight);
  });
});

describe('Wave 5 ListView parity', () => {
  it('delivers itemLoading when listener is attached after setting items and reloads on refresh()', () => {
    const lv = new ListView();
    const counts: Record<number, number> = {};
    const colors = ['red', 'green', 'blue'];

    lv.items = colors;
    lv.on<ItemEventData>(ListView.itemLoadingEvent, (args) => {
      if (!args.view) {
        args.view = new Label();
      }
      (args.view as Label).text = colors[args.index]!;
      counts[args.index] = (counts[args.index] ?? 0) + 1;
    });

    expect(counts).toEqual({ 0: 1, 1: 1, 2: 1 });
    expect((lv.getItemView(0) as Label).text).toBe('red');
    expect((lv.getItemView(2) as Label).text).toBe('blue');

    lv.refresh();
    expect(counts).toEqual({ 0: 2, 1: 2, 2: 2 });
  });

  it('parses XML itemTemplate, binds $value / expressions / $parents, and refreshes mutated objects', () => {
    const lv = new ListView();
    const vm = new Observable();
    vm.set('items', [1, 2, 3]);
    vm.set('parentTestProp', 'parentTestValue');
    lv.bindingContext = vm;
    lv.bind({ sourceProperty: 'items', targetProperty: 'items' });
    lv.itemTemplate = '<Label text="{{ $parents[ListView].parentTestProp }}" />';
    lv._setupUI(null);
    lv.onLoaded();

    expect((lv.getItemView(0) as Label).text).toBe('parentTestValue');
    expect((lv.getItemView(2) as Label).text).toBe('parentTestValue');

    // Simple expression template
    const lvExpr = new ListView();
    lvExpr.itemTemplate = '<Label text="{{ $value, $value + \' some static text\' }}" />';
    lvExpr.items = [1, 2, 3];
    expect((lvExpr.getItemView(0) as Label).text).toBe('1 some static text');
    expect((lvExpr.getItemView(1) as Label).text).toBe('2 some static text');

    // In-place plain object mutation reflected on refresh()
    const source = [{ text: '0' }, { text: '1' }, { text: '2' }];
    const lvMut = new ListView();
    lvMut.itemTemplate = "<Label text='{{ text }}' />";
    lvMut.items = source;
    expect((lvMut.getItemView(0) as Label).text).toBe('0');

    source[0]!.text = '4';
    source[1] = { text: '5' };
    lvMut.refresh();
    expect((lvMut.getItemView(0) as Label).text).toBe('4');
    expect((lvMut.getItemView(1) as Label).text).toBe('5');
    expect((lvMut.getItemView(2) as Label).text).toBe('2');
  });

  it('parses itemTemplates string, compiles string itemTemplateSelector, and resolves sectioned templates', () => {
    const lv = new ListView();
    lv.itemTemplate = "<Label text='default' />";
    lv.itemTemplates = ITEM_TEMPLATES_XML;
    lv.itemTemplateSelector = "age % 2 === 0 ? 'red' : 'green'";

    expect(Array.isArray(lv.itemTemplates)).toBe(true);
    expect(lv.itemTemplates).toHaveLength(3);
    expect(typeof lv.itemTemplateSelector).toBe('function');

    lv.items = [{ age: 0 }, { age: 1 }, { age: 2 }];
    expect((lv.getItemView(0) as Label).text).toBe('red');
    expect((lv.getItemView(1) as Label).text).toBe('green');
    expect((lv.getItemView(2) as Label).text).toBe('red');

    // Sectioned resolution
    lv.sectioned = true;
    lv.items = [
      { title: 'Section A', items: [{ age: 0 }, { age: 2 }] },
      { title: 'Section B', items: [{ age: 1 }, { age: 3 }] },
    ];
    lv.itemTemplateSelector = (item: any) => (item.age % 2 === 0 ? 'red' : 'green');
    expect(lv._getItemTemplateInSection(0, 0).key).toBe('red');
    expect(lv._getItemTemplateInSection(1, 0).key).toBe('green');

    // Unknown key falls back to default
    lv.itemTemplateSelector = () => 'nonexistent';
    expect(lv._getItemTemplateInSection(0, 0).key).toBe('default');
  });

  it('tracks visibility, loadMoreItems thresholds, scrollToIndex guards, and item loaded/unloaded lifecycle', () => {
    const lv = new ListView();
    expect(() => lv.scrollToIndex(10000)).not.toThrow();

    // Few items -> loadMoreItems fires once
    let loadMoreFew = 0;
    lv.items = [0, 1, 2];
    lv.on(ListView.itemLoadingEvent, (args: ItemEventData) => {
      if (!args.view) args.view = new Label();
    });
    lv.on(ListView.loadMoreItemsEvent, () => loadMoreFew++);
    expect(loadMoreFew).toBe(1);

    // Many items -> visibility & loadMoreItems only on scroll to end
    const many = new ListView();
    many.itemTemplate = "<Label text='row' minHeight='100' maxHeight='100' />";
    let loadMoreMany = 0;
    many.items = Array.from({ length: 40 }, (_, i) => i);
    many.on(ListView.loadMoreItemsEvent, () => loadMoreMany++);
    expect(many.isItemAtIndexVisible(0)).toBe(true);
    expect(many.isItemAtIndexVisible(1)).toBe(true);
    expect(many.isItemAtIndexVisible(39)).toBe(false);
    expect(loadMoreMany).toBe(0);

    many.scrollToIndex(39);
    expect(many.isItemAtIndexVisible(39)).toBe(true);
    expect(loadMoreMany).toBe(1);

    // Loaded / Unloaded lifecycle on realized items
    const items = new ObservableArray(
      [0, 1].map((i) => ({
        text: `Item ${i}`,
        loadedCount: 0,
        unloadedCount: 0,
        onViewLoaded() {
          this.loadedCount++;
        },
        onViewUnloaded() {
          this.unloadedCount++;
        },
      })),
    );
    const page = new Page();
    const lvLife = new ListView();
    lvLife.itemTemplate =
      "<Label text='{{ text }}' loaded='{{ onViewLoaded }}' unloaded='{{ onViewUnloaded }}' />";
    page.content = lvLife;
    page._setupUI(null);
    page.onLoaded();
    lvLife.items = items;

    expect(items.getItem(0)!.loadedCount).toBe(1);
    page.onUnloaded();
    expect(items.getItem(0)!.unloadedCount).toBe(1);
    page.onLoaded();
    expect(items.getItem(0)!.loadedCount).toBe(2);
  });
});

describe('Wave 5 Android native default sync for Slider, Switch, Progress, ActivityIndicator', () => {
  afterEach(() => {
    installNativeViewBridge(null);
    delete (globalThis as Record<string, unknown>)['android'];
    delete (globalThis as Record<string, unknown>)['androidx'];
  });

  it('syncs defaults and native callbacks without echoing duplicate events', () => {
    class MockSeekBar {
      private _max = 100;
      private _progress = 0;
      private _listener: { onProgressChanged?: (v: unknown, p: number, u: boolean) => void } | null =
        null;
      setOnSeekBarChangeListener(l: any) {
        this._listener = l;
      }
      getMax() {
        return this._max;
      }
      setMax(m: number) {
        this._max = m;
      }
      getProgress() {
        return this._progress;
      }
      setProgress(p: number) {
        this._progress = p;
        this._listener?.onProgressChanged?.(this, p, false);
      }
    }

    class MockSwitchCompat {
      private _checked = false;
      private _listener: { onCheckedChanged?: (v: unknown, c: boolean) => void } | null = null;
      setOnCheckedChangeListener(l: any) {
        this._listener = l;
      }
      isChecked() {
        return this._checked;
      }
      setChecked(c: boolean) {
        this._checked = c;
        this._listener?.onCheckedChanged?.(this, c);
      }
    }

    class MockProgressBar {
      private _max = 100;
      private _progress = 0;
      private _visibility = 0;
      indeterminate = false;
      setMax(m: number) {
        this._max = m;
      }
      getMax() {
        return this._max;
      }
      setProgress(p: number) {
        this._progress = p;
      }
      getProgress() {
        return this._progress;
      }
      setIndeterminate(v: boolean) {
        this.indeterminate = v;
      }
      setVisibility(v: number) {
        this._visibility = v;
      }
      getVisibility() {
        return this._visibility;
      }
    }

    (globalThis as Record<string, unknown>)['androidx'] = {
      appcompat: { widget: { SwitchCompat: MockSwitchCompat } },
    };
    (globalThis as Record<string, unknown>)['android'] = {
      widget: {
        SeekBar: MockSeekBar,
        ProgressBar: MockProgressBar,
        ImageView: { ScaleType: { MATRIX: 'MATRIX', FIT_CENTER: 'FIT_CENTER' } },
      },
    };
    installNativeViewBridge({
      platform: 'android',
      context: {},
      registerNativeView: () => 1,
    });

    // Slider
    const slider = new Slider();
    slider._setupUI(null);
    expect((slider.android as MockSeekBar).getProgress()).toBe(0);
    expect((slider.android as MockSeekBar).getMax()).toBe(100);
    let sliderChanges = 0;
    slider.on('valueChange', () => sliderChanges++);
    (slider.android as MockSeekBar).setProgress(42);
    expect(slider.value).toBe(42);
    expect(sliderChanges).toBe(1);

    // Switch
    const sw = new Switch();
    sw._setupUI(null);
    expect((sw.android as MockSwitchCompat).isChecked()).toBe(false);
    let switchChanges = 0;
    sw.on('checkedChange', () => switchChanges++);
    (sw.android as MockSwitchCompat).setChecked(true);
    expect(sw.checked).toBe(true);
    expect(switchChanges).toBe(1);

    // Progress
    const pr = new Progress();
    pr._setupUI(null);
    expect((pr.android as MockProgressBar).getProgress()).toBe(0);
    expect((pr.android as MockProgressBar).getMax()).toBe(100);
    pr.value = 15;
    expect((pr.android as MockProgressBar).getProgress()).toBe(15);

    // ActivityIndicator
    const ai = new ActivityIndicator();
    ai._setupUI(null);
    expect((ai.android as MockProgressBar).getVisibility()).toBe(4); // INVISIBLE
    ai.busy = true;
    expect((ai.android as MockProgressBar).getVisibility()).toBe(0); // VISIBLE
  });
});

describe('Wave 5 Builder custom component resolution, root CSS & Repeater code-behind', () => {
  const registeredKeys: string[] = [];
  const reg = (name: string, loader: () => unknown) => {
    registeredKeys.push(name);
    registerModule(name, loader);
  };

  afterEach(() => {
    while (registeredKeys.length > 0) {
      unregisterModule(registeredKeys.pop()!);
    }
    clearResolverCache();
  });

  it('resolves custom component XML namespace modules (direct .ts and directory package.json main)', () => {
    class CustomCounterButton extends Button {
      readonly customMarker = 'counter-btn';
    }
    class MyControl extends StackLayout {
      constructor() {
        super();
        const lbl = new Label();
        lbl.id = 'my-test-label';
        this.addChild(lbl);
        this.className = 'MyStackLayout';
      }
    }

    reg('ui/lifecycle/pages/button-counter.ts', () => ({ Button: CustomCounterButton }));
    reg('ui/lifecycle/pages/page-one.xml', () => `
      <Page xmlns:btnCount="ui/lifecycle/pages/button-counter">
        <StackLayout>
          <btnCount:Button id="btn1" text="Hello" />
        </StackLayout>
      </Page>
    `);

    const page = Builder.createViewFromEntry({ moduleName: 'ui/lifecycle/pages/page-one' }) as Page;
    const btn1 = page.getViewById<CustomCounterButton>('btn1');
    expect(btn1).toBeInstanceOf(CustomCounterButton);
    expect(btn1?.customMarker).toBe('counter-btn');

    // Directory module with package.json "main" + leading ./ moduleName + non-Page root CSS
    reg('ui/root-view/mymodule/package.json', () => JSON.stringify({ main: 'MyControl.js' }));
    reg('ui/root-view/mymodule/MyControl', () => ({ MyControl }));
    reg(
      'ui/root-view/root-modules/custom-component-root.xml',
      () =>
        `<customControls:MyControl xmlns:customControls="ui/root-view/mymodule" class="MyStackLayoutRoot"></customControls:MyControl>`,
    );
    reg(
      'ui/root-view/root-modules/custom-component-root.css',
      () => `.MyStackLayoutRoot { background-color: #0000ff; }`,
    );

    const customRoot = Builder.createViewFromEntry({
      moduleName: './ui/root-view/root-modules/custom-component-root',
    });
    expect(customRoot).toBeInstanceOf(MyControl);
    expect(customRoot.className).toBe('MyStackLayoutRoot');
    expect(customRoot.style.backgroundColor?.hex.toUpperCase()).toBe('#0000FF');
  });

  it('applies sibling CSS to non-Page GridLayout root views', () => {
    reg(
      'ui/root-view/root-modules/gridlayout-root.xml',
      () => `<GridLayout class="MyStackLayoutRoot"><Label id="my-test-label" text="Hi" /></GridLayout>`,
    );
    reg(
      'ui/root-view/root-modules/gridlayout-root.css',
      () => `.MyStackLayoutRoot { background-color: #0000ff; }`,
    );

    const root = Builder.createViewFromEntry({
      moduleName: 'ui/root-view/root-modules/gridlayout-root',
    });
    expect(root).toBeInstanceOf(GridLayout);
    expect(root.style.backgroundColor?.hex.toUpperCase()).toBe('#0000FF');
  });

  it('loads Repeater page with code-behind loaded handler and binds item text + tap gesture observers', () => {
    reg(
      'ui/repeater/repeaterItems-bindingToGestures-page.xml',
      () => `
        <Page xmlns="http://schemas.nativescript.org/tns.xsd" loaded="pageLoaded">
          <Repeater id="repeater" items="{{ items }}">
            <Repeater.itemTemplate>
              <GridLayout width="94" height="94">
                <Label text="{{ text }}" tap="{{ tapItem }}" />
              </GridLayout>
            </Repeater.itemTemplate>
          </Repeater>
        </Page>
      `,
    );
    reg('ui/repeater/repeaterItems-bindingToGestures-page.ts', () => ({
      pageLoaded(args: { object: Page }) {
        args.object.bindingContext = {
          items: [
            { text: '1', tapItem: () => {} },
            { text: '2', tapItem: () => {} },
          ],
        };
      },
    }));

    const frame = new Frame();
    frame._setupUI(null);
    frame.onLoaded();
    frame.navigate({
      moduleName: 'ui/repeater/repeaterItems-bindingToGestures-page',
      animated: false,
    });

    const page = frame.currentPage!;
    const repeater = page.getViewById<Repeater>('repeater')!;
    const texts: string[] = [];
    const tapCounts: number[] = [];

    const walk = (child: View): boolean => {
      if (child instanceof Label) {
        texts.push(child.text);
        tapCounts.push(child.getGestureObservers(GestureTypes.tap)?.length ?? 0);
      } else if ('eachChildView' in child && typeof (child as any).eachChildView === 'function') {
        (child as any).eachChildView(walk);
      }
      return true;
    };
    repeater.eachChildView(walk);

    expect(texts).toEqual(['1', '2']);
    expect(tapCounts).toEqual([1, 1]);

    frame._tearDownUI(true);
    frame._removeFromFrameStack();
  });
});
