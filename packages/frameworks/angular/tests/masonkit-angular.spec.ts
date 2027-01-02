import {
  ViewEncapsulation,
  signal,
  ɵɵadvance,
  ɵɵclassMap,
  ɵɵclassProp,
  ɵɵdefineComponent,
  ɵɵelement,
  ɵɵelementEnd,
  ɵɵelementStart,
  ɵɵstyleProp,
  ɵɵtext,
} from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  DisplayMode,
  FlexWrap,
  Opcode,
  StyleProp,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type DecodedCommand,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { installMasonKit, isMasonKitInstalled } from '@ns-experiment/layout-mason/angular';
import {
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_SCROLL,
  bootstrapNsAngular,
  clearGlobalStyles,
  createNsHostContext,
  getRegisteredElementOpcode,
  registerElement,
  registerGlobalStyles,
} from '../src/index.js';

describe('@ns-experiment/angular MasonKit integration, CSS classes, Grid props & single-call N-API', () => {
  it('installMasonKit() and registerElement() map semantic MasonKit HTML tags to kernel opcodes', () => {
    installMasonKit();
    expect(isMasonKitInstalled()).toBe(true);
    expect(getRegisteredElementOpcode('Scroll')).toBe(OP_WIDGET_SCROLL);
    expect(getRegisteredElementOpcode('main')).toBe(WidgetOpcode.VIEW);
    expect(getRegisteredElementOpcode('header')).toBe(WidgetOpcode.VIEW);
    expect(getRegisteredElementOpcode('section')).toBe(WidgetOpcode.VIEW);
    expect(getRegisteredElementOpcode('footer')).toBe(WidgetOpcode.VIEW);
    expect(getRegisteredElementOpcode('div')).toBe(WidgetOpcode.VIEW);
    expect(getRegisteredElementOpcode('span')).toBe(WidgetOpcode.TEXT);
    expect(getRegisteredElementOpcode('button')).toBe(OP_WIDGET_BUTTON);
    expect(getRegisteredElementOpcode('img')).toBe(WidgetOpcode.IMAGE);

    registerElement('CustomBadge', 0xab);
    expect(getRegisteredElementOpcode('CustomBadge')).toBe(0xab);
    expect(getRegisteredElementOpcode('custom-badge')).toBe(0xab);
  });

  it('compiles component CSS classes, :root vars, descendant rules, [class.*], and Grid/Shadow string props', () => {
    clearGlobalStyles();
    registerGlobalStyles(`
      :root { --accent: #6c5ce7; --ink: #1a1a2e; }
      .grid-box { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3); }
    `);

    const viewStrings = new Map<string, string>();
    const textColors = new Map<number, number>();
    const createdOpcodes = new Map<number, number>();
    const buttonTexts = new Map<number, string>();

    class StyledGridComponent {
      readonly dark = signal(false);

      static ɵfac = (): StyledGridComponent => new StyledGridComponent();

      static ɵcmp = ɵɵdefineComponent({
        type: StyledGridComponent,
        selectors: [['ns-styled-grid']],
        standalone: true,
        decls: 6,
        vars: 10,
        styles: [
          `
          .cell[_ngcontent-%COMP%] { height: 50; border-radius: 8; background-color: var(--accent); }
          .cell-label[_ngcontent-%COMP%] { color: #ffffff; font-size: 14; font-weight: bold; }
          .cell-dark[_ngcontent-%COMP%] .cell-label[_ngcontent-%COMP%] { color: var(--ink); }
          .wrap-row[_ngcontent-%COMP%] { display: flex; flex-direction: row; flex-wrap: wrap; overflow-y: scroll; }
          `,
        ],
        template: (rf: number, ctx: StyledGridComponent) => {
          if (rf & 1) {
            ɵɵelementStart(0, 'section');
            ɵɵelementStart(1, 'div');
            ɵɵelementStart(2, 'span');
            ɵɵtext(3, 'Cell 1');
            ɵɵelementEnd();
            ɵɵelementEnd();
            ɵɵelementStart(4, 'button');
            ɵɵtext(5, 'Click me');
            ɵɵelementEnd();
            ɵɵelementEnd();
          }
          if (rf & 2) {
            ɵɵclassMap('grid-box wrap-row');
            ɵɵadvance(1);
            ɵɵclassMap('cell');
            ɵɵclassProp('cell-dark', ctx.dark());
            ɵɵstyleProp('height', 64); // inline overrides class height: 50
            ɵɵadvance(1);
            ɵɵclassMap('cell-label');
          }
        },
        encapsulation: ViewEncapsulation.Emulated,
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
        dispatchOp() {},
      },
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, _arg0, _arg1, slab) => {
            if (slab) {
              viewStrings.set(`${id}:${propId}`, decodeSlabUtf8(slab));
            }
          },
        ],
        [
          WidgetOpcode.TEXT,
          (id, propId, arg0) => {
            if (propId === 3) {
              textColors.set(id, arg0);
            }
          },
        ],
        [
          OP_WIDGET_BUTTON,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              buttonTexts.set(id, decodeSlabUtf8(slab));
            }
          },
        ],
      ]),
    });

    const app = bootstrapNsAngular(StyledGridComponent, kernel, {
      viewport: { width: 360, height: 600 },
    });

    const section = app.root.children[0]!;
    const cell = section.children[0]!;
    const label = cell.children[0]!;
    const btn = section.children[1]!;

    expect(createdOpcodes.get(section.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(cell.id)).toBe(WidgetOpcode.VIEW);
    expect(createdOpcodes.get(label.id)).toBe(WidgetOpcode.TEXT);
    expect(createdOpcodes.get(btn.id)).toBe(OP_WIDGET_BUTTON);
    expect(buttonTexts.get(btn.id)).toBe('Click me');

    // Verify MasonKit universal string props aligned with #103
    expect(viewStrings.get(`${section.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe(
      'repeat(3, 1fr)',
    );
    expect(viewStrings.get(`${section.id}:${MASON_VIEW_STYLE_PROPS.BOX_SHADOW}`)).toBe(
      '0 4px 12px rgba(0, 0, 0, 0.3)',
    );
    expect(viewStrings.get(`${section.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`)).toBe('scroll');

    // Inline style [style.height]=64 wins over .cell { height: 50 }
    expect(kernel.getBoundingClientRect(cell.id).height).toBe(64);
    // Initial .cell-label color is #ffffff
    expect(textColors.get(label.id)).toBe(0xffffffff);

    // Toggle [class.cell-dark]="true" -> descendant selector `.cell-dark .cell-label` resolves var(--ink) = #1a1a2e!
    app.instance.dark.set(true);
    app.tick();
    expect(textColors.get(label.id)).toBe(0x1a1a2eff);

    app.destroy();
    kernel.destroy();
    clearGlobalStyles();
  });

  it('normalizes Angular 22 emulated --%NS% CSS variables and [_nghost-%COMP%] host selectors', () => {
    const hostBg: number[] = [];
    const chipBg: number[] = [];
    const chipColor: number[] = [];

    class EmulatedVarsComponent {
      static ɵfac = (): EmulatedVarsComponent => new EmulatedVarsComponent();

      static ɵcmp = ɵɵdefineComponent({
        type: EmulatedVarsComponent,
        selectors: [['ns-emulated-vars']],
        standalone: true,
        decls: 3,
        vars: 4,
        styles: [
          `
          [_ngcontent-%COMP%]:root {
            --%NS%canvas: #0f172a;
            --%NS%purple: #6c5ce7;
            --%NS%muted: #94a3b8;
          }
          [_nghost-%COMP%] {
            background-color: var(--%NS%canvas);
          }
          .chip[_ngcontent-%COMP%] {
            background-color: var(--%NS%purple);
            height: 38;
          }
          .chip-label[_ngcontent-%COMP%] {
            color: var(--%NS%muted);
            height: 22;
          }
          `,
        ],
        template: (rf: number) => {
          if (rf & 1) {
            ɵɵelementStart(0, 'div');
            ɵɵelementStart(1, 'span');
            ɵɵtext(2, 'Row');
            ɵɵelementEnd();
            ɵɵelementEnd();
          }
          if (rf & 2) {
            ɵɵclassMap('chip');
            ɵɵadvance(1);
            ɵɵclassMap('chip-label');
          }
        },
        encapsulation: ViewEncapsulation.Emulated,
      });
    }

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView() {},
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp(opcode, nodeId, _propId, arg0) {
          if (opcode === Opcode.HOST_SET_BG_COLOR) {
            if (nodeId === 1) hostBg.push(arg0);
            else chipBg.push(arg0);
          }
        },
      },
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (_id, propId, arg0) => {
            if (propId === 3) chipColor.push(arg0);
          },
        ],
      ]),
    });

    const app = bootstrapNsAngular(EmulatedVarsComponent, kernel, {
      viewport: { width: 360, height: 600 },
    });

    expect(hostBg).toContain(0x0f172aff);
    expect(chipBg).toContain(0x6c5ce7ff);
    expect(chipColor).toContain(0x94a3b8ff);

    app.destroy();
    kernel.destroy();
  });

  it('drives Android UI through ONE single C11 N-API ns_kernel_flush() call per frame when __nsExperimentNativeKernel is present', () => {
    let createUiCalls = 0;
    let flushCalls = 0;
    let totalCommandsDrained = 0;
    const seenOpcodes: number[] = [];
    const seenDisplayModes: number[] = [];
    const seenFlexWraps: number[] = [];

    const mockNapiAddon: NativeKernelAddon = {
      ns_kernel_create: () => ({ id: 'offscreen' }),
      ns_kernel_create_ui: () => {
        createUiCalls++;
        return { id: 'ui' };
      },
      ns_kernel_destroy: () => {},
      ns_kernel_flush: (_handle, buf) => {
        flushCalls++;
        const sab = buf instanceof SharedArrayBuffer ? buf : (buf.buffer as SharedArrayBuffer);
        const reader = CommandRingReader.attach(sab);
        const count = reader.drain((cmd: DecodedCommand) => {
          seenOpcodes.push(cmd.opcode);
          if (cmd.opcode === Opcode.LAYOUT_SET_I32 && cmd.propId === StyleProp.DISPLAY) {
            seenDisplayModes.push(cmd.arg0);
          }
          if (cmd.opcode === Opcode.LAYOUT_SET_I32 && cmd.propId === StyleProp.FLEX_WRAP) {
            seenFlexWraps.push(cmd.arg0);
          }
        });
        totalCommandsDrained += count;
        return count;
      },
      ns_kernel_get_rect: (_handle, _nodeId, out) => {
        if (out) {
          out[0] = 0;
          out[1] = 0;
          out[2] = 412;
          out[3] = 860;
          return out;
        }
        return { x: 0, y: 0, width: 412, height: 860 };
      },
    };

    const ctx = createNsHostContext({
      nativeAddon: mockNapiAddon,
      viewport: { width: 412, height: 860 },
    });

    expect(ctx.isNativeNapiBackend).toBe(true);
    expect(createUiCalls).toBe(1);
    expect(flushCalls).toBe(0);

    // Queue multiple DOM mutations -> ZERO N-API calls during change detection!
    const grid = ctx.renderer.createElement('section');
    ctx.renderer.setStyle(grid, 'display', 'grid');
    ctx.renderer.setStyle(grid, 'flex-wrap', 'wrap');
    ctx.renderer.setStyle(grid, 'grid-template-columns', 'repeat(3, 1fr)');
    ctx.renderer.appendChild(ctx.root, grid);
    for (let i = 0; i < 6; i++) {
      const cell = ctx.renderer.createElement('div');
      ctx.renderer.appendChild(grid, cell);
    }

    expect(flushCalls).toBe(0);

    // ONE single flush call at RendererFactory2.end() drains the ENTIRE batch!
    const drained = ctx.factory.end();
    expect(flushCalls).toBe(1);
    expect(drained).toBeGreaterThanOrEqual(20);
    expect(totalCommandsDrained).toBe(drained);
    expect(seenDisplayModes).toContain(DisplayMode.GRID);
    expect(seenFlexWraps).toContain(FlexWrap.WRAP);
    expect(ctx.lastFlushMs).toBeGreaterThanOrEqual(0);

    ctx.destroy();
  });
});
