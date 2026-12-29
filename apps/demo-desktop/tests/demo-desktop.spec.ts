import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { MEASURE_EXACTLY, makeMeasureSpec } from '@ns-experiment/compat';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  type Rect,
} from '@ns-experiment/kernel';
import { createKernelHostRuntime } from '@ns-experiment/host';
import {
  runNativeScriptReactApp,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
} from '@ns-experiment/react';
import {
  CollectionViewWidget,
  mountCollectionViewOnHost,
} from '@ns-experiment/widget-collection-view';
import { buildDemoDesktopApp } from '../src/app-shell.js';
import { DesktopReactShowcase, type DesktopReactShowcaseRefs } from '../src/react-showcase.js';
import { ADWAITA_DARK, FLUENT_DARK } from '../src/theme.js';

describe('@ns-experiment/demo-desktop unified cross-platform UI shell & pages', () => {
  it('boots with Fluent or Adwaita theme variant and toggles dark/light cleanly', () => {
    for (const variant of ['fluent', 'adwaita'] as const) {
      let notifiedTheme = '';
      const app = buildDemoDesktopApp({
        themeVariant: variant,
        onThemeChange: (mode) => {
          notifiedTheme = mode;
        },
      });
      try {
        expect(app.getActivePage()).toBe('overview');
        expect(app.theme.mode).toBe('dark');
        expect(app.theme.variant).toBe(variant);
        expect(app.navButtons.size).toBe(7);

        const next = app.toggleTheme();
        expect(next).toBe('light');
        expect(app.theme.mode).toBe('light');
        expect(notifiedTheme).toBe('light');
      } finally {
        app.dispose();
      }
    }
  });

  it('updates overview counter via increment, decrement, and reset', () => {
    const app = buildDemoDesktopApp();
    try {
      expect(app.pages.overview.getCount()).toBe(0);
      app.pages.overview.increment();
      app.pages.overview.increment();
      expect(app.pages.overview.getCount()).toBe(2);
      app.pages.overview.decrement();
      expect(app.pages.overview.getCount()).toBe(1);
      app.pages.overview.reset();
      expect(app.pages.overview.getCount()).toBe(0);
    } finally {
      app.dispose();
    }
  });

  it('switches across all 7 pages and updates telemetry cleanly', () => {
    const app = buildDemoDesktopApp();
    try {
      app.updateTelemetry({
        ringCommands: 48,
        totalFlushed: 512,
        layoutMs: 0.42,
        activeNodes: 73,
        width: 1180,
        height: 760,
        backendLabel: 'Win32 Native HWNDs (1.00x DPI)',
        layoutEngine: 'mason-v2',
        measureCalls: 14,
        measureCacheHits: 28,
        flattenedNodes: 11,
      });

      for (const page of ['layouts', 'widgets', 'feed', 'motion', 'web-grid', 'web-css', 'overview'] as const) {
        app.navigateTo(page);
        expect(app.getActivePage()).toBe(page);
      }

      app.navigateTo('web-css');
      expect(app.pages.webCss.getDirection()).toBe('ltr');
      app.pages.webCss.setDirection('rtl');
      expect(app.pages.webCss.getDirection()).toBe('rtl');
      app.pages.webCss.setDirection('ltr');

      app.navigateTo('web-grid');
      expect(app.pages.webGrid.getPreset()).toBe('asymmetric');
      app.pages.webGrid.setPreset('3-col');
      app.pages.webGrid.setGap(20);
      expect(app.pages.webGrid.getPreset()).toBe('3-col');
      expect(app.pages.webGrid.getGap()).toBe(20);
    } finally {
      app.dispose();
    }
  });

  it('exercises widgets, feed filters/likes, and motion transforms', () => {
    const app = buildDemoDesktopApp();
    try {
      app.navigateTo('widgets');
      app.pages.widgets.setInputText('Real Native Views');
      app.pages.widgets.setSliderValue(75);
      app.pages.widgets.toggleSwitch(1);
      const wState = app.pages.widgets.getState();
      expect(wState.inputText).toBe('Real Native Views');
      expect(wState.sliderValue).toBe(75);
      expect(wState.switches[1]).toBe(true);

      app.navigateTo('feed');
      const totalAll = app.pages.feed.getVisibleCount();
      expect(totalAll).toBeGreaterThanOrEqual(8);
      app.pages.feed.setFilter('Core');
      expect(app.pages.feed.getFilter()).toBe('Core');
      expect(app.pages.feed.getVisibleCount()).toBeLessThan(totalAll);
      const likesBefore = app.pages.feed.getTotalLikes();
      app.pages.feed.toggleLikeByIndex(0);
      expect(app.pages.feed.getTotalLikes()).toBe(likesBefore + 1);

      app.navigateTo('motion');
      app.pages.motion.setPlaying(false);
      expect(app.pages.motion.isPlaying()).toBe(false);
      app.pages.motion.setSpeed(1.75);
      expect(app.pages.motion.getSpeed()).toBe(1.75);
      app.pages.motion.stepFrame(0.1);
    } finally {
      app.dispose();
    }
  });

  it('measures and lays out the full desktop shell at 1180x760 with zero errors', () => {
    const app = buildDemoDesktopApp();
    try {
      const wSpec = makeMeasureSpec(1180, MEASURE_EXACTLY);
      const hSpec = makeMeasureSpec(760, MEASURE_EXACTLY);
      for (const page of ['overview', 'layouts', 'widgets', 'feed', 'motion', 'web-grid', 'web-css'] as const) {
        app.navigateTo(page);
        app.root.measure(wSpec, hSpec);
        app.root.layout(0, 0, 1180, 760);
        expect(app.root.getMeasuredWidth()).toBe(1180);
        expect(app.root.getMeasuredHeight()).toBe(760);
      }
    } finally {
      app.dispose();
    }
  });

  it('mounts DesktopReactShowcase through PlatformHostDriver on both Windows and Linux', () => {
    for (const [platform, palette, osLabel] of [
      ['windows', FLUENT_DARK, 'Windows'],
      ['linux', ADWAITA_DARK, 'Linux'],
    ] as const) {
      const createdNodes = new Map<number, number>();
      const texts = new Map<number, string>();
      const uiListeners = new Set<(ev: PlatformHostUiEvent) => void>();
      const valueListeners = new Set<(nodeId: number, eventName: string, rawValue: string) => void>();

      const driver: PlatformHostDriver = {
        platform,
        flushRing(ringBytes: Uint8Array): number {
          const reader = CommandRingReader.attach(ringBytes.buffer as SharedArrayBuffer);
          return reader.drain((cmd) => {
            if (cmd.opcode === Opcode.CREATE_NODE) {
              createdNodes.set(cmd.nodeId, cmd.arg0);
            } else if (
              (cmd.opcode === WidgetOpcode.TEXT ||
                cmd.opcode === WidgetOpcode.BUTTON ||
                cmd.opcode === WidgetOpcode.INPUT) &&
              cmd.propId === 1 &&
              cmd.slabBytes
            ) {
              texts.set(cmd.nodeId, decodeSlabUtf8(cmd.slabBytes));
            }
          });
        },
        getBoundingClientRect(nodeId: number): Rect | null {
          return createdNodes.has(nodeId) ? { x: 0, y: 0, width: 1180, height: 40 } : null;
        },
        getViewport: () => ({ width: 1180, height: 760 }),
        onUiEvent(listener) {
          uiListeners.add(listener);
          return () => uiListeners.delete(listener);
        },
        onNodeValueEvent(listener) {
          valueListeners.add(listener);
          return () => valueListeners.delete(listener);
        },
        capabilities: {
          getNativeViewClass(nodeId: number): string | null {
            const op = createdNodes.get(nodeId);
            if (op === WidgetOpcode.BUTTON) return platform === 'linux' ? 'GtkButton' : 'Button';
            if (op === WidgetOpcode.INPUT) return platform === 'linux' ? 'GtkEntry' : 'Edit';
            return op !== undefined ? 'NativeView' : null;
          },
        },
      };

      const refs: DesktopReactShowcaseRefs = {
        incrementButtonNodeId: null,
        textFieldNodeId: null,
        switchNodeId: null,
        sliderNodeId: null,
        counterTextNodeId: null,
        getCount: () => 0,
        getInputText: () => '',
        getChecked: () => false,
        getSliderValue: () => 0,
      };

      const ctx = runNativeScriptReactApp(
        () =>
          createElement(DesktopReactShowcase, {
            palette,
            osLabel,
            backendLabel: platform === 'linux' ? 'GTK4 Native Widgets' : 'Win32 Native HWNDs',
            refs,
          }),
        { driver },
      );

      expect(ctx).not.toBeNull();
      expect(ctx!.platform).toBe(platform);
      expect(refs.incrementButtonNodeId).not.toBeNull();
      expect(refs.counterTextNodeId).not.toBeNull();
      expect(ctx!.getNativeViewClass(refs.incrementButtonNodeId!)).toBe(
        platform === 'linux' ? 'GtkButton' : 'Button',
      );
      expect(texts.get(refs.counterTextNodeId!)).toBe('React Counter: 0');

      for (const fn of uiListeners) {
        fn({ nodeId: refs.incrementButtonNodeId!, eventName: 'tap' });
      }
      expect(refs.getCount()).toBe(1);
      expect(texts.get(refs.counterTextNodeId!)).toBe('React Counter: 1');

      for (const fn of valueListeners) {
        fn(refs.textFieldNodeId!, 'textChange', `Hello ${osLabel}`);
        fn(refs.switchNodeId!, 'checkedChange', 'false');
        fn(refs.sliderNodeId!, 'valueChange', '90');
      }
      expect(refs.getInputText()).toBe(`Hello ${osLabel}`);
      expect(refs.getChecked()).toBe(false);
      expect(refs.getSliderValue()).toBe(90);

      ctx!.destroy();
    }
  });

  it('mounts @ns-experiment/widget-collection-view through PlatformHostDriver on Windows and Linux', () => {
    for (const [platform, nativeClass] of [
      ['windows', 'SysListView32'],
      ['linux', 'GtkScrolledWindow'],
    ] as const) {
      const dynamicNodes = new Set<number>();
      const dynamicStrings: Array<{ nodeId: number; propId: number; value: string }> = [];
      const valueListeners = new Set<(nodeId: number, eventName: string, rawValue: string) => void>();

      const driver: PlatformHostDriver = {
        platform,
        flushRing(ringBytes: Uint8Array): number {
          const reader = CommandRingReader.attach(ringBytes.buffer as SharedArrayBuffer);
          return reader.drain((cmd) => {
            if (cmd.opcode === Opcode.CREATE_DYNAMIC) {
              dynamicNodes.add(cmd.nodeId);
            } else if (cmd.opcode === WidgetOpcode.DYNAMIC && cmd.slabBytes) {
              dynamicStrings.push({
                nodeId: cmd.nodeId,
                propId: cmd.propId,
                value: decodeSlabUtf8(cmd.slabBytes),
              });
            }
          });
        },
        getBoundingClientRect(nodeId: number): Rect | null {
          return dynamicNodes.has(nodeId) ? { x: 0, y: 0, width: 640, height: 320 } : null;
        },
        getViewport: () => ({ width: 1180, height: 760 }),
        onUiEvent: () => () => {},
        onNodeValueEvent(listener) {
          valueListeners.add(listener);
          return () => valueListeners.delete(listener);
        },
        capabilities: {
          getNativeViewClass(nodeId: number): string | null {
            return dynamicNodes.has(nodeId) ? nativeClass : null;
          },
        },
      };

      const host = createKernelHostRuntime({ driver, viewport: { width: 1180, height: 760 } });
      const rootId = host.kernel.createNode(WidgetOpcode.VIEW, 0);
      host.kernel.setRoot(rootId);

      const tapped: number[] = [];
      const cv = mountCollectionViewOnHost({
        host: {
          kernel: host.kernel,
          flush: () => host.kernel.flush(),
          registerNodeValueListener: (nodeId, listener) =>
            host.registerNodeValueListener(nodeId, listener),
        },
        parent: rootId,
        items: [
          { title: 'Row A', subtitle: 'First' },
          { title: 'Row B', subtitle: 'Second' },
        ],
        onItemTap(ev) {
          tapped.push(ev.index);
        },
      });

      expect(dynamicNodes.has(Number(cv.nodeId))).toBe(true);
      expect(driver.capabilities?.getNativeViewClass?.(Number(cv.nodeId))).toBe(nativeClass);
      const itemsCmd = dynamicStrings.find(
        (c) =>
          c.nodeId === Number(cv.nodeId) &&
          c.propId === CollectionViewWidget.propIds.itemsJson,
      );
      expect(itemsCmd?.value).toContain('Row A');

      for (const fn of valueListeners) {
        fn(Number(cv.nodeId), 'itemTap', '1');
      }
      expect(tapped).toEqual([1]);

      cv.destroy();
      host.destroy();
    }
  });
});
