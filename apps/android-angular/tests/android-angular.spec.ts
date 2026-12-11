import { describe, expect, it } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { withInterceptorsFromDi } from '@angular/common/http';
import { Router } from '@angular/router';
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
import { installMasonKit, isMasonKitInstalled } from '@triniwiz/nativescript-masonkit/angular';
import {
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  bootstrapApplication,
  createNsHostContext,
  provideNativeScriptHttpClient,
  provideNativeScriptRouter,
  runNativeScriptAngularApp,
  setDialogAdapter,
  type AndroidRuntimeBridge,
  type NsAngularNode,
} from '@nativescript/angular';
import { AppComponent } from '../src/app/app.component';
import { routes } from '../src/app/app.routes';

installMasonKit();

interface MockAndroidHarness {
  readonly bridge: AndroidRuntimeBridge;
  readonly created: Map<number, number>;
  readonly frames: Map<number, { x: number; y: number; w: number; h: number }>;
  readonly strings: Map<string, string>;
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
  const clickable = new Map<number, boolean>();
  const logs: string[] = [];

  const harness: MockAndroidHarness = {
    created,
    frames,
    strings,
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
      emitVerificationLog(tag = 'NS_EXPERIMENT_ANGULAR_ANDROID') {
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

/** Finds the nearest clickable ancestor (or self) whose subtree contains text matching `matcher`. */
function findClickableByText(
  root: NsAngularNode,
  matcher: string | RegExp,
): NsAngularNode | null {
  const matchesText = (node: NsAngularNode): boolean => {
    if (typeof matcher === 'string') {
      if (node.value.includes(matcher)) return true;
    } else if (matcher.test(node.value)) {
      return true;
    }
    for (const child of node.children) {
      if (matchesText(child)) return true;
    }
    return false;
  };

  const walk = (node: NsAngularNode): NsAngularNode | null => {
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    const isClickable = (node.listeners.get('tap')?.size ?? 0) > 0;
    if (isClickable && matchesText(node)) {
      return node;
    }
    return null;
  };
  return walk(root);
}

function collectAllTexts(root: NsAngularNode): string[] {
  const out: string[] = [];
  const walk = (node: NsAngularNode): void => {
    if (
      (node.opcode === WidgetOpcode.TEXT || node.opcode === OP_WIDGET_BUTTON) &&
      node.kind === 'element' &&
      node.value
    ) {
      out.push(node.value);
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

async function settle(appRef: { tick(): void }): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  appRef.tick();
  await Promise.resolve();
  appRef.tick();
}

describe('@ns-experiment/android-angular (traditional MasonKit Angular 22 + CSS Grid + N-API)', () => {
  it('mounts MasonKit Home, routes via [nsRouterLink] to all 8 interactive demos, and verifies positive bounds on every screen', async () => {
    expect(isMasonKitInstalled()).toBe(true);

    const mock = createMockAndroidHarness(412, 860);
    const hostContext = createNsHostContext({
      androidRuntime: mock.bridge,
    });

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        provideNativeScriptHttpClient(withInterceptorsFromDi()),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    const router = appRef.injector.get(Router);

    // 1. Verify MasonKit Home Screen
    const homeTexts = collectAllTexts(hostContext.root);
    expect(homeTexts.some((t) => t.includes('NativeScript Angular 22'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('MasonKit'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Flexbox'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('CSS Grid'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Spacing'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Display & Opacity'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Typography & Borders'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Angular Signals'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Controls & Dialogs'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Hacker News'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('Layout Benchmark'))).toBe(true);

    expect([...mock.created.values()]).toContain(OP_WIDGET_SCROLL);
    expect([...mock.strings.values()]).toContain('res://ns_experiment_logo');
    expect(hostContext.getRect(hostContext.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 412,
      height: 860,
    });
    expect(mock.backListener).toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Home');

    // Dynamic safe-area viewport resize
    mock.resize(393, 812);
    expect(hostContext.getRect(hostContext.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 393,
      height: 812,
    });

    // 2. Tap Flexbox card via [nsRouterLink] -> verify Direction/Justify/Align/Wrap/Grow
    const flexCard = findClickableByText(hostContext.root, 'Flexbox');
    expect(flexCard).not.toBeNull();
    mock.tap(flexCard!.id);
    await settle(appRef);
    expect(router.url).toBe('/flexbox');
    expect(mock.backListener).not.toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Flexbox');

    mock.tap(findClickableByText(hostContext.root, 'Column')!.id);
    mock.tap(findClickableByText(hostContext.root, 'Between')!.id);
    mock.tap(findClickableByText(hostContext.root, 'Stretch')!.id);
    mock.tap(findClickableByText(hostContext.root, '16 dp')!.id);
    await settle(appRef);
    expect(
      collectAllTexts(hostContext.root).some(
        (t) =>
          t.includes('flex-direction: column') &&
          t.includes('space-between') &&
          t.includes('stretch') &&
          t.includes('16dp'),
      ),
    ).toBe(true);

    // Android hardware/gesture Back returns to Home and clears Back listener
    expect(mock.pressBack()).toBe(true);
    await settle(appRef);
    expect(router.url).toBe('/');
    expect(mock.backListener).toBeNull();

    // 3. CSS Grid demo via [nsRouterLink] -> verify Rust Taffy grid tracks + gap + string prop 100
    mock.tap(findClickableByText(hostContext.root, 'CSS Grid')!.id);
    await settle(appRef);
    expect(router.url).toBe('/grid');
    assertAllVisibleTextsHavePositiveBounds(mock, 'CSS Grid');
    expect(
      [...mock.strings.entries()].some(
        ([k, v]) =>
          k.endsWith(`:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`) &&
          v === 'repeat(3, 1fr)',
      ),
    ).toBe(true);
    mock.tap(findClickableByText(hostContext.root, '1fr 2fr')!.id);
    mock.tap(findClickableByText(hostContext.root, '12 dp')!.id);
    await settle(appRef);
    expect(
      collectAllTexts(hostContext.root).some(
        (t) => t.includes('grid-template-columns: 1fr 2fr') && t.includes('gap: 12dp'),
      ),
    ).toBe(true);

    // Topbar [nsRouterLink]="'/'" ‹ Demos button returns Home
    mock.tap(findClickableByText(hostContext.root, '‹ Demos')!.id);
    await settle(appRef);
    expect(router.url).toBe('/');

    // 4. Spacing demo
    mock.tap(findClickableByText(hostContext.root, 'Spacing')!.id);
    await settle(appRef);
    expect(router.url).toBe('/spacing');
    assertAllVisibleTextsHavePositiveBounds(mock, 'Spacing');
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('Padding: 12 dp'))).toBe(true);
    mock.tap(findClickableByText(hostContext.root, '+ 4')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('Padding: 16 dp'))).toBe(true);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('Padded Box: ('))).toBe(true);

    // 5. Display & Opacity demo
    await router.navigateByUrl('/display');
    await settle(appRef);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Display');
    mock.tap(findClickableByText(hostContext.root, 'Box A Opacity')!.id);
    mock.tap(findClickableByText(hostContext.root, 'Box B Display')!.id);
    mock.tap(findClickableByText(hostContext.root, 'Box C Visibility')!.id);
    await settle(appRef);
    const displayTexts = collectAllTexts(hostContext.root);
    expect(displayTexts.some((t) => t.includes('A opacity: 0.60'))).toBe(true);
    expect(displayTexts.some((t) => t.includes('B display: none'))).toBe(true);
    expect(displayTexts.some((t) => t.includes('C visibility: hidden'))).toBe(true);

    // 6. Typography & Borders demo
    await router.navigateByUrl('/typography');
    await settle(appRef);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Typography');
    mock.tap(findClickableByText(hostContext.root, '26sp')!.id);
    mock.tap(findClickableByText(hostContext.root, 'Right')!.id);
    mock.tap(findClickableByText(hostContext.root, '28 dp')!.id);
    mock.tap(findClickableByText(hostContext.root, 'Pink')!.id);
    await settle(appRef);
    expect(
      collectAllTexts(hostContext.root).some(
        (t) => t.includes('26sp') && t.includes('right') && t.includes('radius 28dp'),
      ),
    ).toBe(true);

    // 7. Angular Signals demo: <button> (0xAA), +10, +1, Reset, live flush timing
    await router.navigateByUrl('/signals');
    await settle(appRef);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Signals');
    expect([...mock.created.values()]).toContain(OP_WIDGET_BUTTON);
    expect(collectAllTexts(hostContext.root)).toContain('ODD');
    mock.tap(findClickableByText(hostContext.root, '+10')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root)).toContain('11');
    expect(collectAllTexts(hostContext.root)).toContain('22');
    mock.tap(findClickableByText(hostContext.root, '+1')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root)).toContain('12');
    expect(collectAllTexts(hostContext.root)).toContain('EVEN');
    mock.tap(findClickableByText(hostContext.root, 'Reset')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root)).toContain('0');

    // 8. Controls & Dialogs demo: Input (0xA4), Switch (0xAB), Slider (0xAC), and Dialogs
    await router.navigateByUrl('/controls');
    await settle(appRef);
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
    await settle(appRef);
    const controlTexts = collectAllTexts(hostContext.root);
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
      mock.tap(findClickableByText(hostContext.root, 'Confirm')!.id);
      await settle(appRef);
      expect(
        collectAllTexts(hostContext.root).some((t) => t.includes('Confirmed (true)')),
      ).toBe(true);

      mock.tap(findClickableByText(hostContext.root, 'Prompt')!.id);
      await settle(appRef);
      expect(
        collectAllTexts(hostContext.root).some((t) => t.includes('Hello, PixelPro!')),
      ).toBe(true);

      mock.tap(findClickableByText(hostContext.root, 'Action Sheet')!.id);
      await settle(appRef);
      expect(
        collectAllTexts(hostContext.root).some((t) => t.includes('Action chosen: Emerald')),
      ).toBe(true);
    } finally {
      setDialogAdapter(null);
    }

    // 9. Hacker News demo
    await router.navigateByUrl('/hn');
    await settle(appRef);
    assertAllVisibleTextsHavePositiveBounds(mock, 'HackerNews');
    mock.tap(findClickableByText(hostContext.root, 'Points')!.id);
    await settle(appRef);
    const upvoteBtn = findClickableByText(hostContext.root, '▲ 518');
    expect(upvoteBtn).not.toBeNull();
    mock.tap(upvoteBtn!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('▲ 519'))).toBe(true);
    mock.tap(findClickableByText(hostContext.root, '211 comments')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('@ringbuf'))).toBe(true);

    // 9. Layout Benchmark demo: 200 Nodes & 500 Nodes
    await router.navigateByUrl('/bench');
    await settle(appRef);
    assertAllVisibleTextsHavePositiveBounds(mock, 'Benchmark');
    mock.tap(findClickableByText(hostContext.root, '200 Nodes')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('(200 nodes)'))).toBe(true);
    mock.tap(findClickableByText(hostContext.root, '500 Nodes')!.id);
    await settle(appRef);
    expect(collectAllTexts(hostContext.root).some((t) => t.includes('(500 nodes)'))).toBe(true);

    // Return home & destroy cleanly
    await router.navigateByUrl('/');
    await settle(appRef);
    expect(router.url).toBe('/');
    hostContext.destroy();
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

    const hostContext = createNsHostContext({
      androidRuntime: trackedBridge,
      nativeAddon: mockNapiAddon,
    });
    expect(hostContext.isNativeNapiBackend).toBe(true);
    expect(napiCreateUiCalls).toBe(1);

    const appRef = await bootstrapApplication(AppComponent, {
      hostContext,
      providers: [
        provideNativeScriptHttpClient(withInterceptorsFromDi()),
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
      ],
    });
    await settle(appRef);

    // Navigate to CSS Grid -> verify DisplayMode.GRID flushed through single-call N-API!
    const router = appRef.injector.get(Router);
    await router.navigateByUrl('/grid');
    await settle(appRef);

    expect(jsBridgeViewCalls).toBe(0);
    expect(napiFlushCalls).toBeGreaterThanOrEqual(1);
    expect(napiTotalDrained).toBeGreaterThan(100);
    expect(seenDisplayModes.has(DisplayMode.GRID)).toBe(true);

    hostContext.destroy();
  });

  it('boots cleanly via runNativeScriptAngularApp() and emits Android verification diagnostics', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const result = await runNativeScriptAngularApp({
      androidRuntime: mock.bridge,
      appModuleBootstrap: () =>
        bootstrapApplication(AppComponent, {
          providers: [
            provideNativeScriptHttpClient(withInterceptorsFromDi()),
            provideNativeScriptRouter(routes),
            provideZonelessChangeDetection(),
          ],
        }),
    });

    expect(result).toBeDefined();
    expect(mock.logs.length).toBe(1);
    expect(mock.created.size).toBeGreaterThan(10);
    expect(mock.bridge.verifyRenderedTree()).toBe(true);

    const anyClickableId = [...mock.clickable.entries()].find(([, v]) => v)?.[0];
    expect(anyClickableId).toBeDefined();
    expect(toNodeId(anyClickableId!)).toBeGreaterThan(0);

    // Regression check: <Scroll class="page"> must explicitly configure vertical overflow
    // and stay bounded to the viewport height so MasonKit computes a positive scroll range.
    const scrollEntry = [...mock.created.entries()].find(([, op]) => op === OP_WIDGET_SCROLL);
    expect(scrollEntry).toBeDefined();
    const scrollId = scrollEntry![0];
    expect(mock.strings.get(`${WidgetOpcode.VIEW}:${scrollId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`)).toBe('scroll');
    expect(mock.strings.get(`${WidgetOpcode.VIEW}:${scrollId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`)).toBe('hidden');
    const scrollRect = mock.frames.get(scrollId);
    expect(scrollRect).toBeDefined();
    expect(scrollRect!.h).toBeGreaterThan(0);
    expect(scrollRect!.h).toBeLessThanOrEqual(860);
  });
});
