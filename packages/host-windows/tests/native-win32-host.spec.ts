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

describeWin('@ns-experiment/host-windows C++17 real Win32 HWND platform-view host', () => {
  it('loads ns_windows_host.node, drains SAB ring, creates real HWNDs, measures text via GDI, and captures PrintWindow PNG', () => {
    expect(isWindowsNativeHostAvailable()).toBe(true);

    const runtime = createWindowsDesktopRuntime({
      title: 'Win32 Real HWND SAB Test',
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
      expect(stats.displayBackend).toBe('win32-hwnd');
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

  it('proves real OS Win32 HWND classes via GetClassNameW, view flattening, and dynamic wire registry (0x09/0xFF)', () => {
    const addon = loadWindowsNativeHostAddon() as unknown as ExtendedWin32Addon;
    const handle = addon.createWindow({
      title: 'Win32 Real HWND Introspection',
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

      // Prove real OS Win32 HWND class names via GetClassNameW!
      expect(addon.getNativeViewClass(handle, root)).toBe('NativeScriptWin32Container');
      expect(addon.getNativeViewClass(handle, paintedBox)).toBe('NativeScriptWin32Container');
      expect(addon.getNativeViewClass(handle, label)).toBe('Static');
      expect(addon.getNativeViewClass(handle, button)).toBe('Button');
      expect(addon.getNativeViewClass(handle, edit)).toBe('Edit');
      expect(addon.getNativeViewClass(handle, sw)).toBe('Button');
      expect(addon.getNativeViewClass(handle, slider)).toBe('msctls_trackbar32');
      expect(addon.getNativeViewClass(handle, progress)).toBe('msctls_progress32');
      expect(addon.getNativeViewClass(handle, spinner)).toBe('msctls_progress32');
      expect(addon.getNativeViewClass(handle, scroll)).toBe('NativeScriptWin32ScrollView');
      expect(addon.getNativeViewClass(handle, image)).toBe('Static');
      expect(addon.getNativeViewClass(handle, dynNodeId)).toBe('Button');

      // Prove real non-zero HWND handles exist
      expect(addon.getNativeViewHandle(handle, button)).toBeGreaterThan(0);
      expect(addon.getNativeViewHandle(handle, edit)).toBeGreaterThan(0);
      expect(addon.getNativeViewHandle(handle, slider)).toBeGreaterThan(0);

      // Prove Rust ns-mason-core v2 view flattening allocated ZERO HWND for layout-only container!
      expect(addon.getNativeViewClass(handle, flattenedBox)).toBe('');
      expect(addon.getNativeViewHandle(handle, flattenedBox)).toBe(0);
      const stats = addon.getStats(handle);
      expect(Number(stats.flattenedNodes)).toBeGreaterThanOrEqual(1);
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

      // Verify Mason v2 GridLayout + DockLayout + FlexboxLayout rects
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

  it('runs Mason v2 CSS Grid (fr, repeat, span 2, aspectRatio, position absolute) + hybrid nested DockLayout/StackLayout', () => {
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
      title: 'Mason v2 CSS Grid + Hybrid Test',
      width: 856, // inner = 824, minus 2*12 gap = 800 -> 1fr=200, 2fr=400, 1fr=200
      height: 400,
      darkMode: true,
      hidden: true,
    });

    try {
      const stats = app.getStats();
      expect(stats.layoutEngine).toBe('mason-v2');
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
      expect(host.getNativeViewClass(root)).toBe('NativeScriptWin32Container');
      expect(host.getNativeViewClass(btn)).toBe('Button');
      expect(host.getNativeViewClass(input)).toBe('Edit');
      expect(host.getNativeViewClass(label)).toBe('Static');

      const btnRect = host.getRect(btn);
      expect(btnRect.width).toBeCloseTo(160, 1);
      expect(btnRect.height).toBeCloseTo(36, 1);

      desktop.simulateClick(btnRect.x + btnRect.width * 0.5, btnRect.y + btnRect.height * 0.5);
      expect(tapNode).toBe(btn);
    } finally {
      host.destroy();
    }
  });
});
