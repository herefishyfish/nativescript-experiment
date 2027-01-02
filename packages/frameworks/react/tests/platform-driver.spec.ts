import { createElement, useState } from 'react';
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
  runNativeScriptReactApp,
  type HostPlatform,
  type NsReactInstance,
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
  let flushCount = 0;

  const classMap: Record<number, string> =
    platform === 'linux'
      ? {
          [WidgetOpcode.VIEW]: 'GtkFixed',
          [WidgetOpcode.TEXT]: 'GtkLabel',
          [WidgetOpcode.BUTTON]: 'GtkButton',
          [WidgetOpcode.INPUT]: 'GtkEntry',
          [WidgetOpcode.SLIDER]: 'GtkScale',
        }
      : {
          [WidgetOpcode.VIEW]: 'NsWin32Container',
          [WidgetOpcode.TEXT]: 'Static',
          [WidgetOpcode.BUTTON]: 'Button',
          [WidgetOpcode.INPUT]: 'Edit',
          [WidgetOpcode.SLIDER]: 'msctls_trackbar32',
        };

  const driver: PlatformHostDriver = {
    platform,
    flushRing(ringBytes: Uint8Array): number {
      flushCount += 1;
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
        return op !== undefined ? (classMap[op] ?? null) : null;
      },
    },
  };

  return {
    driver,
    createdNodes,
    texts,
    clickable,
    getFlushCount: () => flushCount,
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

describe('@ns-experiment/react cross-platform PlatformHostDriver', () => {
  for (const platform of ['windows', 'linux'] as const) {
    it(`mounts, updates props, and handles tap/text/value events on ${platform} with zero Android globals`, () => {
      const mock = createMockDesktopDriver(platform);
      let labelInst: NsReactInstance | null = null;
      let btnInst: NsReactInstance | null = null;
      let inputInst: NsReactInstance | null = null;
      let sliderInst: NsReactInstance | null = null;

      function App() {
        const [count, setCount] = useState(0);
        const [text, setText] = useState('initial');
        const [val, setVal] = useState(25);
        return createElement(
          View,
          { flexDirection: 'column' },
          createElement(Text, {
            ref: (inst: NsReactInstance | null) => {
              labelInst = inst;
            },
            text: `count=${count} text=${text} val=${val}`,
          }),
          createElement(Button, {
            ref: (inst: NsReactInstance | null) => {
              btnInst = inst;
            },
            text: 'Increment',
            onTap: () => setCount((c) => c + 1),
          }),
          createElement(TextField, {
            ref: (inst: NsReactInstance | null) => {
              inputInst = inst;
            },
            text,
            onTextChange: (ev) => setText(String(ev.text ?? ev.value ?? '')),
          }),
          createElement(Slider, {
            ref: (inst: NsReactInstance | null) => {
              sliderInst = inst;
            },
            value: val,
            onValueChange: (ev) => setVal(Number(ev.value)),
          }),
        );
      }

      const ctx = runNativeScriptReactApp(App, { driver: mock.driver });
      expect(ctx).not.toBeNull();
      expect(ctx!.platform).toBe(platform);
      expect(ctx!.driver).toBe(mock.driver);
      expect(ctx!.androidRuntime).toBeNull();
      expect(ctx!.viewport).toEqual({ width: 1024, height: 720 });
      expect(mock.getFlushCount()).toBeGreaterThan(0);

      expect(labelInst).not.toBeNull();
      expect(btnInst).not.toBeNull();
      expect(inputInst).not.toBeNull();
      expect(sliderInst).not.toBeNull();

      expect(mock.texts.get(labelInst!.id)).toBe('count=0 text=initial val=25');
      expect(mock.clickable.get(btnInst!.id)).toBe(true);
      expect(ctx!.getNativeViewClass(btnInst!.id)).toBe(
        platform === 'linux' ? 'GtkButton' : 'Button',
      );
      expect(ctx!.getNativeViewClass(inputInst!.id)).toBe(
        platform === 'linux' ? 'GtkEntry' : 'Edit',
      );

      // Tap event -> updates React state -> flushes SAB ring
      mock.emitUiEvent({ nodeId: btnInst!.id, eventName: 'tap' });
      expect(mock.texts.get(labelInst!.id)).toBe('count=1 text=initial val=25');

      // Text change event via driver
      mock.emitValueEvent(inputInst!.id, 'textChange', `hello-${platform}`);
      expect(mock.texts.get(labelInst!.id)).toBe(`count=1 text=hello-${platform} val=25`);

      // Slider valueChange event via driver
      mock.emitValueEvent(sliderInst!.id, 'valueChange', '80');
      expect(mock.texts.get(labelInst!.id)).toBe(`count=1 text=hello-${platform} val=80`);

      // Viewport resize via driver
      mock.resize(1280, 900);
      expect(ctx!.viewport).toEqual({ width: 1280, height: 900 });

      ctx!.destroy();
    });
  }
});
