import { existsSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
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
  ActivityIndicator,
} from '@ns-experiment/compat';
import {
  EdgeMask,
  FlexDirection,
  StyleProp,
  TransformProp,
  f32ToU32,
} from '@ns-experiment/kernel';
import {
  WindowsTextProp,
  WindowsViewProp,
  WindowsWidgetOpcode,
  createWindowsDesktopRuntime,
  isWindowsNativeHostAvailable,
  mountWindowsCompatRoot,
  type WindowsHostEvent,
} from '../src/index.js';

const describeWin = process.platform === 'win32' ? describe : describe.skip;

describeWin('@ns-experiment/host-windows C++17 Win32/Direct2D/DirectWrite native host', () => {
  it('loads ns_windows_host.node, drains SAB ring, runs C++ layout, DirectWrite measure, and captures real PNG', () => {
    expect(isWindowsNativeHostAvailable()).toBe(true);

    const runtime = createWindowsDesktopRuntime({
      title: 'Win32 Direct2D SAB Test',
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

      p.setWidgetStringProp(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.TEXT, 'Direct2D SAB');
      p.setWidgetPropF32(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.FONT_SIZE, 18);
      p.setWidgetProp(lbl, WindowsWidgetOpcode.TEXT, WindowsTextProp.COLOR, 0xffffffff);

      const drained = runtime.flush();
      expect(drained).toBeGreaterThan(10);
      runtime.render();

      const stats = runtime.getStats();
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

      const metrics = runtime.measureText('Hello DirectWrite Windows 11', 16);
      expect(metrics.width).toBeGreaterThan(80);
      expect(metrics.height).toBeGreaterThan(14);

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
    progress.height = 8;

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

      // Verify C++ GridLayout + DockLayout + FlexboxLayout rects
      const sbRect = app.getViewRect(sidebar);
      const scRect = app.getViewRect(scroll);
      expect(sbRect?.width).toBeCloseTo(200, 1);
      expect(scRect?.x).toBeCloseTo(200, 1);
      expect(scRect?.width).toBeCloseTo(700, 1);

      const f1Rect = app.getViewRect(f1);
      const f2Rect = app.getViewRect(f2);
      expect(f2Rect!.width).toBeGreaterThan(f1Rect!.width * 1.8);

      // 1. Click Button
      expect(app.clickView(btn)).toBe(true);
      expect(tapCount).toBe(1);
      expect(btn.text).toBe('Clicks: 1');

      // 2. Click Switch
      expect(app.clickView(sw)).toBe(true);
      expect(sw.checked).toBe(true);
      expect(checkedVal).toBe(true);

      // 3. Click right side of Slider (~75%)
      const slRect = app.getViewRect(slider)!;
      app.runtime.simulateClick(slRect.x + slRect.width * 0.75, slRect.y + slRect.height * 0.5);
      app.syncNow();
      expect(sliderVal).toBeGreaterThan(60);
      expect(progress.value).toBeGreaterThan(60);

      // 4. Focus TextField, type text, press Backspace
      expect(app.clickView(input)).toBe(true);
      app.runtime.simulateText('Win11!');
      app.runtime.simulateKey(0x08); // VK_BACK
      app.syncNow();
      expect(textVal).toBe('Win11');
      expect(input.text).toBe('Win11');

      // 5. Mouse wheel scroll inside ScrollView
      app.runtime.simulateScroll(scRect!.x + 100, scRect!.y + 100, -120);
      app.syncNow();
      expect(scrolledY).toBeGreaterThan(0);

      // 6. Toggle dark/light titlebar & verify screenshot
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
});
