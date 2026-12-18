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
  NsXmlElement,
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

interface MockAndroidHarness {
  readonly bridge: AndroidRuntimeBridge;
  readonly created: Map<number, number>;
  readonly frames: Map<number, { x: number; y: number; w: number; h: number }>;
  readonly strings: Map<string, string>;
  readonly a11yStrings: Map<string, string>;
  readonly clickable: Map<number, boolean>;
  readonly logs: string[];
  uiListener: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent?(nodeId: number, eventName: string, value: string): void;
  } | null;
  viewportListener: { onViewportChanged(w: number, h: number): void } | null;
  backListener: { run(): void } | null;
  tap(nodeId: number): void;
  pressBack(): boolean;
  resize(widthDp: number, heightDp: number): void;
}

function createMockAndroidHarness(widthDp = 412, heightDp = 860): MockAndroidHarness {
  const created = new Map<number, number>();
  const frames = new Map<number, { x: number; y: number; w: number; h: number }>();
  const strings = new Map<string, string>();
  const a11yStrings = new Map<string, string>();
  const clickable = new Map<number, boolean>();
  const logs: string[] = [];

  const harness: MockAndroidHarness = {
    created,
    frames,
    strings,
    a11yStrings,
    clickable,
    logs,
    uiListener: null,
    viewportListener: null,
    backListener: null,
    tap(nodeId: number) {
      if (!clickable.get(nodeId)) {
        throw new Error(`Node ${nodeId} is not marked clickable via setNodeClickable`);
      }
      harness.uiListener?.onNodeEvent(nodeId, 'tap');
    },
    pressBack() {
      if (!harness.backListener) return false;
      harness.backListener.run();
      return true;
    },
    resize(w: number, h: number) {
      harness.viewportListener?.onViewportChanged(w, h);
    },
    bridge: {
      installNapiBindings: () => true,
      attachRootContainer: () => ({}),
      setRootNodeId: () => {},
      createView(nodeId, widgetOpcode) {
        created.set(nodeId, widgetOpcode);
      },
      destroyView(nodeId) {
        created.delete(nodeId);
        frames.delete(nodeId);
        clickable.delete(nodeId);
      },
      attachChild: () => {},
      detachChild: () => {},
      applyFrame(nodeId, x, y, width, height) {
        frames.set(nodeId, { x, y, w: width, h: height });
      },
      dispatchHostOp: () => {},
      dispatchHostOpStr(opcode, propId, nodeId, value) {
        if (opcode === Opcode.HOST_SET_A11Y_STR) {
          a11yStrings.set(`${nodeId}:${propId}`, value);
        }
      },
      onWidgetProp: () => {},
      onWidgetStringPropStr(opcode, nodeId, propId, value) {
        strings.set(`${opcode}:${nodeId}:${propId}`, value);
      },
      verifyRenderedTree() {
        let hasView = false;
        let hasText = false;
        let hasImage = false;
        for (const [id, opcode] of created.entries()) {
          const rect = frames.get(id);
          if (!rect || rect.w <= 0 || rect.h <= 0) continue;
          if (opcode === WidgetOpcode.VIEW || opcode === OP_WIDGET_SCROLL) hasView = true;
          if (opcode === WidgetOpcode.TEXT || opcode === OP_WIDGET_BUTTON) hasText = true;
          if (opcode === WidgetOpcode.IMAGE) hasImage = true;
        }
        return hasView && hasText && (hasImage || created.size > 3);
      },
      snapshotStateJson() {
        const nodes = [...created.entries()].map(([id, opcode]) => ({
          id,
          opcode: `0x${opcode.toString(16).toUpperCase()}`,
          text:
            strings.get(`${WidgetOpcode.TEXT}:${id}:1`) ??
            strings.get(`${OP_WIDGET_BUTTON}:${id}:1`) ??
            null,
          src: strings.get(`${WidgetOpcode.IMAGE}:${id}:1`) ?? null,
        }));
        return JSON.stringify({ nodeCount: created.size, nodes });
      },
      emitVerificationLog(tag = VERIFY_TAG) {
        logs.push(`[${tag}] PASS native_render_tree nodes=${created.size}`);
      },
      getDensity: () => 2.625,
      getViewportWidthDp: () => widthDp,
      getViewportHeightDp: () => heightDp,
      setViewportListener(listener) {
        harness.viewportListener =
          (listener as { onViewportChanged(w: number, h: number): void } | null) ?? null;
      },
      setUiEventListener(listener) {
        harness.uiListener =
          (listener as {
            onNodeEvent(nodeId: number, eventName: string): void;
            onNodeValueEvent?(nodeId: number, eventName: string, value: string): void;
          } | null) ?? null;
      },
      setNodeClickable(nodeId, isClickable) {
        clickable.set(nodeId, isClickable);
      },
      setBackPressListener(listener) {
        harness.backListener = (listener as { run(): void } | null) ?? null;
      },
      dispatchBackPressed() {
        return harness.pressBack();
      },
    },
  };

  return harness;
}

/** Finds the nearest clickable element whose subtree contains text matching `matcher`. */
function findClickableByText(root: NsXmlElement, matcher: string | RegExp): NsXmlElement | null {
  const matchesText = (node: NsXmlElement): boolean => {
    if (typeof matcher === 'string') {
      if (node.text.includes(matcher)) return true;
    } else if (matcher.test(node.text)) {
      return true;
    }
    for (const child of node.children) {
      if (matchesText(child)) return true;
    }
    return false;
  };

  const walk = (node: NsXmlElement): NsXmlElement | null => {
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    const isClickable =
      (node.listeners.get('tap')?.size ?? 0) > 0 ||
      (node.listeners.get('click')?.size ?? 0) > 0;
    if (isClickable && matchesText(node)) {
      return node;
    }
    return null;
  };
  return walk(root);
}

function collectAllTexts(root: NsXmlElement): string[] {
  const out: string[] = [];
  const walk = (node: NsXmlElement): void => {
    if (
      (node.opcode === WidgetOpcode.TEXT || node.opcode === OP_WIDGET_BUTTON) &&
      node.text
    ) {
      out.push(node.text);
    }
    for (const child of node.children) {
      walk(child);
    }
  };
  walk(root);
  return out;
}

function assertAllVisibleTextsHavePositiveBounds(
  mock: MockAndroidHarness,
  screenName: string,
  allowZeroCount = 0,
): void {
  const zeroTexts: Array<{ id: number; opcode: number; text: string | undefined; rect: unknown }> = [];
  for (const [id, opcode] of mock.created.entries()) {
    if (opcode !== WidgetOpcode.TEXT && opcode !== OP_WIDGET_BUTTON) continue;
    const rect = mock.frames.get(id);
    if (!rect || rect.w <= 0 || rect.h <= 0) {
      zeroTexts.push({
        id,
        opcode,
        text: mock.strings.get(`${opcode}:${id}:1`),
        rect,
      });
    }
  }
  expect(
    zeroTexts.length,
    `${screenName} had zero-sized text/button nodes: ${JSON.stringify(zeroTexts)}`,
  ).toBeLessThanOrEqual(allowZeroCount);
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  await Promise.resolve();
}

describe('@ns-experiment/demo-xml (MasonKit NativeScript XML + CSS Grid + N-API)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('mounts MasonKit Home, navigates and interacts with all 9 demos, verifies positive bounds & Back navigation, with zero DOM globals', async () => {
    expect((globalThis as Record<string, unknown>)['window']).toBeUndefined();
    expect((globalThis as Record<string, unknown>)['document']).toBeUndefined();

    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'app-root' });
    await settle();

    // 1. Verify MasonKit Home Screen
    const homeTexts = collectAllTexts(host.root);
    expect(homeTexts.some((t) => t.includes('NativeScript XML'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('MasonKit'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Flexbox'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('CSS Grid'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Spacing'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Display & Opacity'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Typography & Borders'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('XML Bindings'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Controls & Dialogs'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Hacker News'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Layout Benchmark'))).toBe(true);

    expect([...mock.created.values()]).toContain(OP_WIDGET_SCROLL);
    expect([...mock.strings.values()]).toContain('res://ns_experiment_logo');
    expect([...mock.a11yStrings.values()]).toContain('hero-title');
    expect([...mock.a11yStrings.values()]).toContain('nav-flexbox');
    expect(host.getRect(host.root.id)).toEqual({ x: 0, y: 0, width: 412, height: 860 });
    expect(mock.backListener).toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Home');

    // Dynamic safe-area viewport resize
    mock.resize(393, 812);
    await settle();
    expect(host.getRect(host.root.id)).toEqual({ x: 0, y: 0, width: 393, height: 812 });
    expect(collectAllTexts(host.root).some((t) => t.includes('393×812'))).toBe(true);

    // 2. Flexbox demo
    mock.tap(findClickableByText(host.root, 'Flexbox')!.id);
    await settle();
    expect(mock.backListener).not.toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Flexbox');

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

    // Hardware Back returns to Home and clears back listener
    expect(mock.pressBack()).toBe(true);
    await settle();
    expect(mock.backListener).toBeNull();
    expect(collectAllTexts(host.root).some((t) => t.includes('NativeScript XML'))).toBe(true);

    // 3. CSS Grid demo
    mock.tap(findClickableByText(host.root, 'CSS Grid')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'CSS Grid');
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
    mock.tap(findClickableByText(host.root, '80px 1fr 1fr')!.id);
    await settle();
    expect(
      collectAllTexts(host.root).some((t) => t.includes('grid-template-columns: 80px 1fr 1fr')),
    ).toBe(true);

    // Topbar ‹ Demos button returns Home
    mock.tap(findClickableByText(host.root, '‹ Demos')!.id);
    await settle();
    expect(mock.backListener).toBeNull();

    // 4. Spacing demo + live getRect() readout
    mock.tap(findClickableByText(host.root, 'Spacing')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Spacing');
    expect(collectAllTexts(host.root).some((t) => t.includes('Padding: 12 dp'))).toBe(true);
    mock.tap(findClickableByText(host.root, '+ 4')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Padding: 16 dp'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Padded Box: ('))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();

    // 5. Display & Opacity demo
    mock.tap(findClickableByText(host.root, 'Display & Opacity')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Display');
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

    // 6. Typography & Borders demo
    mock.tap(findClickableByText(host.root, 'Typography & Borders')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Typography');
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

    // 7. XML Bindings demo
    mock.tap(findClickableByText(host.root, 'XML Bindings')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Bindings');
    expect([...mock.created.values()]).toContain(OP_WIDGET_BUTTON);
    expect(collectAllTexts(host.root)).toContain('ODD');
    expect(collectAllTexts(host.root).some((t) => t.includes('Flush #'))).toBe(true);
    mock.tap(findClickableByText(host.root, '+10')!.id);
    await settle();
    expect(collectAllTexts(host.root)).toContain('11');
    expect(collectAllTexts(host.root)).toContain('22');
    mock.tap(findClickableByText(host.root, '+1')!.id);
    await settle();
    expect(collectAllTexts(host.root)).toContain('12');
    expect(collectAllTexts(host.root)).toContain('EVEN');
    mock.tap(findClickableByText(host.root, 'Reset')!.id);
    await settle();
    expect(collectAllTexts(host.root)).toContain('0');
    expect(mock.pressBack()).toBe(true);
    await settle();

    // 8. Controls & Dialogs demo: Input (0xA4), Switch (0xAB), Slider (0xAC), and all 4 Dialogs
    mock.tap(findClickableByText(host.root, 'Controls & Dialogs')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Controls');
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
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Alert dismissed (OK)')),
      ).toBe(true);

      mock.tap(findClickableByText(host.root, 'Confirm')!.id);
      await settle();
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Confirmed (true)')),
      ).toBe(true);

      mock.tap(findClickableByText(host.root, 'Prompt')!.id);
      await settle();
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Hello, PixelPro!')),
      ).toBe(true);

      mock.tap(findClickableByText(host.root, 'Action Sheet')!.id);
      await settle();
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Action chosen: Emerald')),
      ).toBe(true);
    } finally {
      setDialogAdapter(null);
    }

    mock.tap(findClickableByText(host.root, 'Pixel 7')!.id);
    mock.tap(findClickableByText(host.root, '75%')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Hello, Pixel 7!'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('75%'))).toBe(true);
    mock.tap(findClickableByText(host.root, 'Clear')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Hello, stranger!'))).toBe(true);

    expect(mock.pressBack()).toBe(true);
    await settle();

    // 9. Hacker News demo
    mock.tap(findClickableByText(host.root, 'Hacker News')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'HackerNews');
    mock.tap(findClickableByText(host.root, 'Points')!.id);
    await settle();
    const upvoteBtn = findClickableByText(host.root, '▲ 518');
    expect(upvoteBtn).not.toBeNull();
    mock.tap(upvoteBtn!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('▲ 519'))).toBe(true);
    mock.tap(findClickableByText(host.root, '211 comments')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('@ringbuf'))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();

    // 10. Layout Benchmark demo: 50 / 200 / 500 Nodes
    mock.tap(findClickableByText(host.root, 'Layout Benchmark')!.id);
    await settle();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Benchmark');
    expect(collectAllTexts(host.root).some((t) => t.includes('(50 nodes)'))).toBe(true);
    mock.tap(findClickableByText(host.root, '200 Nodes')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('(200 nodes)'))).toBe(true);
    mock.tap(findClickableByText(host.root, '500 Nodes')!.id);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('(500 nodes)'))).toBe(true);

    // Return home & destroy cleanly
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

    // Navigate to CSS Grid -> verify DisplayMode.GRID flushed through single-call N-API!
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

    // Regression check: <Scroll> must configure vertical overflow and stay bounded to viewport height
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
