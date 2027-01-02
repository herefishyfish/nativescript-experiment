import { createSignal } from 'solid-js';
import { describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  type Rect,
} from '@ns-experiment/kernel';
import {
  Button,
  Slider,
  Text,
  TextField,
  View,
  createComponent,
  runNativeScriptSolidApp,
  type HostPlatform,
  type NsSolidNode,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
} from '../src/index.js';

function createMockDesktopDriver(platform: HostPlatform) {
  let viewport = { width: 1024, height: 720 };
  const createdNodes = new Map<number, number>();
  const texts = new Map<number, string>();
  const clickable = new Map<number, boolean>();
  const uiListeners = new Set<(ev: PlatformHostUiEvent) => void>();
  const valueListeners = new Set<(nodeId: number, eventName: string, rawValue: string) => void>();
  const vpListeners = new Set<(w: number, h: number) => void>();

  const driver: PlatformHostDriver = {
    platform,
    flushRing(ringBytes: Uint8Array): number {
      const reader = CommandRingReader.attach(ringBytes.buffer as SharedArrayBuffer);
      return reader.drain((cmd) => {
        if (cmd.opcode === Opcode.CREATE_NODE) {
          createdNodes.set(cmd.nodeId, cmd.arg0);
        } else if (cmd.opcode === Opcode.DESTROY_NODE) {
          createdNodes.delete(cmd.nodeId);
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
      return createdNodes.has(nodeId) ? { x: 0, y: 0, width: viewport.width, height: 40 } : null;
    },
    getViewport: () => viewport,
    onViewportChange(listener) {
      vpListeners.add(listener);
      return () => vpListeners.delete(listener);
    },
    setNodeClickable(nodeId, isClickable) {
      clickable.set(nodeId, isClickable);
    },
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

  return {
    driver,
    texts,
    clickable,
    emitUiEvent(ev: PlatformHostUiEvent) {
      for (const fn of uiListeners) fn(ev);
    },
    emitValueEvent(nodeId: number, eventName: string, rawValue: string) {
      for (const fn of valueListeners) fn(nodeId, eventName, rawValue);
    },
    resize(w: number, h: number) {
      viewport = { width: w, height: h };
      for (const fn of vpListeners) fn(w, h);
    },
  };
}

describe('@ns-experiment/solid cross-platform PlatformHostDriver', () => {
  for (const platform of ['windows', 'linux'] as const) {
    it(`mounts, updates props, and handles tap/text/value events on ${platform} with zero Android globals`, () => {
      const mock = createMockDesktopDriver(platform);

      function App() {
        const [count, setCount] = createSignal(0);
        const [text, setText] = createSignal('solid-init');
        const [slider, setSlider] = createSignal(50);

        return createComponent(View, {
          get children() {
            return [
              createComponent(Text, {
                get text() {
                  return `count=${count()} text=${text()} slider=${slider()}`;
                },
              }),
              createComponent(Button, {
                text: 'Tap',
                onTap: () => setCount((c) => c + 1),
              }),
              createComponent(TextField, {
                get text() {
                  return text();
                },
                onTextChange: (ev) => setText(String(ev.text ?? ev.value ?? '')),
              }),
              createComponent(Slider, {
                get value() {
                  return slider();
                },
                onValueChange: (ev) => setSlider(Number(ev.value)),
              }),
            ];
          },
        });
      }

      const ctx = runNativeScriptSolidApp(App, { driver: mock.driver });
      expect(ctx).not.toBeNull();
      expect(ctx!.platform).toBe(platform);
      expect(ctx!.driver).toBe(mock.driver);
      expect(ctx!.androidRuntime).toBeNull();

      const container = ctx!.root.children[0] as NsSolidNode;
      const [labelNode, btnNode, inputNode, sliderNode] = container.children as NsSolidNode[];

      expect(mock.texts.get(labelNode!.id)).toBe('count=0 text=solid-init slider=50');
      expect(mock.clickable.get(btnNode!.id)).toBe(true);
      expect(ctx!.getNativeViewClass(btnNode!.id)).toBe(
        platform === 'linux' ? 'GtkButton' : 'Button',
      );

      mock.emitUiEvent({ nodeId: btnNode!.id, eventName: 'tap' });
      ctx!.flush();
      expect(mock.texts.get(labelNode!.id)).toBe('count=1 text=solid-init slider=50');

      mock.emitValueEvent(inputNode!.id, 'textChange', `solid-${platform}`);
      ctx!.flush();
      expect(mock.texts.get(labelNode!.id)).toBe(`count=1 text=solid-${platform} slider=50`);

      mock.emitValueEvent(sliderNode!.id, 'valueChange', '88');
      ctx!.flush();
      expect(mock.texts.get(labelNode!.id)).toBe(`count=1 text=solid-${platform} slider=88`);

      mock.resize(1600, 900);
      expect(ctx!.viewport).toEqual({ width: 1600, height: 900 });

      ctx!.destroy();
    });
  }
});
