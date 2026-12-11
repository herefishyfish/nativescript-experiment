import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import {
  A11yProp,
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
  VERIFY_TAG,
  createNsReactHostContext,
  runNativeScriptReactApp,
  setDialogAdapter,
  type AndroidRuntimeBridge,
  type NsReactHostContext,
  type NsReactInstance,
} from '@ns-experiment/react';
import { App } from '../src/app.js';

interface MockAndroidHarness {
  readonly bridge: AndroidRuntimeBridge;
  readonly created: Map<number, number>;
  readonly frames: Map<number, { x: number; y: number; w: number; h: number }>;
  readonly strings: Map<string, string>;
  readonly hostI32: Map<string, number>;
  readonly hostStr: Map<string, string>;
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
  const hostI32 = new Map<string, number>();
  const hostStr = new Map<string, string>();
  const clickable = new Map<number, boolean>();
  const logs: string[] = [];

  const harness: MockAndroidHarness = {
    created,
    frames,
    strings,
    hostI32,
    hostStr,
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
      dispatchHostOp(opcode, propId, nodeId, arg0) {
        hostI32.set(`${opcode}:${nodeId}:${propId}`, arg0);
      },
      dispatchHostOpStr(opcode, propId, nodeId, value) {
        hostStr.set(`${opcode}:${nodeId}:${propId}`, value);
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

/** Finds the deepest clickable node whose subtree contains text matching `matcher`. */
function findClickableByText(
  root: NsReactInstance,
  matcher: string | RegExp,
): NsReactInstance | null {
  const matchesText = (node: NsReactInstance): boolean => {
    const txt = node.text ?? '';
    if (typeof matcher === 'string') {
      if (txt.includes(matcher)) return true;
    } else if (matcher.test(txt)) {
      return true;
    }
    for (const child of node.children) {
      if (matchesText(child)) return true;
    }
    return false;
  };

  const walk = (node: NsReactInstance): NsReactInstance | null => {
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    const isClickable =
      typeof node.props['onTap'] === 'function' || typeof node.props['onClick'] === 'function';
    if (isClickable && matchesText(node)) {
      return node;
    }
    return null;
  };
  return walk(root);
}

function collectAllTexts(root: NsReactInstance): string[] {
  const out: string[] = [];
  const walk = (node: NsReactInstance): void => {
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

async function settle(host: NsReactHostContext): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  host.flush();
  await Promise.resolve();
  host.flush();
}

describe('@ns-experiment/android-react (React 19 TSX + MasonKit + CSS Grid + N-API)', () => {
  it('mounts MasonKit Home, navigates & interacts with all 9 demos, and verifies positive bounds on every screen', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsReactHostContext({
      androidRuntime: mock.bridge,
    });

    host.render(createElement(App));
    await settle(host);

    // 1. Verify MasonKit Home Screen
    const homeTexts = collectAllTexts(host.root);
    expect(homeTexts.some((t) => t.includes('NativeScript React 19'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('MasonKit'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Flexbox'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('CSS Grid'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Spacing'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Display & Opacity'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Typography & Borders'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('React Hooks'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Controls & Dialogs'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Hacker News'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Layout Benchmark'))).toBe(true);

    expect([...mock.created.values()]).toContain(OP_WIDGET_SCROLL);
    expect([...mock.strings.values()]).toContain('res://ns_experiment_logo');
    // Lazy a11y identifiers emitted on annotated Home nodes
    expect(
      [...mock.hostStr.entries()].some(
        ([k, v]) =>
          k.startsWith(`${Opcode.HOST_SET_A11Y_STR}:`) &&
          k.endsWith(`:${A11yProp.IDENTIFIER}`) &&
          v === 'hero-title',
      ),
    ).toBe(true);
    expect(
      [...mock.hostStr.entries()].some(
        ([k, v]) =>
          k.startsWith(`${Opcode.HOST_SET_A11Y_STR}:`) &&
          k.endsWith(`:${A11yProp.IDENTIFIER}`) &&
          v === 'nav-flexbox',
      ),
    ).toBe(true);

    expect(host.getRect(host.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 412,
      height: 860,
    });
    expect(mock.backListener).toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Home');

    // Dynamic safe-area viewport resize
    mock.resize(393, 812);
    expect(host.getRect(host.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 393,
      height: 812,
    });

    // 2. Flexbox demo
    mock.tap(findClickableByText(host.root, 'Flexbox')!.id);
    await settle(host);
    expect(mock.backListener).not.toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Flexbox');

    mock.tap(findClickableByText(host.root, 'Column')!.id);
    mock.tap(findClickableByText(host.root, 'Between')!.id);
    mock.tap(findClickableByText(host.root, 'Stretch')!.id);
    mock.tap(findClickableByText(host.root, '16 dp')!.id);
    await settle(host);
    expect(
      collectAllTexts(host.root).some(
        (t) =>
          t.includes('flex-direction: column') &&
          t.includes('space-between') &&
          t.includes('stretch') &&
          t.includes('16dp'),
      ),
    ).toBe(true);

    // Hardware Back returns to Home and clears Back listener
    expect(mock.pressBack()).toBe(true);
    await settle(host);
    expect(mock.backListener).toBeNull();
    expect(collectAllTexts(host.root).some((t) => t.includes('NativeScript React 19'))).toBe(true);

    // 3. CSS Grid demo (repeat(3, 1fr), 1fr 2fr, 80 1fr 1fr, gap)
    mock.tap(findClickableByText(host.root, 'CSS Grid')!.id);
    await settle(host);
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
    await settle(host);
    expect(
      collectAllTexts(host.root).some(
        (t) => t.includes('grid-template-columns: 1fr 2fr') && t.includes('gap: 12dp'),
      ),
    ).toBe(true);
    mock.tap(findClickableByText(host.root, '80 1fr 1fr')!.id);
    await settle(host);
    expect(
      collectAllTexts(host.root).some((t) => t.includes('grid-template-columns: 80 1fr 1fr')),
    ).toBe(true);

    // Topbar ‹ Demos button returns Home
    mock.tap(findClickableByText(host.root, '‹ Demos')!.id);
    await settle(host);
    expect(mock.backListener).toBeNull();

    // 4. Spacing demo (padding/margin/gap + live getRect readout)
    mock.tap(findClickableByText(host.root, 'Spacing')!.id);
    await settle(host);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Spacing');
    expect(collectAllTexts(host.root).some((t) => t.includes('Padding: 12 dp'))).toBe(true);
    mock.tap(findClickableByText(host.root, '+ 4')!.id);
    await settle(host);
    expect(collectAllTexts(host.root).some((t) => t.includes('Padding: 16 dp'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Padded Box: ('))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle(host);

    // 5. Display & Opacity demo
    mock.tap(findClickableByText(host.root, 'Display & Opacity')!.id);
    await settle(host);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Display');
    mock.tap(findClickableByText(host.root, 'Box A Opacity')!.id);
    mock.tap(findClickableByText(host.root, 'Box B Display')!.id);
    mock.tap(findClickableByText(host.root, 'Box C Visibility')!.id);
    await settle(host);
    const displayTexts = collectAllTexts(host.root);
    expect(displayTexts.some((t) => t.includes('A opacity: 0.60'))).toBe(true);
    expect(displayTexts.some((t) => t.includes('B display: none'))).toBe(true);
    expect(displayTexts.some((t) => t.includes('C visibility: hidden'))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle(host);

    // 6. Typography & Borders demo
    mock.tap(findClickableByText(host.root, 'Typography & Borders')!.id);
    await settle(host);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Typography');
    mock.tap(findClickableByText(host.root, '26sp')!.id);
    mock.tap(findClickableByText(host.root, 'Right')!.id);
    mock.tap(findClickableByText(host.root, '28 dp')!.id);
    mock.tap(findClickableByText(host.root, 'Pink')!.id);
    await settle(host);
    expect(
      collectAllTexts(host.root).some(
        (t) => t.includes('26sp') && t.includes('right') && t.includes('radius 28dp'),
      ),
    ).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle(host);

    // 7. React Hooks demo: Button (0xAA), useState/useMemo, live SAB telemetry
    mock.tap(findClickableByText(host.root, 'React Hooks')!.id);
    await settle(host);
    assertAllVisibleTextsHavePositiveBounds(mock, 'React Hooks');
    expect([...mock.created.values()]).toContain(OP_WIDGET_BUTTON);
    expect(collectAllTexts(host.root)).toContain('ODD');
    mock.tap(findClickableByText(host.root, '+10')!.id);
    await settle(host);
    expect(collectAllTexts(host.root)).toContain('11');
    expect(collectAllTexts(host.root)).toContain('22');
    mock.tap(findClickableByText(host.root, '+1')!.id);
    await settle(host);
    expect(collectAllTexts(host.root)).toContain('12');
    expect(collectAllTexts(host.root)).toContain('EVEN');
    mock.tap(findClickableByText(host.root, 'Reset')!.id);
    await settle(host);
    expect(collectAllTexts(host.root)).toContain('0');
    expect(mock.pressBack()).toBe(true);
    await settle(host);

    // 8. Controls & Dialogs demo: Input (0xA4), Switch (0xAB), Slider (0xAC), and all 4 Dialogs
    mock.tap(findClickableByText(host.root, 'Controls & Dialogs')!.id);
    await settle(host);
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
    await settle(host);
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
      await settle(host);
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Alert dismissed (OK)')),
      ).toBe(true);

      mock.tap(findClickableByText(host.root, 'Confirm')!.id);
      await settle(host);
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Confirmed (true)')),
      ).toBe(true);

      mock.tap(findClickableByText(host.root, 'Prompt')!.id);
      await settle(host);
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Hello, PixelPro!')),
      ).toBe(true);

      mock.tap(findClickableByText(host.root, 'Action Sheet')!.id);
      await settle(host);
      expect(
        collectAllTexts(host.root).some((t) => t.includes('Action chosen: Emerald')),
      ).toBe(true);
    } finally {
      setDialogAdapter(null);
    }
    expect(mock.pressBack()).toBe(true);
    await settle(host);

    // 9. Hacker News demo
    mock.tap(findClickableByText(host.root, 'Hacker News')!.id);
    await settle(host);
    assertAllVisibleTextsHavePositiveBounds(mock, 'HackerNews');
    mock.tap(findClickableByText(host.root, 'Points')!.id);
    await settle(host);
    const upvoteBtn = findClickableByText(host.root, '▲ 518');
    expect(upvoteBtn).not.toBeNull();
    mock.tap(upvoteBtn!.id);
    await settle(host);
    expect(collectAllTexts(host.root).some((t) => t.includes('▲ 519'))).toBe(true);
    mock.tap(findClickableByText(host.root, '211 comments')!.id);
    await settle(host);
    expect(collectAllTexts(host.root).some((t) => t.includes('@ringbuf'))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle(host);

    // 10. Layout Benchmark demo: 50 / 200 / 500 Nodes
    mock.tap(findClickableByText(host.root, 'Layout Benchmark')!.id);
    await settle(host);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Benchmark');
    expect(collectAllTexts(host.root).some((t) => t.includes('(50 nodes)'))).toBe(true);
    mock.tap(findClickableByText(host.root, '200 Nodes')!.id);
    await settle(host);
    expect(collectAllTexts(host.root).some((t) => t.includes('(200 nodes)'))).toBe(true);
    mock.tap(findClickableByText(host.root, '500 Nodes')!.id);
    await settle(host);
    expect(collectAllTexts(host.root).some((t) => t.includes('(500 nodes)'))).toBe(true);

    // Destroy cleanly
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

    const host = createNsReactHostContext({
      androidRuntime: trackedBridge,
      nativeAddon: mockNapiAddon,
    });
    expect(host.isNativeNapiBackend).toBe(true);
    expect(napiCreateUiCalls).toBe(1);

    host.render(createElement(App));
    await settle(host);

    // Tap CSS Grid card -> verify DisplayMode.GRID flushed through single-call N-API!
    const gridCard = findClickableByText(host.root, 'CSS Grid');
    expect(gridCard).not.toBeNull();
    mock.tap(gridCard!.id);
    await settle(host);

    expect(jsBridgeViewCalls).toBe(0);
    expect(napiFlushCalls).toBeGreaterThanOrEqual(1);
    expect(napiTotalDrained).toBeGreaterThan(100);
    expect(seenDisplayModes.has(DisplayMode.GRID)).toBe(true);

    host.destroy();
  });

  it('boots cleanly via runNativeScriptReactApp() and verifies ScrollView bounds & Android logs', () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = runNativeScriptReactApp(App, {
      androidRuntime: mock.bridge,
    });

    expect(host).not.toBeNull();
    expect(mock.logs.length).toBe(1);
    expect(mock.logs[0]).toContain(VERIFY_TAG);
    expect(mock.created.size).toBeGreaterThan(10);
    expect(mock.bridge.verifyRenderedTree()).toBe(true);

    const anyClickableId = [...mock.clickable.entries()].find(([, v]) => v)?.[0];
    expect(anyClickableId).toBeDefined();
    expect(toNodeId(anyClickableId!)).toBeGreaterThan(0);

    // Regression check: vertical ScrollView must configure overflowY='scroll', overflowX='hidden'
    // and remain strictly bounded to the viewport height so MasonKit computes a positive scroll range.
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
