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
  ɵɵstyleProp,
  type OnDestroy,
} from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  JsKernelBackend,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { bootstrapNsAngular } from '../src/index.js';

class CounterCardComponent {
  readonly count = signal(1);
  readonly label = computed(() => `Angular Count: ${this.count()}`);
  readonly status = computed(() =>
    this.count() >= 42 ? 'Status: Signal Updated' : 'Status: Mounted',
  );

  static ɵfac = (): CounterCardComponent => new CounterCardComponent();

  static ɵcmp = ɵɵdefineComponent({
    type: CounterCardComponent,
    selectors: [['ns-counter-card']],
    standalone: true,
    hostVars: 8,
    hostBindings: (rf: number) => {
      if (rf & 2) {
        ɵɵstyleProp('padding', 16);
        ɵɵstyleProp('gap', 12);
        ɵɵstyleProp('background-color', '#0f172aff');
        ɵɵstyleProp('visibility', 'visible');
      }
    },
    decls: 4,
    vars: 29,
    template: (rf: number, ctx: CounterCardComponent) => {
      if (rf & 1) {
        ɵɵelementStart(0, 'view');
        ɵɵelement(1, 'text');
        ɵɵelementEnd();
        ɵɵelement(2, 'image');
        ɵɵelement(3, 'text');
      }
      if (rf & 2) {
        // 0: card view
        ɵɵstyleProp('display', 'flex');
        ɵɵstyleProp('flex-direction', 'column');
        ɵɵstyleProp('height', 80);
        ɵɵstyleProp('padding', 10);
        ɵɵstyleProp('border-radius', 12);
        ɵɵproperty('borderWidth', 2);
        ɵɵproperty('borderColor', '#38bdf8ff');

        // 1: reactive counter text inside card
        ɵɵadvance(1);
        ɵɵstyleProp('height', 32);
        ɵɵproperty('text', ctx.label());
        ɵɵproperty('fontSize', 18);
        ɵɵproperty('color', '#f8fafcff');
        ɵɵproperty('textAlign', 'center');
        ɵɵproperty('maxLines', 2);

        // 2: image
        ɵɵadvance(1);
        ɵɵstyleProp('width', 64);
        ɵɵstyleProp('height', 64);
        ɵɵproperty('src', 'res://ns_experiment_logo');
        ɵɵproperty('stretch', 'aspectFit');
        ɵɵproperty('tintColor', '#38bdf8ff');

        // 3: reactive status text
        ɵɵadvance(1);
        ɵɵstyleProp('height', 24);
        ɵɵproperty('text', ctx.status());
      }
    },
    encapsulation: ViewEncapsulation.None,
  });
}

describe('@ns-experiment/angular bootstrapNsAngular (real @angular/core Ivy + signals)', () => {
  it('mounts standalone Ivy component, reacts to signal.set() -> tick(), computes MasonKit rects, and destroys cleanly', () => {
    const texts = new Map<NodeId, string>();
    const images = new Map<NodeId, string>();
    const props = new Map<string, number>();

    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, arg0) => {
            props.set(`view:${id}:${propId}`, arg0);
          },
        ],
        [
          WidgetOpcode.TEXT,
          (id, propId, arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              texts.set(id, decodeSlabUtf8(slab));
            } else {
              props.set(`text:${id}:${propId}`, arg0);
            }
          },
        ],
        [
          WidgetOpcode.IMAGE,
          (id, propId, arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              images.set(id, decodeSlabUtf8(slab));
            } else {
              props.set(`image:${id}:${propId}`, arg0);
            }
          },
        ],
      ]),
    });

    const app = bootstrapNsAngular(CounterCardComponent, kernel, {
      viewport: { width: 320, height: 480 },
    });

    const cardNode = app.root.children[0]!;
    const counterTextNode = cardNode.children[0]!;
    const imageNode = app.root.children[1]!;
    const statusTextNode = app.root.children[2]!;

    // Verify initial Angular Ivy mount + widget props
    expect(texts.get(counterTextNode.id)).toBe('Angular Count: 1');
    expect(texts.get(statusTextNode.id)).toBe('Status: Mounted');
    expect(images.get(imageNode.id)).toBe('res://ns_experiment_logo');

    // View borderWidth (prop 2) & borderColor (prop 3)
    expect(props.has(`view:${cardNode.id}:2`)).toBe(true);
    expect(props.get(`view:${cardNode.id}:3`)).toBe(0x38bdf8ff);

    // Text textAlign (prop 4 -> 1 center) & maxLines (prop 5 -> 2)
    expect(props.get(`text:${counterTextNode.id}:4`)).toBe(1);
    expect(props.get(`text:${counterTextNode.id}:5`)).toBe(2);

    // Image stretch (prop 2 -> 1 aspectFit) & tintColor (prop 3 -> 0x38bdf8ff)
    expect(props.get(`image:${imageNode.id}:2`)).toBe(1);
    expect(props.get(`image:${imageNode.id}:3`)).toBe(0x38bdf8ff);

    // Verify MasonKit computed rects
    expect(kernel.getBoundingClientRect(app.root.id)).toEqual({ x: 0, y: 0, width: 320, height: 480 });
    expect(kernel.getBoundingClientRect(cardNode.id)).toEqual({ x: 16, y: 16, width: 288, height: 80 });
    expect(kernel.getBoundingClientRect(counterTextNode.id)).toEqual({
      x: 10,
      y: 10,
      width: 268,
      height: 32,
    });
    expect(kernel.getBoundingClientRect(imageNode.id)).toEqual({ x: 16, y: 108, width: 64, height: 64 });
    expect(kernel.getBoundingClientRect(statusTextNode.id)).toEqual({
      x: 16,
      y: 184,
      width: 288,
      height: 24,
    });

    // Reactive Angular signal update -> tick()
    app.instance.count.set(42);
    const drained = app.tick();
    expect(drained).toBeGreaterThan(0);
    expect(texts.get(counterTextNode.id)).toBe('Angular Count: 42');
    expect(texts.get(statusTextNode.id)).toBe('Status: Signal Updated');

    // Destroy cleanly tears down component, injector, and all kernel nodes
    const allIds = [app.root.id, cardNode.id, counterTextNode.id, imageNode.id, statusTextNode.id];
    app.destroy();

    const backend = kernel.backend as JsKernelBackend;
    for (const id of allIds) {
      expect(backend.hasNode(id)).toBe(false);
    }

    kernel.destroy();
  });

  it('wires Angular Ivy event listeners (ɵɵlistener) to signal updates and calls ngOnDestroy on destroy()', () => {
    let destroyedHookCalled = false;

    class TapComponent implements OnDestroy {
      readonly taps = signal(0);
      readonly label = computed(() => `Taps: ${this.taps()}`);

      onTap(): void {
        this.taps.update((n) => n + 1);
      }

      ngOnDestroy(): void {
        destroyedHookCalled = true;
      }

      static ɵfac = (): TapComponent => new TapComponent();

      static ɵcmp = ɵɵdefineComponent({
        type: TapComponent,
        selectors: [['ns-tap']],
        standalone: true,
        decls: 1,
        vars: 3,
        template: (rf: number, ctx: TapComponent) => {
          if (rf & 1) {
            ɵɵelementStart(0, 'text');
            ɵɵlistener('tap', () => ctx.onTap());
            ɵɵelementEnd();
          }
          if (rf & 2) {
            ɵɵstyleProp('height', 40);
            ɵɵproperty('text', ctx.label());
          }
        },
        encapsulation: ViewEncapsulation.None,
      });
    }

    const texts = new Map<NodeId, string>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const app = bootstrapNsAngular(TapComponent, kernel, {
      viewport: { width: 200, height: 100 },
    });

    const textNode = app.root.children[0]!;
    expect(texts.get(textNode.id)).toBe('Taps: 0');

    app.renderer.dispatchEvent(textNode, 'tap', { x: 10, y: 10 });
    app.tick();
    expect(texts.get(textNode.id)).toBe('Taps: 1');

    app.destroy();
    expect(destroyedHookCalled).toBe(true);
    expect((kernel.backend as JsKernelBackend).hasNode(textNode.id)).toBe(false);
    kernel.destroy();
  });

  it('notifies onNodeClickableChange after flush, dispatches by NodeId, supports scroll (0xA3), and resizes via setViewport()', () => {
    const eventsOrder: string[] = [];
    const clickableState = new Map<NodeId, boolean>();
    const createdOpcodes = new Map<NodeId, number>();
    const texts = new Map<NodeId, string>();

    class InteractiveScrollComponent {
      readonly taps = signal(0);
      readonly label = computed(() => `Scroll Taps: ${this.taps()}`);

      onPress(): void {
        this.taps.update((n) => n + 1);
      }

      static ɵfac = (): InteractiveScrollComponent => new InteractiveScrollComponent();

      static ɵcmp = ɵɵdefineComponent({
        type: InteractiveScrollComponent,
        selectors: [['ns-interactive-scroll']],
        standalone: true,
        decls: 2,
        vars: 8,
        template: (rf: number, ctx: InteractiveScrollComponent) => {
          if (rf & 1) {
            ɵɵelementStart(0, 'scroll');
            ɵɵelementStart(1, 'text');
            ɵɵlistener('tap', () => ctx.onPress());
            ɵɵelementEnd();
            ɵɵelementEnd();
          }
          if (rf & 2) {
            ɵɵstyleProp('flex-grow', 1);
            ɵɵadvance(1);
            ɵɵstyleProp('height', 48);
            ɵɵstyleProp('padding-horizontal', 12);
            ɵɵproperty('text', ctx.label());
          }
        },
        encapsulation: ViewEncapsulation.None,
      });
    }

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView(id, opcode) {
          createdOpcodes.set(id, opcode);
          eventsOrder.push(`create:${id}`);
        },
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp() {},
      },
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const app = bootstrapNsAngular(InteractiveScrollComponent, kernel, {
      viewport: { width: 393, height: 800 },
      onNodeClickableChange(nodeId, clickable) {
        clickableState.set(nodeId, clickable);
        eventsOrder.push(`clickable:${nodeId}:${clickable}`);
      },
    });

    const scrollNode = app.root.children[0]!;
    const buttonNode = scrollNode.children[0]!;

    expect(createdOpcodes.get(scrollNode.id)).toBe(0xa3);
    expect(clickableState.get(buttonNode.id)).toBe(true);
    // Crucial: view must be created by flush BEFORE setNodeClickable fires
    expect(eventsOrder.indexOf(`create:${buttonNode.id}`)).toBeLessThan(
      eventsOrder.indexOf(`clickable:${buttonNode.id}:true`),
    );

    expect(texts.get(buttonNode.id)).toBe('Scroll Taps: 0');
    expect(app.dispatchNodeEvent(buttonNode.id, 'tap')).toBe(true);
    expect(texts.get(buttonNode.id)).toBe('Scroll Taps: 1');
    expect(app.factory.totalFlushed).toBeGreaterThan(0);

    // Resize viewport dynamically (e.g. Pixel 7 insets update)
    app.setViewport(412, 860);
    expect(kernel.getBoundingClientRect(app.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 412,
      height: 860,
    });
    expect(kernel.getBoundingClientRect(scrollNode.id)).toEqual({
      x: 0,
      y: 0,
      width: 412,
      height: 860,
    });

    app.destroy();
    kernel.destroy();
  });
});
