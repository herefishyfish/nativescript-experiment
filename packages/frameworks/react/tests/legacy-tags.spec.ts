import { createElement, useState } from 'react';
import { describe, expect, it } from 'vitest';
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
  AbsoluteLayout,
  ActionBar,
  Button,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  Image,
  Label,
  MASON_VIEW_STYLE_PROPS,
  Page,
  ScrollView,
  Slider,
  StackLayout,
  Switch,
  TextField,
  TextView,
  WrapLayout,
  createNsReactHostConfig,
  createNsReactRoot,
} from '../src/index.js';

describe('@ns-experiment/react legacy NativeScript tags & attributes', () => {
  it('renders a realistic legacy NativeScript React tree (<Page>, <ActionBar>, <ScrollView>, <StackLayout>, <Label>, <Button>) with styles & tap events', () => {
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

    function LegacyApp() {
      const [count, setCount] = useState(0);
      const greeting = count === 0 ? 'Hi' : `Tapped ${count}`;

      return createElement(
        Page,
        {},
        createElement(
          ActionBar,
          { height: 48, backgroundColor: '#1e293b' },
          createElement(Label, { text: 'Legacy React', color: '#ffffff', height: 24 }),
        ),
        createElement(
          ScrollView,
          { flexGrow: 1 },
          createElement(
            StackLayout,
            { padding: '12, 16', backgroundColor: '#0f172a' },
            createElement(Label, {
              text: greeting,
              height: 30,
              color: '#f8fafc',
              fontSize: 20,
              fontWeight: 'bold',
              textAlignment: 'center',
              opacity: 0.9,
            }),
            createElement(Button, {
              text: 'Go',
              height: 44,
              margin: '8 0 0 0',
              borderRadius: 10,
              visibility: 'visible',
              onTap: () => setCount((c) => c + 1),
            }),
          ),
        ),
      );
    }

    const root = createNsReactRoot(kernel, {
      viewport: { width: 360, height: 640 },
      onNodeClickableChange(id, isClickable) {
        clickable.set(id, isClickable);
      },
    });
    root.render(createElement(LegacyApp));
    root.flush();

    const page = root.container.root.children[0]!;
    const actionBar = page.children[0]!;
    const scrollView = page.children[1]!;
    const stack = scrollView.children[0]!;
    const label = stack.children[0]!;
    const button = stack.children[1]!;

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

    // Bidirectional tap/click dispatch + reactive state update
    expect(clickable.get(button.id)).toBe(true);
    root.flushSync(() => {
      expect(root.hostConfig.dispatchNodeEvent(button.id, 'tap')).toBe(true);
    });
    expect(texts.get(label.id)).toBe('Tapped 1');
    root.flushSync(() => {
      expect(root.hostConfig.dispatchNodeEvent(button.id, 'click')).toBe(true);
    });
    expect(texts.get(label.id)).toBe('Tapped 2');

    root.unmount();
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
    const root = createNsReactRoot(kernel, { viewport: { width: 300, height: 600 } });
    root.render(
      createElement(
        ContentView,
        { width: 300, height: 600 },
        createElement(
          StackLayout,
          { orientation: 'horizontal', height: 40 },
          createElement(Label, { width: 80, height: 40, text: 'A' }),
          createElement(Label, { width: 90, height: 40, text: 'B' }),
        ),
        createElement(
          FlexboxLayout,
          { justifyContent: 'space-between', height: 50 },
          createElement(Label, { width: 60, height: 30, text: 'Left' }),
          createElement(Label, { width: 60, height: 30, text: 'Right' }),
        ),
        createElement(
          GridLayout,
          { columns: '100, *, *', rows: 'auto, *, 2*', height: 100 },
          createElement(Label, { row: 0, col: 0, height: 40, text: 'G1' }),
          createElement(Label, { row: 0, col: 1, colSpan: 2, height: 40, text: 'G2' }),
          createElement(Label, { height: 40, text: 'G3' }),
        ),
        createElement(
          WrapLayout,
          { height: 100 },
          createElement(Label, { width: 180, height: 30, text: 'W1' }),
          createElement(Label, { width: 180, height: 30, text: 'W2' }),
        ),
        createElement(
          AbsoluteLayout,
          { height: 80 },
          createElement(Image, { src: 'res://icon', left: 25, top: 15, width: 40, height: 40 }),
        ),
        createElement(
          DockLayout,
          {},
          createElement('scroll-view', { orientation: 'horizontal' }),
          createElement(TextField, { text: 'input' }),
          createElement(TextView, { text: 'multiline' }),
          createElement('text-view', { text: 'kebab' }),
          createElement(Switch, { checked: true }),
          createElement(Slider, { value: 50, visibility: 'collapse' }),
          createElement(Button, { text: 'TapProp', tap: () => { tapFired++; } }),
        ),
      ),
    );
    root.flush();

    const content = root.container.root.children[0]!;
    const [hStack, flex, grid, wrap, abs, dock] = content.children;

    // Horizontal StackLayout
    expect(kernel.getBoundingClientRect(hStack!.children[0]!.id)).toEqual({ x: 0, y: 0, width: 80, height: 40 });
    expect(kernel.getBoundingClientRect(hStack!.children[1]!.id)).toEqual({ x: 80, y: 0, width: 90, height: 40 });

    // FlexboxLayout default row + space-between
    expect(kernel.getBoundingClientRect(flex!.children[0]!.id).x).toBe(0);
    expect(kernel.getBoundingClientRect(flex!.children[1]!.id).x).toBe(240);

    // GridLayout tracks + computed column rects
    expect(viewStrings.get(`${grid!.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe('100px 1fr 1fr');
    expect(viewStrings.get(`${grid!.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS}`)).toBe('auto 1fr 2fr');
    expect(viewStrings.get(`${grid!.children[0]!.id}:${MASON_VIEW_STYLE_PROPS.GRID_ROW}`)).toBe('1');
    expect(viewStrings.get(`${grid!.children[0]!.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('1');
    expect(viewStrings.get(`${grid!.children[1]!.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('2 / span 2');
    expect(kernel.getBoundingClientRect(grid!.children[0]!.id)).toEqual({ x: 0, y: 0, width: 100, height: 40 });
    expect(kernel.getBoundingClientRect(grid!.children[1]!.id)).toEqual({ x: 100, y: 0, width: 100, height: 40 });
    expect(kernel.getBoundingClientRect(grid!.children[2]!.id)).toEqual({ x: 200, y: 0, width: 100, height: 40 });

    // WrapLayout wraps second item
    expect(kernel.getBoundingClientRect(wrap!.children[0]!.id)).toEqual({ x: 0, y: 0, width: 180, height: 30 });
    expect(kernel.getBoundingClientRect(wrap!.children[1]!.id)).toEqual({ x: 0, y: 30, width: 180, height: 30 });

    // AbsoluteLayout pins Image at (25, 15)
    const pinned = abs!.children[0]!;
    expect(kernel.getBoundingClientRect(pinned.id)).toEqual({ x: 25, y: 15, width: 40, height: 40 });
    expect(imageSrcs.get(pinned.id)).toBe('res://icon');

    // Primitives, scroll orientation, collapse visibility, legacy tap prop
    const [scrollH, textField, textView, textViewKebab, sw, slider, tapBtn] = dock!.children;
    expect(scrollH!.opcode).toBe(WidgetOpcode.SCROLL);
    expect(scrollProps.get(`${scrollH!.id}:1`)).toBe(1);
    expect(textField!.opcode).toBe(WidgetOpcode.INPUT);
    expect(textView!.opcode).toBe(WidgetOpcode.INPUT);
    expect(textViewKebab!.opcode).toBe(WidgetOpcode.INPUT);
    expect(sw!.opcode).toBe(WidgetOpcode.SWITCH);
    expect(slider!.opcode).toBe(WidgetOpcode.SLIDER);
    expect(hostVis.get(slider!.id)).toBe(HostVisibility.COLLAPSED);

    expect(root.hostConfig.dispatchNodeEvent(tapBtn!.id, 'tap')).toBe(true);
    expect(tapFired).toBe(1);

    root.unmount();
    kernel.destroy();
  });

  it('incurs zero extra SAB layout commands when using standard @ns-experiment / HTML tags', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const host = createNsReactHostConfig(kernel);

    host.createInstance('ns-view', {});
    host.createInstance('ns-text', {});
    host.createInstance('div', {});

    const reader = CommandRingReader.attach(kernel.ring.buffer);
    const cmds: DecodedCommand[] = [];
    reader.drain((c) => cmds.push(c));
    expect(cmds).toHaveLength(3);
    expect(cmds.every((c) => c.opcode === Opcode.CREATE_NODE)).toBe(true);

    host.createInstance('WrapLayout', {});
    const wrapCmds: DecodedCommand[] = [];
    reader.drain((c) => wrapCmds.push(c));
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.DISPLAY && c.arg0 === DisplayMode.FLEX)).toBe(true);
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.FLEX_DIRECTION && c.arg0 === FlexDirection.ROW)).toBe(true);
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.FLEX_WRAP && c.arg0 === FlexWrap.WRAP)).toBe(true);

    kernel.destroy();
  });
});
