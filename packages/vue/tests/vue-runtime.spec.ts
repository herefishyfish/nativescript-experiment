import { describe, expect, it } from 'vitest';
import { computed, defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import {
  JsKernelBackend,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  createNsVueApp,
  dispatchNsVueEvent,
  type NsVueElement,
} from '../src/index.js';

describe('@ns-experiment/vue real @vue/runtime-core integration', () => {
  it('mounts a reactive Vue 3 component, auto-flushes ref/computed updates, dispatches events, and unmounts cleanly', async () => {
    const texts = new Map<NodeId, string>();
    const imageSrcs = new Map<NodeId, string>();
    const viewProps = new Map<string, number>();
    const textProps = new Map<string, number>();
    const imageProps = new Map<string, number>();

    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, arg0) => {
            viewProps.set(`${id}:${propId}`, arg0);
          },
        ],
        [
          WidgetOpcode.TEXT,
          (id, propId, arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              texts.set(id, decodeSlabUtf8(slab));
            } else {
              textProps.set(`${id}:${propId}`, arg0);
            }
          },
        ],
        [
          WidgetOpcode.IMAGE,
          (id, propId, arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              imageSrcs.set(id, decodeSlabUtf8(slab));
            } else {
              imageProps.set(`${id}:${propId}`, arg0);
            }
          },
        ],
      ]),
    });

    const count = ref(0);
    const showBadge = ref(false);
    const flushCounts: number[] = [];

    const App = defineComponent({
      name: 'ReactiveCounterApp',
      setup() {
        const label = computed(() => `Vue 3 Count: ${count.value}`);
        const cardHeight = computed(() => (count.value > 0 ? 120 : 96));

        const onTap = () => {
          count.value += 1;
        };

        return () =>
          h(
            'view',
            {
              width: 360,
              height: 640,
              flexDirection: 'column',
              padding: 16,
              gap: 12,
              backgroundColor: '#0f172a',
              onTap,
            },
            [
              h(
                'view',
                {
                  height: cardHeight.value,
                  padding: 12,
                  gap: 6,
                  backgroundColor: '#1e293b',
                  cornerRadius: 12,
                  borderWidth: 2,
                  borderColor: '#38bdf8',
                },
                [
                  h(
                    'text',
                    {
                      height: 32,
                      fontSize: 20,
                      color: '#f8fafc',
                      textAlign: 'center',
                      maxLines: 2,
                    },
                    label.value,
                  ),
                ],
              ),
              h('image', {
                width: 128,
                height: 128,
                src: 'res://ns_experiment_logo',
                stretch: 'aspectFit',
                tintColor: '#38bdf8',
              }),
              showBadge.value
                ? h('text', { height: 24, textAlign: 'right' }, 'Badge Active')
                : null,
            ],
          );
      },
    });

    const vueApp = createNsVueApp(App, kernel, {
      onFlush: (drained) => flushCounts.push(drained),
    });

    const mountedDrained = vueApp.mount({ width: 360, height: 640 });
    expect(mountedDrained).toBeGreaterThan(0);

    const appRoot = vueApp.root.children[0] as NsVueElement;
    const headerCard = appRoot.children[0] as NsVueElement;
    const titleText = headerCard.children[0] as NsVueElement;
    const heroImage = appRoot.children[1] as NsVueElement;

    // Initial mount layout + styled props
    expect(kernel.getBoundingClientRect(vueApp.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 360,
      height: 640,
    });
    expect(kernel.getBoundingClientRect(headerCard.id)).toEqual({
      x: 16,
      y: 16,
      width: 328,
      height: 96,
    });
    expect(kernel.getBoundingClientRect(titleText.id)).toEqual({
      x: 12,
      y: 12,
      width: 304,
      height: 32,
    });
    expect(kernel.getBoundingClientRect(heroImage.id)).toEqual({
      x: 16,
      y: 124,
      width: 128,
      height: 128,
    });

    expect(texts.get(titleText.id)).toBe('Vue 3 Count: 0');
    expect(u32ToF32(viewProps.get(`${headerCard.id}:1`)!)).toBeCloseTo(12);
    expect(u32ToF32(viewProps.get(`${headerCard.id}:2`)!)).toBeCloseTo(2);
    expect(viewProps.get(`${headerCard.id}:3`)).toBe(0x38bdf8ff);
    expect(textProps.get(`${titleText.id}:4`)).toBe(1); // center
    expect(textProps.get(`${titleText.id}:5`)).toBe(2); // maxLines
    expect(imageSrcs.get(heroImage.id)).toBe('res://ns_experiment_logo');
    expect(imageProps.get(`${heroImage.id}:2`)).toBe(1); // aspectFit
    expect(imageProps.get(`${heroImage.id}:3`)).toBe(0x38bdf8ff);

    // Event dispatch triggers reactive ref update + automatic post-flush SAB + layout update!
    expect(dispatchNsVueEvent(appRoot, 'tap')).toBe(true);
    expect(count.value).toBe(1);
    await nextTick();

    expect(texts.get(titleText.id)).toBe('Vue 3 Count: 1');
    expect(kernel.getBoundingClientRect(headerCard.id).height).toBe(120);
    expect(kernel.getBoundingClientRect(heroImage.id).y).toBe(148);

    // Direct reactive ref mutation + conditional child insertion
    count.value = 42;
    showBadge.value = true;
    await nextTick();

    expect(texts.get(titleText.id)).toBe('Vue 3 Count: 42');
    const badgeEl = appRoot.children[2] as NsVueElement;
    expect(badgeEl.kind).toBe('element');
    expect(texts.get(badgeEl.id)).toBe('Badge Active');
    expect(textProps.get(`${badgeEl.id}:4`)).toBe(2); // right
    expect(kernel.getBoundingClientRect(badgeEl.id)).toEqual({
      x: 16,
      y: 288,
      width: 328,
      height: 24,
    });
    expect(flushCounts.length).toBeGreaterThanOrEqual(3);

    // Clean unmount destroys mounted component nodes from the kernel
    const unmountDrained = vueApp.unmount();
    expect(unmountDrained).toBeGreaterThan(0);

    const backend = kernel.backend as JsKernelBackend;
    expect(backend.hasNode(appRoot.id)).toBe(false);
    expect(backend.hasNode(headerCard.id)).toBe(false);
    expect(backend.hasNode(titleText.id)).toBe(false);
    expect(backend.hasNode(heroImage.id)).toBe(false);
    expect(backend.hasNode(badgeEl.id)).toBe(false);
    expect(backend.getChildren(vueApp.root.id)).toEqual([]);

    kernel.destroy();
  });

  it('supports manual flush() when autoFlush is disabled and runs with zero DOM globals', async () => {
    expect((globalThis as Record<string, unknown>)['window']).toBeUndefined();
    expect((globalThis as Record<string, unknown>)['document']).toBeUndefined();

    const texts = new Map<NodeId, string>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.TEXT]: (id, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
        },
      },
    });

    const msg = ref('Initial');
    const Comp = defineComponent({
      setup() {
        return () => h('text', { width: 200, height: 40, text: msg.value });
      },
    });

    const vueApp = createNsVueApp(Comp, kernel, { autoFlush: false });
    vueApp.mount({ width: 200, height: 40 });
    const textEl = vueApp.root.children[0] as NsVueElement;
    expect(texts.get(textEl.id)).toBe('Initial');

    msg.value = 'Deferred';
    await nextTick();
    // Auto-flush disabled: SAB ring still holds queued command until explicit flush()
    expect(texts.get(textEl.id)).toBe('Initial');

    const drained = vueApp.flush();
    expect(drained).toBeGreaterThan(0);
    expect(texts.get(textEl.id)).toBe('Deferred');

    vueApp.unmount();
    kernel.destroy();
  });
});
