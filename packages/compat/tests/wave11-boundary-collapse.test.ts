import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandRingReader, decodeSlabUtf8, u32ToF32, type DecodedCommand } from '@ns-experiment/kernel';
import {
  ActionBar,
  ActionItem,
  ActivityIndicator,
  BACKEND_STANDARD,
  FlexboxLayout,
  Font,
  FormattedString,
  Frame,
  GestureTypes,
  GridLayout,
  Image,
  ItemSpec,
  Label,
  ListView,
  NavigationButton,
  Page,
  Progress,
  ProxyViewContainer,
  ScrollView,
  SearchBar,
  SegmentedBar,
  SegmentedBarItem,
  Slider,
  Span,
  StackLayout,
  StandardKernelOpcode,
  StandardLayoutI32Prop,
  StandardSabOpcode,
  StandardSabRing,
  StandardSabSession,
  StandardWidgetProp,
  Switch,
  TabView,
  TabViewItem,
  TextField,
  TextView,
  View,
  createAndroidNativeViewBridge,
  installNativeViewBridge,
  installStandardSabSession,
  mountAndroidStandardRoot,
  type AndroidHostedViewRuntime,
  type CompatRect,
  type ScrollEventData,
} from '../src/index.js';

interface RecordedCmd extends DecodedCommand {
  readonly text?: string;
}

function createWave11SabHarness(opts?: { density?: number }) {
  const ring = StandardSabRing.create({
    capacity: 2048,
    slabCapacity: 32 * 1024,
  });
  const reader = CommandRingReader.attach(ring.buffer as SharedArrayBuffer);

  const commands: RecordedCmd[] = [];
  let flushCount = 0;
  let nextHostedHandle = 1;
  const hostedViews = new Map<number, unknown>();
  const nativeViews = new Map<number, Record<string, unknown>>();
  const getNativeViewCalls: number[] = [];
  const isLayoutValidCalls: number[] = [];
  const layoutValidMap = new Map<number, boolean>();
  const rects = new Map<number, CompatRect>();
  let installedUiListener: {
    onNodeEvent?: (nodeId: number, eventName: string) => void;
    onNodeValueEvent?: (nodeId: number, eventName: string, value: string) => void;
  } | null = null;

  const density = opts?.density ?? 1;
  const hostContext = {
    kind: 'MockAndroidActivity',
    getResources: () => ({
      getDisplayMetrics: () => ({ density }),
    }),
  };

  const runtime: AndroidHostedViewRuntime & {
    isLayoutValid(nodeId: number): boolean;
  } = {
    getHostContext() {
      return hostContext;
    },
    registerHostedView(view: unknown) {
      const h = nextHostedHandle++;
      hostedViews.set(h, view);
      return h;
    },
    getNativeView(nodeId: number) {
      getNativeViewCalls.push(nodeId);
      let existing = nativeViews.get(nodeId);
      if (!existing) {
        existing = { nodeId, kind: `AndroidView#${nodeId}` };
        nativeViews.set(nodeId, existing);
      }
      return existing;
    },
    setUiEventListener(listener: unknown) {
      installedUiListener = listener as typeof installedUiListener;
    },
    hasBackend(id: number) {
      return id === BACKEND_STANDARD;
    },
    getRegisteredBackendNames() {
      return ['standard'];
    },
    isLayoutValid(nodeId: number) {
      isLayoutValidCalls.push(nodeId);
      return layoutValidMap.get(nodeId) ?? true;
    },
  };

  const session = new StandardSabSession({
    ring,
    provider: runtime,
    transport: {
      flush() {
        flushCount++;
        return reader.drain((cmd) => {
          const text = cmd.slabBytes ? decodeSlabUtf8(cmd.slabBytes) : undefined;
          commands.push(text !== undefined ? { ...cmd, text } : { ...cmd });
        });
      },
      getRect(nodeId: number) {
        return rects.get(nodeId) ?? null;
      },
    },
  });

  installNativeViewBridge(createAndroidNativeViewBridge(runtime));
  installStandardSabSession(session);

  return {
    session,
    runtime,
    commands,
    hostContext,
    hostedViews,
    nativeViews,
    getNativeViewCalls,
    isLayoutValidCalls,
    layoutValidMap,
    rects,
    get flushCount() {
      return flushCount;
    },
    get uiListener() {
      return installedUiListener;
    },
    clearCommands() {
      commands.length = 0;
    },
  };
}

describe('Wave 11 boundary collapse (SAB opcodes, zero-proxy paths, 1-call helpers, bug fixes)', () => {
  const g = globalThis as Record<string, any>;
  const origOrg = g.org;
  const origAndroid = g.android;
  const origAndroidX = g.androidx;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    installStandardSabSession(null);
    installNativeViewBridge(null);
    if (origOrg === undefined) delete g.org;
    else g.org = origOrg;
    if (origAndroid === undefined) delete g.android;
    else g.android = origAndroid;
    if (origAndroidX === undefined) delete g.androidx;
    else g.androidx = origAndroidX;
    globalThis.fetch = origFetch;
  });

  it('Fix #1: eliminates JNI requestLayout() bubble on pure-SAB writes while preserving ProxyViewContainer JS invalidation', () => {
    const h = createWave11SabHarness();
    const root = new StackLayout();
    const proxy = new ProxyViewContainer();
    const child = new Label();
    proxy.addChild(child);
    root.addChild(proxy);
    mountAndroidStandardRoot(root, h.runtime);

    const rootReqSpy = vi.fn();
    const childReqSpy = vi.fn();
    root._nativeView = { requestLayout: rootReqSpy };
    child._nativeView = { requestLayout: childReqSpy };
    root.isLayoutValid = true;
    proxy.isLayoutValid = true;
    child.isLayoutValid = true;

    // Pure-SAB property write triggers requestLayout()
    child.width = 180;
    child.marginTop = 12;

    expect(rootReqSpy).not.toHaveBeenCalled();
    expect(childReqSpy).not.toHaveBeenCalled();
    // JS layout-validity invalidation still bubbles through ProxyViewContainer to root
    expect(child.isLayoutValid).toBe(false);
    expect(proxy.isLayoutValid).toBe(false);
    expect(root.isLayoutValid).toBe(false);
  });

  it('Fix #2: keeps Page and Frame zero-proxy in SAB mode, emits default white bg (-1), and deduplicates TabView syncs', () => {
    const h = createWave11SabHarness();

    const frame = new Frame();
    const page1 = new Page();
    const label1 = new Label();
    label1.text = 'Page 1';
    page1.content = label1;

    frame.navigate(() => page1);
    mountAndroidStandardRoot(frame, h.runtime);

    // Zero proxies allocated for Frame, Page, or Label!
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(frame._sabNodeId).toBeGreaterThan(0);
    expect(page1._sabNodeId).toBeGreaterThan(0);
    expect(page1._sabHosted).toBe(false);

    // Default white background (-1) emitted via HOST_SET_BG_COLOR (0x60)
    const whiteBg = h.commands.find(
      (c) =>
        c.opcode === StandardKernelOpcode.HOST_SET_BG_COLOR &&
        c.nodeId === page1._sabNodeId &&
        (c.arg0 | 0) === -1,
    );
    expect(whiteBg).toBeDefined();

    // Navigate to Page 2 with explicit backgroundColor -> swaps via SAB REMOVE_CHILD + APPEND_CHILD, 0 proxies
    h.clearCommands();
    const page2 = new Page();
    page2.backgroundColor = '#112233';
    frame.navigate(() => page2);
    h.session.flush();

    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(
      h.commands.some(
        (c) =>
          c.opcode === StandardKernelOpcode.REMOVE_CHILD &&
          c.nodeId === frame._sabNodeId &&
          c.arg0 === page1._sabNodeId,
      ),
    ).toBe(true);
    expect(
      h.commands.some(
        (c) =>
          c.opcode === StandardKernelOpcode.APPEND_CHILD &&
          c.nodeId === frame._sabNodeId &&
          c.arg0 === page2._sabNodeId,
      ),
    ).toBe(true);
    // Page 2 with explicit bgColor must NOT overwrite with -1
    expect(
      h.commands.some(
        (c) =>
          c.opcode === StandardKernelOpcode.HOST_SET_BG_COLOR &&
          c.nodeId === page2._sabNodeId &&
          (c.arg0 | 0) === -1,
      ),
    ).toBe(false);

    // TabView deduplicates redundant setTabContent calls for the same selected tab
    installStandardSabSession(null);
    const setTabContent = vi.fn();
    g.org = {
      nativescript: {
        experiment: {
          NsTabViewPager: function MockPager() {
            return { setTabContent };
          },
          NsContentView: function MockContent() {
            return { setContent: vi.fn() };
          },
        },
      },
    };
    const tv = new TabView();
    const item = new TabViewItem();
    item.title = 'Home';
    const content = new StackLayout();
    content._nativeView = { kind: 'TabChildNative' };
    item.view = content;
    tv.items = [item];
    tv._setupUI(null);
    tv.onLoaded();
    expect(setTabContent).toHaveBeenCalledTimes(1);
  });

  it('Fix #4: runs TextField/TextView/Switch/Slider/Progress/ActivityIndicator/SearchBar on pure-SAB 0xBC..0xC2 with shared NsUiEventListener', () => {
    const h = createWave11SabHarness();
    const root = new StackLayout();

    const tf = new TextField();
    tf.text = 'hello';
    tf.hint = 'Enter name';
    tf.placeholderColor = '#888888';
    tf.secure = true;
    tf.keyboardType = 'email';
    tf.editable = false;
    tf.maxLength = 32;
    tf.returnKeyType = 'search';

    const tv = new TextView();
    tv.text = 'multi\nline';
    tv.hint = 'Bio';

    const sw = new Switch();
    sw.checked = true;
    sw.offBackgroundColor = '#cccccc';
    sw.color = '#00ff00';

    const sl = new Slider();
    sl.minValue = 10;
    sl.maxValue = 50;
    sl.value = 25;
    sl.color = '#ff0000';

    const pr = new Progress();
    pr.maxValue = 200;
    pr.value = 75;
    pr.color = '#0000ff';

    const ai = new ActivityIndicator();
    ai.busy = true;
    ai.color = '#ff00ff';

    const sb = new SearchBar();
    sb.text = 'query';
    sb.hint = 'Search...';
    sb.textFieldHintColor = '#999999';
    sb.textFieldBackgroundColor = '#eeeeee';

    root.addChild(tf);
    root.addChild(tv);
    root.addChild(sw);
    root.addChild(sl);
    root.addChild(pr);
    root.addChild(ai);
    root.addChild(sb);

    mountAndroidStandardRoot(root, h.runtime);

    // Zero proxies allocated for ALL 7 form widgets!
    expect(h.getNativeViewCalls).toHaveLength(0);

    const createdOpcodes = new Map<number, number>();
    for (const c of h.commands) {
      if (c.opcode === StandardKernelOpcode.CREATE_NODE) {
        createdOpcodes.set(c.nodeId, c.arg0);
      }
    }
    expect(createdOpcodes.get(tf._sabNodeId)).toBe(StandardSabOpcode.TEXT_FIELD);
    expect(createdOpcodes.get(tv._sabNodeId)).toBe(StandardSabOpcode.TEXT_VIEW);
    expect(createdOpcodes.get(sw._sabNodeId)).toBe(StandardSabOpcode.SWITCH);
    expect(createdOpcodes.get(sl._sabNodeId)).toBe(StandardSabOpcode.SLIDER);
    expect(createdOpcodes.get(pr._sabNodeId)).toBe(StandardSabOpcode.PROGRESS);
    expect(createdOpcodes.get(ai._sabNodeId)).toBe(StandardSabOpcode.ACTIVITY_INDICATOR);
    expect(createdOpcodes.get(sb._sabNodeId)).toBe(StandardSabOpcode.SEARCH_BAR);

    // Check exact wire props
    const findProp = (nodeId: number, propId: number) =>
      h.commands.find((c) => c.nodeId === nodeId && c.propId === propId);

    expect(findProp(tf._sabNodeId, StandardWidgetProp.HINT)?.text).toBe('Enter name');
    expect(findProp(tf._sabNodeId, StandardWidgetProp.HINT_COLOR)?.arg0).toBe(0xff888888 >>> 0);
    expect(findProp(tf._sabNodeId, StandardWidgetProp.SECURE)?.arg0).toBe(1);
    expect(findProp(tf._sabNodeId, StandardWidgetProp.KEYBOARD_TYPE)?.arg0).toBe(5); // email
    expect(findProp(tf._sabNodeId, StandardWidgetProp.EDITABLE)?.arg0).toBe(0);
    expect(findProp(tf._sabNodeId, StandardWidgetProp.MAX_LENGTH)?.arg0).toBe(32);
    expect(findProp(tf._sabNodeId, StandardWidgetProp.RETURN_KEY_TYPE)?.arg0).toBe(3); // search

    expect(findProp(sw._sabNodeId, StandardWidgetProp.CHECKED)?.arg0).toBe(1);
    expect(findProp(sw._sabNodeId, StandardWidgetProp.OFF_BACKGROUND_COLOR)?.arg0).toBe(
      0xffcccccc >>> 0,
    );
    expect(findProp(sw._sabNodeId, StandardWidgetProp.COLOR_TINT)?.arg0).toBe(0xff00ff00 >>> 0);

    expect(u32ToF32(findProp(sl._sabNodeId, StandardWidgetProp.SLIDER_MIN)!.arg0)).toBeCloseTo(10);
    expect(u32ToF32(findProp(sl._sabNodeId, StandardWidgetProp.SLIDER_MAX)!.arg0)).toBeCloseTo(50);
    expect(u32ToF32(findProp(sl._sabNodeId, StandardWidgetProp.SLIDER_VALUE)!.arg0)).toBeCloseTo(25);

    expect(u32ToF32(findProp(pr._sabNodeId, StandardWidgetProp.SLIDER_MAX)!.arg0)).toBeCloseTo(200);
    expect(u32ToF32(findProp(pr._sabNodeId, StandardWidgetProp.SLIDER_VALUE)!.arg0)).toBeCloseTo(75);

    expect(findProp(ai._sabNodeId, StandardWidgetProp.BUSY)?.arg0).toBe(1);

    expect(findProp(sb._sabNodeId, StandardWidgetProp.HINT)?.text).toBe('Search...');
    expect(findProp(sb._sabNodeId, StandardWidgetProp.TEXT_FIELD_BG_COLOR)?.arg0).toBe(
      0xffeeeeee >>> 0,
    );

    // Native Kotlin events -> JS listeners with 0 proxies
    let returnPressed = 0;
    let submitted = 0;
    tf.on(TextField.returnPressEvent, () => returnPressed++);
    sb.on(SearchBar.submitEvent, () => submitted++);

    h.uiListener!.onNodeValueEvent!(tf._sabNodeId, 'textChange', 'typed!');
    h.uiListener!.onNodeEvent!(tf._sabNodeId, 'returnPress');
    h.uiListener!.onNodeValueEvent!(sw._sabNodeId, 'checkedChange', 'false');
    h.uiListener!.onNodeValueEvent!(sl._sabNodeId, 'valueChange', '42.5');
    h.uiListener!.onNodeValueEvent!(sb._sabNodeId, 'textChange', 'find me');
    h.uiListener!.onNodeEvent!(sb._sabNodeId, 'submit');

    expect(tf.text).toBe('typed!');
    expect(returnPressed).toBe(1);
    expect(sw.checked).toBe(false);
    expect(sl.value).toBeCloseTo(42.5);
    expect(sb.text).toBe('find me');
    expect(submitted).toBe(1);
    expect(h.getNativeViewCalls).toHaveLength(0);
  });

  it('Fix #4 hosted caches: SearchBar _searchTextView, Slider setMax, SegmentedBar 1-call, ActionBar diffing', () => {
    // 1. Hosted SearchBar caches _searchTextView across multiple property sets
    const searchTv = {
      setTextSize: vi.fn(),
      setTextColor: vi.fn(),
      setHintTextColor: vi.fn(),
      setBackgroundColor: vi.fn(),
    };
    const findViewById = vi.fn(() => searchTv);
    const sb = new SearchBar();
    sb._nativeView = {
      findViewById,
      getContext: () => ({
        getPackageName: () => 'org.test',
        getResources: () => ({ getIdentifier: () => 42 }),
      }),
    };
    sb._hasNativeView = true;
    sb.fontSize = 16;
    sb.color = '#111111';
    sb.textFieldHintColor = '#222222';
    sb.textFieldBackgroundColor = '#333333';
    expect(findViewById).toHaveBeenCalledTimes(1);

    // 2. Hosted Slider skips redundant setMax when min/max unchanged
    const setMax = vi.fn();
    const setProgress = vi.fn();
    const sl = new Slider();
    sl._nativeView = { setMax, setProgress };
    sl._hasNativeView = true;
    sl.value = 10;
    sl.value = 20;
    sl.value = 30;
    expect(setMax).toHaveBeenCalledTimes(1);
    expect(setProgress).toHaveBeenCalledTimes(3);

    // 3. Hosted SegmentedBar delegates to 1-call NsCompatHelpers.applySegmentedBarItems
    const applySegmentedBarItems = vi.fn();
    g.org = {
      nativescript: {
        experiment: {
          standard: {
            NsCompatHelpers: { applySegmentedBarItems },
          },
        },
      },
    };
    const seg = new SegmentedBar();
    const nativeTabHost = { clearAllTabs: vi.fn() };
    seg._nativeView = nativeTabHost;
    seg._hasNativeView = true;
    const s1 = new SegmentedBarItem();
    s1.title = 'A';
    const s2 = new SegmentedBarItem();
    s2.title = 'B';
    seg.items = [s1, s2];
    expect(applySegmentedBarItems).toHaveBeenCalledTimes(1);
    expect(applySegmentedBarItems).toHaveBeenCalledWith(
      nativeTabHost,
      ['A', 'B'],
      0,
      0,
      false,
      0,
      false,
    );
    expect(nativeTabHost.clearAllTabs).not.toHaveBeenCalled();

    // 4. ActionBar skips rebuilding menu and re-decoding nav icon when unchanged
    const decodeFile = vi.fn(() => ({ mockBmp: true }));
    g.android = {
      graphics: {
        BitmapFactory: { decodeFile },
        drawable: {
          BitmapDrawable: function MockBitmapDrawable() {
            return { drawable: true };
          },
        },
      },
    };
    const menuClear = vi.fn();
    const menuAdd = vi.fn(() => ({ setShowAsAction: vi.fn() }));
    const setTitle = vi.fn();
    const setNavigationIcon = vi.fn();
    const ab = new ActionBar();
    ab._nativeView = {
      setTitle,
      setVisibility: vi.fn(),
      getMenu: () => ({ clear: menuClear, add: menuAdd }),
      setNavigationIcon,
      setNavigationContentDescription: vi.fn(),
    };
    ab._hasNativeView = true;
    Object.defineProperty(ab, '_context', { value: { getResources: () => ({}) }, configurable: true });
    const ai = new ActionItem();
    ai.text = 'Save';
    ab.actionItems.addItem(ai);
    const nav = new NavigationButton();
    nav.icon = '/tmp/back.png';
    ab.navigationButton = nav;
    ab.title = 'First';

    const clearsAfterFirst = menuClear.mock.calls.length;
    const decodesAfterFirst = decodeFile.mock.calls.length;
    // Changing ONLY title should NOT rebuild menu or re-decode nav icon!
    ab.title = 'Second';
    ab.update();
    expect(menuClear.mock.calls.length).toBe(clearsAfterFirst);
    expect(decodeFile.mock.calls.length).toBe(decodesAfterFirst);
    expect(setTitle).toHaveBeenLastCalledWith('Second');
  });

  it('Fix #5: ListView caches wrapper LP, skips custom itemId by default, caches sticky header height, and binds pure-SAB rows by nodeId with 0 proxies', () => {
    const h = createWave11SabHarness();
    const bindListRowByNodeId = vi.fn(() => true);
    const setTopPadding = vi.fn();
    let createdAdapter: any = null;
    let capturedDelegate: any = null;
    let capturedGlobalLayoutListener: any = null;

    g.org = {
      nativescript: {
        experiment: {
          NsStackLayout: function MockRowWrapper() {
            return {
              applyChildLayoutParams: vi.fn(),
              removeAllViews: vi.fn(),
              addView: vi.fn(),
            };
          },
          NsListViewAdapterDelegate: function MockDelegate(impl: any) {
            capturedDelegate = impl;
            return impl;
          },
          NsListViewAdapter: function MockAdapter(delegate: any) {
            createdAdapter = { delegate, hasCustomItemId: true, notifyDataSetChanged: vi.fn() };
            return createdAdapter;
          },
          standard: {
            NsCompatHelpers: {
              bindListRowByNodeId,
              setTopPadding,
            },
          },
        },
      },
    };
    g.android = {
      widget: {
        ListView: function MockListView() {
          return {
            setAdapter: vi.fn(),
            getAdapter: () => createdAdapter,
            setOnItemClickListener: vi.fn(),
            setPadding: vi.fn(),
            getParent: () => ({ addView: vi.fn(), applyChildLayoutParams: vi.fn() }),
          };
        },
      },
      view: {
        ViewTreeObserver: {
          OnGlobalLayoutListener: function MockGlobalLayoutListener(impl: any) {
            capturedGlobalLayoutListener = impl;
            return impl;
          },
        },
      },
    };

    const lv = new ListView();
    lv.itemTemplate = () => {
      const lbl = new Label();
      lbl.text = 'Row';
      return lbl;
    };
    lv.items = ['A', 'B'];
    lv._setupUI(null);

    // hasCustomItemId defaults to false
    expect(createdAdapter.hasCustomItemId).toBe(false);
    lv.itemIdGenerator = (_item, idx) => idx * 10;
    expect(createdAdapter.hasCustomItemId).toBe(true);

    // Pure-SAB row binds via bindListRowByNodeId with 0 getNativeView proxy allocations!
    const wrapper = capturedDelegate.getView(0, null, null);
    expect(bindListRowByNodeId).toHaveBeenCalledTimes(1);
    expect(h.getNativeViewCalls).toHaveLength(0);

    // Recycling same wrapper for position 1 skips redundant bindListRowByNodeId call!
    capturedDelegate.getView(1, wrapper, null);
    expect(bindListRowByNodeId).toHaveBeenCalledTimes(1);
    expect(h.getNativeViewCalls).toHaveLength(0);

    // Hosted LP signature cache skips redundant applyChildLayoutParams on recycle
    bindListRowByNodeId.mockReturnValue(false);
    const hostedWrapper = {
      applyChildLayoutParams: vi.fn(),
      removeAllViews: vi.fn(),
      addView: vi.fn(),
    };
    const hostedRow = new Label();
    hostedRow._nativeView = { getParent: () => hostedWrapper };
    (lv as any)._syncRowChildToWrapper(hostedRow, hostedWrapper);
    (lv as any)._syncRowChildToWrapper(hostedRow, hostedWrapper);
    expect(hostedWrapper.applyChildLayoutParams).toHaveBeenCalledTimes(1);

    // Sticky header caches lastHeaderHeight + uses NsCompatHelpers.setTopPadding
    const headerNative = {
      getMeasuredHeight: vi.fn(() => 60),
      getViewTreeObserver: () => ({ addOnGlobalLayoutListener: vi.fn(), isAlive: () => true }),
    };
    const headerView = new Label();
    headerView._nativeView = headerNative;
    lv._stickyHeaderView = headerView;
    lv._addListViewPadding();
    expect(setTopPadding).toHaveBeenCalledTimes(1);
    expect(setTopPadding).toHaveBeenCalledWith(lv._nativeView, 64);
    // Re-firing with same height -> 0 additional calls!
    capturedGlobalLayoutListener.onGlobalLayout();
    expect(setTopPadding).toHaveBeenCalledTimes(1);
    // Changing height -> 1 call!
    headerNative.getMeasuredHeight.mockReturnValue(80);
    capturedGlobalLayoutListener.onGlobalLayout();
    expect(setTopPadding).toHaveBeenCalledTimes(2);
    expect(setTopPadding).toHaveBeenLastCalledWith(lv._nativeView, 84);
  });

  it('Fix #6: reads getMeasuredWidth/Height and isLayoutValid on pure-SAB nodes without materializing proxies', () => {
    const h = createWave11SabHarness({ density: 2 });
    const lbl = new Label();
    mountAndroidStandardRoot(lbl, h.runtime);

    h.rects.set(lbl._sabNodeId, { x: 0, y: 0, width: 120, height: 45 });
    h.layoutValidMap.set(lbl._sabNodeId, true);

    expect(lbl.getMeasuredWidth()).toBe(240);
    expect(lbl.getMeasuredHeight()).toBe(90);
    expect(lbl.isLayoutValid).toBe(true);

    h.layoutValidMap.set(lbl._sabNodeId, false);
    expect(lbl.isLayoutValid).toBe(false);

    expect(h.isLayoutValidCalls).toEqual([lbl._sabNodeId, lbl._sabNodeId]);
    expect(h.getNativeViewCalls).toHaveLength(0);
  });

  it('Fix #7: ScrollView emits SAB SCROLL_LISTENER_ENABLED & SCROLL_TO with 0 proxies and uses 1-call getScrollMetrics', () => {
    const h = createWave11SabHarness({ density: 2 });
    const sv = new ScrollView();
    const content = new StackLayout();
    sv.content = content;
    mountAndroidStandardRoot(sv, h.runtime);

    const events: ScrollEventData[] = [];
    sv.on(ScrollView.scrollEvent, (args: ScrollEventData) => events.push(args));
    h.session.flush();

    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(
      h.commands.some(
        (c) =>
          c.nodeId === sv._sabNodeId &&
          c.propId === StandardWidgetProp.SCROLL_LISTENER_ENABLED &&
          c.arg0 === 1,
      ),
    ).toBe(true);

    // Native scroll event in px -> dp
    h.uiListener!.onNodeValueEvent!(sv._sabNodeId, 'scroll', '20,100');
    expect(events).toHaveLength(1);
    expect(events[0]!.scrollX).toBe(10);
    expect(events[0]!.scrollY).toBe(50);

    // scrollToVerticalOffset & scrollToHorizontalOffset -> 1-op SCROLL_TO (42), 0 proxies!
    h.clearCommands();
    sv.scrollToVerticalOffset(60, false);
    sv.scrollToHorizontalOffset(40, true);
    expect(h.getNativeViewCalls).toHaveLength(0);

    const scrollOps = h.commands.filter(
      (c) => c.nodeId === sv._sabNodeId && c.propId === StandardWidgetProp.SCROLL_TO,
    );
    expect(scrollOps).toHaveLength(2);
    expect(scrollOps[0]!.arg0).toBe(120); // 60dp * density 2
    expect(scrollOps[0]!.arg1).toBe(0); // vertical, non-animated
    expect(scrollOps[1]!.arg0).toBe(80); // 40dp * density 2
    expect(scrollOps[1]!.arg1).toBe(3); // horizontal (2) | animated (1)

    // 1-call NsCompatHelpers.getScrollMetrics for scrollableHeight
    const getScrollMetrics = vi.fn(() => [0, 0, 0, 500]);
    g.org = {
      nativescript: {
        experiment: {
          standard: {
            NsCompatHelpers: { getScrollMetrics },
          },
        },
      },
    };
    const hostedSv = new ScrollView();
    hostedSv._nativeView = { getScrollY: () => 0 };
    expect(hostedSv.scrollableHeight).toBe(250); // 500px / density 2
    expect(getScrollMetrics).toHaveBeenCalledTimes(1);
  });

  it('Fix #8: Image skips duplicate JS fetch on Android, preserves res:// on materialized SAB Image, and uses 1-call NsImageHelper', () => {
    const h = createWave11SabHarness();
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const img = new Image();
    mountAndroidStandardRoot(img, h.runtime);

    // Bug fix 1: http(s):// on Android skips duplicate JS fetch()
    img.src = 'https://example.com/photo.png';
    expect(fetchSpy).not.toHaveBeenCalled();

    // Bug fix 2 (b6dada3 edge bug): materialized SAB Image setting res:// must NOT call setImageBitmap(null)!
    const setImageBitmap = vi.fn();
    img._nativeView = { setImageBitmap };
    img.src = 'res://ic_star';
    expect(setImageBitmap).not.toHaveBeenCalled();

    // 1-call NsImageHelper on hosted Image
    const loadResourceInto = vi.fn(() => true);
    const setTint = vi.fn();
    const clearTint = vi.fn();
    g.org = {
      nativescript: {
        experiment: {
          NsImageHelper: { loadResourceInto, setTint, clearTint },
        },
      },
    };
    installStandardSabSession(null);
    const hostedImg = new Image();
    const mockIv = { setImageResource: vi.fn(), setColorFilter: vi.fn(), clearColorFilter: vi.fn() };
    hostedImg._nativeView = mockIv;
    hostedImg._hasNativeView = true;
    hostedImg.src = 'res://ic_home';
    hostedImg.tintColor = '#ff0000';
    hostedImg.tintColor = undefined;

    expect(loadResourceInto).toHaveBeenCalledWith(mockIv, 'ic_home');
    expect(setTint).toHaveBeenCalledWith(mockIv, 0xffff0000 | 0);
    expect(clearTint).toHaveBeenCalledWith(mockIv);
    expect(mockIv.setImageResource).not.toHaveBeenCalled();
    expect(mockIv.setColorFilter).not.toHaveBeenCalled();
  });

  it('Fix #9/#12/#13/#14: FormattedString JSON, 1-call text/a11y/layout helpers, single-op Flexbox, Font cache, and pure-SAB tap gestures', () => {
    const h = createWave11SabHarness();

    // 1. Pure-SAB Label emits FORMATTED_SPANS_JSON (44) & pure-SAB tap gesture emits TAP_ENABLED (12)
    const flex = new FlexboxLayout();
    const lbl = new Label();
    const fs = new FormattedString();
    const span = new Span();
    span.text = 'Bold';
    span.color = '#ff0000';
    span.fontWeight = 'bold';
    span.fontStyle = 'italic';
    span.textDecoration = 'underline';
    fs.spans.push(span);
    lbl.formattedText = fs;

    let labelTaps = 0;
    lbl.on(GestureTypes.tap, () => labelTaps++);

    flex.addChild(lbl);
    mountAndroidStandardRoot(flex, h.runtime);

    expect(h.getNativeViewCalls).toHaveLength(0);
    const spansCmd = h.commands.find(
      (c) => c.nodeId === lbl._sabNodeId && c.propId === StandardWidgetProp.FORMATTED_SPANS_JSON,
    );
    expect(spansCmd?.text).toBeDefined();
    const parsedSpans = JSON.parse(spansCmd!.text!);
    expect(parsedSpans).toEqual([
      { t: 'Bold', c: 0xffff0000 | 0, fw: 700, fi: true, td: 1 },
    ]);

    // Pure-SAB tap gesture enabled & dispatched without proxy
    expect(
      h.commands.some(
        (c) =>
          c.nodeId === lbl._sabNodeId &&
          c.propId === StandardWidgetProp.TAP_ENABLED &&
          c.arg0 === 1,
      ),
    ).toBe(true);
    h.uiListener!.onNodeEvent!(lbl._sabNodeId, 'tap');
    expect(labelTaps).toBe(1);
    expect(h.getNativeViewCalls).toHaveLength(0);

    // 2. FlexboxLayout._onChildLayoutPropChanged emits ONLY the changed prop (1 op, not 6!)
    h.clearCommands();
    lbl.order = 3;
    h.session.flush();
    const flexChildOps = h.commands.filter((c) => c.nodeId === lbl._sabNodeId);
    expect(flexChildOps).toHaveLength(1);
    expect(flexChildOps[0]!.propId).toBe(StandardLayoutI32Prop.FLEX_ORDER);
    expect(flexChildOps[0]!.arg0).toBe(3);

    // 3. Hosted 1-call helpers: applyFormattedSpans, applyTextTransform, applyTextAlignment,
    //    applyAccessibilityRole, applyBackgroundAndBorder, applyStandardLayoutParams,
    //    FlexboxLayout.applyContainerProps / applyChildFlexAll, GridLayout.setSpecs
    installStandardSabSession(null);
    const applyFormattedSpans = vi.fn();
    const applyTextTransform = vi.fn();
    const applyTextAlignment = vi.fn();
    const applyBackgroundAndBorder = vi.fn();
    const applyStandardLayoutParams = vi.fn();
    const applyAccessibilityRole = vi.fn();

    g.org = {
      nativescript: {
        experiment: {
          NsAndroidRuntime: { applyAccessibilityRole },
          standard: {
            NsCompatHelpers: {
              applyFormattedSpans,
              applyTextTransform,
              applyTextAlignment,
              applyBackgroundAndBorder,
              applyStandardLayoutParams,
            },
          },
        },
      },
    };

    const hostedParent = new View();
    hostedParent._nativeView = { kind: 'FrameLayout' };
    hostedParent._hasNativeView = true;

    const hostedLbl = new Label();
    const mockTv = { setLayoutParams: vi.fn(), setText: vi.fn(), setAccessibilityDelegate: vi.fn() };
    hostedLbl._nativeView = mockTv;
    hostedLbl._hasNativeView = true;
    hostedParent.addChild(hostedLbl);

    hostedLbl.formattedText = fs;
    hostedLbl.textTransform = 'uppercase';
    hostedLbl.textAlignment = 'center';
    hostedLbl.accessibilityRole = 'button';
    hostedLbl.backgroundColor = '#00ff00';
    hostedLbl.width = 100;

    expect(applyFormattedSpans).toHaveBeenCalledTimes(1);
    expect(applyTextTransform).toHaveBeenCalledWith(mockTv, 2);
    expect(applyTextAlignment).toHaveBeenCalledWith(mockTv, 2);
    expect(applyAccessibilityRole).toHaveBeenCalledWith(mockTv, 'button', null);
    expect(applyBackgroundAndBorder).toHaveBeenCalled();
    expect(applyStandardLayoutParams).toHaveBeenCalled();

    // Hosted FlexboxLayout uses applyContainerProps & applyChildFlexAll
    const hostedFlex = new FlexboxLayout();
    const applyContainerProps = vi.fn();
    const applyChildFlexAll = vi.fn();
    hostedFlex._nativeView = { applyContainerProps, applyChildFlexAll };
    hostedFlex._hasNativeView = true;
    hostedFlex.initNativeView();
    expect(applyContainerProps).toHaveBeenCalledTimes(1);
    const hostedFlexChild = new View();
    hostedFlexChild._nativeView = { kind: 'Child' };
    hostedFlexChild._hasNativeView = true;
    hostedFlex.addChild(hostedFlexChild);
    hostedFlexChild.order = 2;
    expect(applyChildFlexAll).toHaveBeenCalled();

    // Hosted GridLayout uses 1-call setSpecs
    const hostedGrid = new GridLayout();
    const setSpecs = vi.fn();
    hostedGrid._nativeView = { setSpecs, setRows: vi.fn(), setColumns: vi.fn() };
    hostedGrid._hasNativeView = true;
    hostedGrid.addRow(new ItemSpec(1, 'star'));
    hostedGrid.addColumn(new ItemSpec(100, 'pixel'));
    expect(setSpecs).toHaveBeenCalled();
    expect((hostedGrid._nativeView as any).setRows).not.toHaveBeenCalled();
    expect((hostedGrid._nativeView as any).setColumns).not.toHaveBeenCalled();

    // Font.getAndroidTypeface() caches Typeface.create calls
    const tfCreate = vi.fn((base: unknown, style: number) => ({ base, style }));
    g.android = {
      graphics: {
        Typeface: {
          DEFAULT: 'DEF',
          SERIF: 'SERIF',
          NORMAL: 0,
          BOLD: 1,
          ITALIC: 2,
          BOLD_ITALIC: 3,
          create: tfCreate,
        },
      },
      view: {
        View: {
          OnClickListener: function MockOnClickListener(impl: any) {
            return impl;
          },
        },
      },
    };
    const f1 = new Font('serif', 16, 'normal', 'bold');
    const f2 = new Font('serif', 20, 'normal', 'bold');
    const r1 = f1.getAndroidTypeface();
    const r2 = f2.getAndroidTypeface();
    expect(r1).toBe(r2);
    expect(tfCreate).toHaveBeenCalledTimes(1);

    // Hosted gesture drops redundant setClickable(true) and caches OnClickListener
    const setClickable = vi.fn();
    const setOnClickListener = vi.fn();
    const tapView = new View();
    tapView._nativeView = { setClickable, setOnClickListener };
    tapView._hasNativeView = true;
    const handler = () => {};
    tapView.on(GestureTypes.tap, handler);
    expect(setClickable).not.toHaveBeenCalledWith(true);
    expect(setOnClickListener).toHaveBeenCalledTimes(1);
    const firstListener = setOnClickListener.mock.calls[0]![0];
    tapView.off(GestureTypes.tap, handler);
    tapView.on(GestureTypes.tap, handler);
    // Reuses the exact same cached OnClickListener instance!
    expect(setOnClickListener.mock.calls[2]![0]).toBe(firstListener);
  });
});
