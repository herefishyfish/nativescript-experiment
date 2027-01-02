import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  type Rect,
} from '@ns-experiment/kernel';
import {
  runNativeScriptVueApp,
  type HostPlatform,
  type NsVueElement,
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

describe('@ns-experiment/vue cross-platform PlatformHostDriver', () => {
  for (const platform of ['windows', 'linux'] as const) {
    it(`mounts, updates props, and handles tap/text/value events on ${platform} with zero Android globals`, async () => {
      const mock = createMockDesktopDriver(platform);

      const App = defineComponent({
        setup() {
          const count = ref(0);
          const text = ref('vue-init');
          const slider = ref(30);
          return () =>
            h('view', {}, [
              h('text', { text: `count=${count.value} text=${text.value} slider=${slider.value}` }),
              h('button', {
                text: 'Tap',
                onTap: () => {
                  count.value += 1;
                },
              }),
              h('TextField', {
                text: text.value,
                onTextChange: (ev: { text?: string; value?: unknown }) => {
                  text.value = String(ev.text ?? ev.value ?? '');
                },
              }),
              h('Slider', {
                value: slider.value,
                onValueChange: (ev: { value?: unknown }) => {
                  slider.value = Number(ev.value);
                },
              }),
            ]);
        },
      });

      const ctx = runNativeScriptVueApp(App, { driver: mock.driver });
      expect(ctx).not.toBeNull();
      expect(ctx!.platform).toBe(platform);
      expect(ctx!.driver).toBe(mock.driver);
      expect(ctx!.androidRuntime).toBeNull();

      const container = ctx!.root.children[0] as NsVueElement;
      const [labelEl, btnEl, inputEl, sliderEl] = container.children as NsVueElement[];

      expect(mock.texts.get(labelEl!.id)).toBe('count=0 text=vue-init slider=30');
      expect(mock.clickable.get(btnEl!.id)).toBe(true);
      expect(ctx!.getNativeViewClass(btnEl!.id)).toBe(
        platform === 'linux' ? 'GtkButton' : 'Button',
      );

      mock.emitUiEvent({ nodeId: btnEl!.id, eventName: 'tap' });
      await nextTick();
      ctx!.flush();
      expect(mock.texts.get(labelEl!.id)).toBe('count=1 text=vue-init slider=30');

      mock.emitValueEvent(inputEl!.id, 'textChange', `vue-${platform}`);
      await nextTick();
      ctx!.flush();
      expect(mock.texts.get(labelEl!.id)).toBe(`count=1 text=vue-${platform} slider=30`);

      mock.emitValueEvent(sliderEl!.id, 'valueChange', '77');
      await nextTick();
      ctx!.flush();
      expect(mock.texts.get(labelEl!.id)).toBe(`count=1 text=vue-${platform} slider=77`);

      mock.resize(1366, 768);
      expect(ctx!.viewport).toEqual({ width: 1366, height: 768 });

      ctx!.destroy();
    });
  }
});
