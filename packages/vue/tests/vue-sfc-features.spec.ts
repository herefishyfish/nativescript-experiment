import { afterEach, describe, expect, it } from 'vitest';
import { KeepAlive, Teleport, defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import {
  JsKernelBackend,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  resetWireRegistry,
  syncWireRegistry,
  u32ToF32,
  type HostAdapter,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  NsTransition,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  INPUT_WIDGET_PROPS,
  Slider,
  Switch,
  TextField,
  clearVueStyles,
  createNsVueApp,
  createNsVueHostContext,
  dispatchNsVueEvent,
  registerVueStyles,
  type NsVueElement,
} from '../src/index.js';
import {
  FRAGMENT_HOST_WIDGET_NAME,
  NS_VUE_BACK_CONTROLLER_KEY,
  NsStackRouterView,
  StackRouterView,
  createNativeScriptVueRouter,
  createNsVueStackRouter,
  dispatchFragmentHostEvent,
  useNativeScriptBack,
  useStackRoute,
  useStackRouter,
} from '../src/index.js';

function findByTag(root: NsVueElement, tag: string): NsVueElement | null {
  const lower = tag.toLowerCase();
  const queue: NsVueElement[] = [root];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.tag.toLowerCase() === lower) return cur;
    for (const c of cur.children) {
      if (c.kind === 'element') queue.push(c as NsVueElement);
    }
  }
  return null;
}

function findById(root: NsVueElement, idAttr: string): NsVueElement | null {
  const queue: NsVueElement[] = [root];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.idAttr === idAttr) return cur;
    for (const c of cur.children) {
      if (c.kind === 'element') queue.push(c as NsVueElement);
    }
  }
  return null;
}

afterEach(() => {
  clearVueStyles();
});

describe('@ns-experiment/vue SFC scoped styles, v-model, Teleport, KeepAlive, Transition, and Router', () => {
  it('applies Vue <style scoped> rules strictly to matching [data-v-*] scopes and respects inline overrides', async () => {
    const bgColors = new Map<NodeId, number>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView: () => {},
        destroyView: () => {},
        attachChild: () => {},
        detachChild: () => {},
        applyFrame: () => {},
        dispatchOp(_op, nodeId, _propId, arg0) {
          bgColors.set(nodeId, arg0);
        },
      },
    });

    registerVueStyles(`
      :root {
        --card-bg: #1e293b;
        --active-bg: #38bdf8;
      }
      .card[data-v-aaaa1111] {
        height: 80px;
        background-color: var(--card-bg);
      }
      .card.active[data-v-aaaa1111] {
        background-color: var(--active-bg);
      }
      .card[data-v-bbbb2222] {
        height: 120px;
        background-color: #7c3aed;
      }
    `);

    const isActive = ref(false);
    const CompA = defineComponent({
      __scopeId: 'data-v-aaaa1111',
      setup() {
        return () =>
          h('view', {
            id: 'card-a',
            class: ['card', { active: isActive.value }],
            'data-v-aaaa1111': '',
          });
      },
    });

    const CompB = defineComponent({
      __scopeId: 'data-v-bbbb2222',
      setup() {
        return () =>
          h('view', {
            id: 'card-b',
            class: 'card',
            'data-v-bbbb2222': '',
          });
      },
    });

    const CompOverride = defineComponent({
      __scopeId: 'data-v-aaaa1111',
      setup() {
        return () =>
          h('view', {
            id: 'card-inline',
            class: 'card',
            'data-v-aaaa1111': '',
            style: { height: 48 },
          });
      },
    });

    const Root = defineComponent({
      setup() {
        return () => h('view', { width: 360, height: 640 }, [h(CompA), h(CompB), h(CompOverride)]);
      },
    });

    const app = createNsVueApp(Root, kernel);
    app.mount({ width: 360, height: 640 });

    const cardA = findById(app.root, 'card-a')!;
    const cardB = findById(app.root, 'card-b')!;
    const cardInline = findById(app.root, 'card-inline')!;

    expect(kernel.getBoundingClientRect(cardA.id).height).toBe(80);
    expect(bgColors.get(cardA.id)).toBe(0x1e293bff);
    expect(kernel.getBoundingClientRect(cardB.id).height).toBe(120);
    expect(bgColors.get(cardB.id)).toBe(0x7c3aedff);
    // Inline style wins over scoped stylesheet
    expect(kernel.getBoundingClientRect(cardInline.id).height).toBe(48);

    // Toggle class reactively -> higher specificity .card.active applies
    isActive.value = true;
    await nextTick();
    expect(bgColors.get(cardA.id)).toBe(0x38bdf8ff);

    // Toggle class off -> reverts cleanly to .card background
    isActive.value = false;
    await nextTick();
    expect(bgColors.get(cardA.id)).toBe(0x1e293bff);

    app.unmount();
    kernel.destroy();
  });

  it('supports two-way v-model on TextField, Slider, and Switch components', async () => {
    const inputTexts = new Map<NodeId, string>();
    const sliderValues = new Map<NodeId, number>();
    const switchChecked = new Map<NodeId, number>();

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.INPUT]: (id, propId, _a0, _a1, slab) => {
          if (propId === INPUT_WIDGET_PROPS.TEXT && slab) {
            inputTexts.set(id, decodeSlabUtf8(slab));
          }
        },
        [WidgetOpcode.SLIDER]: (id, propId, arg0) => {
          if (propId === SLIDER_WIDGET_PROPS.VALUE) {
            sliderValues.set(id, u32ToF32(arg0));
          }
        },
        [WidgetOpcode.SWITCH]: (id, propId, arg0) => {
          if (propId === SWITCH_WIDGET_PROPS.CHECKED) {
            switchChecked.set(id, arg0);
          }
        },
      },
    });

    const query = ref('syntax');
    const speed = ref(1.0);
    const autoDownload = ref(false);

    const FormApp = defineComponent({
      setup() {
        return () =>
          h('view', { width: 360, height: 400 }, [
            h(TextField, {
              modelValue: query.value,
              'onUpdate:modelValue': (v: string) => {
                query.value = v;
              },
              hint: 'Search podcasts',
            }),
            h(Slider, {
              modelValue: speed.value,
              'onUpdate:modelValue': (v: number) => {
                speed.value = v;
              },
              min: 0.5,
              max: 2.0,
              step: 0.25,
            }),
            h(Switch, {
              modelValue: autoDownload.value,
              'onUpdate:modelValue': (v: boolean) => {
                autoDownload.value = v;
              },
            }),
          ]);
      },
    });

    const app = createNsVueApp(FormApp, kernel);
    app.mount({ width: 360, height: 400 });

    const tf = findByTag(app.root, 'TextField')!;
    const sl = findByTag(app.root, 'Slider')!;
    const sw = findByTag(app.root, 'Switch')!;

    expect(inputTexts.get(tf.id)).toBe('syntax');
    expect(sliderValues.get(sl.id)).toBeCloseTo(1.0);
    expect(switchChecked.get(sw.id)).toBe(0);

    // Native -> Vue updates
    expect(dispatchNsVueEvent(tf, 'textChange', { value: 'darknet diaries' })).toBe(true);
    expect(dispatchNsVueEvent(sl, 'valueChange', { value: 1.5 })).toBe(true);
    expect(dispatchNsVueEvent(sw, 'checkedChange', { value: true })).toBe(true);
    await nextTick();

    expect(query.value).toBe('darknet diaries');
    expect(speed.value).toBeCloseTo(1.5);
    expect(autoDownload.value).toBe(true);
    expect(inputTexts.get(tf.id)).toBe('darknet diaries');
    expect(sliderValues.get(sl.id)).toBeCloseTo(1.5);
    expect(switchChecked.get(sw.id)).toBe(1);

    // Slider clamps out-of-range values
    dispatchNsVueEvent(sl, 'valueChange', { value: 9.0 });
    await nextTick();
    expect(speed.value).toBeCloseTo(2.0);

    app.unmount();
    kernel.destroy();
  });

  it('supports <KeepAlive> tab state & kernel tree detachment/reattachment without destroying cached nodes', async () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const backend = kernel.backend as JsKernelBackend;

    const activeTab = ref<'a' | 'b'>('a');
    let tabACreatedCount = 0;
    let tabACountRef = ref(0);

    const TabA = defineComponent({
      name: 'TabA',
      setup() {
        tabACreatedCount++;
        const localCount = ref(0);
        tabACountRef = localCount;
        return () =>
          h('view', { id: 'tab-a-root', height: 100 }, [
            h('label', { id: 'tab-a-label' }, `TabA:${localCount.value}`),
          ]);
      },
    });

    const TabB = defineComponent({
      name: 'TabB',
      setup() {
        return () => h('view', { id: 'tab-b-root', height: 100 }, [h('label', {}, 'TabB')]);
      },
    });

    const App = defineComponent({
      setup() {
        return () =>
          h('view', { id: 'shell', width: 360, height: 640 }, [
            h(KeepAlive, null, {
              default: () => (activeTab.value === 'a' ? h(TabA) : h(TabB)),
            }),
          ]);
      },
    });

    const app = createNsVueApp(App, kernel);
    app.mount({ width: 360, height: 640 });

    const shell = findById(app.root, 'shell')!;
    const tabAEl = findById(app.root, 'tab-a-root')!;
    expect(tabACreatedCount).toBe(1);
    expect(backend.getChildren(shell.id)).toEqual([tabAEl.id]);

    tabACountRef.value = 7;
    await nextTick();

    // Switch to Tab B -> Tab A detached from shell in kernel, NOT destroyed!
    activeTab.value = 'b';
    await nextTick();
    const tabBEl = findById(app.root, 'tab-b-root')!;
    expect(backend.hasNode(tabAEl.id)).toBe(true);
    expect(backend.getChildren(shell.id)).toEqual([tabBEl.id]);

    // Switch back to Tab A -> same component instance & state preserved, re-attached to shell
    activeTab.value = 'a';
    await nextTick();
    expect(tabACreatedCount).toBe(1);
    expect(tabACountRef.value).toBe(7);
    expect(backend.getChildren(shell.id)).toEqual([tabAEl.id]);

    app.unmount();
    kernel.destroy();
  });

  it('supports <Teleport to="#overlay"> and <NsTransition> with zero browser DOM globals', async () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const backend = kernel.backend as JsKernelBackend;
    const overlayReady = ref(false);
    const expanded = ref(false);
    const lifecycle: string[] = [];

    const App = defineComponent({
      setup() {
        return () =>
          h('view', { id: 'app-shell', width: 360, height: 640 }, [
            h('view', { id: 'main-content', height: 500 }, [
              overlayReady.value
                ? h(Teleport, { to: '#player-overlay' }, [
                    h(
                      NsTransition,
                      {
                        name: 'sheet',
                        onBeforeEnter: () => lifecycle.push('beforeEnter'),
                        onAfterEnter: () => lifecycle.push('afterEnter'),
                        onAfterLeave: () => lifecycle.push('afterLeave'),
                      },
                      {
                        default: () =>
                          expanded.value
                            ? h('view', { id: 'full-player-sheet', height: 640 }, [
                                h('label', {}, 'Full Player'),
                              ])
                            : null,
                      },
                    ),
                  ])
                : null,
            ]),
            h('view', { id: 'player-overlay', position: 'absolute', width: 360, height: 640 }),
          ]);
      },
    });

    const app = createNsVueApp(App, kernel);
    app.mount({ width: 360, height: 640 });
    overlayReady.value = true;
    await nextTick();

    const overlay = findById(app.root, 'player-overlay')!;
    expect(backend.getChildren(overlay.id)).toEqual([]);

    expanded.value = true;
    await nextTick();
    const sheet = findById(overlay, 'full-player-sheet')!;
    expect(sheet).not.toBeNull();
    expect(backend.getChildren(overlay.id)).toContain(sheet.id);
    expect(lifecycle).toContain('beforeEnter');
    expect(lifecycle).toContain('afterEnter');

    expanded.value = false;
    await nextTick();
    expect(findById(overlay, 'full-player-sheet')).toBeNull();
    expect(backend.getChildren(overlay.id)).toEqual([]);

    app.unmount();
    kernel.destroy();
  });

  it('wires vue-router memory history + Android hardware Back + LIFO overlay back interceptor', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 360, height: 640 },
      layout: createMasonLayoutEngine(),
    });

    const sheetOpen = ref(false);

    const HomeView = defineComponent({
      setup() {
        useNativeScriptBack(() => {
          if (sheetOpen.value) {
            sheetOpen.value = false;
            return true;
          }
          return false;
        });
        return () => h('label', {}, 'Home');
      },
    });

    const DetailView = defineComponent({
      setup() {
        return () => h('label', {}, 'Detail');
      },
    });

    const { router, backController } = createNativeScriptVueRouter({
      hostContext: host,
      routes: [
        { path: '/', component: HomeView },
        { path: '/show/:id', component: DetailView },
      ],
    });

    const Shell = defineComponent({
      setup() {
        return () => h('view', {}, [h(HomeView)]);
      },
    });

    host.mount(Shell, undefined, (app) => {
      app.use(router);
      app.provide(NS_VUE_BACK_CONTROLLER_KEY, backController);
    });

    await router.push('/');
    await router.isReady();
    expect(router.currentRoute.value.path).toBe('/');

    // Push detail route -> hardware Back should pop back to '/'
    await router.push('/show/42');
    expect(router.currentRoute.value.path).toBe('/show/42');

    // Open overlay sheet -> Back closes sheet FIRST before popping route
    sheetOpen.value = true;
    expect(host.triggerBack()).toBe(true);
    await nextTick();
    expect(sheetOpen.value).toBe(false);
    expect(router.currentRoute.value.path).toBe('/show/42');

    // Next Back press pops vue-router history back to '/'
    expect(host.triggerBack()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();
    expect(router.currentRoute.value.path).toBe('/');

    backController.dispose();
    host.destroy();
  });

  it('routes dynamic widget value events via host.registerNodeValueListener', () => {
    const host = createNsVueHostContext({
      viewport: { width: 360, height: 640 },
      layout: createMasonLayoutEngine(),
    });

    const events: Array<{ name: string; raw: string }> = [];
    const unregister = host.registerNodeValueListener(999, (name, raw) => {
      events.push({ name, raw });
    });

    expect(host.dispatchNodeEvent(999 as NodeId, 'itemTap', { value: '3' })).toBe(true);
    expect(events).toEqual([{ name: 'itemTap', raw: '3' }]);

    unregister();
    expect(host.dispatchNodeEvent(999 as NodeId, 'itemTap', { value: '4' })).toBe(false);
    host.destroy();
  });

  it('wires registerAnimationEventListener for native Choreographer anim:start/finish/cancel lifecycle and Image props', () => {
    const imgStrings = new Map<string, string>();
    const imgProps = new Map<string, number>();
    const viewProps = new Map<string, number>();
    const clipOps: Array<{ nodeId: NodeId; clip: number }> = [];

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView: () => {},
        destroyView: () => {},
        attachChild: () => {},
        detachChild: () => {},
        applyFrame: () => {},
        dispatchOp(opcode, nodeId, _propId, arg0) {
          if (opcode === 0x63) clipOps.push({ nodeId, clip: arg0 });
        },
      },
      widgets: {
        [WidgetOpcode.VIEW]: (id, propId, arg0) => viewProps.set(`${id}:${propId}`, arg0),
        [WidgetOpcode.IMAGE]: (id, propId, arg0, _a1, slab) => {
          if (slab) imgStrings.set(`${id}:${propId}`, decodeSlabUtf8(slab));
          else imgProps.set(`${id}:${propId}`, arg0);
        },
      },
    });

    const host = createNsVueHostContext({ kernel, viewport: { width: 393, height: 800 } });
    const events: Array<{ animId: number; ev: string; nodeId: number }> = [];
    const unreg = host.registerAnimationEventListener((animId, ev, nodeId) => {
      events.push({ animId, ev, nodeId });
    });

    expect(host.dispatchNodeEvent(12 as NodeId, 'anim:start', '7')).toBe(true);
    expect(host.dispatchNodeEvent(12 as NodeId, 'anim:finish', { value: 7 })).toBe(true);
    expect(host.dispatchNodeEvent(12 as NodeId, 'anim:cancel', '8')).toBe(true);
    expect(events).toEqual([
      { animId: 7, ev: 'start', nodeId: 12 },
      { animId: 7, ev: 'finish', nodeId: 12 },
      { animId: 8, ev: 'cancel', nodeId: 12 },
    ]);

    const ImgComp = defineComponent({
      setup() {
        return () =>
          h('Image', {
            id: 'hero-cover',
            src: 'res://ic_compass',
            stretch: 'aspectFill',
            tintColor: '#38BDF8',
            clip: true,
            borderRadius: 16,
            width: 144,
            height: 144,
          });
      },
    });
    host.mount(ImgComp);
    const imgEl = findById(host.root, 'hero-cover')!;
    expect(imgEl.opcode).toBe(WidgetOpcode.IMAGE);
    expect(imgStrings.get(`${imgEl.id}:1`)).toBe('res://ic_compass');
    expect(imgProps.get(`${imgEl.id}:2`)).toBe(2); // aspectFill
    expect(imgProps.get(`${imgEl.id}:3`)).toBe(0x38bdf8ff);
    expect(u32ToF32(viewProps.get(`${imgEl.id}:1`)!)).toBeCloseTo(16);
    expect(clipOps).toContainEqual({ nodeId: imgEl.id, clip: 1 });

    unreg();
    expect(host.dispatchNodeEvent(12 as NodeId, 'anim:finish', '9')).toBe(false);
    host.destroy();
  });

  it('emits MasonKit overflowX/overflowY string props (108/109) for default vertical and horizontal ScrollView', () => {
    const viewStrings = new Map<string, string>();
    const scrollProps = new Map<string, number>();

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.VIEW]: (id, propId, _a0, _a1, slab) => {
          if (slab) viewStrings.set(`${id}:${propId}`, decodeSlabUtf8(slab));
        },
        [WidgetOpcode.SCROLL]: (id, propId, arg0) => {
          scrollProps.set(`${id}:${propId}`, arg0);
        },
      },
    });

    const ScrollComp = defineComponent({
      setup() {
        return () =>
          h('view', { width: 393, height: 800 }, [
            h('ScrollView', { id: 'v-scroll' }),
            h('ScrollView', { id: 'h-scroll', orientation: 'horizontal' }),
          ]);
      },
    });

    const app = createNsVueApp(ScrollComp, kernel);
    app.mount({ width: 393, height: 800 });

    const vScroll = findById(app.root, 'v-scroll')!;
    const hScroll = findById(app.root, 'h-scroll')!;

    expect(viewStrings.get(`${vScroll.id}:108`)).toBe('hidden');
    expect(viewStrings.get(`${vScroll.id}:109`)).toBe('scroll');
    expect(viewStrings.get(`${hScroll.id}:108`)).toBe('scroll');
    expect(viewStrings.get(`${hScroll.id}:109`)).toBe('hidden');
    expect(scrollProps.get(`${hScroll.id}:1`)).toBe(1);

    app.unmount();
    kernel.destroy();
  });

  it('triggers scheduleAutoFlush() for el.style.*, el.classList.*, ops.setProp, and lazy registerVueStyles on pre-built host ops', async () => {
    const bgColors = new Map<NodeId, number>();
    const opacities = new Map<NodeId, number>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView: () => {},
        destroyView: () => {},
        attachChild: () => {},
        detachChild: () => {},
        applyFrame: () => {},
        dispatchOp(opcode, nodeId, _propId, arg0) {
          if (opcode === 0x60) bgColors.set(nodeId, arg0);
          if (opcode === 0x61) opacities.set(nodeId, u32ToF32(arg0));
        },
      },
    });

    registerVueStyles(`.hi { background-color: #22c55e; }`);

    const host = createNsVueHostContext({ kernel, viewport: { width: 360, height: 640 } });
    const Box = defineComponent({
      setup() {
        return () => h('view', { id: 'auto-box', width: 100, height: 40 });
      },
    });
    host.mount(Box);
    const box = findById(host.root, 'auto-box')!;
    const flushes0 = host.flushCount;

    // 1. Imperative el.style.* triggers autoFlush
    box.style.opacity = 0.5;
    await nextTick();
    expect(host.flushCount).toBeGreaterThan(flushes0);
    expect(opacities.get(box.id)).toBeCloseTo(0.5);

    // 2. Imperative el.classList.add triggers autoFlush
    const flushes1 = host.flushCount;
    box.classList.add('hi');
    await nextTick();
    expect(host.flushCount).toBeGreaterThan(flushes1);
    expect(bgColors.get(box.id)).toBe(0x22c55eff);

    // 3. ops.setProp triggers autoFlush
    const flushes2 = host.flushCount;
    host.ops.setProp(box, 'opacity', 0.25);
    await nextTick();
    expect(host.flushCount).toBeGreaterThan(flushes2);
    expect(opacities.get(box.id)).toBeCloseTo(0.25);

    // 4. Lazy registerVueStyles triggers autoFlush
    const flushes3 = host.flushCount;
    registerVueStyles(`.hi { background-color: #ef4444; }`);
    await nextTick();
    expect(host.flushCount).toBeGreaterThan(flushes3);
    expect(bgColors.get(box.id)).toBe(0xef4444ff);

    host.destroy();
    kernel.destroy();
  });

  it('unsubscribes onVueStylesRegistered when dispose() / host.destroy() is called', () => {
    let mutateCalls = 0;
    const host = createNsVueHostContext({
      viewport: { width: 360, height: 640 },
      layout: createMasonLayoutEngine(),
      onMutate: () => {
        mutateCalls++;
      },
    });
    host.mount(
      defineComponent({
        setup: () => () => h('view', { class: 'leak-check', height: 20 }),
      }),
    );

    const beforeLazy = mutateCalls;
    registerVueStyles(`.leak-check { opacity: 0.7; }`);
    expect(mutateCalls).toBeGreaterThan(beforeLazy);

    host.destroy();
    const afterDestroy = mutateCalls;
    registerVueStyles(`.leak-check { opacity: 0.3; }`);
    expect(mutateCalls).toBe(afterDestroy);
  });

  it('preserves imperative classList.add() tokens across reactive :class patchProp updates', async () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const active = ref(false);
    const Comp = defineComponent({
      setup() {
        return () => h('view', { id: 'cls-target', class: ['base', { active: active.value }] });
      },
    });
    const app = createNsVueApp(Comp, kernel);
    app.mount({ width: 360, height: 640 });

    const target = findById(app.root, 'cls-target')!;
    target.classList.add('ns-enter-active');
    expect(target.classList.contains('base')).toBe(true);
    expect(target.classList.contains('ns-enter-active')).toBe(true);

    active.value = true;
    await nextTick();
    expect(target.classList.contains('base')).toBe(true);
    expect(target.classList.contains('active')).toBe(true);
    expect(target.classList.contains('ns-enter-active')).toBe(true);

    target.classList.remove('ns-enter-active');
    expect(target.classList.contains('ns-enter-active')).toBe(false);
    expect(target.classList.contains('active')).toBe(true);

    app.unmount();
    kernel.destroy();
  });

  it('drops :hover rules instead of flattening and isolates scoped --var declarations', () => {
    const bgColors = new Map<NodeId, number>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView: () => {},
        destroyView: () => {},
        attachChild: () => {},
        detachChild: () => {},
        applyFrame: () => {},
        dispatchOp(opcode, nodeId, _propId, arg0) {
          if (opcode === 0x60) bgColors.set(nodeId, arg0);
        },
      },
    });

    registerVueStyles(`
      .btn { background-color: #112233; }
      .btn:hover { background-color: #ff0000; }
      .scoped-panel {
        --local-accent: #a855f7;
        background-color: var(--local-accent);
      }
      .other-panel {
        background-color: var(--local-accent, #00ff00);
      }
    `);

    const Comp = defineComponent({
      setup() {
        return () =>
          h('view', { width: 360, height: 400 }, [
            h('view', { id: 'btn-el', class: 'btn', height: 40 }),
            h('view', { id: 'scoped-el', class: 'scoped-panel', height: 40 }),
            h('view', { id: 'other-el', class: 'other-panel', height: 40 }),
          ]);
      },
    });

    const app = createNsVueApp(Comp, kernel);
    app.mount({ width: 360, height: 400 });

    const btnEl = findById(app.root, 'btn-el')!;
    const scopedEl = findById(app.root, 'scoped-el')!;
    const otherEl = findById(app.root, 'other-el')!;

    expect(bgColors.get(btnEl.id)).toBe(0x112233ff);
    expect(bgColors.get(scopedEl.id)).toBe(0xa855f7ff);
    expect(bgColors.get(otherEl.id)).toBe(0x00ff00ff);

    app.unmount();
    kernel.destroy();
  });

  it('handles NsVueBackController async throw, re-entrancy guard, and dispose mid-await safely', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 360, height: 640 },
      layout: createMasonLayoutEngine(),
    });

    const Dummy = defineComponent({ setup: () => () => h('view') });
    const { router, backController } = createNativeScriptVueRouter({
      hostContext: host,
      routes: [
        { path: '/', component: Dummy },
        { path: '/detail', component: Dummy },
      ],
    });
    await router.push('/');
    await router.isReady();
    await router.push('/detail');

    // 1. Throwing interceptor does not crash or block lower-priority interceptor
    let fallbackCalls = 0;
    const unregFallback = backController.pushInterceptor(() => {
      fallbackCalls++;
      return true;
    });
    const unregThrow = backController.pushInterceptor(async () => {
      throw new Error('boom');
    });

    expect(host.triggerBack()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(fallbackCalls).toBe(1);
    expect(router.currentRoute.value.path).toBe('/detail');
    unregThrow();
    unregFallback();

    // 2. Re-entrant triggerBack() while async interceptor is in-flight is ignored
    let asyncInvocations = 0;
    let resolvePending!: (v: boolean) => void;
    const unregAsync = backController.pushInterceptor(
      () =>
        new Promise<boolean>((res) => {
          asyncInvocations++;
          resolvePending = res;
        }),
    );

    expect(host.triggerBack()).toBe(true);
    expect(host.triggerBack()).toBe(true); // triggers handler, guarded by inFlight
    expect(asyncInvocations).toBe(1);
    resolvePending(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(router.currentRoute.value.path).toBe('/detail');
    unregAsync();

    // 3. Disposing mid-await prevents router.back() from firing after resolution
    let resolveDispose!: (v: boolean) => void;
    backController.pushInterceptor(
      () =>
        new Promise<boolean>((res) => {
          resolveDispose = res;
        }),
    );
    expect(host.triggerBack()).toBe(true);
    backController.dispose();
    resolveDispose(false);
    await new Promise((r) => setTimeout(r, 10));
    expect(router.currentRoute.value.path).toBe('/detail');

    host.destroy();
  });

  it('gates update:modelValue on disabled TextField, Switch, and Slider and avoids coercing null to "null"', async () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const textVal = ref('initial');
    const switchVal = ref(false);
    const sliderVal = ref(50);
    const editable = ref(false);
    const enabled = ref(false);

    const Comp = defineComponent({
      setup() {
        return () =>
          h('view', { width: 360, height: 400 }, [
            h(TextField, {
              id: 'gated-tf',
              modelValue: textVal.value,
              editable: editable.value,
              'onUpdate:modelValue': (v: string) => {
                textVal.value = v;
              },
            }),
            h(Switch, {
              id: 'gated-sw',
              modelValue: switchVal.value,
              enabled: enabled.value,
              'onUpdate:modelValue': (v: boolean) => {
                switchVal.value = v;
              },
            }),
            h(Slider, {
              id: 'gated-sl',
              modelValue: sliderVal.value,
              disabled: !enabled.value,
              'onUpdate:modelValue': (v: number) => {
                sliderVal.value = v;
              },
            }),
          ]);
      },
    });

    const app = createNsVueApp(Comp, kernel);
    app.mount({ width: 360, height: 400 });

    const tf = findById(app.root, 'gated-tf')!;
    const sw = findById(app.root, 'gated-sw')!;
    const sl = findById(app.root, 'gated-sl')!;

    // While disabled/non-editable, model values must remain unchanged
    dispatchNsVueEvent(tf, 'textChange', { value: 'blocked' });
    dispatchNsVueEvent(sw, 'checkedChange', { value: true });
    dispatchNsVueEvent(sl, 'valueChange', { value: 90 });
    await nextTick();
    expect(textVal.value).toBe('initial');
    expect(switchVal.value).toBe(false);
    expect(sliderVal.value).toBe(50);

    // Re-enable and verify null never coerces to "null"
    editable.value = true;
    enabled.value = true;
    await nextTick();
    dispatchNsVueEvent(tf, 'textChange', { value: null });
    dispatchNsVueEvent(sw, 'checkedChange', { checked: true });
    dispatchNsVueEvent(sl, 'valueChange', { value: 75 });
    await nextTick();
    expect(textVal.value).toBe('');
    expect(switchVal.value).toBe(true);
    expect(sliderVal.value).toBe(75);

    app.unmount();
    kernel.destroy();
  });

  it('supports multiple nodeValueListeners per NodeId and preserves checked/target.value payloads', () => {
    const host = createNsVueHostContext({
      viewport: { width: 360, height: 640 },
      layout: createMasonLayoutEngine(),
    });

    const a: string[] = [];
    const b: string[] = [];
    const unregA = host.registerNodeValueListener(555, (ev, raw) => a.push(`${ev}:${raw}`));
    const unregB = host.registerNodeValueListener(555, (ev, raw) => b.push(`${ev}:${raw}`));

    expect(host.dispatchNodeEvent(555 as NodeId, 'checkedChange', { checked: true })).toBe(true);
    expect(host.dispatchNodeEvent(555 as NodeId, 'textChange', { target: { value: 'hello' } })).toBe(true);

    expect(a).toEqual(['checkedChange:true', 'textChange:hello']);
    expect(b).toEqual(['checkedChange:true', 'textChange:hello']);

    unregA();
    expect(host.dispatchNodeEvent(555 as NodeId, 'textChange', { value: 'only-b' })).toBe(true);
    expect(a).toHaveLength(2);
    expect(b).toEqual(['checkedChange:true', 'textChange:hello', 'textChange:only-b']);

    unregB();
    host.destroy();
  });

  it('supports <NsStackRouterView> + useStackRouter() preserving mounted screens and composing LIFO back interceptors', async () => {
    const host = createNsVueHostContext({
      viewport: { width: 393, height: 800 },
      layout: createMasonLayoutEngine(),
    });
    const backend = host.kernel.backend as JsKernelBackend;

    let homeMounts = 0;
    let homeCounterRef = ref(0);
    const modalOpen = ref(false);

    const HomeScreen = defineComponent({
      name: 'StackHomeScreen',
      setup() {
        homeMounts += 1;
        const count = ref(0);
        homeCounterRef = count;
        const stack = useStackRouter();
        return () =>
          h('view', { id: 'stack-home', width: '100%', height: '100%' }, [
            h('label', { id: 'stack-home-count' }, `Count:${count.value}`),
            h(
              'button',
              {
                id: 'stack-push-detail',
                onTap: () => stack.push('/show/show-42'),
              },
              'Open Show',
            ),
          ]);
      },
    });

    const DetailScreen = defineComponent({
      name: 'StackDetailScreen',
      setup() {
        const stackRoute = useStackRoute();
        useNativeScriptBack(() => {
          if (modalOpen.value) {
            modalOpen.value = false;
            return true;
          }
          return false;
        });
        return () =>
          h('view', { id: 'stack-detail', width: '100%', height: '100%' }, [
            h(
              'label',
              { id: 'stack-detail-id' },
              `Show:${String(stackRoute?.value.params.id ?? '')}`,
            ),
          ]);
      },
    });

    const stackRouter = createNsVueStackRouter({
      hostContext: host,
      initialEntry: { route: '/' },
      routes: [
        { name: 'home', path: '/', component: HomeScreen },
        { name: 'show', path: '/show/:id', component: DetailScreen },
      ],
    });

    const Shell = defineComponent({
      setup() {
        return () =>
          h('view', { id: 'stack-shell', width: 393, height: 800 }, [
            h(NsStackRouterView, { id: 'main-stack-deck' }),
          ]);
      },
    });

    host.mount(Shell, undefined, (app) => {
      app.use(stackRouter);
    });
    await nextTick();
    host.flush();

    expect(homeMounts).toBe(1);
    const homeBefore = findById(host.root, 'stack-home')!;
    const homeNodeId = homeBefore.id;
    expect(stackRouter.canGoBack.value).toBe(false);
    expect(host.triggerBack()).toBe(false);

    // Mutate HomeScreen local state, then push DetailScreen on top
    homeCounterRef.value = 19;
    await nextTick();
    dispatchNsVueEvent(findById(host.root, 'stack-push-detail')!, 'tap');
    await nextTick();
    host.flush();

    expect(stackRouter.depth.value).toBe(2);
    expect(stackRouter.canGoBack.value).toBe(true);
    expect(findById(host.root, 'stack-detail')).not.toBeNull();
    expect(findById(host.root, 'stack-detail-id')!.text).toBe('Show:show-42');
    // Underlying HomeScreen stays mounted with identical NodeId and state!
    expect(backend.hasNode(homeNodeId)).toBe(true);
    expect(findById(host.root, 'stack-home')!.id).toBe(homeNodeId);

    // Open overlay modal -> hardware Back closes modal FIRST without popping DetailScreen
    modalOpen.value = true;
    expect(host.triggerBack()).toBe(true);
    await nextTick();
    expect(modalOpen.value).toBe(false);
    expect(stackRouter.depth.value).toBe(2);

    // Next hardware Back pops DetailScreen, revealing exact same HomeScreen & state
    expect(host.triggerBack()).toBe(true);
    await nextTick();
    host.flush();
    expect(stackRouter.depth.value).toBe(1);
    expect(findById(host.root, 'stack-detail')).toBeNull();
    expect(findById(host.root, 'stack-home')!.id).toBe(homeNodeId);
    expect(homeMounts).toBe(1);
    expect(homeCounterRef.value).toBe(19);

    // Hardware Back at root returns false (Android exits cleanly)
    expect(host.triggerBack()).toBe(false);

    stackRouter.dispose();
    host.destroy();
  });

  it('emits 90Hz NSA1 slide + parallax animations on push/pop and defers exiting screen unmount until transition settles', async () => {
    const submittedAnims: Array<{ nodeId: NodeId; magic: number }> = [];
    const hostAdapter: HostAdapter = {
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchOp(opcode, nodeId, _propId, _arg0, _arg1, slabBytes) {
        if (opcode === 0x68 && slabBytes && slabBytes.byteLength >= 4) {
          const magic = new DataView(
            slabBytes.buffer,
            slabBytes.byteOffset,
            4,
          ).getUint32(0, true);
          submittedAnims.push({ nodeId, magic });
        }
      },
    };

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: hostAdapter,
    });
    const host = createNsVueHostContext({
      kernel,
      viewport: { width: 393, height: 800 },
    });

    const unmountedRoutes: string[] = [];
    const RootView = defineComponent({
      setup() {
        return () => h('view', { id: 'anim-root-screen', width: '100%', height: '100%' });
      },
    });
    const PushedView = defineComponent({
      setup() {
        return () => h('view', { id: 'anim-pushed-screen', width: '100%', height: '100%' });
      },
    });

    const stackRouter = createNsVueStackRouter({
      hostContext: host,
      initialEntry: { route: '/root' },
      routes: [
        { path: '/root', component: RootView },
        { path: '/pushed', component: PushedView },
      ],
      animation: {
        host,
        flush: () => {
          host.flush();
        },
        immediate: false,
        fallbackTimeoutMs: 5000,
      },
      onEntryUnmount: (entry) => unmountedRoutes.push(entry.route),
    });

    const Shell = defineComponent({
      setup() {
        return () =>
          h('view', { id: 'anim-shell', width: 393, height: 800 }, [
            h(NsStackRouterView, { id: 'anim-stack-deck' }),
          ]);
      },
    });

    host.mount(Shell, undefined, (app) => {
      app.use(stackRouter);
    });
    await nextTick();
    host.flush();

    const animsBeforePush = submittedAnims.length;
    const pushedEntry = stackRouter.push('/pushed');
    await nextTick();
    host.flush();

    // Slide push emits NSA1 slabs for entering layer AND underlying parallax layer
    expect(stackRouter.isTransitioning.value).toBe(true);
    expect(pushedEntry.state).toBe('entering');
    expect(submittedAnims.length - animsBeforePush).toBeGreaterThanOrEqual(2);
    expect(submittedAnims.every((a) => a.magic === 0x4e534131)).toBe(true);

    // Complete push transition
    stackRouter.completeTransition(pushedEntry.key);
    await nextTick();
    expect(stackRouter.isTransitioning.value).toBe(false);

    // Pop -> exiting screen stays mounted while exit slide + parallax runs
    const animsBeforePop = submittedAnims.length;
    stackRouter.pop();
    await nextTick();
    host.flush();

    expect(stackRouter.isTransitioning.value).toBe(true);
    expect(findById(host.root, 'anim-pushed-screen')).not.toBeNull();
    expect(unmountedRoutes).toEqual([]);
    expect(submittedAnims.length - animsBeforePop).toBeGreaterThanOrEqual(2);

    // Finish exit transition -> exiting screen unmounts cleanly
    stackRouter.completeTransition(pushedEntry.key);
    await nextTick();
    host.flush();

    expect(findById(host.root, 'anim-pushed-screen')).toBeNull();
    expect(unmountedRoutes).toEqual(['/pushed']);
    expect(stackRouter.depth.value).toBe(1);

    stackRouter.dispose();
    host.destroy();
  });

  it('auto-attaches native Android "ns/FragmentHost" in <StackRouterView>, dispatches FragmentTransaction commands, handles OS fragmentPop/fragmentDestroyed, and yields Back for OS Predictive Back', async () => {
    syncWireRegistry({
      version: 1,
      backends: {},
      widgets: {
        [FRAGMENT_HOST_WIDGET_NAME]: {
          id: 77,
          props: {
            commandJson: 1,
            backgroundColor: 2,
          },
        },
      },
    });

    const dispatchedCommands: Array<{ nodeId: NodeId; cmd: Record<string, unknown> }> = [];
    let fragmentHostNodeId: NodeId | null = null;
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.DYNAMIC]: (nodeId, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) {
            const raw = decodeSlabUtf8(slab);
            fragmentHostNodeId = nodeId;
            dispatchedCommands.push({
              nodeId,
              cmd: JSON.parse(raw) as Record<string, unknown>,
            });
          }
        },
      },
    });

    const host = createNsVueHostContext({
      kernel,
      viewport: { width: 393, height: 800 },
      androidRuntime: {
        executeBatch: () => {},
        setRootNodeId: () => {},
        setNodeClickable: () => {},
        hasFragmentHostSupport: () => true,
      },
    });

    try {
      expect(host.getFragmentHostSupport()).toBe(true);

      const overlayOpen = ref(false);
      const unmounted: string[] = [];

      const TabHome = defineComponent({
        setup() {
          useNativeScriptBack(
            () => {
              if (overlayOpen.value) {
                overlayOpen.value = false;
                return true;
              }
              return false;
            },
            { isActive: () => overlayOpen.value },
          );
          return () => h('view', { id: 'frag-tab-home' });
        },
      });
      const TabLibrary = defineComponent({
        setup() {
          return () => h('view', { id: 'frag-tab-lib' });
        },
      });
      const ShowPage = defineComponent({
        setup() {
          const stackRoute = useStackRoute();
          return () =>
            h('view', { id: 'frag-show-page' }, [
              h('label', { id: 'frag-show-label' }, String(stackRoute?.value.params.id ?? '')),
            ]);
        },
      });
      const EpPage = defineComponent({
        setup() {
          const stackRoute = useStackRoute();
          return () =>
            h('view', { id: 'frag-ep-page' }, [
              h('label', { id: 'frag-ep-label' }, String(stackRoute?.value.params.epId ?? '')),
            ]);
        },
      });

      const routerBundle = createNativeScriptVueRouter({
        hostContext: host,
        rootPath: '/',
        routes: [
          { path: '/', component: TabHome },
          { path: '/library', component: TabLibrary },
        ],
      });

      const stackRouter = createNsVueStackRouter({
        hostContext: host,
        backController: routerBundle.backController,
        allowEmpty: true,
        defaultTransition: 'shared-axis-x',
        routes: [
          { path: '/show/:id', component: ShowPage },
          { path: '/ep/:epId', component: EpPage },
        ],
        onEntryUnmount: (entry) => unmounted.push(entry.route),
      });

      const Shell = defineComponent({
        setup() {
          return () =>
            h('view', { id: 'frag-shell', width: 393, height: 800 }, [
              h(TabHome),
              h(StackRouterView, { id: 'frag-stack-deck', overlay: true }),
            ]);
        },
      });

      host.mount(Shell, undefined, (app) => {
        app.use(routerBundle);
        app.use(stackRouter);
      });
      await routerBundle.router.push('/');
      await routerBundle.router.isReady();
      await nextTick();
      host.flush();

      // Empty overlay renders nothing
      expect(findById(host.root, 'frag-stack-deck')).toBeNull();
      expect(stackRouter.isFragmentBacked.value).toBe(false);

      // Push ShowPage -> auto-mounts "ns/FragmentHost" and dispatches push command with shared-axis-x
      const showEntry = stackRouter.push('/show/show-darknet');
      await nextTick();
      host.flush();

      expect(stackRouter.isFragmentBacked.value).toBe(true);
      expect(fragmentHostNodeId).not.toBeNull();
      expect(dispatchedCommands).toHaveLength(1);
      expect(dispatchedCommands[0]!.cmd).toMatchObject({
        op: 'push',
        key: showEntry.key,
        transition: 'shared-axis-x',
        addToBackStack: true,
      });

      // On root tab with no overlay open, Fragment-backed stack YIELDS Back (setBackHandler(null))
      // so AndroidX FragmentManager 1.8+ runs native OS Predictive Back!
      expect(host.triggerBack()).toBe(false);

      // Opening an overlay sheet installs Back handler so overlay closes BEFORE OS Fragment pop
      overlayOpen.value = true;
      routerBundle.backController.sync();
      expect(host.triggerBack()).toBe(true);
      await nextTick();
      expect(overlayOpen.value).toBe(false);
      // Once overlay closes, yields Back back to AndroidX FragmentManager
      expect(host.triggerBack()).toBe(false);

      // Push EpPage on top of ShowPage
      const epEntry = stackRouter.push('/ep/ep-154');
      await nextTick();
      host.flush();
      expect(dispatchedCommands).toHaveLength(2);
      expect(dispatchedCommands[1]!.cmd).toMatchObject({
        op: 'push',
        key: epEntry.key,
        transition: 'shared-axis-x',
        addToBackStack: true,
      });

      // Simulate native AndroidX FragmentManager popping EpPage via OS Predictive Back
      expect(
        dispatchFragmentHostEvent(
          fragmentHostNodeId!,
          'fragmentPop',
          JSON.stringify({
            key: epEntry.key,
            nodeId: epEntry.nodeId ?? 0,
            remainingKeys: [showEntry.key],
            backStackCount: 1,
          }),
        ),
      ).toBe(true);
      await nextTick();
      expect(stackRouter.depth.value).toBe(1);

      expect(
        dispatchFragmentHostEvent(
          fragmentHostNodeId!,
          'fragmentDestroyed',
          JSON.stringify({
            key: epEntry.key,
            nodeId: epEntry.nodeId ?? 0,
          }),
        ),
      ).toBe(true);
      await nextTick();
      expect(unmounted).toEqual(['/ep/ep-154']);
      expect(findById(host.root, 'frag-ep-page')).toBeNull();

      // If vue-router ALSO has tab history (/library), Back pops the Fragment stack BEFORE popping /library
      await routerBundle.router.push('/library');
      await nextTick();
      const cmdsBeforeTabBack = dispatchedCommands.length;
      expect(host.triggerBack()).toBe(true);
      await nextTick();
      expect(dispatchedCommands.length).toBe(cmdsBeforeTabBack + 1);
      expect(dispatchedCommands[dispatchedCommands.length - 1]!.cmd).toMatchObject({
        op: 'pop',
        count: 1,
      });
      expect(routerBundle.router.currentRoute.value.path).toBe('/library');

      stackRouter.dispose();
      routerBundle.backController.dispose();
    } finally {
      resetWireRegistry({ keepSchemas: true });
      host.destroy();
    }
  });
});
