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
} from '@angular/core';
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
  MASON_VIEW_STYLE_PROPS,
  NsAngularRendererFactory,
  bootstrapNsAngular,
} from '../src/index.js';

describe('@ns-experiment/angular legacy NativeScript tags & attributes', () => {
  it('renders a realistic legacy NativeScript Ivy template (<Page>, <ActionBar>, <ScrollView>, <StackLayout>, <Label>, <Button>) with styles & tap events', () => {
    const createdOpcodes = new Map<NodeId, number>();
    const texts = new Map<NodeId, string>();
    const buttonTexts = new Map<NodeId, string>();
    const textProps = new Map<string, number>();
    const viewProps = new Map<string, number>();
    const hostOps: Array<{ opcode: number; nodeId: NodeId; arg0: number }> = [];
    const clickable = new Map<NodeId, boolean>();

    class LegacyPageComponent {
      readonly count = signal(0);
      readonly greeting = computed(() => (this.count() === 0 ? 'Hi' : `Tapped ${this.count()}`));

      onGo(): void {
        this.count.update((n) => n + 1);
      }

      static ɵfac = (): LegacyPageComponent => new LegacyPageComponent();

      static ɵcmp = ɵɵdefineComponent({
        type: LegacyPageComponent,
        selectors: [['ns-legacy-page']],
        standalone: true,
        decls: 7,
        vars: 18,
        template: (rf: number, ctx: LegacyPageComponent) => {
          if (rf & 1) {
            ɵɵelementStart(0, 'Page');
            ɵɵelementStart(1, 'ActionBar');
            ɵɵelement(2, 'Label');
            ɵɵelementEnd();
            ɵɵelementStart(3, 'ScrollView');
            ɵɵelementStart(4, 'StackLayout');
            ɵɵelement(5, 'Label');
            ɵɵelementStart(6, 'Button');
            ɵɵlistener('tap', () => ctx.onGo());
            ɵɵelementEnd();
            ɵɵelementEnd();
            ɵɵelementEnd();
            ɵɵelementEnd();
          }
          if (rf & 2) {
            // 1: ActionBar
            ɵɵadvance(1);
            ɵɵproperty('height', 48);
            ɵɵproperty('backgroundColor', '#1e293b');
            // 2: ActionBar title Label
            ɵɵadvance(1);
            ɵɵproperty('text', 'Legacy App');
            ɵɵproperty('color', '#ffffff');
            ɵɵproperty('height', 24);
            // 3: ScrollView
            ɵɵadvance(1);
            ɵɵstyleProp('flex-grow', 1);
            // 4: StackLayout
            ɵɵadvance(1);
            ɵɵproperty('padding', '12, 16');
            ɵɵproperty('backgroundColor', '#0f172a');
            // 5: Label
            ɵɵadvance(1);
            ɵɵproperty('text', ctx.greeting());
            ɵɵproperty('height', 30);
            ɵɵproperty('color', '#f8fafc');
            ɵɵproperty('fontSize', 20);
            ɵɵproperty('fontWeight', 'bold');
            ɵɵproperty('textAlignment', 'center');
            ɵɵproperty('opacity', 0.9);
            // 6: Button
            ɵɵadvance(1);
            ɵɵproperty('text', 'Go');
            ɵɵproperty('height', 44);
            ɵɵproperty('margin', '8 0 0 0');
            ɵɵproperty('borderRadius', 10);
            ɵɵproperty('visibility', 'visible');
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

    const app = bootstrapNsAngular(LegacyPageComponent, kernel, {
      viewport: { width: 360, height: 640 },
      onNodeClickableChange(id, isClickable) {
        clickable.set(id, isClickable);
      },
    });

    const page = app.root.children[0]!;
    const actionBar = page.children[0]!;
    const scrollView = page.children[1]!;
    const stack = scrollView.children[0]!;
    const label = stack.children[0]!;
    const button = stack.children[1]!;

    // Verify opcodes
    expect(createdOpcodes.get(page.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(actionBar.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(scrollView.id)).toBe(WidgetOpcode.SCROLL);
    expect(createdOpcodes.get(stack.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(label.id)).toBe(WidgetOpcode.TEXT);
    expect(createdOpcodes.get(button.id)).toBe(WidgetOpcode.BUTTON);

    // Verify vertical StackLayout geometry (label above button with padding & margin)
    const labelRect = kernel.getBoundingClientRect(label.id);
    const buttonRect = kernel.getBoundingClientRect(button.id);
    expect(labelRect).toEqual({ x: 16, y: 12, width: 328, height: 30 });
    expect(buttonRect).toEqual({ x: 16, y: 50, width: 328, height: 44 });

    // Verify legacy attributes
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

    // Verify tap & click bidirectional event dispatch + clickability
    expect(clickable.get(button.id)).toBe(true);
    expect(app.dispatchNodeEvent(button.id, 'tap')).toBe(true);
    expect(texts.get(label.id)).toBe('Tapped 1');
    expect(app.dispatchNodeEvent(button.id, 'click')).toBe(true);
    expect(texts.get(label.id)).toBe('Tapped 2');

    app.destroy();
    kernel.destroy();
  });

  it('maps GridLayout, FlexboxLayout, WrapLayout, DockLayout, AbsoluteLayout, ContentView, StackLayout orientation, and all legacy primitives (PascalCase & kebab-case)', () => {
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

    const factory = new NsAngularRendererFactory(kernel);
    const r = factory.createRenderer(null, null);

    factory.begin();
    const root = r.createElement('ContentView');
    kernel.setRoot(root.id);
    factory.setViewport(root.id, 300, 600);

    // 1. Horizontal StackLayout
    const hStack = r.createElement('StackLayout');
    r.setAttribute(hStack, 'orientation', 'horizontal');
    r.setAttribute(hStack, 'height', '40');
    const s1 = r.createElement('Label');
    r.setAttribute(s1, 'width', '80');
    r.setAttribute(s1, 'height', '40');
    const s2 = r.createElement('Label');
    r.setAttribute(s2, 'width', '90');
    r.setAttribute(s2, 'height', '40');
    r.appendChild(hStack, s1);
    r.appendChild(hStack, s2);
    r.appendChild(root, hStack);

    // 2. FlexboxLayout (default row)
    const flex = r.createElement('FlexboxLayout');
    r.setAttribute(flex, 'justifyContent', 'space-between');
    r.setAttribute(flex, 'height', '50');
    const f1 = r.createElement('Label');
    r.setAttribute(f1, 'width', '60');
    r.setAttribute(f1, 'height', '30');
    const f2 = r.createElement('Label');
    r.setAttribute(f2, 'width', '60');
    r.setAttribute(f2, 'height', '30');
    r.appendChild(flex, f1);
    r.appendChild(flex, f2);
    r.appendChild(root, flex);

    // 3. GridLayout with rows & columns + child row/col/span
    const grid = r.createElement('GridLayout');
    r.setAttribute(grid, 'columns', '100, *, *');
    r.setAttribute(grid, 'rows', 'auto, *, 2*');
    r.setAttribute(grid, 'height', '100');
    const g1 = r.createElement('Label');
    r.setAttribute(g1, 'row', '0');
    r.setAttribute(g1, 'col', '0');
    r.setAttribute(g1, 'height', '40');
    const g2 = r.createElement('Label');
    r.setAttribute(g2, 'row', '0');
    r.setAttribute(g2, 'col', '1');
    r.setAttribute(g2, 'colSpan', '2');
    r.setAttribute(g2, 'height', '40');
    const g3 = r.createElement('Label');
    r.setAttribute(g3, 'height', '40');
    r.appendChild(grid, g1);
    r.appendChild(grid, g2);
    r.appendChild(grid, g3);
    r.appendChild(root, grid);

    // 4. WrapLayout (wraps onto second row)
    const wrap = r.createElement('wrap-layout');
    r.setAttribute(wrap, 'height', '100');
    const w1 = r.createElement('Label');
    r.setAttribute(w1, 'width', '180');
    r.setAttribute(w1, 'height', '30');
    const w2 = r.createElement('Label');
    r.setAttribute(w2, 'width', '180');
    r.setAttribute(w2, 'height', '30');
    r.appendChild(wrap, w1);
    r.appendChild(wrap, w2);
    r.appendChild(root, wrap);

    // 5. AbsoluteLayout with left/top child
    const abs = r.createElement('AbsoluteLayout');
    r.setAttribute(abs, 'height', '80');
    const pinned = r.createElement('Image');
    r.setAttribute(pinned, 'src', 'res://icon');
    r.setAttribute(pinned, 'left', '25');
    r.setAttribute(pinned, 'top', '15');
    r.setAttribute(pinned, 'width', '40');
    r.setAttribute(pinned, 'height', '40');
    r.appendChild(abs, pinned);
    r.appendChild(root, abs);

    // 6. DockLayout + remaining primitives & kebab-case + visibility="collapse"
    const dock = r.createElement('DockLayout');
    const scrollH = r.createElement('scroll-view');
    r.setAttribute(scrollH, 'orientation', 'horizontal');
    const textField = r.createElement('TextField');
    const textView = r.createElement('TextView');
    const textViewKebab = r.createElement('text-view');
    const sw = r.createElement('Switch');
    const slider = r.createElement('Slider');
    r.setAttribute(slider, 'visibility', 'collapse');
    r.appendChild(dock, scrollH);
    r.appendChild(dock, textField);
    r.appendChild(dock, textView);
    r.appendChild(dock, textViewKebab);
    r.appendChild(dock, sw);
    r.appendChild(dock, slider);
    r.appendChild(root, dock);

    factory.end();

    // Horizontal StackLayout rects
    expect(kernel.getBoundingClientRect(s1.id)).toEqual({ x: 0, y: 0, width: 80, height: 40 });
    expect(kernel.getBoundingClientRect(s2.id)).toEqual({ x: 80, y: 0, width: 90, height: 40 });

    // FlexboxLayout default row + space-between rects
    expect(kernel.getBoundingClientRect(f1.id).x).toBe(0);
    expect(kernel.getBoundingClientRect(f2.id).x).toBe(240);

    // GridLayout tracks + computed column rects (100px, 100px, 100px)
    expect(viewStrings.get(`${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe(
      '100px 1fr 1fr',
    );
    expect(viewStrings.get(`${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS}`)).toBe(
      'auto 1fr 2fr',
    );
    expect(viewStrings.get(`${g1.id}:${MASON_VIEW_STYLE_PROPS.GRID_ROW}`)).toBe('1');
    expect(viewStrings.get(`${g1.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('1');
    expect(viewStrings.get(`${g2.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('2 / span 2');
    expect(kernel.getBoundingClientRect(g1.id)).toEqual({ x: 0, y: 0, width: 100, height: 40 });
    expect(kernel.getBoundingClientRect(g2.id)).toEqual({ x: 100, y: 0, width: 100, height: 40 });
    expect(kernel.getBoundingClientRect(g3.id)).toEqual({ x: 200, y: 0, width: 100, height: 40 });

    // WrapLayout wraps w2 onto second line
    expect(kernel.getBoundingClientRect(w1.id)).toEqual({ x: 0, y: 0, width: 180, height: 30 });
    expect(kernel.getBoundingClientRect(w2.id)).toEqual({ x: 0, y: 30, width: 180, height: 30 });

    // AbsoluteLayout positions child at (25, 15)
    expect(kernel.getBoundingClientRect(pinned.id)).toEqual({ x: 25, y: 15, width: 40, height: 40 });
    expect(imageSrcs.get(pinned.id)).toBe('res://icon');

    // Primitives & scroll orientation & collapse visibility
    expect(dock.opcode).toBe(WidgetOpcode.VIEW);
    expect(scrollH.opcode).toBe(WidgetOpcode.SCROLL);
    expect(scrollProps.get(`${scrollH.id}:1`)).toBe(1); // horizontal
    expect(textField.opcode).toBe(WidgetOpcode.INPUT);
    expect(textView.opcode).toBe(WidgetOpcode.INPUT);
    expect(textViewKebab.opcode).toBe(WidgetOpcode.INPUT);
    expect(sw.opcode).toBe(WidgetOpcode.SWITCH);
    expect(slider.opcode).toBe(WidgetOpcode.SLIDER);
    expect(hostVis.get(slider.id)).toBe(HostVisibility.COLLAPSED);

    kernel.destroy();
  });

  it('incurs zero extra SAB layout commands when using standard @ns-experiment / HTML tags', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const factory = new NsAngularRendererFactory(kernel);
    const r = factory.createRenderer(null, null);

    r.createElement('ns-view');
    r.createElement('ns-text');
    r.createElement('div');

    // Only 3 CREATE_NODE commands queued — zero default layout style commands!
    const reader = CommandRingReader.attach(kernel.ring.buffer);
    const cmds: DecodedCommand[] = [];
    reader.drain((c) => cmds.push(c));
    expect(cmds).toHaveLength(3);
    expect(cmds.every((c) => c.opcode === Opcode.CREATE_NODE)).toBe(true);

    // By contrast, WrapLayout emits CREATE_NODE + DISPLAY + FLEX_DIRECTION + FLEX_WRAP
    r.createElement('WrapLayout');
    const wrapCmds: DecodedCommand[] = [];
    reader.drain((c) => wrapCmds.push(c));
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.DISPLAY && c.arg0 === DisplayMode.FLEX)).toBe(true);
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.FLEX_DIRECTION && c.arg0 === FlexDirection.ROW)).toBe(true);
    expect(wrapCmds.some((c) => c.opcode === Opcode.LAYOUT_SET_I32 && c.propId === StyleProp.FLEX_WRAP && c.arg0 === FlexWrap.WRAP)).toBe(true);

    kernel.destroy();
  });
});
