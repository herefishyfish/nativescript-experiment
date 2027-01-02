import { existsSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ActivityIndicator,
  Button,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  Label,
  Progress,
  ScrollView,
  Slider,
  StackLayout,
  Switch,
  TextField,
  WrapLayout,
} from '@ns-experiment/compat';
import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  CommandFlag,
  CommandProducer,
  CommandRingBuffer,
  EdgeMask,
  FlexDirection,
  Opcode,
  StyleProp,
  TransformProp,
  WidgetOpcode,
  f32ToU32,
} from '@ns-experiment/kernel';
import {
  createDesktopPlatformDriver,
  createKernelHostRuntime,
} from '@ns-experiment/host';
import { registerDesktopApplicationHost } from '@ns-experiment/host/desktop';
import { Application, Dialogs } from '@ns-experiment/core';
import {
  WindowsTextProp,
  WindowsViewProp,
  WindowsWidgetOpcode,
  createWindowsDesktopRuntime,
  isWindowsNativeHostAvailable,
  loadWindowsNativeHostAddon,
  mountWindowsCompatRoot,
  type WindowsHostEvent,
} from '../src/index.js';

const describeWin = process.platform === 'win32' ? describe : describe.skip;

interface ExtendedWin32Addon {
  createWindow(opts?: Record<string, unknown>): unknown;
  destroyWindow(handle: unknown): void;
  flushRing(handle: unknown, ringBytes: Uint8Array): number;
  render(handle: unknown): void;
  getStats(handle: unknown): Record<string, unknown>;
  getNodeRect(handle: unknown, nodeId: number): { x: number; y: number; width: number; height: number } | undefined;
  getNativeViewClass(handle: unknown, nodeId: number): string;
  getNativeViewHandle(handle: unknown, nodeId: number): number;
  registerDynamicWidget(
    handle: unknown,
    qualifiedName: string,
    propNames?: string[],
    fallbackWidgetOpcode?: number,
  ): { id: number; backendId: number; props: Record<string, number> };
  syncWireRegistry(handle: unknown): string;
  getWireRegistryJson(handle: unknown): string;
}

describeWin('@ns-experiment/host-windows C++20 real WinUI 3 platform-view host', () => {
  it('loads ns_windows_host.node, drains SAB ring, creates real WinUI 3 views, measures text via DirectWrite, and captures PNG', () => {
    expect(isWindowsNativeHostAvailable()).toBe(true);

    const runtime = createWindowsDesktopRuntime({
      title: 'WinUI 3 Real XAML Islands SAB Test',
      width: 640,
      height: 400,
      darkMode: true,
      hidden: true,
    });

    try {
      const p = runtime.producer;
      const root = p.createNode(WindowsWidgetOpcode.FLEXBOX_LAYOUT);
      const cardA = p.createNode(WindowsWidgetOpcode.VIEW);
      const cardB = p.createNode(WindowsWidgetOpcode.VIEW);
      const lbl = p.createNode(WindowsWidgetOpcode.LABEL);

      p.setRoot(root);
      p.appendChild(root, cardA);
      p.appendChild(root, cardB);
      p.appendChild(cardA, lbl);

      p.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      p.setStyleEdgesF32(root, StyleProp.PADDING, 20, EdgeMask.ALL);
      p.setStyleF32(root, StyleProp.GAP, 16);
      p.setHostBgColor(root, 0x18181bff);

      p.setStyleF32(cardA, StyleProp.WIDTH, 240);
      p.setStyleF32(cardA, StyleProp.HEIGHT, 120);
      p.setHostBgColor(cardA, 0x2563ebff);
      p.setWidgetProp(cardA, WindowsWidgetOpcode.VIEW, WindowsViewProp.CORNER_RADIUS, f32ToU32(12));

      p.setStyleF32(cardB, StyleProp.FLEX_GROW, 1);
      p.setStyleF32(cardB, StyleProp.HEIGHT, 120);
      p.setHostBgColor(cardB, 0x10b981ff);
      p.setHostTransform(cardB, TransformProp.ROTATE, 2.5);

      p.setWidgetStringProp(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.TEXT, 'Real Win32 HWND');
      p.setWidgetPropF32(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.FONT_SIZE, 18);
      p.setWidgetProp(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.COLOR, 0xffffffff);

      const drained = runtime.flush();
      expect(drained).toBeGreaterThan(10);
      runtime.render();

      const stats = runtime.getStats();
      expect(stats.displayBackend).toBe('winui3-xaml');
      expect(stats.nodeCount).toBe(4);
      expect(stats.totalCommandsFlushed).toBe(drained);
      expect(stats.lastLayoutMs).toBeGreaterThanOrEqual(0);
      expect(stats.frameCount).toBeGreaterThanOrEqual(1);

      const rectA = runtime.getNodeRect(cardA);
      const rectB = runtime.getNodeRect(cardB);
      expect(rectA).not.toBeNull();
      expect(rectB).not.toBeNull();
      expect(rectA!.x).toBeCloseTo(20, 1);
      expect(rectA!.y).toBeCloseTo(20, 1);
      expect(rectA!.width).toBeCloseTo(240, 1);
      expect(rectA!.height).toBeCloseTo(120, 1);
      expect(rectB!.x).toBeGreaterThan(260);
      expect(rectB!.width).toBeGreaterThan(200);

      const metrics = runtime.measureText('Hello Win32 ClearType Windows 11', 16);
      expect(metrics.width).toBeGreaterThan(80);
      expect(metrics.height).toBeGreaterThan(12);

      const pngPath = path.join(os.tmpdir(), `ns-win-host-test-${Date.now()}.png`);
      try {
        runtime.captureScreenshot(pngPath);
        expect(existsSync(pngPath)).toBe(true);
        const bytes = readFileSync(pngPath);
        expect(bytes.byteLength).toBeGreaterThan(500);
        // PNG magic signature
        expect(bytes[0]).toBe(0x89);
        expect(bytes[1]).toBe(0x50);
        expect(bytes[2]).toBe(0x4e);
        expect(bytes[3]).toBe(0x47);
      } finally {
        rmSync(pngPath, { force: true });
      }
    } finally {
      runtime.close();
    }
  });

  it('proves real WinUI 3 runtime classes via winrt::get_class_name, view flattening, and dynamic wire registry (0x09/0xFF)', () => {
    const addon = loadWindowsNativeHostAddon() as unknown as ExtendedWin32Addon;
    const handle = addon.createWindow({
      title: 'WinUI 3 Real Control Introspection',
      width: 640,
      height: 480,
      darkMode: true,
      hidden: true,
    });

    try {
      // Register dynamic widget and verify WireRegistryHandshake JSON
      const dynReg = addon.registerDynamicWidget(
        handle,
        'ns/CustomActionButton',
        ['label', 'accent'],
        WindowsWidgetOpcode.BUTTON,
      );
      expect(dynReg.id).toBeGreaterThanOrEqual(1);
      expect(dynReg.props.label).toBe(1);
      expect(dynReg.props.accent).toBe(2);

      const handshake = JSON.parse(addon.syncWireRegistry(handle));
      expect(handshake.version).toBe(1);
      expect(handshake.widgets['ns/CustomActionButton'].id).toBe(dynReg.id);
      expect(addon.getWireRegistryJson(handle)).toBe(addon.syncWireRegistry(handle));

      const ring = CommandRingBuffer.create({ capacity: 1024, slabCapacity: 16384 });
      const p = new CommandProducer(ring);

      const root = p.createNode(WindowsWidgetOpcode.STACK_LAYOUT);
      const flattenedBox = p.createNode(WindowsWidgetOpcode.STACK_LAYOUT); // No bg/border/clip -> FLATTENED!
      const paintedBox = p.createNode(WindowsWidgetOpcode.VIEW);
      const label = p.createNode(WindowsWidgetOpcode.LABEL);
      const button = p.createNode(WindowsWidgetOpcode.STD_BUTTON);
      const edit = p.createNode(WindowsWidgetOpcode.TEXT_FIELD);
      const sw = p.createNode(WindowsWidgetOpcode.STD_SWITCH);
      const slider = p.createNode(WindowsWidgetOpcode.STD_SLIDER);
      const progress = p.createNode(WindowsWidgetOpcode.STD_PROGRESS);
      const spinner = p.createNode(WindowsWidgetOpcode.STD_ACTIVITY_INDICATOR);
      const scroll = p.createNode(WindowsWidgetOpcode.SCROLL_VIEW);
      const image = p.createNode(WindowsWidgetOpcode.STD_IMAGE);

      // Dynamic widget via OP_CREATE_DYNAMIC (0x09) + WOP_DYNAMIC (0xFF)
      const dynNodeId = 9001;
      ring.push(Opcode.CREATE_DYNAMIC, dynNodeId, 0, 0, dynReg.id, CommandFlag.NONE);
      ring.push(WidgetOpcode.DYNAMIC, dynNodeId, 42, 0, dynReg.props.accent, CommandFlag.NONE);

      p.setRoot(root);
      p.setHostBgColor(root, 0x18181bff);
      p.setHostBgColor(paintedBox, 0x2563ebff);

      p.appendChild(root, flattenedBox);
      p.appendChild(flattenedBox, paintedBox);
      p.appendChild(flattenedBox, label);
      p.appendChild(flattenedBox, button);
      p.appendChild(flattenedBox, edit);
      p.appendChild(flattenedBox, sw);
      p.appendChild(flattenedBox, slider);
      p.appendChild(flattenedBox, progress);
      p.appendChild(flattenedBox, spinner);
      p.appendChild(flattenedBox, scroll);
      p.appendChild(flattenedBox, image);
      p.appendChild(flattenedBox, dynNodeId as never);

      p.setWidgetStringProp(label, WindowsWidgetOpcode.TEXT, WindowsTextProp.TEXT, 'Real Static');
      p.setWidgetStringProp(button, WindowsWidgetOpcode.BUTTON, WindowsTextProp.TEXT, 'Real Button');

      addon.flushRing(handle, ring.bytes);
      addon.render(handle);

      // Prove real WinUI 3 WinRT runtime class names via winrt::get_class_name!
      expect(addon.getNativeViewClass(handle, root)).toBe('Microsoft.UI.Xaml.Controls.Border');
      expect(addon.getNativeViewClass(handle, paintedBox)).toBe('Microsoft.UI.Xaml.Controls.Border');
      expect(addon.getNativeViewClass(handle, label)).toBe('Microsoft.UI.Xaml.Controls.TextBlock');
      expect(addon.getNativeViewClass(handle, button)).toBe('Microsoft.UI.Xaml.Controls.Button');
      expect(addon.getNativeViewClass(handle, edit)).toBe('Microsoft.UI.Xaml.Controls.TextBox');
      expect(addon.getNativeViewClass(handle, sw)).toBe('Microsoft.UI.Xaml.Controls.ToggleSwitch');
      expect(addon.getNativeViewClass(handle, slider)).toBe('Microsoft.UI.Xaml.Controls.Slider');
      expect(addon.getNativeViewClass(handle, progress)).toBe('Microsoft.UI.Xaml.Controls.ProgressBar');
      expect(addon.getNativeViewClass(handle, spinner)).toBe('Microsoft.UI.Xaml.Controls.ProgressRing');
      expect(addon.getNativeViewClass(handle, scroll)).toBe('Microsoft.UI.Xaml.Controls.ScrollViewer');
      expect(addon.getNativeViewClass(handle, image)).toBe('Microsoft.UI.Xaml.Controls.Image');
      expect(addon.getNativeViewClass(handle, dynNodeId)).toBe('Microsoft.UI.Xaml.Controls.Button');

      // Prove real non-zero WinRT IInspectable ABI handles exist
      expect(addon.getNativeViewHandle(handle, button)).toBeGreaterThan(0);
      expect(addon.getNativeViewHandle(handle, edit)).toBeGreaterThan(0);
      expect(addon.getNativeViewHandle(handle, slider)).toBeGreaterThan(0);

      // Prove Rust ns-mason-core v2 view flattening allocated ZERO native view for layout-only container!
      expect(addon.getNativeViewClass(handle, flattenedBox)).toBe('');
      expect(addon.getNativeViewHandle(handle, flattenedBox)).toBe(0);
      const stats = addon.getStats(handle);
      expect(Number(stats.flattenedNodes)).toBeGreaterThanOrEqual(1);

      // Prove secure TextField swaps to real WinUI 3 PasswordBox!
      const ring2 = CommandRingBuffer.create({ capacity: 128, slabCapacity: 1024 });
      const p2 = new CommandProducer(ring2);
      p2.setWidgetProp(edit, WindowsWidgetOpcode.INPUT, 23 /* IP_SECURE */, 1);
      addon.flushRing(handle, ring2.bytes);
      addon.render(handle);
      expect(addon.getNativeViewClass(handle, edit)).toBe('Microsoft.UI.Xaml.Controls.PasswordBox');
    } finally {
      addon.destroyWindow(handle);
    }
  });

  it('mounts @ns-experiment/compat layouts & interactive widgets and routes tap, switch, slider, text, scroll events', () => {
    const root = new GridLayout();
    root.columns = '200, *';
    root.rows = '*';
    root.backgroundColor = '#111827';

    const sidebar = new StackLayout();
    sidebar.orientation = 'vertical';
    sidebar.padding = 12;
    sidebar.gap = 8;
    sidebar.backgroundColor = '#1f2937';
    GridLayout.setColumn(sidebar, 0);

    const btn = new Button();
    btn.text = 'Increment';
    btn.height = 36;
    btn.backgroundColor = '#2563eb';
    btn.color = '#ffffff';
    btn.borderRadius = 6;

    const sw = new Switch();
    sw.checked = false;

    const slider = new Slider();
    slider.minValue = 0;
    slider.maxValue = 100;
    slider.value = 25;
    slider.height = 28;

    const progress = new Progress();
    progress.maxValue = 100;
    progress.value = 25;
    progress.height = 12;

    const input = new TextField();
    input.hint = 'Type here...';
    input.height = 36;

    const spinner = new ActivityIndicator();
    spinner.busy = true;

    sidebar.addChild(btn);
    sidebar.addChild(sw);
    sidebar.addChild(slider);
    sidebar.addChild(progress);
    sidebar.addChild(input);
    sidebar.addChild(spinner);

    // Right pane: ScrollView with DockLayout + WrapLayout + FlexboxLayout
    const scroll = new ScrollView();
    GridLayout.setColumn(scroll, 1);

    const content = new StackLayout();
    content.padding = 16;
    content.gap = 12;

    const dock = new DockLayout();
    dock.height = 80;
    const dockLeft = new Label();
    dockLeft.text = 'Left';
    dockLeft.width = 60;
    dockLeft.backgroundColor = '#3b82f6';
    DockLayout.setDock(dockLeft, 'left');
    const dockFill = new Label();
    dockFill.text = 'Fill';
    dockFill.backgroundColor = '#10b981';
    dock.addChild(dockLeft);
    dock.addChild(dockFill);

    const wrap = new WrapLayout();
    wrap.gap = 6;
    for (let i = 0; i < 6; i++) {
      const chip = new Label();
      chip.text = `Chip ${i + 1}`;
      chip.width = 90;
      chip.height = 28;
      chip.backgroundColor = '#374151';
      wrap.addChild(chip);
    }

    const flex = new FlexboxLayout();
    flex.flexDirection = 'row';
    flex.justifyContent = 'space-between';
    flex.height = 44;
    const f1 = new Label();
    f1.text = 'Grow 1';
    f1.flexGrow = 1;
    const f2 = new Label();
    f2.text = 'Grow 2';
    f2.flexGrow = 2;
    flex.addChild(f1);
    flex.addChild(f2);

    content.addChild(dock);
    content.addChild(wrap);
    content.addChild(flex);
    // Tall items to verify ScrollView mouse-wheel scrolling
    for (let i = 0; i < 12; i++) {
      const card = new Label();
      card.text = `Feed Card #${i + 1}`;
      card.height = 70;
      card.backgroundColor = '#1f2937';
      content.addChild(card);
    }
    scroll.content = content;

    root.addChild(sidebar);
    root.addChild(scroll);

    let tapCount = 0;
    let checkedVal: boolean | null = null;
    let sliderVal = 25;
    let textVal = '';
    let scrolledY = 0;

    btn.on('tap', () => {
      tapCount++;
      btn.text = `Clicks: ${tapCount}`;
    });
    sw.on('checkedChange', () => {
      checkedVal = sw.checked;
    });
    slider.on('valueChange', () => {
      sliderVal = slider.value;
      progress.value = Math.round(slider.value);
    });
    input.on('textChange', () => {
      textVal = input.text;
    });
    scroll.on('scroll', (ev: any) => {
      scrolledY = ev.scrollY ?? 0;
    });

    const app = mountWindowsCompatRoot(root, {
      title: 'Compat Windows Host Test',
      width: 900,
      height: 500,
      darkMode: true,
      hidden: true,
    });

    try {
      const nativeEvents: WindowsHostEvent[] = [];
      app.runtime.onEvent((e) => nativeEvents.push(e));

      // Verify Mason GridLayout + DockLayout + FlexboxLayout rects
      const sbRect = app.getViewRect(sidebar);
      const scRect = app.getViewRect(scroll);
      expect(sbRect?.width).toBeCloseTo(200, 1);
      expect(scRect?.x).toBeCloseTo(200, 1);
      expect(scRect?.width).toBeCloseTo(700, 1);

      const f1Rect = app.getViewRect(f1);
      const f2Rect = app.getViewRect(f2);
      expect(f2Rect!.width).toBeGreaterThan(f1Rect!.width * 1.8);

      // 1. Click real Win32 BUTTON HWND
      expect(app.clickView(btn)).toBe(true);
      expect(tapCount).toBe(1);
      expect(btn.text).toBe('Clicks: 1');

      // 2. Click real Win32 BS_AUTOCHECKBOX Switch HWND
      expect(app.clickView(sw)).toBe(true);
      expect(sw.checked).toBe(true);
      expect(checkedVal).toBe(true);

      // 3. Click right side of real Win32 msctls_trackbar32 Slider HWND (~75%)
      const slRect = app.getViewRect(slider)!;
      app.runtime.simulateClick(slRect.x + slRect.width * 0.75, slRect.y + slRect.height * 0.5);
      app.syncNow();
      expect(sliderVal).toBeGreaterThan(60);
      expect(progress.value).toBeGreaterThan(60);

      // 4. Focus real Win32 EDIT HWND, type text, press Backspace
      expect(app.clickView(input)).toBe(true);
      app.runtime.simulateText('Win11!');
      app.runtime.simulateKey(0x08); // VK_BACK
      app.syncNow();
      expect(textVal).toBe('Win11');
      expect(input.text).toBe('Win11');

      // 5. Mouse wheel scroll inside real Win32 ScrollView HWND
      app.runtime.simulateScroll(scRect!.x + 100, scRect!.y + 100, -120);
      app.syncNow();
      expect(scrolledY).toBeGreaterThan(0);

      // 6. Toggle dark/light titlebar & verify PrintWindow screenshot
      app.setDarkMode(false);
      const pngPath = path.join(os.tmpdir(), `ns-compat-win-test-${Date.now()}.png`);
      try {
        app.captureScreenshot(pngPath);
        const bytes = readFileSync(pngPath);
        expect(bytes.byteLength).toBeGreaterThan(1000);
      } finally {
        rmSync(pngPath, { force: true });
      }
    } finally {
      app.close();
    }
  });

  it('runs Mason CSS Grid (fr, repeat, span 2, aspectRatio, position absolute) + hybrid nested DockLayout/StackLayout', () => {
    const grid = new FlexboxLayout() as FlexboxLayout & Record<string, unknown>;
    grid.display = 'grid';
    grid.gridTemplateColumns = '1fr 2fr 1fr';
    grid.gridTemplateRows = '100px 120px';
    grid.gap = 12;
    grid.padding = 16;
    grid.backgroundColor = '#18181b';

    // Span 2 columns (1fr + 2fr + gap)
    const hero = new FlexboxLayout() as FlexboxLayout & Record<string, unknown>;
    hero.display = 'flex';
    hero.flexDirection = 'column';
    hero.gridColumn = 'span 2';
    hero.backgroundColor = '#1e293b';

    const absBadge = new Label() as Label & Record<string, unknown>;
    absBadge.text = 'ABS';
    absBadge.position = 'absolute';
    absBadge.top = 10;
    absBadge.right = 10;
    absBadge.width = 60;
    absBadge.height = 24;
    hero.addChild(absBadge);

    const arTile = new Label() as Label & Record<string, unknown>;
    arTile.text = '16:9';
    arTile.width = 80;
    arTile.aspectRatio = 2;
    hero.addChild(arTile);

    // Tall rail spanning 2 rows in col 3
    const rail = new StackLayout() as StackLayout & Record<string, unknown>;
    rail.gridRow = 'span 2';
    rail.backgroundColor = '#312e81';
    const railLbl = new Label();
    railLbl.text = 'Tall Rail';
    rail.addChild(railLbl);

    // Hybrid DockLayout directly inside CSS Grid row 2 col 1
    const dock = new DockLayout();
    dock.stretchLastChild = true;
    const dTop = new Label();
    dTop.text = 'Top';
    dTop.height = 30;
    DockLayout.setDock(dTop, 'top');
    const dBody = new Label();
    dBody.text = 'Body';
    dock.addChild(dTop);
    dock.addChild(dBody);

    // Hybrid StackLayout directly inside CSS Grid row 2 col 2
    const stack = new StackLayout();
    stack.orientation = 'vertical';
    stack.gap = 6;
    const s1 = new Label();
    s1.text = 'Stack A';
    s1.height = 28;
    const s2 = new Label();
    s2.text = 'Stack B';
    s2.height = 28;
    stack.addChild(s1);
    stack.addChild(s2);

    grid.addChild(hero);
    grid.addChild(rail);
    grid.addChild(dock);
    grid.addChild(stack);

    const app = mountWindowsCompatRoot(grid, {
      title: 'Mason CSS Grid + Hybrid Test',
      width: 856, // inner = 824, minus 2*12 gap = 800 -> 1fr=200, 2fr=400, 1fr=200
      height: 400,
      darkMode: true,
      hidden: true,
    });

    try {
      const stats = app.getStats();
      expect(stats.layoutEngine).toBe('mason');
      expect(stats.nodeCount).toBeGreaterThanOrEqual(9);
      expect(stats.measureCalls + stats.measureCacheHits).toBeGreaterThan(0);

      const heroRect = app.getViewRect(hero)!;
      const railRect = app.getViewRect(rail)!;
      const dockRect = app.getViewRect(dock)!;
      const stackRect = app.getViewRect(stack)!;
      const absRect = app.getViewRect(absBadge)!;
      const arRect = app.getViewRect(arTile)!;
      const dBodyRect = app.getViewRect(dBody)!;
      const s2Rect = app.getViewRect(s2)!;

      // 1fr=200, 2fr=400, gap=12 => span 2 hero width = 200 + 12 + 400 = 612
      expect(heroRect.width).toBeCloseTo(612, 1);
      expect(heroRect.height).toBeCloseTo(100, 1);
      // Rail spans 2 rows: 100 + 12 + 120 = 232, width = 200
      expect(railRect.width).toBeCloseTo(200, 1);
      expect(railRect.height).toBeCloseTo(232, 1);
      // Absolute badge anchored top:10, right:10 inside hero
      expect(absRect.x).toBeCloseTo(heroRect.x + heroRect.width - 10 - 60, 1);
      expect(absRect.y).toBeCloseTo(heroRect.y + 10, 1);
      // AspectRatio 2.0 with width 80 => height 40
      expect(arRect.width).toBeCloseTo(80, 1);
      expect(arRect.height).toBeCloseTo(40, 1);
      // Nested DockLayout in col 1 (200x120): dBody fills remaining 90px height
      expect(dockRect.width).toBeCloseTo(200, 1);
      expect(dBodyRect.height).toBeCloseTo(90, 1);
      // Nested StackLayout in col 2 (400x120): s2 stacked below s1 + 6px gap
      expect(stackRect.width).toBeCloseTo(400, 1);
      expect(s2Rect.y).toBeCloseTo(stackRect.y + 28 + 6, 1);
    } finally {
      app.close();
    }
  });

  it('drives real Win32 HWNDs through unified createDesktopPlatformDriver + createKernelHostRuntime', () => {
    const desktop = createWindowsDesktopRuntime({
      title: 'Unified PlatformHostDriver Win32 Test',
      width: 640,
      height: 400,
      darkMode: true,
      hidden: true,
    });
    const driver = createDesktopPlatformDriver(desktop, { ownsRuntime: true });
    let tapNode = 0;
    const host = createKernelHostRuntime({
      driver,
      onNodeEvent(nodeId, eventName) {
        if (eventName === 'tap') {
          tapNode = nodeId;
          return true;
        }
        return false;
      },
    });

    try {
      const k = host.kernel;
      const root = k.createNode(WidgetOpcode.VIEW);
      const btn = k.createNode(WidgetOpcode.BUTTON);
      const input = k.createNode(WidgetOpcode.INPUT);
      const label = k.createNode(WidgetOpcode.TEXT);

      host.attachRoot(root);
      k.setHostBgColor(root, 0x18181bff);
      k.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      k.setStyleEdgesF32(root, StyleProp.PADDING, 16, EdgeMask.ALL);
      k.setStyleF32(root, StyleProp.GAP, 10);

      k.setStyleF32(btn, StyleProp.WIDTH, 160);
      k.setStyleF32(btn, StyleProp.HEIGHT, 36);
      k.setWidgetStringProp(btn, WidgetOpcode.BUTTON, 1, 'Driver Button');

      k.setStyleF32(input, StyleProp.WIDTH, 200);
      k.setStyleF32(input, StyleProp.HEIGHT, 34);
      k.setWidgetStringProp(input, WidgetOpcode.INPUT, 2, 'Driver Hint');

      k.setWidgetStringProp(label, WidgetOpcode.TEXT, 1, 'Driver Label');

      k.appendChild(root, btn);
      k.appendChild(root, input);
      k.appendChild(root, label);
      k.flush();

      expect(host.platform).toBe('windows');
      expect(host.getNativeViewClass(root)).toBe('Microsoft.UI.Xaml.Controls.Border');
      expect(host.getNativeViewClass(btn)).toBe('Microsoft.UI.Xaml.Controls.Button');
      expect(host.getNativeViewClass(input)).toBe('Microsoft.UI.Xaml.Controls.TextBox');
      expect(host.getNativeViewClass(label)).toBe('Microsoft.UI.Xaml.Controls.TextBlock');

      const btnRect = host.getRect(btn);
      expect(btnRect.width).toBeCloseTo(160, 1);
      expect(btnRect.height).toBeCloseTo(36, 1);

      desktop.simulateClick(btnRect.x + btnRect.width * 0.5, btnRect.y + btnRect.height * 0.5);
      expect(tapNode).toBe(btn);
    } finally {
      host.destroy();
    }
  });

  it('executes NSA1 binary animations (0x68/0x69) on real Win32 HWNDs with start/finish/cancel events, lazy a11y (0x64/0x65), and desktop Application/dialogs', async () => {
    const encodeNsa1 = (opts: {
      animId: number;
      kind: number;
      flags?: number;
      durationMs: number;
      delayMs?: number;
      iterations?: number;
      curveKind: number;
      p0?: number;
      p1?: number;
      p2?: number;
      p3?: number;
      tracks: Array<{
        propId: number;
        stops: Array<{ offset: number; value: number; isColor?: boolean }>;
      }>;
    }): Uint8Array => {
      let totalBytes = 64;
      for (const tr of opts.tracks) {
        totalBytes += 8 + tr.stops.length * 16;
      }
      const buf = new ArrayBuffer(totalBytes);
      const dv = new DataView(buf);
      dv.setUint32(0, 0x4e534131, true); // "NSA1"
      dv.setUint32(4, 1, true);
      dv.setUint32(8, opts.animId >>> 0, true);
      dv.setUint32(12, opts.kind >>> 0, true);
      dv.setUint32(16, (opts.flags ?? AnimFlag.FILL_FORWARDS) >>> 0, true);
      dv.setFloat32(20, opts.durationMs, true);
      dv.setFloat32(24, opts.delayMs ?? 0, true);
      dv.setFloat32(28, opts.iterations ?? 1, true);
      dv.setUint32(32, opts.curveKind >>> 0, true);
      dv.setFloat32(36, opts.p0 ?? 0, true);
      dv.setFloat32(40, opts.p1 ?? 0, true);
      dv.setFloat32(44, opts.p2 ?? 0, true);
      dv.setFloat32(48, opts.p3 ?? 0, true);
      dv.setUint32(52, 0, true);
      dv.setUint32(56, opts.tracks.length >>> 0, true);
      dv.setUint32(60, 0, true);

      let pos = 64;
      for (const tr of opts.tracks) {
        dv.setUint32(pos, tr.propId >>> 0, true);
        dv.setUint32(pos + 4, tr.stops.length >>> 0, true);
        pos += 8;
        for (const s of tr.stops) {
          dv.setFloat32(pos, s.offset, true);
          if (s.isColor) dv.setUint32(pos + 4, s.value >>> 0, true);
          else dv.setFloat32(pos + 4, s.value, true);
          dv.setUint32(pos + 8, 0xffffffff, true);
          dv.setUint32(pos + 12, 0, true);
          pos += 16;
        }
      }
      return new Uint8Array(buf);
    };

    const desktop = createWindowsDesktopRuntime({
      title: 'Win32 NSA1 + A11y + Application Test',
      width: 640,
      height: 400,
      darkMode: true,
      hidden: true,
      frameIntervalMs: 8,
    });
    const driver = createDesktopPlatformDriver(desktop, { ownsRuntime: true });
    const host = createKernelHostRuntime({ driver });
    const unregisterApp = registerDesktopApplicationHost(desktop);

    const animEvents: Array<{ animId: number; event: string; nodeId: number }> = [];
    const unsubAnim = host.registerAnimationEventListener((animId, event, nodeId) => {
      animEvents.push({ animId, event, nodeId });
    });

    try {
      const k = host.kernel;
      const root = k.createNode(WidgetOpcode.VIEW);
      const card = k.createNode(WidgetOpcode.VIEW);
      const plainBtn = k.createNode(WidgetOpcode.BUTTON);
      const a11yBtn = k.createNode(WidgetOpcode.BUTTON);

      host.attachRoot(root);
      k.setHostBgColor(root, 0x18181bff);
      k.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      k.setStyleEdgesF32(root, StyleProp.PADDING, 16, EdgeMask.ALL);
      k.setStyleF32(root, StyleProp.GAP, 12);

      k.setStyleF32(card, StyleProp.WIDTH, 180);
      k.setStyleF32(card, StyleProp.HEIGHT, 80);
      k.setHostBgColor(card, 0x2563ebff);

      k.setStyleF32(plainBtn, StyleProp.WIDTH, 140);
      k.setStyleF32(plainBtn, StyleProp.HEIGHT, 36);
      k.setWidgetStringProp(plainBtn, WidgetOpcode.BUTTON, 1, 'Plain');

      k.setStyleF32(a11yBtn, StyleProp.WIDTH, 140);
      k.setStyleF32(a11yBtn, StyleProp.HEIGHT, 36);
      k.setWidgetStringProp(a11yBtn, WidgetOpcode.BUTTON, 1, 'Submit');

      // Lazy native accessibility (0x64 / 0x65) ONLY on a11yBtn (plainBtn stays unannotated!)
      k.setHostA11yI32(a11yBtn, A11yProp.ENABLED, 1);
      k.setHostA11yI32(a11yBtn, A11yProp.HIDDEN, 0);
      k.setHostA11yI32(a11yBtn, A11yProp.ROLE, A11yRole.BUTTON);
      k.setHostA11yI32(a11yBtn, A11yProp.STATE, A11yState.SELECTED);
      k.setHostA11yI32(a11yBtn, A11yProp.LIVE_REGION, A11yLiveRegion.POLITE);
      k.setHostA11yI32(a11yBtn, A11yProp.HEADING, 1);
      k.setHostA11yStr(a11yBtn, A11yProp.LABEL, 'Submit Order');
      k.setHostA11yStr(a11yBtn, A11yProp.HINT, 'Confirms your order');
      k.setHostA11yStr(a11yBtn, A11yProp.VALUE, 'ready');
      k.setHostA11yStr(a11yBtn, A11yProp.IDENTIFIER, 'order-submit-btn');

      k.appendChild(root, card);
      k.appendChild(root, plainBtn);
      k.appendChild(root, a11yBtn);
      k.flush();

      // 1. Verify lazy accessibility: zero allocation on unannotated node, native applied on annotated node
      expect(desktop.getNodeA11y?.(Number(plainBtn))).toBeNull();
      const a11y = desktop.getNodeA11y?.(Number(a11yBtn));
      expect(a11y).not.toBeNull();
      expect(a11y!.nativeApplied).toBe(true);
      expect(a11y!.label).toBe('Submit Order');
      expect(a11y!.hint).toBe('Confirms your order');
      expect(a11y!.value).toBe('ready');
      expect(a11y!.identifier).toBe('order-submit-btn');
      expect(a11y!.role).toBe(A11yRole.BUTTON);
      expect(a11y!.state).toBe(A11yState.SELECTED);
      expect(a11y!.liveRegion).toBe(A11yLiveRegion.POLITE);
      expect(a11y!.heading).toBe(true);
      expect(a11y!.enabled).toBe(true);
      expect(a11y!.hidden).toBe(false);

      // 2. Submit a fast 60ms NSA1 timing animation (translateX 0->48, opacity 1->0.4, scaleX 1->1.2, bgColor)
      const anim1Bytes = encodeNsa1({
        animId: 101,
        kind: AnimKind.TIMING,
        flags: AnimFlag.FILL_FORWARDS,
        durationMs: 60,
        curveKind: AnimCurveKind.CUBIC_BEZIER,
        p0: 0.25,
        p1: 0.1,
        p2: 0.25,
        p3: 1.0,
        tracks: [
          { propId: AnimTrackProp.TRANSLATE_X, stops: [{ offset: 0, value: 0 }, { offset: 1, value: 48 }] },
          { propId: AnimTrackProp.OPACITY, stops: [{ offset: 0, value: 1 }, { offset: 1, value: 0.4 }] },
          { propId: AnimTrackProp.SCALE_X, stops: [{ offset: 0, value: 1 }, { offset: 1, value: 1.2 }] },
          {
            propId: AnimTrackProp.BACKGROUND_COLOR,
            stops: [
              { offset: 0, value: 0x2563ebff, isColor: true },
              { offset: 1, value: 0x10b981ff, isColor: true },
            ],
          },
        ],
      });
      k.submitHostAnimation(card, AnimKind.TIMING, anim1Bytes);
      k.flush();

      // Wait ~140ms pumping real Win32 OS frames until anim 101 finishes
      await desktop.waitFrames(18);
      const visAfter = desktop.getNodeVisualState?.(Number(card));
      expect(visAfter).not.toBeNull();
      expect(visAfter!.translateX).toBeCloseTo(48, 1);
      expect(visAfter!.opacity).toBeCloseTo(0.4, 2);
      expect(visAfter!.scaleX).toBeCloseTo(1.2, 2);
      expect(visAfter!.backgroundColor).toBe(0x10b981ff);
      expect(animEvents).toContainEqual({ animId: 101, event: 'start', nodeId: Number(card) });
      expect(animEvents).toContainEqual({ animId: 101, event: 'finish', nodeId: Number(card) });

      // 3. Submit a longer 5000ms animation and cancel it via OP_HOST_ANIM_CONTROL (0x69)
      const anim2Bytes = encodeNsa1({
        animId: 102,
        kind: AnimKind.TIMING,
        flags: AnimFlag.FILL_FORWARDS,
        durationMs: 5000,
        curveKind: AnimCurveKind.LINEAR,
        tracks: [
          { propId: AnimTrackProp.TRANSLATE_Y, stops: [{ offset: 0, value: 0 }, { offset: 1, value: 200 }] },
        ],
      });
      k.submitHostAnimation(card, AnimKind.TIMING, anim2Bytes);
      k.flush();
      expect(desktop.getActiveAnimationCount?.()).toBe(1);

      k.controlHostAnimation(card, AnimControlOp.CANCEL, 102, 0);
      k.flush();
      await desktop.waitFrames(2);
      expect(desktop.getActiveAnimationCount?.()).toBe(0);
      expect(animEvents).toContainEqual({ animId: 102, event: 'start', nodeId: Number(card) });
      expect(animEvents).toContainEqual({ animId: 102, event: 'cancel', nodeId: Number(card) });

      // 4. Desktop Application lifecycle + non-blocking native Win32 dialogs (hidden: true)
      expect(Application.windows).toBeDefined();
      expect(Application.systemAppearance()).toBe('dark');
      desktop.setDarkMode(false);
      expect(Application.systemAppearance()).toBe('light');

      const dlgRes = desktop.showDialog?.({
        kind: 'confirm',
        title: 'WinUI 3 Dialog',
        message: 'Headless verify',
      });
      expect(dlgRes?.backend).toBe('winui3-contentdialog');
      expect(dlgRes?.confirmed).toBe(true);
      expect(dlgRes?.nativeShown).toBe(false);

      // Native Windows Core Services (`globalThis.__nsDialogs`) registered by `ns_windows_host.node`
      // safely return non-blocking headless defaults (confirmed=false) without stealing OS focus.
      expect(typeof (globalThis as Record<string, unknown>).__nsDialogs).toBe('object');
      await Dialogs.alert({ title: 'Core Alert', message: 'Non-blocking Win32' });
      expect(await Dialogs.confirm({ title: 'Core Confirm', message: 'Proceed?' })).toBe(false);
    } finally {
      unsubAnim();
      unregisterApp();
      Application.reset();
      host.destroy();
    }
  });
});
