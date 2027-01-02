import { describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  type Rect,
} from '@ns-experiment/kernel';
import {
  fromObject,
  runXmlApp,
  type HostPlatform,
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

describe('@ns-experiment/xml cross-platform PlatformHostDriver', () => {
  for (const platform of ['windows', 'linux'] as const) {
    it(`mounts, updates props, and handles tap/text/value events on ${platform} with zero Android globals`, () => {
      const mock = createMockDesktopDriver(platform);

      const vm = fromObject({
        count: 0,
        text: 'xml-init',
        slider: 20,
        summary: 'count=0 text=xml-init slider=20',
      });
      const refreshSummary = () => {
        vm.set('summary', `count=${vm.get('count')} text=${vm.get('text')} slider=${vm.get('slider')}`);
      };

      const ctx = runXmlApp(
        {
          xml: `
            <StackLayout>
              <Label id="lbl" text="{{ summary }}" />
              <Button id="btn" text="Tap" tap="onTap" />
              <TextField id="inp" text="{{ text }}" textChange="onTextChange" />
              <Slider id="sld" value="{{ slider }}" valueChange="onValueChange" />
            </StackLayout>
          `,
          bindingContext: vm,
          codeBehind: {
            onTap() {
              vm.set('count', Number(vm.get('count')) + 1);
              refreshSummary();
            },
            onTextChange(ev: { text?: string; value?: unknown }) {
              vm.set('text', String(ev?.text ?? ev?.value ?? ''));
              refreshSummary();
            },
            onValueChange(ev: { value?: unknown }) {
              vm.set('slider', Number(ev?.value ?? 0));
              refreshSummary();
            },
          },
        },
        { driver: mock.driver },
      );

      expect(ctx).not.toBeNull();
      expect(ctx!.platform).toBe(platform);
      expect(ctx!.driver).toBe(mock.driver);
      expect(ctx!.androidRuntime).toBeNull();

      const lblEl = ctx!.mounted!.root.getViewById('lbl')!;
      const btnEl = ctx!.mounted!.root.getViewById('btn')!;
      const inpEl = ctx!.mounted!.root.getViewById('inp')!;
      const sldEl = ctx!.mounted!.root.getViewById('sld')!;

      expect(mock.texts.get(lblEl.id)).toBe('count=0 text=xml-init slider=20');
      expect(mock.clickable.get(btnEl.id)).toBe(true);
      expect(ctx!.getNativeViewClass(btnEl.id)).toBe(
        platform === 'linux' ? 'GtkButton' : 'Button',
      );

      mock.emitUiEvent({ nodeId: btnEl.id, eventName: 'tap' });
      ctx!.flush();
      expect(mock.texts.get(lblEl.id)).toBe('count=1 text=xml-init slider=20');

      mock.emitValueEvent(inpEl.id, 'textChange', `xml-${platform}`);
      ctx!.flush();
      expect(mock.texts.get(lblEl.id)).toBe(`count=1 text=xml-${platform} slider=20`);

      mock.emitValueEvent(sldEl.id, 'valueChange', '95');
      ctx!.flush();
      expect(mock.texts.get(lblEl.id)).toBe(`count=1 text=xml-${platform} slider=95`);

      mock.resize(1920, 1080);
      expect(ctx!.viewport).toEqual({ width: 1920, height: 1080 });

      ctx!.destroy();
    });
  }
});
