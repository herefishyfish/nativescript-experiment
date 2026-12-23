import { beforeEach, describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  DisplayMode,
  Opcode,
  StyleProp,
  WidgetOpcode,
  toNodeId,
  type DecodedCommand,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import {
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  createNsXmlHostContext,
  runNativeScriptXmlApp,
  setDialogAdapter,
  type AndroidRuntimeBridge,
} from '@ns-experiment/xml';
import { VERIFY_TAG, registerAllXmlModules } from '../src/app.js';
import {
  collectAllTexts,
  createMockAndroidHarness,
  findClickableByText,
  findNodeIdByTestId,
  settle,
} from './harness.js';

describe('@ns-experiment/demo-xml (End-to-end Home navigation, controls, N-API & bootstrap regression)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('navigates from Home through all original 9 demos with Back navigation & full widget interaction', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'app-root' });
    await settle();

    expect([...mock.created.values()]).toContain(OP_WIDGET_SCROLL);
    expect([...mock.strings.values()]).toContain('res://ns_experiment_logo');
    expect([...mock.a11yStrings.values()]).toContain('hero-title');
    expect(host.getRect(host.root.id)).toEqual({ x: 0, y: 0, width: 412, height: 860 });
    expect(mock.backListener).toBeNull();

    // Dynamic safe-area viewport resize
    mock.resize(393, 812);
    await settle();
    expect(host.getRect(host.root.id)).toEqual({ x: 0, y: 0, width: 393, height: 812 });
    expect(collectAllTexts(host.root).some((t) => t.includes('393×812'))).toBe(true);

    // Flexbox
    mock.tap(findNodeIdByTestId(mock, 'nav-flexbox')!);
    await settle();
    expect(mock.backListener).not.toBeNull();
    mock.tap(findClickableByText(host.root, 'Column')!.id);
    mock.tap(findClickableByText(host.root, 'Between')!.id);
    mock.tap(findClickableByText(host.root, 'Stretch')!.id);
    mock.tap(findClickableByText(host.root, '16 dp')!.id);
    await settle();
    expect(
      collectAllTexts(host.root).some(
        (t) =>
          t.includes('flex-direction: column') &&
          t.includes('space-between') &&
          t.includes('stretch') &&
          t.includes('16dp'),
      ),
    ).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();
    expect(mock.backListener).toBeNull();

    // CSS Grid
    mock.tap(findNodeIdByTestId(mock, 'nav-grid')!);
    await settle();
    expect(
      [...mock.strings.entries()].some(
        ([k, v]) =>
          k.endsWith(`:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`) &&
          v === 'repeat(3, 1fr)',
      ),
    ).toBe(true);
    mock.tap(findClickableByText(host.root, '1fr 2fr')!.id);
    mock.tap(findClickableByText(host.root, '12 dp')!.id);
    await settle();
    expect(
      collectAllTexts(host.root).some(
        (t) => t.includes('grid-template-columns: 1fr 2fr') && t.includes('gap: 12dp'),
      ),
    ).toBe(true);
    mock.tap(findClickableByText(host.root, '‹ Demos')!.id);
    await settle();
    expect(mock.backListener).toBeNull();

    // Spacing
    mock.tap(findNodeIdByTestId(mock, 'nav-spacing')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Padding: 12 dp'))).toBe(true);
    mock.tap(findClickableByText(host.root, '+ 4')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Padding: 16 dp'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Padded Box: ('))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();

    // Display & Opacity
    mock.tap(findNodeIdByTestId(mock, 'nav-display')!);
    await settle();
    mock.tap(findClickableByText(host.root, 'Box A Opacity')!.id);
    mock.tap(findClickableByText(host.root, 'Box B Display')!.id);
    mock.tap(findClickableByText(host.root, 'Box C Visibility')!.id);
    await settle();
    const displayTexts = collectAllTexts(host.root);
    expect(displayTexts.some((t) => t.includes('A opacity: 0.60'))).toBe(true);
    expect(displayTexts.some((t) => t.includes('B display: none'))).toBe(true);
    expect(displayTexts.some((t) => t.includes('C visibility: hidden'))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();

    // Typography
    mock.tap(findNodeIdByTestId(mock, 'nav-typography')!);
    await settle();
    mock.tap(findClickableByText(host.root, '26sp')!.id);
    mock.tap(findClickableByText(host.root, 'Right')!.id);
    mock.tap(findClickableByText(host.root, '28 dp')!.id);
    mock.tap(findClickableByText(host.root, 'Pink')!.id);
    await settle();
    expect(
      collectAllTexts(host.root).some(
        (t) => t.includes('26sp') && t.includes('right') && t.includes('radius 28dp'),
      ),
    ).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();

    // Bindings
    mock.tap(findNodeIdByTestId(mock, 'nav-bindings')!);
    await settle();
    expect([...mock.created.values()]).toContain(OP_WIDGET_BUTTON);
    expect(collectAllTexts(host.root)).toContain('ODD');
    mock.tap(findClickableByText(host.root, '+10')!.id);
    await settle();
    expect(collectAllTexts(host.root)).toContain('11');
    expect(collectAllTexts(host.root)).toContain('22');
    mock.tap(findClickableByText(host.root, '+1')!.id);
    await settle();
    expect(collectAllTexts(host.root)).toContain('EVEN');
    mock.tap(findClickableByText(host.root, 'Reset')!.id);
    await settle();
    expect(collectAllTexts(host.root)).toContain('0');
    expect(mock.pressBack()).toBe(true);
    await settle();

    // Controls & Dialogs
    mock.tap(findNodeIdByTestId(mock, 'nav-controls')!);
    await settle();
    const createdOpcodes = [...mock.created.values()];
    expect(createdOpcodes).toContain(OP_WIDGET_INPUT);
    expect(createdOpcodes).toContain(OP_WIDGET_SWITCH);
    expect(createdOpcodes).toContain(OP_WIDGET_SLIDER);

    const inputEntry = [...mock.created.entries()].find(([, op]) => op === OP_WIDGET_INPUT)!;
    const switchEntry = [...mock.created.entries()].find(([, op]) => op === OP_WIDGET_SWITCH)!;
    const sliderEntry = [...mock.created.entries()].find(([, op]) => op === OP_WIDGET_SLIDER)!;

    mock.uiListener?.onNodeValueEvent?.(inputEntry[0], 'textChange', 'Dylan');
    mock.uiListener?.onNodeValueEvent?.(switchEntry[0], 'checkedChange', 'true');
    mock.uiListener?.onNodeValueEvent?.(sliderEntry[0], 'valueChange', '90');
    await settle();
    const controlTexts = collectAllTexts(host.root);
    expect(controlTexts.some((t) => t.includes('Hello, Dylan!'))).toBe(true);
    expect(controlTexts.some((t) => t.includes('Password mask: ON'))).toBe(true);
    expect(controlTexts.some((t) => t.includes('90%'))).toBe(true);

    setDialogAdapter({
      async alert() {},
      async confirm() {
        return true;
      },
      async prompt() {
        return { result: true, text: 'PixelPro' };
      },
      async action() {
        return 'Emerald';
      },
    });
    try {
      mock.tap(findClickableByText(host.root, 'Alert')!.id);
      await settle();
      expect(collectAllTexts(host.root).some((t) => t.includes('Alert dismissed (OK)'))).toBe(true);
      mock.tap(findClickableByText(host.root, 'Confirm')!.id);
      await settle();
      expect(collectAllTexts(host.root).some((t) => t.includes('Confirmed (true)'))).toBe(true);
      mock.tap(findClickableByText(host.root, 'Prompt')!.id);
      await settle();
      expect(collectAllTexts(host.root).some((t) => t.includes('Hello, PixelPro!'))).toBe(true);
      mock.tap(findClickableByText(host.root, 'Action Sheet')!.id);
      await settle();
      expect(collectAllTexts(host.root).some((t) => t.includes('Action chosen: Emerald'))).toBe(
        true,
      );
    } finally {
      setDialogAdapter(null);
    }
    expect(mock.pressBack()).toBe(true);
    await settle();

    // Hacker News
    mock.tap(findNodeIdByTestId(mock, 'nav-hn')!);
    await settle();
    mock.tap(findClickableByText(host.root, 'Points')!.id);
    await settle();
    mock.tap(findClickableByText(host.root, '▲ 518')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('▲ 519'))).toBe(true);
    mock.tap(findClickableByText(host.root, '211 comments')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('@ringbuf'))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();

    // Layout Benchmark
    mock.tap(findNodeIdByTestId(mock, 'nav-bench')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('(50 nodes)'))).toBe(true);
    mock.tap(findClickableByText(host.root, '200 Nodes')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('(200 nodes)'))).toBe(true);
    mock.tap(findClickableByText(host.root, '500 Nodes')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('(500 nodes)'))).toBe(true);

    expect(mock.pressBack()).toBe(true);
    await settle();
    host.destroy();
    expect(mock.created.size).toBe(0);
  });

  it('boots via single-call C11 N-API ns_kernel_flush() with ZERO JS->Java view/style bridge calls', async () => {
    let jsBridgeViewCalls = 0;
    let napiCreateUiCalls = 0;
    let napiFlushCalls = 0;
    let napiTotalDrained = 0;
    const seenDisplayModes = new Set<number>();

    const mock = createMockAndroidHarness(412, 860);
    const trackedBridge: AndroidRuntimeBridge = {
      ...mock.bridge,
      createView() {
        jsBridgeViewCalls++;
      },
      verifyRenderedTree: () => true,
    };

    const mockNapiAddon: NativeKernelAddon = {
      ns_kernel_create: () => ({ mode: 'offscreen' }),
      ns_kernel_create_ui: () => {
        napiCreateUiCalls++;
        return { mode: 'ui' };
      },
      ns_kernel_destroy: () => {},
      ns_kernel_flush: (handle, buf) => {
        const sab = buf instanceof SharedArrayBuffer ? buf : (buf.buffer as SharedArrayBuffer);
        const reader = CommandRingReader.attach(sab);
        const drained = reader.drain((cmd: DecodedCommand) => {
          if (cmd.opcode === Opcode.LAYOUT_SET_I32 && cmd.propId === StyleProp.DISPLAY) {
            seenDisplayModes.add(cmd.arg0);
          }
        });
        if ((handle as { mode: string }).mode === 'ui') {
          napiFlushCalls++;
          napiTotalDrained += drained;
        }
        return drained;
      },
      ns_kernel_get_rect: (_handle, _nodeId, out) => {
        if (out) {
          out[0] = 0;
          out[1] = 0;
          out[2] = 360;
          out[3] = 640;
          return out;
        }
        return { x: 0, y: 0, width: 360, height: 640 };
      },
    };

    const host = createNsXmlHostContext({
      androidRuntime: trackedBridge,
      nativeAddon: mockNapiAddon,
    });
    expect(host.isNativeNapiBackend).toBe(true);
    expect(napiCreateUiCalls).toBe(1);

    host.mount({ moduleName: 'app-root' });
    await settle();

    mock.tap(findClickableByText(host.root, 'CSS Grid')!.id);
    await settle();

    expect(jsBridgeViewCalls).toBe(0);
    expect(napiFlushCalls).toBeGreaterThanOrEqual(2);
    expect(napiTotalDrained).toBeGreaterThan(100);
    expect(seenDisplayModes.has(DisplayMode.GRID)).toBe(true);

    host.destroy();
  });

  it('boots cleanly via runNativeScriptXmlApp(), emits Android verification logs, and keeps ScrollView vertically bounded', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = runNativeScriptXmlApp(
      { moduleName: 'app-root' },
      { androidRuntime: mock.bridge },
    );

    expect(host).not.toBeNull();
    expect(mock.logs.length).toBe(1);
    expect(mock.logs[0]).toContain(VERIFY_TAG);
    expect(mock.created.size).toBeGreaterThan(10);
    expect(mock.bridge.verifyRenderedTree()).toBe(true);

    const anyClickableId = [...mock.clickable.entries()].find(([, v]) => v)?.[0];
    expect(anyClickableId).toBeDefined();
    expect(toNodeId(anyClickableId!)).toBeGreaterThan(0);

    const scrollEntry = [...mock.created.entries()].find(([, op]) => op === OP_WIDGET_SCROLL);
    expect(scrollEntry).toBeDefined();
    const scrollId = scrollEntry![0];
    expect(
      mock.strings.get(`${WidgetOpcode.VIEW}:${scrollId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`),
    ).toBe('scroll');
    expect(
      mock.strings.get(`${WidgetOpcode.VIEW}:${scrollId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`),
    ).toBe('hidden');
    const scrollRect = mock.frames.get(scrollId);
    expect(scrollRect).toBeDefined();
    expect(scrollRect!.h).toBeGreaterThan(0);
    expect(scrollRect!.h).toBeLessThanOrEqual(860);

    host!.destroy();
  });
});
