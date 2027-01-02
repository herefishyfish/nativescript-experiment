import { describe, expect, it } from 'vitest';
import { computed, defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import {
  CommandRingReader,
  DisplayMode,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  Opcode,
  StyleProp,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type DecodedCommand,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  MASON_VIEW_STYLE_PROPS,
  createNsVueApp,
  createNsVueRendererOptions,
  type NsVueElement,
} from '../src/index.js';

describe('@ns-experiment/vue legacy NativeScript tags & attributes', () => {
  it('renders a realistic legacy NativeScript Vue template (<Page>, <ActionBar>, <ScrollView>, <StackLayout>, <Label>, <Button>) with styles & tap events', async () => {
    const createdOpcodes = new Map<NodeId, number>();
    const texts = new Map<NodeId, string>();
    const buttonTexts = new Map<NodeId, string>();
    const textProps = new Map<string, number>();
    const viewProps = new Map<string, number>();
    const hostOps: Array<{ opcode: number; nodeId: NodeId; arg0: number }> = [];
    const clickable = new Map<NodeId, boolean>();

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView(id, opcode) {
          createdOpcodes.set(id, opcode);
        },
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp(opcode, nodeId, _propId, arg0) {
          hostOps.push({ opcode, nodeId, arg0 });
        },
      },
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
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
            else textProps.set(`${id}:${propId}`, arg0);
          },
        ],
        [
          WidgetOpcode.BUTTON,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) buttonTexts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const count = ref(0);
    const LegacyApp = defineComponent({
      setup() {
        const greeting = computed(() => (count.value === 0 ? 'Hi' : `Tapped ${count.value}`));
        const onGo = () => {
          count.value += 1;
        };
        return () =>
          h('Page', {}, [
            h('ActionBar', { height: 48, backgroundColor: '#1e293b' }, [
              h('Label', { text: 'Legacy Vue', color: '#ffffff', height: 24 }),
            ]),
            h('ScrollView', { flexGrow: 1 }, [
              h(
                'StackLayout',
                { padding: '12, 16', backgroundColor: '#0f172a' },
                [
                  h('Label', {
                    text: greeting.value,
                    height: 30,
                    color: '#f8fafc',
                    fontSize: 20,
                    fontWeight: 'bold',
                    textAlignment: 'center',
                    opacity: 0.9,
                  }),
                  h('Button', {
                    text: 'Go',
                    height: 44,
                    margin: '8 0 0 0',
                    borderRadius: 10,
                    visibility: 'visible',
                    onTap: onGo,
                  }),
                ],
              ),
            ]),
          ]);
      },
    });

    const vueApp = createNsVueApp(LegacyApp, kernel, {
      onNodeClickableChange(id, isClickable) {
        clickable.set(id, isClickable);
      },
    });
    vueApp.mount({ width: 360, height: 640 });

    const page = vueApp.root.children[0] as NsVueElement;
    const actionBar = page.children[0] as NsVueElement;
    const scrollView = page.children[1] as NsVueElement;
    const stack = scrollView.children[0] as NsVueElement;
    const label = stack.children[0] as NsVueElement;
    const button = stack.children[1] as NsVueElement;

    expect(createdOpcodes.get(page.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(actionBar.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(scrollView.id)).toBe(WidgetOpcode.SCROLL);
    expect(createdOpcodes.get(stack.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(label.id)).toBe(WidgetOpcode.TEXT);
    expect(createdOpcodes.get(button.id)).toBe(WidgetOpcode.BUTTON);

    // Vertical StackLayout geometry
    expect(kernel.getBoundingClientRect(label.id)).toEqual({ x: 16, y: 12, width: 328, height: 30 });
    expect(kernel.getBoundingClientRect(button.id)).toEqual({ x: 16, y: 50, width: 328, height: 44 });

    // Legacy attributes
    expect(texts.get(label.id)).toBe('Hi');
    expect(u32ToF32(textProps.get(`${label.id}:2`)!)).toBeCloseTo(20);
    expect(textProps.get(`${label.id}:3`)).toBe(0xf8fafcff);
    expect(textProps.get(`${label.id}:4`)).toBe(1); // textAlignment: center
    expect(textProps.get(`${label.id}:6`)).toBe(1); // fontWeight: bold
    expect(buttonTexts.get(button.id)).toBe('Go');
    expect(u32ToF32(viewProps.get(`${button.id}:${MASON_VIEW_STYLE_PROPS.BORDER_RADIUS}`)!)).toBeCloseTo(10);
    expect(hostOps).toContainEqual({
      opcode: Opcode.HOST_SET_BG_COLOR,
      nodeId: stack.id,
      arg0: 0x0f172aff,
    });

    // Bidirectional tap/click dispatch + reactive update
    expect(clickable.get(button.id)).toBe(true);
    expect(vueApp.dispatchNodeEvent(button.id, 'tap')).toBe(true);
    await nextTick();
    expect(texts.get(label.id)).toBe('Tapped 1');
    expect(vueApp.dispatchNodeEvent(button.id, 'click')).toBe(true);
    await nextTick();
    expect(texts.get(label.id)).toBe('Tapped 2');

    vueApp.unmount();
    kernel.destroy();
  });

  it('maps GridLayout, FlexboxLayout, WrapLayout, DockLayout, AbsoluteLayout, ContentView, StackLayout orientation, and all legacy primitives', () => {
    const viewStrings = new Map<string, string>();
    const scrollProps = new Map<string, number>();
    const imageSrcs = new Map<NodeId, string>();
    const hostVis = new Map<NodeId, number>();

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView() {},
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp(opcode, nodeId, _propId, arg0) {
          if (opcode === Opcode.HOST_SET_VISIBILITY) {
            hostVis.set(nodeId, arg0);
          }
        },
      },
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, _arg0, _arg1, slab) => {
            if (slab) viewStrings.set(`${id}:${propId}`, decodeSlabUtf8(slab));
          },
        ],
        [
          WidgetOpcode.SCROLL,
          (id, propId, arg0) => {
            scrollProps.set(`${id}:${propId}`, arg0);
          },
        ],
        [
          WidgetOpcode.IMAGE,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) imageSrcs.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    let tapFired = 0;
    const LayoutShowcase = defineComponent({
      setup() {
        return () =>
          h('ContentView', { width: 300, height: 600 }, [
            h('StackLayout', { orientation: 'horizontal', height: 40 }, [
              h('Label', { width: 80, height: 40, text: 'A' }),
              h('Label', { width: 90, height: 40, text: 'B' }),
            ]),
            h('FlexboxLayout', { justifyContent: 'space-between', height: 50 }, [
              h('Label', { width: 60, height: 30, text: 'Left' }),
              h('Label', { width: 60, height: 30, text: 'Right' }),
            ]),
            h('GridLayout', { columns: '100, *, *', rows: 'auto, *, 2*', height: 100 }, [
              h('Label', { row: 0, col: 0, height: 40, text: 'G1' }),
              h('Label', { row: 0, col: 1, colSpan: 2, height: 40, text: 'G2' }),
              h('Label', { height: 40, text: 'G3' }),
            ]),
            h('wrap-layout', { height: 100 }, [
              h('Label', { width: 180, height: 30, text: 'W1' }),
              h('Label', { width: 180, height: 30, text: 'W2' }),
            ]),
            h('AbsoluteLayout', { height: 80 }, [
              h('Image', { src: 'res://icon', left: 25, top: 15, width: 40, height: 40 }),
            ]),
            h('DockLayout', {}, [
              h('scroll-view', { orientation: 'horizontal' }),
              h('TextField', { text: 'input' }),
              h('TextView', { text: 'multiline' }),
              h('text-view', { text: 'kebab' }),
              h('Switch', { checked: true }),
              h('Slider', { value: 50, visibility: 'collapse' }),
              h('Button', { text: 'TapProp', tap: () => { tapFired++; } }),
            ]),
          ]);
      },
    });

    const vueApp = createNsVueApp(LayoutShowcase, kernel);
    vueApp.mount({ width: 300, height: 600 });

    const content = vueApp.root.children[0] as NsVueElement;
    const hStack = content.children[0] as NsVueElement;
    const flex = content.children[1] as NsVueElement;
    const grid = content.children[2] as NsVueElement;
    const wrap = content.children[3] as NsVueElement;
    const abs = content.children[4] as NsVueElement;
    const dock = content.children[5] as NsVueElement;

    // Horizontal StackLayout
    expect(kernel.getBoundingClientRect(hStack.children[0]!.id)).toEqual({ x: 0, y: 0, width: 80, height: 40 });
    expect(kernel.getBoundingClientRect(hStack.children[1]!.id)).toEqual({ x: 80, y: 0, width: 90, height: 40 });

    // FlexboxLayout default row + space-between
    expect(kernel.getBoundingClientRect(flex.children[0]!.id).x).toBe(0);
    expect(kernel.getBoundingClientRect(flex.children[1]!.id).x).toBe(240);

    // GridLayout tracks + computed column rects
    expect(viewStrings.get(`${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe('100px 1fr 1fr');
    expect(viewStrings.get(`${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS}`)).toBe('auto 1fr 2fr');
    expect(viewStrings.get(`${grid.children[0]!.id}:${MASON_VIEW_STYLE_PROPS.GRID_ROW}`)).toBe('1');
    expect(viewStrings.get(`${grid.children[0]!.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('1');
    expect(viewStrings.get(`${grid.children[1]!.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('2 / span 2');
    expect(kernel.getBoundingClientRect(grid.children[0]!.id)).toEqual({ x: 0, y: 0, width: 100, height: 40 });
    expect(kernel.getBoundingClientRect(grid.children[1]!.id)).toEqual({ x: 100, y: 0, width: 100, height: 40 });
    expect(kernel.getBoundingClientRect(grid.children[2]!.id)).toEqual({ x: 200, y: 0, width: 100, height: 40 });

    // WrapLayout wraps second item
    expect(kernel.getBoundingClientRect(wrap.children[0]!.id)).toEqual({ x: 0, y: 0, width: 180, height: 30 });
    expect(kernel.getBoundingClientRect(wrap.children[1]!.id)).toEqual({ x: 0, y: 30, width: 180, height: 30 });

    // AbsoluteLayout pins Image at (25, 15)
    const pinned = abs.children[0] as NsVueElement;
    expect(kernel.getBoundingClientRect(pinned.id)).toEqual({ x: 25, y: 15, width: 40, height: 40 });
    expect(imageSrcs.get(pinned.id)).toBe('res://icon');

    // Primitives, scroll orientation, collapse visibility, legacy tap prop
    const [scrollH, textField, textView, textViewKebab, sw, slider, tapBtn] = dock.children as NsVueElement[];
    expect(scrollH!.opcode).toBe(WidgetOpcode.SCROLL);
    expect(scrollProps.get(`${scrollH!.id}:1`)).toBe(1);
    expect(textField!.opcode).toBe(WidgetOpcode.INPUT);
    expect(textView!.opcode).toBe(WidgetOpcode.INPUT);
    expect(textViewKebab!.opcode).toBe(WidgetOpcode.INPUT);
    expect(sw!.opcode).toBe(WidgetOpcode.SWITCH);
    expect(slider!.opcode).toBe(WidgetOpcode.SLIDER);
    expect(hostVis.get(slider!.id)).toBe(HostVisibility.COLLAPSED);

    expect(vueApp.dispatchNodeEvent(tapBtn!.id, 'tap')).toBe(true);
    expect(tapFired).toBe(1);

    vueApp.unmount();
    kernel.destroy();
  });

  it('incurs zero extra SAB layout commands when using standard @ns-experiment / HTML tags', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const ops = createNsVueRendererOptions(kernel);

    ops.createElement('ns-view');
    ops.createElement('ns-text');
    ops.createElement('div');

    const reader = CommandRingReader.attach(kernel.ring.buffer);
    const cmds: DecodedCommand[] = [];
    reader.drain((c) => cmds.push(c));
    expect(cmds).toHaveLength(3);
    expect(cmds.every((c) => c.opcode === Opcode.CREATE_NODE)).toBe(true);

    ops.createElement('WrapLayout');
    const wrapCmds: DecodedCommand[] = [];
    reader.drain((c) => wrapCmds.push(c));
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.DISPLAY && c.arg0 === DisplayMode.FLEX)).toBe(true);
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.FLEX_DIRECTION && c.arg0 === FlexDirection.ROW)).toBe(true);
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.FLEX_WRAP && c.arg0 === FlexWrap.WRAP)).toBe(true);

    kernel.destroy();
  });
});
