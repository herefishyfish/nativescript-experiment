import {
  ViewEncapsulation,
  computed,
  signal,
  ɵɵadvance,
  ɵɵdefineComponent,
  ɵɵelement,
  ɵɵelementEnd,
  ɵɵelementStart,
  ɵɵlistener,
  ɵɵproperty,
} from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  type Rect,
} from '@ns-experiment/kernel';
import {
  bootstrapApplication,
  getActiveNsHostContext,
  runNativeScriptAngularApp,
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

class CrossPlatformDesktopComponent {
  readonly count = signal(0);
  readonly text = signal('ng-init');
  readonly slider = signal(40);
  readonly summary = computed(() => `count=${this.count()} text=${this.text()} slider=${this.slider()}`);

  onTap(): void {
    this.count.update((n) => n + 1);
  }
  onTextChange(ev: { text?: string; value?: unknown }): void {
    this.text.set(String(ev?.text ?? ev?.value ?? ''));
  }
  onValueChange(ev: { value?: unknown }): void {
    this.slider.set(Number(ev?.value ?? 0));
  }

  static ɵfac = (): CrossPlatformDesktopComponent => new CrossPlatformDesktopComponent();

  static ɵcmp = ɵɵdefineComponent({
    type: CrossPlatformDesktopComponent,
    selectors: [['ns-desktop-root']],
    standalone: true,
    decls: 5,
    vars: 4,
    template: (rf: number, ctx: CrossPlatformDesktopComponent) => {
      if (rf & 1) {
        ɵɵelementStart(0, 'view');
        ɵɵelement(1, 'text');
        ɵɵelementStart(2, 'button');
        ɵɵlistener('tap', () => ctx.onTap());
        ɵɵelementEnd();
        ɵɵelementStart(3, 'TextField');
        ɵɵlistener('textChange', (ev: { text?: string; value?: unknown }) => ctx.onTextChange(ev));
        ɵɵelementEnd();
        ɵɵelementStart(4, 'Slider');
        ɵɵlistener('valueChange', (ev: { value?: unknown }) => ctx.onValueChange(ev));
        ɵɵelementEnd();
        ɵɵelementEnd();
      }
      if (rf & 2) {
        ɵɵadvance(1);
        ɵɵproperty('text', ctx.summary());
        ɵɵadvance(1);
        ɵɵproperty('text', 'Tap');
        ɵɵadvance(1);
        ɵɵproperty('text', ctx.text());
        ɵɵadvance(1);
        ɵɵproperty('value', ctx.slider());
      }
    },
    encapsulation: ViewEncapsulation.None,
  });
}

describe('@ns-experiment/angular cross-platform PlatformHostDriver', () => {
  for (const platform of ['windows', 'linux'] as const) {
    it(`mounts, updates props, and handles tap/text/value events on ${platform} with zero Android globals`, async () => {
      const mock = createMockDesktopDriver(platform);

      await runNativeScriptAngularApp({
        driver: mock.driver,
        appModuleBootstrap: () => bootstrapApplication(CrossPlatformDesktopComponent),
      });

      const ctx = getActiveNsHostContext();
      expect(ctx).not.toBeNull();
      expect(ctx!.platform).toBe(platform);
      expect(ctx!.driver).toBe(mock.driver);
      expect(ctx!.androidRuntime).toBeNull();

      const container = ctx!.root.children[0]!;
      const [labelNode, btnNode, inputNode, sliderNode] = container.children;

      expect(mock.texts.get(labelNode!.id)).toBe('count=0 text=ng-init slider=40');
      expect(mock.clickable.get(btnNode!.id)).toBe(true);
      expect(ctx!.getNativeViewClass(btnNode!.id)).toBe(
        platform === 'linux' ? 'GtkButton' : 'Button',
      );

      mock.emitUiEvent({ nodeId: btnNode!.id, eventName: 'tap' });
      expect(mock.texts.get(labelNode!.id)).toBe('count=1 text=ng-init slider=40');

      mock.emitValueEvent(inputNode!.id, 'textChange', `ng-${platform}`);
      expect(mock.texts.get(labelNode!.id)).toBe(`count=1 text=ng-${platform} slider=40`);

      mock.emitValueEvent(sliderNode!.id, 'valueChange', '92');
      expect(mock.texts.get(labelNode!.id)).toBe(`count=1 text=ng-${platform} slider=92`);

      mock.resize(1440, 900);
      expect(ctx!.viewport).toEqual({ width: 1440, height: 900 });

      ctx!.destroy();
    });
  }
});
