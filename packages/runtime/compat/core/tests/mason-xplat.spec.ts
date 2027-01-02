import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActionBar,
  BACKEND_MASON,
  CssScope,
  Frame,
  MASON_OPCODE_TEXTAREA,
  MASON_WEB_BASE_CSS,
  MASON_WEB_STYLE_ID,
  MasonA,
  MasonB,
  MasonBatchAriaProp,
  MasonBatchEncoder,
  MasonBatchEventMask,
  MasonBatchInputProp,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonBatchPseudoState,
  MasonBlockquote,
  MasonBr,
  MasonButton,
  MasonCode,
  MasonComponentHost,
  MasonDOMRect,
  MasonEm,
  MasonEventMask,
  MasonH1,
  MasonH2,
  MasonHr,
  MasonI,
  MasonImage,
  MasonInput,
  MasonLabel,
  MasonLi,
  MasonOl,
  MasonP,
  MasonPre,
  MasonResizeObserver,
  MasonSabOpcode,
  MasonScroll,
  MasonStrong,
  MasonText,
  MasonTextArea,
  MasonUl,
  MasonView,
  Page,
  ProxyViewContainer,
  StandardKernelOpcode,
  StandardSabSession,
  View,
  buildMasonCssBlock,
  cancelMasonTransitions,
  captureMasonRootPng,
  cubicBezier,
  decodeMasonBatch,
  dumpMasonTreeJson,
  flushMasonBatchQueue,
  flushMasonObservers,
  flushPendingMasonCssSyncs,
  getActiveMasonTransitionCount,
  installNativeViewBridge,
  getMasonHostAdapter,
  getResolvedWinUIMasonBackendName,
  installMason,
  installMasonWeb,
  installStandardSabSession,
  isMasonPassthroughElement,
  normalizeMasonCssValue,
  parseMasonEasing,
  parseMasonTransitionSpecs,
  resetMasonComponentHostConfig,
  setMasonHostAdapter,
  simulateMasonEvent,
  splitMasonTransition,
  startMasonTransition,
  stepMasonTransitions,
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
  type AngularMasonAdapter,
  type MasonBatchAndroidBridge,
  type MasonBatchIOSBridge,
  type MasonBatchLinuxBridge,
  type MasonWinUIBridge,
  type RawAndroidBatchBridge,
  type RawIOSBatchBridge,
} from '../src/index.js';
import { getCssVariablesVersion } from '../src/css/css-tree.js';

function cleanupGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  delete g['NativeScript'];
  delete g['Microsoft'];
  delete g['__nsMasonLinux'];
  delete g['__nsMasonLinuxBatch'];
  delete g['MasonLinuxBatchBridge'];
  delete g['__nsMasonAndroidBatch'];
  delete g['__nsAndroidContext'];
  delete g['org'];
  delete g['__nsMasonIOSBatch'];
  delete g['NsMasonBatchIOS'];
  delete g['MasonBatchExecutor'];
  delete g['__NS_MASON_BACKEND'];
  for (const key of Object.keys(g)) {
    if (key.startsWith('ns_mason_linux_')) {
      delete g[key];
    }
  }
  setMasonHostAdapter(null);
  installStandardSabSession(null);
  MasonView.preflight = false;
  resetMasonComponentHostConfig();
}

describe('Mason Cross-Platform Host Adapters, Elements, CSS, Angular & Web Compat', () => {
  afterEach(() => {
    cleanupGlobals();
  });

  it('guards BACKEND_MASON creation when Android SAB host lacks Mason backend', () => {
    const pushed: Array<{ op: number; nodeId: number; a0: number; a1: number }> = [];
    const session = new StandardSabSession({
      ring: {
        push(op: number, nodeId: number, a0 = 0, a1 = 0) {
          pushed.push({ op, nodeId, a0, a1 });
          return true;
        },
        pushString() {
          return true;
        },
        getCount: () => pushed.length,
        reset() {},
      } as any,
      transport: { flush: () => 0 },
      provider: {
        hasBackend: (id: number) => id !== BACKEND_MASON,
      },
    });
    installStandardSabSession(session);

    expect(session.hasMasonBackend()).toBe(false);
    expect(getMasonHostAdapter()).toBeNull();

    const root = new MasonView();
    const child = new MasonText();
    child.text = 'Safe fallback';
    root.addChild(child);

    expect(() => root._setupUI(null)).not.toThrow();
    const masonCreates = pushed.filter(
      (p) => p.op === StandardKernelOpcode.CREATE_NODE && (p.a1 & 0xff) === BACKEND_MASON,
    );
    expect(masonCreates).toHaveLength(0);
    expect(root._isAddedToNativeVisualTree).toBe(true);
    expect(child._isAddedToNativeVisualTree).toBe(true);
  });

  it('auto-detects and drives Windows WinUI 3 NsMasonBatchWinUIBackend batch protocol end-to-end', () => {
    const decodedOps: Array<ReturnType<typeof decodeMasonBatch>['commands'][number]> = [];
    const barrierCalls: Array<{ fn: string; args: unknown[] }> = [];
    let eventCallback: ((nodeId: number, evType: string, payloadJson: string) => void) | null = null;

    const mockWinUI: MasonWinUIBridge = {
      ExecBatch(cmdBytes, strBytes) {
        const decoded = decodeMasonBatch(cmdBytes, strBytes);
        decodedOps.push(...decoded.commands);
        return decoded.commands.length;
      },
      AdoptForeignElement(el: unknown) {
        barrierCalls.push({ fn: 'AdoptForeignElement', args: [el, 99] });
        return 99;
      },
      GetNativeView(nodeId: number) {
        return { winuiNodeId: nodeId };
      },
      SetRoot(nodeId: number) {
        barrierCalls.push({ fn: 'SetRoot', args: [nodeId] });
      },
      GetScrollOffsetJson() {
        return JSON.stringify({ x: 12, y: 84 });
      },
      GetBoundingRectJson() {
        return JSON.stringify({ x: 10, y: 20, width: 320, height: 48 });
      },
      SetPointerCapture(nodeId, pointerId) {
        barrierCalls.push({ fn: 'SetPointerCapture', args: [nodeId, pointerId] });
        return true;
      },
      ReleasePointerCapture(nodeId, pointerId) {
        barrierCalls.push({ fn: 'ReleasePointerCapture', args: [nodeId, pointerId] });
      },
      SetEventCallback(cb) {
        eventCallback = cb;
      },
    };

    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { Mason: { NsMasonBatchWinUIBackend: mockWinUI } },
    };

    expect(getMasonHostAdapter()?.kind).toBe('windows-winui');

    const root = new MasonView();
    root.style.display = 'flex';
    root.style.gap = 8;

    const scroll = new MasonScroll();
    scroll.orientation = 'horizontal';
    scroll.scrollBarIndicatorVisible = false;

    const label = new MasonText();
    label.text = 'Now Playing';
    label.style.fontFamily = 'Inter';

    const img = new MasonImage();
    img.src = '~/assets/cover.png';
    img.stretch = 'aspectFill';

    const input = new MasonInput();
    input.placeholder = 'Search library';
    input.type = 'password';

    const area = new MasonTextArea();
    area.rows = 4;
    area.value = 'Notes';

    class ForeignWinUIControl extends View {
      override createNativeView() {
        return { xamlControl: 'Slider' };
      }
    }
    const foreign = new ForeignWinUIControl();

    scroll.addChild(label);
    root.addChild(scroll);
    root.addChild(img);
    root.addChild(input);
    root.addChild(area);
    root.addChild(foreign);

    const events: string[] = [];
    root.addEventListener('pointerenter', () => events.push('enter'));
    root.addEventListener('pointerdown', (ev: any) => events.push(`down:${ev.button}:${ev.clientX}`));
    root.addEventListener('contextmenu', () => events.push('contextmenu'));
    scroll.addEventListener('scroll', (ev: any) => events.push(`scroll:${ev.scrollX},${ev.scrollY}`));
    input.addEventListener('textChange', (ev: any) => events.push(`input:${ev.value}`));

    root._setupUI(null);
    flushMasonBatchQueue();

    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.View),
    ).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.Scroll),
    ).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.Text),
    ).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.Image),
    ).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.Input),
    ).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.TextArea),
    ).toBe(true);
    expect(barrierCalls.some((c) => c.fn === 'AdoptForeignElement')).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'Now Playing'),
    ).toBe(true);
    expect(
      decodedOps.some(
        (c) => c.opcode === MasonBatchOpcode.OP_APPLY_CSS_DECLS && c.value.includes('font-family:Inter'),
      ),
    ).toBe(true);
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_SET_IMAGE_SRC && c.value === '~/assets/cover.png'),
    ).toBe(true);
    expect(decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_SET_SCROLL_OPTIONS)).toBe(true);
    expect(
      decodedOps.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_INPUT_PROP &&
          c.propId === MasonBatchInputProp.Secure &&
          c.intVal === 1,
      ),
    ).toBe(true);
    expect(
      decodedOps.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_INPUT_PROP &&
          c.propId === MasonBatchInputProp.Multiline &&
          c.intVal === 1,
      ),
    ).toBe(true);

    // Geometry & pointer capture
    const rect = root.getBoundingClientRect();
    expect(rect).toBeInstanceOf(MasonDOMRect);
    expect(rect.toJSON()).toEqual({
      x: 10,
      y: 20,
      width: 320,
      height: 48,
      left: 10,
      top: 20,
      right: 330,
      bottom: 68,
    });
    expect(root.clientWidth).toBe(320);
    expect(root.clientHeight).toBe(48);
    expect(root.setPointerCapture(7)).toBe(true);
    expect(root.hasPointerCapture(7)).toBe(true);
    root.releasePointerCapture(7);
    expect(root.hasPointerCapture(7)).toBe(false);

    // Scroll APIs
    scroll.scrollTo(20, 40, true);
    flushMasonBatchQueue();
    expect(
      decodedOps.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_SCROLL_OPTIONS &&
          c.scrollX === 20 &&
          c.scrollY === 40 &&
          c.applyScrollTo === true &&
          c.animated === true,
      ),
    ).toBe(true);
    expect(scroll.scrollLeft).toBe(12);
    expect(scroll.scrollTop).toBe(84);

    // Inbound event dispatch from WinUI 3 callback
    expect(eventCallback).not.toBeNull();
    const rootNodeId = (root.nativeViewProtected as { winuiNodeId: number }).winuiNodeId;
    const scrollNodeId = (scroll.nativeViewProtected as { winuiNodeId: number }).winuiNodeId;
    const inputNodeId = (input.nativeViewProtected as { winuiNodeId: number }).winuiNodeId;

    eventCallback!(rootNodeId, 'pointerenter', JSON.stringify({ pointerId: 1, clientX: 50, clientY: 30 }));
    expect(root.cssPseudoClasses.has('hover')).toBe(true);
    eventCallback!(rootNodeId, 'pointerdown', JSON.stringify({ pointerId: 1, clientX: 50, clientY: 30, button: 2 }));
    expect(root.cssPseudoClasses.has('active')).toBe(true);
    eventCallback!(scrollNodeId, 'scroll', JSON.stringify({ scrollX: 4, scrollY: 99 }));
    eventCallback!(inputNodeId, 'textChange', JSON.stringify({ value: 'bach' }));

    expect(events).toEqual(['enter', 'down:2:50', 'contextmenu', 'scroll:4,99', 'input:bach']);
    expect(input.value).toBe('bach');

    // Dynamic CSS sync via WinUI batch adapter
    root.style.opacity = 0.5;
    flushMasonBatchQueue();
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_APPLY_CSS_DECLS && c.value.includes('opacity:0.5')),
    ).toBe(true);
    root.style.backgroundColor = '#112233';
    flushPendingMasonCssSyncs();
    expect(
      decodedOps.some(
        (c) => c.opcode === MasonBatchOpcode.OP_APPLY_CSS_DECLS && c.value.includes('background-color:#112233'),
      ),
    ).toBe(true);

    root._tearDownUI(true);
    flushMasonBatchQueue();
    expect(
      decodedOps.some((c) => c.opcode === MasonBatchOpcode.OP_DESTROY_NODE && c.nodeId === rootNodeId),
    ).toBe(true);
  });

  it('prefers static methods over .Instance proxy on DotNetBridge WinUI backend class', () => {
    const staticCalls: string[] = [];

    // Simulate DotNetBridge's instance proxy: returns a function for any property access
    // that throws when invoked because C# bridge methods are `public static`.
    const throwingInstanceProxy = new Proxy(
      {},
      {
        get(_target, prop) {
          return () => {
            throw new Error(
              `Method '${String(prop)}' not found on NativeScript.Experiment.Mason.NsMasonBatchWinUIBackend (isStatic: false)`,
            );
          };
        },
      },
    );

    class DotNetBridgeNsMasonBatchWinUIBackend {
      static readonly Instance = throwingInstanceProxy;
      static SetEventCallback(_cb: unknown) {
        staticCalls.push('SetEventCallback');
      }
      static ExecBatch(cmdBytes: Uint8Array, strBytes: Uint8Array) {
        const decoded = decodeMasonBatch(cmdBytes, strBytes);
        for (const cmd of decoded.commands) {
          if (cmd.opcode === MasonBatchOpcode.OP_CREATE_NODE) {
            staticCalls.push(`CreateNode:${cmd.kind}`);
          } else if (cmd.opcode === MasonBatchOpcode.OP_INSERT_CHILD) {
            staticCalls.push(`InsertChild:${cmd.nodeId}:${cmd.childId}:${cmd.index}`);
          } else if (cmd.opcode === MasonBatchOpcode.OP_DESTROY_NODE) {
            staticCalls.push(`DestroyNode:${cmd.nodeId}`);
          }
        }
        return decoded.commands.length;
      }
      static GetNativeView(nodeId: number) {
        staticCalls.push(`GetNativeView:${nodeId}`);
        return { winuiPanelId: nodeId };
      }
      static SetRoot(nodeId: number) {
        staticCalls.push(`SetRoot:${nodeId}`);
      }
    }

    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { Mason: { NsMasonBatchWinUIBackend: DotNetBridgeNsMasonBatchWinUIBackend } },
    };

    expect(getMasonHostAdapter()?.kind).toBe('windows-winui');

    const root = new MasonView();
    const child = new MasonView();
    root.addChild(child);

    expect(() => {
      root._setupUI(null);
      flushMasonBatchQueue();
    }).not.toThrow();
    expect(staticCalls).toContain('SetEventCallback');
    expect(staticCalls).toContain(`CreateNode:${MasonBatchNodeKind.View}`);
    expect(staticCalls.some((c) => c.startsWith('InsertChild:'))).toBe(true);

    root._tearDownUI(true);
    flushMasonBatchQueue();
    expect(staticCalls.some((c) => c.startsWith('DestroyNode:'))).toBe(true);

    // Also verify explicit mock instance holders (without static ExecBatch) still fall back to `.Instance`
    cleanupGlobals();
    const holderCalls: string[] = [];
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: {
        Mason: {
          NsMasonBatchWinUIBackend: {
            Instance: {
              ExecBatch: (cmdBytes: Uint8Array, strBytes: Uint8Array) => {
                const decoded = decodeMasonBatch(cmdBytes, strBytes);
                for (const cmd of decoded.commands) {
                  if (cmd.opcode === MasonBatchOpcode.OP_CREATE_NODE) {
                    holderCalls.push(`inst:CreateNode:${cmd.kind}`);
                  }
                }
                return decoded.commands.length;
              },
            },
          },
        },
      },
    };
    const fallbackRoot = new MasonView();
    expect(() => {
      fallbackRoot._setupUI(null);
      flushMasonBatchQueue();
    }).not.toThrow();
    expect(holderCalls).toContain(`inst:CreateNode:${MasonBatchNodeKind.View}`);
  });

  it('never invokes Android native methods on WinUI 3 DotNetBridge proxies during CSS/layout updates', () => {
    const winuiPanelProxy = new Proxy(
      { ActualWidth: 800, ActualHeight: 600 },
      {
        get(target, prop) {
          if (prop in target) return (target as Record<PropertyKey, unknown>)[prop];
          return () => {
            throw new Error(`Unexpected Android method '${String(prop)}' called on WinUI proxy`);
          };
        },
      },
    );

    (globalThis as Record<string, unknown>)['Microsoft'] = { UI: { Xaml: {} } };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: {
        Mason: {
          NsMasonBatchWinUIBackend: {
            SetEventCallback: () => {},
            ExecBatch: (cmds: Uint8Array, strs: Uint8Array) => decodeMasonBatch(cmds, strs).commands.length,
            GetNativeView: () => winuiPanelProxy,
            SetRoot: () => {},
          },
        },
      },
    };

    const scope = new CssScope();
    scope.addCss('.card { padding: 12; opacity: 0.8; visibility: visible; rotate: 5; translate-x: 4; }');

    const root = new MasonView();
    root.className = 'card';
    (root as unknown as { _getActiveCssScope: () => CssScope })._getActiveCssScope = () => scope;

    expect(() => {
      root._setupUI(null);
      root.requestLayout();
      root.style.paddingLeft = 16;
      root.style.backgroundColor = '#112233';
      root.style.opacity = 0.5;
      root.style.visibility = 'collapse';
      root.style.rotate = 15;
      root.style.scaleX = 1.2;
      root.style.translateX = 10;
      root.style.translateY = 20;
      root.isEnabled = false;
      expect(root.getActualSize()).toEqual({ width: 800, height: 600 });
      root._tearDownUI(true);
    }).not.toThrow();
  });

  it('mounts Mason children through nested ProxyViewContainers on WinUI 3 (initial + dynamic router insert)', () => {
    const ops: string[] = [];
    (globalThis as Record<string, unknown>)['Microsoft'] = { UI: { Xaml: {} } };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: {
        Mason: {
          NsMasonBatchWinUIBackend: {
            SetEventCallback: () => {},
            ExecBatch: (cmds: Uint8Array, strs: Uint8Array) => {
              const decoded = decodeMasonBatch(cmds, strs);
              for (const cmd of decoded.commands) {
                if (cmd.opcode === MasonBatchOpcode.OP_CREATE_NODE) {
                  ops.push(`create:${cmd.kind}:${cmd.nodeId}`);
                } else if (cmd.opcode === MasonBatchOpcode.OP_INSERT_CHILD) {
                  ops.push(`insert:${cmd.nodeId}:${cmd.childId}:${cmd.index}`);
                } else if (cmd.opcode === MasonBatchOpcode.OP_REMOVE_CHILD) {
                  ops.push(`remove:${cmd.nodeId}:${cmd.childId}`);
                } else if (cmd.opcode === MasonBatchOpcode.OP_DESTROY_NODE) {
                  ops.push(`destroy:${cmd.nodeId}`);
                }
              }
              return decoded.commands.length;
            },
            GetNativeView: (id: number) => ({ winuiNodeId: id }),
            SetRoot: (id: number) => ops.push(`root:${id}`),
          },
        },
      },
    };

    // Route layer -> empty router-outlet proxy + page proxy -> MasonView page root
    const routeLayer = new MasonView();
    const outletProxy = new ProxyViewContainer();
    const pageProxy = new ProxyViewContainer();
    const initialPage = new MasonView();
    pageProxy.addChild(initialPage);
    routeLayer.addChild(outletProxy);
    routeLayer.addChild(pageProxy);

    routeLayer._setupUI(null);
    const layerId = (routeLayer.nativeViewProtected as { winuiNodeId: number }).winuiNodeId;
    const initialPageId = (initialPage.nativeViewProtected as { winuiNodeId: number }).winuiNodeId;
    expect(layerId).toBeGreaterThan(0);
    expect(initialPageId).toBeGreaterThan(0);
    expect(ops).toContain(`insert:${layerId}:${initialPageId}:0`);

    // Dynamic router activation after mount: insert a new page into a mounted ProxyViewContainer
    const dynamicPageProxy = new ProxyViewContainer();
    routeLayer.addChild(dynamicPageProxy);
    const dynamicPage = new MasonView();
    dynamicPageProxy.addChild(dynamicPage);
    const dynamicPageId = (dynamicPage.nativeViewProtected as { winuiNodeId: number }).winuiNodeId;
    expect(dynamicPageId).toBeGreaterThan(0);
    expect(ops).toContain(`insert:${layerId}:${dynamicPageId}:1`);

    routeLayer._tearDownUI(true);
  });

  it('auto-detects and drives modular Linux GTK4 MasonLinuxBatchBridge (1-crossing MASON_BATCH_PROTOCOL v1) via __nsMasonLinuxBatch and global MasonLinuxBatchBridge', async () => {
    // 1. Modular __nsMasonLinuxBatch with full batch encoding, events, rect barrier, and foreign widget adoption
    const linuxBatches: Array<{ cmds: Uint8Array; strs: Uint8Array }> = [];
    const adopted: Array<{ id: number; widget: unknown }> = [];
    let gtkEventCb: ((nodeId: number, evType: string, payloadJson: string) => void) | null = null;

    const linuxBridge: MasonBatchLinuxBridge = {
      exec(cmds, strs = new Uint8Array(0)) {
        linuxBatches.push({ cmds: cmds.slice(), strs: strs.slice() });
        return decodeMasonBatch(cmds, strs).commands.length;
      },
      getWidget(id) {
        return { gtkWidgetId: id };
      },
      registerForeign(id, widget) {
        adopted.push({ id, widget });
        return true;
      },
      getRect() {
        return { x: 5, y: 15, width: 200, height: 60 };
      },
      setEventCallback(cb) {
        gtkEventCb = cb;
      },
    };
    (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'] = linuxBridge;

    expect(getMasonHostAdapter()?.kind).toBe('linux-gtk4');

    const box = new MasonView();
    const txt = new MasonText();
    txt.text = 'GTK4 Modular Hello';
    box.addChild(txt);
    let wheelDelta = 0;
    box.addEventListener('wheel', (ev: any) => {
      wheelDelta = ev.deltaY;
    });
    box._setupUI(null);

    // Zero synchronous crossings during mount; synchronous rect read barrier flushes in 1 batch!
    expect(linuxBatches).toHaveLength(0);
    expect(box.getBoundingClientRect().toJSON()).toEqual({
      x: 5,
      y: 15,
      width: 200,
      height: 60,
      left: 5,
      top: 15,
      right: 205,
      bottom: 75,
    });
    expect(linuxBatches).toHaveLength(1);

    const decoded = decodeMasonBatch(linuxBatches[0]!.cmds, linuxBatches[0]!.strs);
    expect(decoded.magic).toBe(0x4d424154);
    expect(decoded.version).toBe(1);
    expect(
      decoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.View),
    ).toBe(true);
    expect(
      decoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE && c.kind === MasonBatchNodeKind.Text),
    ).toBe(true);
    expect(
      decoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'GTK4 Modular Hello'),
    ).toBe(true);
    expect(
      decoded.commands.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_EVENT_MASK &&
          (c.eventMask & MasonBatchEventMask.Scroll) !== 0,
      ),
    ).toBe(true);

    expect(box.setPointerCapture(3)).toBe(false);
    const boxId = (box.nativeViewProtected as { gtkWidgetId: number }).gtkWidgetId;
    gtkEventCb!(boxId, 'wheel', JSON.stringify({ deltaY: -120 }));
    expect(wheelDelta).toBe(-120);
    box._tearDownUI(true);
    flushMasonBatchQueue();

    // 2. Global `MasonLinuxBatchBridge` resolution + `isDestroyed` guard
    cleanupGlobals();
    const globalBatches: number[] = [];
    const globalBridge: MasonBatchLinuxBridge = {
      exec(cmds, strs = new Uint8Array(0)) {
        const count = decodeMasonBatch(cmds, strs).commands.length;
        globalBatches.push(count);
        return count;
      },
      getRect: () => ({ x: 1, y: 2, width: 100, height: 50 }),
    };
    (globalThis as Record<string, unknown>)['MasonLinuxBatchBridge'] = globalBridge;

    expect(getMasonHostAdapter()?.kind).toBe('linux-gtk4');
    const view2 = new MasonView();
    view2.style.width = 100;
    view2._setupUI(null);
    expect(view2.getBoundingClientRect().width).toBe(100);
    expect(globalBatches.length).toBe(1);
    expect(globalBatches[0]).toBeGreaterThanOrEqual(2);

    // Destroyed Linux batch bridge falls back cleanly to headless (`null`)
    globalBridge.isDestroyed = true;
    expect(getMasonHostAdapter()).toBeNull();
    expect(adopted).toEqual([]);

    // 3. Full parity Linux bridge with pointer capture and getScrollOffset
    cleanupGlobals();
    const captured: Array<[number, number]> = [];
    const released: Array<[number, number]> = [];
    const fullLinuxBridge: MasonBatchLinuxBridge = {
      exec(cmds, strs = new Uint8Array(0)) {
        return decodeMasonBatch(cmds, strs).commands.length;
      },
      getWidget: (id) => ({ gtkWidgetId: id }),
      getRect: () => ({ x: 0, y: 0, width: 320, height: 480 }),
      getScrollOffset: () => ({ x: 12, y: 180 }),
      setPointerCapture: (nodeId, pointerId) => {
        captured.push([nodeId, pointerId]);
        return true;
      },
      releasePointerCapture: (nodeId, pointerId) => {
        released.push([nodeId, pointerId]);
        return true;
      },
    };
    (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'] = fullLinuxBridge;

    const scroller = new MasonScroll();
    scroller._setupUI(null);
    expect(scroller.setPointerCapture(9)).toBe(true);
    scroller.releasePointerCapture(9);
    const scrollerId = (scroller.nativeViewProtected as { gtkWidgetId: number }).gtkWidgetId;
    expect(captured).toEqual([[scrollerId, 9]]);
    expect(released).toEqual([[scrollerId, 9]]);
    expect(getMasonHostAdapter()?.scroll.getScrollOffset(scroller, scrollerId)).toEqual({
      x: 12,
      y: 180,
    });
    expect(scroller.horizontalOffset).toBe(12);
    expect(scroller.verticalOffset).toBe(180);
    scroller._tearDownUI(true);
  });

  it('drives Desktop Node-API CompatKernelHost cleanly with opcode, CSS block, text, src, and hint', () => {
    const ops: string[] = [];
    let idSeq = 1;
    const kernelHost: any = {
      createNode(opcode: number) {
        const id = idSeq++;
        ops.push(`create:${opcode}:${id}`);
        return id;
      },
      appendChild(p: number, c: number) {
        ops.push(`append:${p}:${c}`);
      },
      applyCssBlock(id: number, css: string) {
        ops.push(`css:${id}:${css}`);
      },
      setWidgetStr(id: number, opcode: number, propId: number, val: string) {
        ops.push(`wstr:${id}:${opcode}:${propId}:${val}`);
      },
      getLayoutRect() {
        return { x: 4, y: 8, width: 180, height: 40 };
      },
    };

    const root = new MasonView();
    const t = new MasonText();
    t.text = 'Track 1';
    const img = new MasonImage();
    img.src = 'cover.jpg';
    const inp = new MasonInput();
    inp.hint = 'Filter';
    root.addChild(t);
    root.addChild(img);
    root.addChild(inp);

    root._setupUI(kernelHost);
    expect(ops.some((o) => o.startsWith(`create:${MasonSabOpcode.VIEW}:`))).toBe(true);
    expect(ops.some((o) => o.includes(':Track 1'))).toBe(true);
    expect(ops.some((o) => o.includes(':cover.jpg'))).toBe(true);
    expect(ops.some((o) => o.includes(':Filter'))).toBe(true);
    expect(root.getBoundingClientRect().width).toBe(180);
  });

  it('applies UA default styles to semantic HTML elements and honors MasonView.preflight', () => {
    MasonView.preflight = false;
    const h1 = new MasonH1();
    const h2 = new MasonH2();
    const p = new MasonP();
    const code = new MasonCode();
    const pre = new MasonPre();
    const b = new MasonB();
    const strong = new MasonStrong();
    const em = new MasonEm();
    const i = new MasonI();
    const bq = new MasonBlockquote();
    const a = new MasonA();
    const ul = new MasonUl();
    const ol = new MasonOl();
    const btn = new MasonButton();
    const br = new MasonBr();
    const hr = new MasonHr();
    const lbl = new MasonLabel();
    const li = new MasonLi();

    expect(h1.fontSize).toBe(32);
    expect(h1.fontWeight).toBe('bold');
    expect(h1.marginTop).toBe(21);
    expect(h2.fontSize).toBe(24);
    expect(p.marginTop).toBe(16);
    expect(code.fontFamily).toBe('monospace');
    expect(pre.whiteSpace).toBe('pre');
    expect(b.fontWeight).toBe('bold');
    expect(strong.fontWeight).toBe('bold');
    expect(em.fontStyle).toBe('italic');
    expect(i.fontStyle).toBe('italic');
    expect(bq.marginLeft).toBe(40);
    expect(a.textDecoration).toBe('underline');
    expect(ul.paddingLeft).toBe(40);
    expect((ul as any).listStyleType).toBe('disc');
    expect((ol as any).listStyleType).toBe('decimal');
    expect(btn.paddingLeft).toBe(6);
    expect(btn.borderTopWidth).toBe(1);
    expect(br.cssType).toBe('br');
    expect(hr.borderTopWidth).toBe(1);
    expect(lbl.cssType).toBe('label');
    expect(li.cssType).toBe('li');

    // Preflight resets browser UA margins/paddings and list markers
    MasonView.preflight = true;
    const h1Pre = new MasonH1();
    const ulPre = new MasonUl();
    const btnPre = new MasonButton();
    expect(h1Pre.fontSize).toBe(32);
    expect(h1Pre.marginTop).toBe(0);
    expect(ulPre.paddingLeft).toBe(0);
    expect((ulPre as any).listStyleType).toBe('none');
    expect(btnPre.paddingLeft).toBe(0);

    // Reactive disabled/readonly/type properties
    btnPre.disabled = true;
    expect(btnPre.cssPseudoClasses.has('disabled')).toBe(true);
    const inp = new MasonInput();
    inp.readonly = true;
    expect(inp.editable).toBe(false);
    inp.type = 'password';
    expect(inp.secure).toBe(true);
    inp.disabled = true;
    expect(inp.cssPseudoClasses.has('disabled')).toBe(true);
  });

  it('installs Angular Mason with componentHosts, passthrough matchers, app-root & auto-detected Frame/Page/ActionBar', () => {
    // 1. Backward-compatible registerElement function form
    const legacyTags = new Map<string, new () => any>();
    installMason((tag, resolver) => {
      legacyTags.set(tag, resolver());
    });
    expect(legacyTags.get('button')).toBe(MasonButton);
    expect(legacyTags.get('textarea')).toBe(MasonTextArea);
    expect(legacyTags.get('ul')).toBe(MasonUl);
    expect(legacyTags.get('ol')).toBe(MasonOl);
    expect(legacyTags.get('br')).toBe(MasonBr);
    expect(legacyTags.get('h1')).toBe(MasonH1);
    expect(legacyTags.get('code')).toBe(MasonCode);
    expect(legacyTags.get('TextArea')).toBe(MasonTextArea);
    expect(legacyTags.get('UnorderedList')).toBe(MasonUl);
    expect(legacyTags.get('OrderedList')).toBe(MasonOl);

    // 2. Full Angular adapter with componentHosts
    const registry = new Map<string, () => new () => any>();
    class MockViewUtil {
      createView(name: string): any {
        const resolver = registry.get(name.toLowerCase());
        if (resolver) {
          const Ctor = resolver();
          return new Ctor();
        }
        return new ProxyViewContainer();
      }
    }
    class MockBaseRenderer {
      viewUtil = new MockViewUtil();
      selectRootElement(selector: string): any {
        return this.viewUtil.createView(selector);
      }
      createElement(name: string): any {
        const resolver = registry.get(name.toLowerCase());
        if (resolver) return this.viewUtil.createView(name);
        return this.viewUtil.createView('ProxyViewContainer');
      }
    }
    class MockEmulatedRenderer extends MockBaseRenderer {}
    class MockPageRouterOutlet {
      activateOnGoForward(viewUtil: MockViewUtil, selector: string): any {
        return viewUtil.createView(selector);
      }
    }

    const angularAdapter: AngularMasonAdapter = {
      registerElement(tag, resolver) {
        registry.set(tag.toLowerCase(), resolver);
      },
      isKnownView(name) {
        return registry.has(name.toLowerCase());
      },
      EmulatedRenderer: MockEmulatedRenderer,
      PageRouterOutlet: MockPageRouterOutlet,
      ɵViewUtil: { ViewUtil: MockViewUtil },
    };

    installMason({
      angular: angularAdapter,
      componentHosts: {
        passthrough: ['dp-legacy-shell', /^custom-outlet-/, (n) => n.endsWith('-proxy')],
      },
    });

    const renderer = new MockEmulatedRenderer();

    // App root stays a transparent ProxyViewContainer
    const appRoot = renderer.selectRootElement('dp-root');
    expect(appRoot).toBeInstanceOf(ProxyViewContainer);

    // Regular unregistered Angular component becomes a real MasonComponentHost (MasonView)
    const sidePanel = renderer.createElement('dp-side-panel');
    expect(sidePanel).toBeInstanceOf(MasonComponentHost);
    expect(sidePanel).toBeInstanceOf(MasonView);
    expect(sidePanel.nodeName).toBe('dp-side-panel');
    expect(sidePanel.tagName).toBe('dp-side-panel');
    expect(sidePanel.customCSSName).toBe('dp-side-panel');

    // Configured passthroughs stay ProxyViewContainer
    expect(renderer.createElement('router-outlet')).toBeInstanceOf(ProxyViewContainer);
    expect(renderer.createElement('page-router-outlet')).toBeInstanceOf(ProxyViewContainer);
    expect(renderer.createElement('dp-legacy-shell')).toBeInstanceOf(ProxyViewContainer);
    expect(renderer.createElement('custom-outlet-main')).toBeInstanceOf(ProxyViewContainer);
    expect(renderer.createElement('modal-proxy')).toBeInstanceOf(ProxyViewContainer);

    // Routed component built inside PageRouterOutlet.activateOnGoForward is passthrough immediately
    const outlet = new MockPageRouterOutlet();
    const routed = outlet.activateOnGoForward(renderer.viewUtil, 'dp-settings-page');
    expect(routed).toBeInstanceOf(ProxyViewContainer);
    expect(isMasonPassthroughElement('dp-settings-page')).toBe(true);

    // Auto-detection learns passthrough when a MasonComponentHost receives a Frame, Page, or ActionBar
    const firstFrameHost = renderer.createElement('dp-frame-wrapper') as MasonComponentHost;
    expect(firstFrameHost).toBeInstanceOf(MasonComponentHost);
    firstFrameHost.addChild(new Frame());
    expect(isMasonPassthroughElement('dp-frame-wrapper')).toBe(true);
    expect(renderer.createElement('dp-frame-wrapper')).toBeInstanceOf(ProxyViewContainer);

    const firstActionBarHost = renderer.createElement('dp-ab-wrapper') as MasonComponentHost;
    const nestedProxy = new ProxyViewContainer();
    nestedProxy.addChild(new Page());
    firstActionBarHost.addChild(nestedProxy);
    expect(isMasonPassthroughElement('dp-ab-wrapper')).toBe(true);

    const abDirect = renderer.createElement('dp-toolbar-page') as MasonComponentHost;
    abDirect.addChild(new ActionBar());
    expect(isMasonPassthroughElement('dp-toolbar-page')).toBe(true);
  });

  it('expands CSS shorthands, extra CSS properties, math functions, Color 4, and serializes into buildMasonCssBlock', () => {
    const scope = new CssScope(`
      .card {
        display: grid;
        flex: 1 0 120px;
        inset: 4px 8px;
        place-items: center end;
        place-content: space-between center;
        place-self: stretch start;
        margin-inline: 10 20;
        padding-block: 6 12;
        border: 2px dashed #445566;
        border-bottom: 1px solid oklch(0.65 0.15 240);
        gap: 8px 16px;
        overflow: hidden scroll;
        cursor: pointer;
        user-select: none;
        white-space: nowrap;
        word-break: break-word;
        overflow-wrap: anywhere;
        text-overflow: ellipsis;
        filter: blur(4px);
        backdrop-filter: blur(12px);
        mix-blend-mode: multiply;
        background-size: cover;
        background-position: center;
        background-repeat: no-repeat;
        transform-origin: 50% 0%;
        grid-auto-flow: dense;
        grid-auto-rows: minmax(40px, auto);
        grid-auto-columns: 1fr;
        grid-template-areas: "a b";
        grid-area: a;
        transition: opacity 200ms ease-out;
        width: clamp(120px, 50%, 480px);
        min-height: calc(100% - 24px);
        background-color: color-mix(in srgb, #ff0000 50%, #0000ff 50%);
      }
    `);

    const v = new MasonView();
    v.className = 'card';
    scope.apply(v);

    const css = buildMasonCssBlock(v, 'view');
    expect(css).toContain('display:grid');
    expect(css).toContain('flex-grow:1');
    expect(css).toContain('flex-shrink:0');
    expect(css).toContain('flex-basis:120px');
    expect(css).toContain('top:4px');
    expect(css).toContain('right:8px');
    expect(css).toContain('bottom:4px');
    expect(css).toContain('left:8px');
    expect(css).toContain('align-items:center');
    expect(css).toContain('justify-items:end');
    expect(css).toContain('align-content:space-between');
    expect(css).toContain('justify-content:center');
    expect(css).toContain('align-self:stretch');
    expect(css).toContain('justify-self:start');
    expect(css).toContain('margin-left:10px');
    expect(css).toContain('margin-right:20px');
    expect(css).toContain('padding-top:6px');
    expect(css).toContain('padding-bottom:12px');
    expect(css).toContain('border-top-width:2px;border-top-style:dashed;border-top-color:#445566');
    expect(css).toContain('border-bottom-width:1px;border-bottom-style:solid;border-bottom-color:');
    expect(css).toContain('row-gap:8px');
    expect(css).toContain('column-gap:16px');
    expect(css).toContain('overflow-x:hidden');
    expect(css).toContain('overflow-y:scroll');
    expect(css).toContain('cursor:pointer');
    expect(css).toContain('user-select:none');
    expect(css).toContain('white-space:nowrap');
    expect(css).toContain('word-break:break-word');
    expect(css).toContain('overflow-wrap:anywhere');
    expect(css).toContain('text-overflow:ellipsis');
    expect(css).toContain('filter:blur(4px)');
    expect(css).toContain('backdrop-filter:blur(12px)');
    expect(css).toContain('mix-blend-mode:multiply');
    expect(css).toContain('background-size:cover');
    expect(css).toContain('background-position:center');
    expect(css).toContain('background-repeat:no-repeat');
    expect(css).toContain('transform-origin:50% 0%');
    expect(css).toContain('grid-auto-flow:dense');
    expect(css).toContain('grid-auto-rows:minmax(40px, auto)');
    expect(css).toContain('grid-auto-columns:1fr');
    expect(css).toContain('grid-template-areas:"a b"');
    expect(css).toContain('grid-area:a');
    expect(css).toContain('transition:opacity 200ms ease-out');
    expect(css).toContain('width:clamp(120px, 50%, 480px)');
    expect(css).toContain('min-height:calc(100% - 24px)');
    expect(css).toContain('background-color:#800080');

    // Direct Style shorthand setters
    const direct = new MasonView();
    direct.style.insetInline = '12 24';
    direct.style.insetBlock = '4 8';
    direct.style.borderTop = '3px dotted #ff0000';
    direct.style.gap = '4px 10px';
    const directCss = buildMasonCssBlock(direct, 'view');
    expect(directCss).toContain('left:12px');
    expect(directCss).toContain('right:24px');
    expect(directCss).toContain('top:4px');
    expect(directCss).toContain('bottom:8px');
    expect(directCss).toContain('border-top-width:3px;border-top-style:dotted;border-top-color:#ff0000');
    expect(directCss).toContain('row-gap:4px');
    expect(directCss).toContain('column-gap:10px');
  });

  it('interpolates CSS transitions (numeric, length, color, transform) with cubic-bezier and fires lifecycle events', () => {
    expect(splitMasonTransition('opacity 200ms ease-in-out 50ms, background-color 0.3s linear')).toEqual([
      'opacity, background-color',
      '200ms, 0.3s',
      'ease-in-out, linear',
      '50ms, 0s',
    ]);

    const specs = parseMasonTransitionSpecs({
      transition: 'opacity 200ms linear, background-color 100ms cubic-bezier(0.25, 0.1, 0.25, 1)',
    });
    expect(specs).toHaveLength(2);
    expect(specs[0]!.durationMs).toBe(200);
    expect(cubicBezier(0.25, 0.1, 0.25, 1)(0.5)).toBeGreaterThan(0.5);
    expect(parseMasonEasing('ease-in-out')?.(0.5)).toBeCloseTo(0.5, 2);

    const view = new MasonView();
    const events: string[] = [];
    view.addEventListener('transitionrun', (e: any) => events.push(`run:${e.propertyName}`));
    view.addEventListener('transitionstart', (e: any) => events.push(`start:${e.propertyName}`));
    view.addEventListener('transitionend', (e: any) => events.push(`end:${e.propertyName}`));

    startMasonTransition(view, 'opacity', 0, 1, {
      durationMs: 200,
      delayMs: 0,
      easing: parseMasonEasing('linear')!,
    });
    startMasonTransition(view, 'background-color', '#000000', '#ffffff', {
      durationMs: 200,
      delayMs: 0,
      easing: parseMasonEasing('linear')!,
    });
    expect(getActiveMasonTransitionCount(view)).toBe(2);

    stepMasonTransitions(100);
    expect(view.opacity).toBeCloseTo(0.5, 2);
    expect(view.style.backgroundColor?.r).toBeGreaterThan(120);
    expect(view.style.backgroundColor?.r).toBeLessThan(135);

    stepMasonTransitions(100);
    expect(view.opacity).toBe(1);
    expect(view.style.backgroundColor?.hex).toBe('#FFFFFF');
    expect(getActiveMasonTransitionCount(view)).toBe(0);
    expect(events).toContain('run:opacity');
    expect(events).toContain('start:opacity');
    expect(events).toContain('end:opacity');

    // Cancellation
    startMasonTransition(view, 'opacity', 1, 0, {
      durationMs: 300,
      delayMs: 0,
      easing: parseMasonEasing('ease')!,
    });
    cancelMasonTransitions(view);
    expect(getActiveMasonTransitionCount(view)).toBe(0);
  });

  it('matches :hover, :active, :focus, :disabled, :first-child, :last-child, and :nth-child(An+B) on MasonView trees', () => {
    const scope = new CssScope(`
      .item { opacity: 1; }
      .item:hover { opacity: 0.9; }
      .item:active { opacity: 0.8; }
      .item:focus { opacity: 0.7; }
      .item:disabled { opacity: 0.4; }
      .item:first-child { z-index: 1; }
      .item:last-child { z-index: 99; }
      .item:nth-child(even) { order: 2; }
      .item:nth-child(2n+1) { order: 1; }
      .item:nth-child(3) { margin-left: 15; }
    `);

    const list = new MasonView();
    const items = [new MasonView(), new MasonView(), new MasonView(), new MasonView()];
    for (const item of items) {
      item.className = 'item';
      list.addChild(item);
    }
    scope.apply(list);

    expect(items[0]!.zIndex).toBe(1);
    expect(items[3]!.zIndex).toBe(99);
    expect(items[0]!.order).toBe(1);
    expect(items[1]!.order).toBe(2);
    expect(items[2]!.order).toBe(1);
    expect(items[3]!.order).toBe(2);
    expect(items[2]!.marginLeft).toBe(15);
    expect(items[1]!.marginLeft).toBe(0);

    // Pointer & focus events automatically trigger pseudo-class re-evaluation
    items[0]!.dispatchPointerEvent('pointerenter');
    expect(items[0]!.opacity).toBe(0.9);
    items[0]!.dispatchPointerEvent('pointerdown');
    expect(items[0]!.opacity).toBe(0.8);
    items[0]!.dispatchPointerEvent('pointerup');
    expect(items[0]!.opacity).toBe(0.9);
    items[0]!.dispatchPointerEvent('pointerleave');
    expect(items[0]!.opacity).toBe(1);

    items[1]!.focus();
    expect(items[1]!.opacity).toBe(0.7);
    items[1]!.blur();
    expect(items[1]!.opacity).toBe(1);

    items[2]!.isEnabled = false;
    expect(items[2]!.opacity).toBe(0.4);
  });

  it('provides pure browser/build-time Mason Web Compat utilities', () => {
    expect(MASON_WEB_BASE_CSS).toContain('scroll');
    expect(MASON_WEB_BASE_CSS).toContain('GridLayout');
    expect(MASON_WEB_BASE_CSS).toContain('box-sizing: border-box');

    // normalizeMasonCssValue
    expect(normalizeMasonCssValue('padding', '6 12')).toBe('6px 12px');
    expect(normalizeMasonCssValue('width', '240')).toBe('240px');
    expect(normalizeMasonCssValue('margin', '0 8')).toBe('0 8px');
    expect(normalizeMasonCssValue('--fontsize', '14')).toBe('14px');
    expect(normalizeMasonCssValue('border', '1 solid #333')).toBe('1px solid #333');
    expect(normalizeMasonCssValue('line-height', '1.5')).toBe('1.5');
    expect(normalizeMasonCssValue('opacity', '0.75')).toBe('0.75');
    expect(normalizeMasonCssValue('flex-grow', '1')).toBe('1');
    expect(normalizeMasonCssValue('z-index', '10')).toBe('10');

    // transformMasonCssForWeb
    const transformed = transformMasonCssForWeb(`
      .row {
        padding: 8 16;
        border-bottom-width: 1;
        border-bottom-color: #222;
        line-height: 1.4;
        opacity: 0.9;
        --fontsize: 15;
      }
      @media (min-width: 768px) {
        .row { gap: 12; }
      }
    `);
    expect(transformed).toContain('padding: 8px 16px');
    expect(transformed).toContain('border-bottom-width: 1px');
    expect(transformed).toContain('border-bottom-style: solid');
    expect(transformed).toContain('line-height: 1.4');
    expect(transformed).toContain('opacity: 0.9');
    expect(transformed).toContain('--fontsize: 15px');
    expect(transformed).toContain('gap: 12px');

    expect(transformMasonInlineStyleForWeb('width: 48; border-width: 2;')).toContain('width: 48px');
    expect(transformMasonInlineStyleForWeb('width: 48; border-width: 2;')).toContain('border-style: solid');

    // installMasonWeb idempotency + click->tap bridge
    const elements = new Map<string, any>();
    const appended: any[] = [];
    const docListeners = new Map<string, Array<(ev: any) => void>>();
    const mockDoc = {
      getElementById: (id: string) => elements.get(id) ?? null,
      createElement: (_tag: string) => ({ id: '', textContent: null }),
      head: {
        appendChild(node: any) {
          elements.set(node.id, node);
          appended.push(node);
          return node;
        },
      },
      addEventListener(type: string, fn: (ev: any) => void) {
        const list = docListeners.get(type) ?? [];
        list.push(fn);
        docListeners.set(type, list);
      },
    };

    const s1 = installMasonWeb(mockDoc);
    const s2 = installMasonWeb(mockDoc);
    expect(s1).toBe(s2);
    expect(s1?.id).toBe(MASON_WEB_STYLE_ID);
    expect(appended).toHaveLength(1);
    expect(s1?.textContent).toContain('box-sizing: border-box');

    // Verify click -> tap dispatch
    let dispatchedTap: any = null;
    const prevCustomEvent = (globalThis as Record<string, unknown>)['CustomEvent'];
    (globalThis as Record<string, unknown>)['CustomEvent'] = class {
      constructor(public type: string, public init: any) {}
    };
    try {
      const clickHandler = docListeners.get('click')?.[0];
      expect(clickHandler).toBeDefined();
      clickHandler!({
        clientX: 42,
        clientY: 84,
        target: {
          dispatchEvent(ev: any) {
            dispatchedTap = ev;
          },
        },
      });
      expect(dispatchedTap?.type).toBe('tap');
      expect(dispatchedTap?.init?.detail?.clientX).toBe(42);
    } finally {
      if (prevCustomEvent === undefined) {
        delete (globalThis as Record<string, unknown>)['CustomEvent'];
      } else {
        (globalThis as Record<string, unknown>)['CustomEvent'] = prevCustomEvent;
      }
    }
  });

  it('accepts var(--*) on view.color / view.style.color / backgroundColor / borderColor without throwing and resolves live CSS variables', () => {
    const scope = new CssScope(`
      :root {
        --theme-accent-color: #ff5500;
        --theme-surface: #18181b;
        --theme-border: #3f3f46;
      }
    `);

    const root = new MasonView();
    const icon = new MasonText();
    const card = new MasonView();

    // Must never throw even when detached (before parent / CSS variable scope is attached)
    expect(() => {
      icon.color = 'var(--theme-accent-color)';
      card.backgroundColor = 'var(--theme-surface)';
      card.borderTopWidth = 1;
      card.borderColor = 'var(--theme-border)';
    }).not.toThrow();

    const styleBound = new MasonText();
    expect(() => {
      styleBound.style.color = 'var(--theme-accent-color)';
      styleBound.style.backgroundColor = 'var(--theme-surface)';
      styleBound.style.borderColor = 'var(--theme-border)';
    }).not.toThrow();

    root.addChild(icon);
    root.addChild(card);
    root.addChild(styleBound);
    scope.apply(root);

    // Both direct view.* and view.style.* resolve to live CSS variable colors
    expect(icon.style.color?.hex).toBe('#FF5500');
    expect(styleBound.style.color?.hex).toBe('#FF5500');
    expect(card.style.backgroundColor?.hex).toBe('#18181B');
    expect(card.style.borderTopColor?.hex).toBe('#3F3F46');

    // Mason CSS block serializer emits resolved colors for Rust ns-mason-core
    expect(buildMasonCssBlock(icon, 'text')).toContain('color:#ff5500');
    expect(buildMasonCssBlock(styleBound, 'text')).toContain('color:#ff5500');
    const cardCss = buildMasonCssBlock(card, 'view');
    expect(cardCss).toContain('background-color:#18181b');
    expect(cardCss).toContain('border-top-color:#3f3f46');

    // Dynamic CSS variable update re-resolves live
    root.style.setUnscopedCssVariable('--theme-accent-color', '#00cc88');
    expect(icon.style.color?.hex).toBe('#00CC88');
    expect(styleBound.style.color?.hex).toBe('#00CC88');
    expect(buildMasonCssBlock(icon, 'text')).toContain('color:#00cc88');
    expect(buildMasonCssBlock(styleBound, 'text')).toContain('color:#00cc88');
  });

  it('bubbles pointer/tap/contextmenu events honoring stopPropagation(), deduplicates contextmenu, enables :hover, layoutChanged, keydown, and scrollTo(options)', () => {
    let eventCb: ((nodeId: number, evType: string, payloadJson: string) => void) | null = null;
    const enabledMasks = new Map<number, number>();
    const scrollCalls: Array<{ id: number; x: number; y: number; animated: boolean }> = [];
    let currentRect = { x: 0, y: 0, width: 400, height: 600 };

    const mockWinUI: MasonWinUIBridge = {
      ExecBatch: (cmds, strs) => {
        const decoded = decodeMasonBatch(cmds, strs);
        for (const cmd of decoded.commands) {
          if (cmd.opcode === MasonBatchOpcode.OP_SET_EVENT_MASK) {
            enabledMasks.set(cmd.nodeId, cmd.eventMask);
          } else if (cmd.opcode === MasonBatchOpcode.OP_SET_SCROLL_OPTIONS && cmd.applyScrollTo) {
            scrollCalls.push({
              id: cmd.nodeId,
              x: cmd.scrollX,
              y: cmd.scrollY,
              animated: cmd.animated,
            });
          }
        }
        return decoded.commands.length;
      },
      GetNativeView: (id) => ({ id }),
      SetRoot: () => {},
      GetBoundingRectJson: () => JSON.stringify(currentRect),
      SetEventCallback: (cb) => {
        eventCb = cb;
      },
    };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { Mason: { NsMasonBatchWinUIBackend: mockWinUI } },
    };

    const hoverScope = new CssScope(`
      .menu-backdrop:hover { opacity: 0.95; }
      button:hover { opacity: 0.9; }
    `);
    const backdrop = new MasonView();
    backdrop.styleScope = hoverScope;
    backdrop.className = 'menu-backdrop';
    const menuItem = new MasonButton();
    const searchInput = new MasonInput();
    const scroller = new MasonScroll();
    backdrop.addChild(menuItem);
    backdrop.addChild(searchInput);
    backdrop.addChild(scroller);

    const log: string[] = [];
    let stopOnItem = true;
    backdrop.addEventListener('tap', (ev: any) => {
      log.push(`backdrop:tap:${ev.target === menuItem}:${ev.currentTarget === backdrop}`);
    });
    menuItem.addEventListener('tap', (ev: any) => {
      log.push(`item:tap:${ev.target === menuItem}:${ev.currentTarget === menuItem}`);
      if (stopOnItem) ev.stopPropagation();
    });

    let ctxCount = 0;
    menuItem.addEventListener('pointerdown', () => {});
    menuItem.addEventListener('contextmenu', () => {
      ctxCount++;
    });

    const keys: string[] = [];
    searchInput.addEventListener('keydown', (ev: any) => {
      keys.push(`${ev.key}:${ev.code}`);
    });

    const layoutSizes: string[] = [];
    scroller.addEventListener('layoutChanged', (ev: any) => {
      layoutSizes.push(`${ev.width}x${ev.height}`);
    });

    const roSizes: string[] = [];
    const ro = new MasonResizeObserver((entries) => {
      for (const e of entries) {
        roSizes.push(`${e.contentRect.width}x${e.contentRect.height}`);
      }
    });
    ro.observe(scroller);

    backdrop._setupUI(null);
    flushMasonBatchQueue();

    const backdropId = (backdrop.nativeViewProtected as { id: number }).id;
    const itemId = (menuItem.nativeViewProtected as { id: number }).id;
    const inputId = (searchInput.nativeViewProtected as { id: number }).id;
    const scrollId = (scroller.nativeViewProtected as { id: number }).id;

    // 1. CSS :hover automatically enabled on classed views and buttons
    expect((enabledMasks.get(backdropId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);
    expect((enabledMasks.get(itemId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);
    // 2. LAYOUT mask automatically enabled on MasonScroll & layoutChanged listeners
    expect(MasonEventMask.LAYOUT).toBe(256);
    expect((enabledMasks.get(scrollId) ?? 0) & MasonBatchEventMask.Layout).toBe(
      MasonBatchEventMask.Layout,
    );
    // 3. INPUT mask enabled when keydown listener is attached
    expect((enabledMasks.get(inputId) ?? 0) & MasonBatchEventMask.InputChange).toBe(
      MasonBatchEventMask.InputChange,
    );

    // 4. Tap with stopPropagation() does NOT reach backdrop
    eventCb!(itemId, 'tap', JSON.stringify({ pointerId: 1, clientX: 20, clientY: 15 }));
    expect(log).toEqual(['item:tap:true:true']);

    // 5. Tap without stopPropagation() bubbles up to backdrop with preserved target & updated currentTarget
    log.length = 0;
    stopOnItem = false;
    eventCb!(itemId, 'tap', JSON.stringify({ pointerId: 1, clientX: 20, clientY: 15 }));
    expect(log).toEqual(['item:tap:true:true', 'backdrop:tap:true:true']);

    // 6. Right-click pointerdown(button=2) + pointerup + native contextmenu fires contextmenu ONCE (never double)
    eventCb!(itemId, 'pointerdown', JSON.stringify({ pointerId: 9, button: 2, clientX: 30, clientY: 40 }));
    eventCb!(itemId, 'pointerup', JSON.stringify({ pointerId: 9, button: 2, clientX: 30, clientY: 40 }));
    eventCb!(itemId, 'contextmenu', JSON.stringify({ pointerId: 9, button: 2, clientX: 30, clientY: 40 }));
    expect(ctxCount).toBe(1);

    // Standalone contextmenu (without prior pointerdown) still dispatches cleanly
    eventCb!(itemId, 'contextmenu', JSON.stringify({ pointerId: 10, button: 2, clientX: 30, clientY: 40 }));
    expect(ctxCount).toBe(2);

    // 7. Escape keydown on input dispatches cleanly
    eventCb!(inputId, 'keydown', JSON.stringify({ key: 'Escape', code: 'Escape', ctrlKey: false }));
    expect(keys).toEqual(['Escape:Escape']);

    // 8. layoutChanged notifies listeners AND ResizeObserver
    currentRect = { x: 0, y: 0, width: 640, height: 480 };
    eventCb!(scrollId, 'layoutChanged', JSON.stringify({ x: 0, y: 0, width: 640, height: 480 }));
    flushMasonObservers();
    expect(layoutSizes).toEqual(['640x480']);
    expect(roSizes).toContain('640x480');

    // 9. MasonScroll.scrollTo supports Web DOM { top, left, behavior } options AND positional args
    scroller.scrollTo({ top: 240, behavior: 'smooth' });
    scroller.scrollTo({ left: 32, behavior: 'auto' });
    scroller.scrollTo(10, 20, true);
    flushMasonBatchQueue();
    expect(scrollCalls).toEqual([
      { id: scrollId, x: 0, y: 240, animated: true },
      { id: scrollId, x: 32, y: 240, animated: false },
      { id: scrollId, x: 10, y: 20, animated: true },
    ]);

    ro.disconnect();
    backdrop._tearDownUI(true);
  });

  it('sets MasonEventMask.HOVER only on nodes matching a :hover rule or explicit pointerenter/pointerleave listener, and re-syncs when className flips mightMatchHover', () => {
    const enableCalls: Array<{ id: number; mask: number }> = [];
    const latestMask = new Map<number, number>();

    const mockWinUI: MasonWinUIBridge = {
      ExecBatch: (cmds, strs) => {
        const decoded = decodeMasonBatch(cmds, strs);
        for (const cmd of decoded.commands) {
          if (cmd.opcode === MasonBatchOpcode.OP_SET_EVENT_MASK) {
            enableCalls.push({ id: cmd.nodeId, mask: cmd.eventMask });
            latestMask.set(cmd.nodeId, cmd.eventMask);
          }
        }
        return decoded.commands.length;
      },
      GetNativeView: (id) => ({ id }),
      SetRoot: () => {},
      SetEventCallback: () => {},
    };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { Mason: { NsMasonBatchWinUIBackend: mockWinUI } },
    };

    const scope = new CssScope(`
      .plain-row { padding: 8; }
      .hover-row:hover { background-color: #222222; }
      #special-btn:hover { opacity: 0.8; }
      button:hover { opacity: 0.9; }
    `);

    const root = new MasonView();
    root.styleScope = scope;
    root.className = 'app-shell';

    const plainRow = new MasonView();
    plainRow.className = 'plain-row';

    const hoverRow = new MasonView();
    hoverRow.className = 'hover-row';

    const explicitListenerNode = new MasonView();
    explicitListenerNode.className = 'plain-row';
    explicitListenerNode.addEventListener('pointerenter', () => {});

    const idHoverNode = new MasonView();
    idHoverNode.id = 'special-btn';

    const typeHoverBtn = new MasonButton();

    root.addChild(plainRow);
    root.addChild(hoverRow);
    root.addChild(explicitListenerNode);
    root.addChild(idHoverNode);
    root.addChild(typeHoverBtn);

    expect(scope.mightMatchHover(root)).toBe(false);
    expect(scope.mightMatchHover(plainRow)).toBe(false);
    expect(scope.mightMatchHover(hoverRow)).toBe(true);
    expect(scope.mightMatchHover(idHoverNode)).toBe(true);
    expect(scope.mightMatchHover(typeHoverBtn)).toBe(true);

    root._setupUI(null);
    flushMasonBatchQueue();

    const rootId = (root.nativeViewProtected as { id: number }).id;
    const plainId = (plainRow.nativeViewProtected as { id: number }).id;
    const hoverId = (hoverRow.nativeViewProtected as { id: number }).id;
    const listenerId = (explicitListenerNode.nativeViewProtected as { id: number }).id;
    const specialId = (idHoverNode.nativeViewProtected as { id: number }).id;
    const btnId = (typeHoverBtn.nativeViewProtected as { id: number }).id;

    // Non-hover nodes must NOT get HOVER (and mask === 0 skips OP_SET_EVENT_MASK completely!)
    expect(latestMask.get(rootId) ?? 0).toBe(0);
    expect(latestMask.get(plainId) ?? 0).toBe(0);
    expect(enableCalls.filter((c) => c.id === rootId)).toHaveLength(0);
    expect(enableCalls.filter((c) => c.id === plainId)).toHaveLength(0);

    // Matching :hover class / id / type and explicit pointerenter listener DO get HOVER
    expect((latestMask.get(hoverId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);
    expect((latestMask.get(listenerId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);
    expect((latestMask.get(specialId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);
    expect((latestMask.get(btnId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);

    // Dynamically flipping className on plainRow to 'hover-row' enables HOVER, and flipping back clears it
    plainRow.className = 'plain-row hover-row';
    flushMasonBatchQueue();
    expect((latestMask.get(plainId) ?? 0) & MasonBatchEventMask.Hover).toBe(MasonBatchEventMask.Hover);
    plainRow.className = 'plain-row';
    flushMasonBatchQueue();
    expect((latestMask.get(plainId) ?? 0) & MasonBatchEventMask.Hover).toBe(0);

    root._tearDownUI(true);
  });

  it('prevents :hover subtree storms, descendant cache busts, and bogus cssVariablesVersion bumps when no :hover ancestor combinator exists', () => {
    // Include 95+ :root variables + a non-hover combinator rule (mirroring real Dyad stylesheets)
    const varsCss = Array.from({ length: 95 }, (_, i) => `--tok-${i}: #${(0x100000 + i).toString(16)};`).join('\n');
    const scope = new CssScope(`
      :root { ${varsCss} }
      .dp-row { background-color: var(--tok-0); }
      .dp-row:hover { background-color: var(--tok-1); }
      .dp-list-item-selected .dp-list-item-label { color: #ff0000; }
    `);

    const root = new MasonView();
    root.styleScope = scope;
    root.className = 'dp-app-root';

    const rows: MasonView[] = [];
    for (let i = 0; i < 60; i++) {
      const row = new MasonView();
      row.className = 'dp-row';
      const lbl = new MasonText();
      lbl.className = 'dp-list-item-label';
      lbl.text = `Track ${i}`;
      row.addChild(lbl);
      root.addChild(row);
      rows.push(row);
    }

    scope.apply(root);

    const varsVerAfterMount = getCssVariablesVersion();
    const applySpy = vi.spyOn(scope, 'applyToView');
    const statsBefore = scope.getSelectorCacheStats();

    // Toggling :hover on root MUST NOT apply to any of the 120 descendants or bump cssVariablesVersion
    root.addPseudoClass('hover');
    root.deletePseudoClass('hover');

    expect(applySpy).toHaveBeenCalledTimes(2); // ONLY root enter + root leave (0 descendants!)
    expect(getCssVariablesVersion()).toBe(varsVerAfterMount);

    // Re-matching a descendant while root is hovered MUST hit the selector cache (0 misses!)
    root.addPseudoClass('hover');
    const statsMid = scope.getSelectorCacheStats();
    scope.matchSelectors(rows[0]!);
    scope.matchSelectors(rows[0]!._children[0]!);
    const statsAfter = scope.getSelectorCacheStats();
    expect(statsAfter.misses).toBe(statsMid.misses);
    expect(statsAfter.hits).toBe(statsMid.hits + 2);
    expect(statsMid.misses).toBeGreaterThanOrEqual(statsBefore.misses);
    root.deletePseudoClass('hover');

    // Verify a REAL :hover ancestor combinator STILL updates descendants properly
    const hoverCombScope = new CssScope(`
      .card .title { color: #111111; }
      .card:hover .title { color: #00ff00; }
    `);
    const card = new MasonView();
    card.styleScope = hoverCombScope;
    card.className = 'card';
    const title = new MasonText();
    title.className = 'title';
    card.addChild(title);
    hoverCombScope.apply(card);
    expect(title.style.color?.hex).toBe('#111111');
    card.addPseudoClass('hover');
    expect(title.style.color?.hex).toBe('#00FF00');
    card.deletePseudoClass('hover');
    expect(title.style.color?.hex).toBe('#111111');
  });

  it('avoids subtree re-apply on non-combinator tab class toggles while still updating real combinator and CSS-variable descendants', () => {
    const scope = new CssScope(`
      .dp-collection-tab-panel { display: none; }
      .dp-collection-tab-panel-active { display: flex; }
      .dp-list-item-label { color: #888888; }
      .dp-list-item-selected .dp-list-item-label { color: #ffffff; }
      .dp-theme-dark { --accent: #ff00aa; }
      .dp-accent-text { color: var(--accent); }
    `);

    const root = new MasonView();
    root.styleScope = scope;
    root.className = 'dp-shell';

    const tabPanel = new MasonView();
    tabPanel.className = 'dp-collection-tab-panel';
    for (let i = 0; i < 100; i++) {
      const child = new MasonView();
      child.className = 'dp-track-row';
      tabPanel.addChild(child);
    }

    const listItem = new MasonView();
    listItem.className = 'dp-list-item';
    const label = new MasonText();
    label.className = 'dp-list-item-label';
    listItem.addChild(label);

    const themedBox = new MasonView();
    themedBox.className = 'dp-box';
    const accentText = new MasonText();
    accentText.className = 'dp-accent-text';
    themedBox.addChild(accentText);

    root.addChild(tabPanel);
    root.addChild(listItem);
    root.addChild(themedBox);
    scope.apply(root);

    // 1. Toggling non-combinator tab class MUST only call applyToView on tabPanel (1 call, NOT 101!)
    const spy = vi.spyOn(scope, 'applyToView');
    tabPanel.className = 'dp-collection-tab-panel dp-collection-tab-panel-active';
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(tabPanel, undefined);
    expect(buildMasonCssBlock(tabPanel, 'view')).toContain('display:flex');

    tabPanel.className = 'dp-collection-tab-panel';
    expect(spy).toHaveBeenCalledTimes(2);
    expect(buildMasonCssBlock(tabPanel, 'view')).toContain('display:none');

    // 2. Toggling a REAL combinator class (.dp-list-item-selected) MUST update matching descendant
    expect(label.style.color?.hex).toBe('#888888');
    listItem.className = 'dp-list-item dp-list-item-selected';
    expect(label.style.color?.hex).toBe('#FFFFFF');
    listItem.className = 'dp-list-item';
    expect(label.style.color?.hex).toBe('#888888');

    // 3. Toggling a class that changes a scoped CSS variable MUST update descendants reading var(--accent)
    themedBox.className = 'dp-box dp-theme-dark';
    expect(accentText.style.color?.hex).toBe('#FF00AA');
  });

  it('splits MasonEventMask.POINTER_MOVE (512) from POINTER (2)', () => {
    let nextId = 1;
    const latestMask = new Map<number, number>();
    setMasonHostAdapter({
      kind: 'windows-winui',
      isAvailable: () => true,
      createNode: () => nextId++,
      getNativeView: (_v, id) => ({ id }),
      applyCssBlock() {},
      setOpacity() {},
      setClip() {},
      setText() {},
      setFontFamily() {},
      setImageSrc() {},
      setInputProps() {},
      setInputText() {},
      setInputHint() {},
      events: {
        enableEvents: (_v, id, mask) => {
          latestMask.set(id, mask);
        },
        setPseudoState() {},
        setAria() {},
      },
    });

    expect(MasonEventMask.POINTER).toBe(2);
    expect(MasonEventMask.POINTER_MOVE).toBe(512);

    const view = new MasonView();
    const onDown = () => {};
    const onMove = () => {};
    view.addEventListener('pointerdown', onDown);
    view._setupUI(null);

    const id = (view.nativeViewProtected as { id: number }).id;
    expect(latestMask.get(id)).toBe(MasonEventMask.POINTER);
    expect((latestMask.get(id) ?? 0) & MasonEventMask.POINTER_MOVE).toBe(0);

    view.addEventListener('pointermove', onMove);
    expect(latestMask.get(id)).toBe(MasonEventMask.POINTER | MasonEventMask.POINTER_MOVE);

    view.removeEventListener('pointermove', onMove);
    expect(latestMask.get(id)).toBe(MasonEventMask.POINTER);

    view._tearDownUI(true);
  });

  it('cuts WinUI mount bridge crossings: <=1 EnableEvents per node (0 when mask===0), lazy GetNativeView, and skips redundant SetClip/SetFontFamily', () => {
    const enableCallsByNode = new Map<number, number[]>();
    let getNativeViewCount = 0;
    const cssBlocks: string[] = [];

    const mockWinUI: MasonWinUIBridge = {
      ExecBatch: (cmds, strs) => {
        const decoded = decodeMasonBatch(cmds, strs);
        for (const cmd of decoded.commands) {
          if (cmd.opcode === MasonBatchOpcode.OP_APPLY_CSS_DECLS) {
            cssBlocks.push(cmd.value);
          } else if (cmd.opcode === MasonBatchOpcode.OP_SET_EVENT_MASK) {
            const list = enableCallsByNode.get(cmd.nodeId) ?? [];
            list.push(cmd.eventMask);
            enableCallsByNode.set(cmd.nodeId, list);
          }
        }
        return decoded.commands.length;
      },
      GetNativeView: (id) => {
        getNativeViewCount++;
        return { winuiId: id };
      },
      SetRoot: () => {},
      SetEventCallback: () => {},
    };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { Mason: { NsMasonBatchWinUIBackend: mockWinUI } },
    };

    const root = new MasonView();
    root.style.overflow = 'hidden';

    const clickable = new MasonView();
    clickable.style.overflow = 'hidden';
    clickable.addEventListener('tap', () => {});

    const text = new MasonText();
    text.text = 'Hello';
    text.style.fontFamily = 'Segoe UI';

    root.addChild(clickable);
    root.addChild(text);

    root._setupUI(null);
    flushMasonBatchQueue();

    // 1. ZERO GetNativeView calls during mount!
    expect(getNativeViewCount).toBe(0);
    // 2. Inline overflow & font-family emitted ONCE inside initial CSS blocks (no duplicate standalone clip/font blocks)!
    expect(cssBlocks.some((c) => c.includes('overflow:hidden'))).toBe(true);
    expect(cssBlocks.some((c) => c.includes('font-family:Segoe UI'))).toBe(true);
    expect(cssBlocks.filter((c) => c === 'overflow:hidden;')).toHaveLength(0);
    expect(cssBlocks.filter((c) => c === 'font-family:Segoe UI;')).toHaveLength(0);

    // 3. OP_SET_EVENT_MASK emitted 0 times for mask===0 nodes (root=1, text=3) and AT MOST ONCE for clickable (id=2)!
    expect(enableCallsByNode.get(1)).toBeUndefined();
    expect(enableCallsByNode.get(3)).toBeUndefined();
    expect(enableCallsByNode.get(2)).toEqual([MasonBatchEventMask.TapClick]);

    // 4. Reading nativeViewProtected lazily materializes & caches ONLY that node
    const rootNative = root.nativeViewProtected as { winuiId: number };
    expect(rootNative).toEqual({ winuiId: 1 });
    expect(getNativeViewCount).toBe(1);
    expect(root.nativeViewProtected).toBe(rootNative);
    expect(getNativeViewCount).toBe(1);

    // 5. Teardown MUST NOT materialize untouched children's native views
    root._tearDownUI(true);
    expect(getNativeViewCount).toBe(1);
  });

  it('drives true 1-crossing MASON_BATCH_PROTOCOL v1 ExecBatch on Windows with synchronous read barriers', async () => {
    const batches: Array<{ cmds: Uint8Array; strs: Uint8Array }> = [];
    const barrierLog: string[] = [];
    let batchEventCb: ((nodeId: number, evType: string, json: string) => void) | null = null;

    const mockBatch: MasonWinUIBridge = {
      SetEventCallback: (cb) => {
        batchEventCb = cb;
      },
      ExecBatch: (cmdBytes, strBytes) => {
        barrierLog.push(`ExecBatch:${batches.length + 1}`);
        batches.push({ cmds: cmdBytes.slice(), strs: strBytes.slice() });
        return decodeMasonBatch(cmdBytes, strBytes).commands.length;
      },
      SetRoot: (id) => {
        barrierLog.push(`SetRoot:${id}`);
      },
      GetNativeView: (id) => {
        barrierLog.push(`GetNativeView:${id}`);
        return { nativeId: id };
      },
      GetBoundingRectJson: (id) => {
        barrierLog.push(`GetBoundingRectJson:${id}`);
        return JSON.stringify({ x: 4, y: 8, width: 400, height: 240 });
      },
      GetScrollOffsetJson: (id) => {
        barrierLog.push(`GetScrollOffsetJson:${id}`);
        return JSON.stringify({ x: 16, y: 92 });
      },
      SetPointerCapture: (id, pid) => {
        barrierLog.push(`SetPointerCapture:${id}:${pid}`);
        return true;
      },
      AdoptForeignElement: () => {
        barrierLog.push('AdoptForeignElement');
        return 50;
      },
      CaptureRootPng: (pngPath) => {
        barrierLog.push(`CaptureRootPng:${pngPath}`);
        return pngPath;
      },
      DumpTreeJson: () => {
        barrierLog.push('DumpTreeJson');
        return '[{"nodeId":1}]';
      },
      SimulateEvent: (nodeId, eventType, payloadJson) => {
        barrierLog.push(`SimulateEvent:${nodeId}:${eventType}`);
        batchEventCb?.(nodeId, eventType, payloadJson);
        return true;
      },
    };

    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { Mason: { NsMasonBatchWinUIBackend: mockBatch } },
    };

    expect(getResolvedWinUIMasonBackendName()).toBe('modular');
    expect(getMasonHostAdapter()?.kind).toBe('windows-winui');

    const root = new MasonView();
    root.style.display = 'flex';
    root.style.gap = 12;

    const title = new MasonText();
    title.text = 'Batch Fast Path';
    const img = new MasonImage();
    img.src = '~/hero.png';
    const scroll = new MasonScroll();
    scroll.orientation = 'horizontal';
    scroll.scrollBarIndicatorVisible = false;
    const input = new MasonInput();
    input.placeholder = 'Search';
    input.text = 'abc';
    const btn = new MasonButton();
    btn.addEventListener('tap', () => {});

    root.addChild(title);
    root.addChild(img);
    root.addChild(scroll);
    root.addChild(input);
    root.addChild(btn);

    // Mounting the whole 6-node tree must perform ZERO ExecBatch crossings synchronously!
    root._setupUI(null);
    expect(batches).toHaveLength(0);

    // Microtask coalesces ALL 6 nodes + CSS + text + image + scroll + input + events into ONE ExecBatch call!
    await Promise.resolve();
    expect(batches).toHaveLength(1);
    const decoded = decodeMasonBatch(batches[0]!.cmds, batches[0]!.strs);
    expect(decoded.magic).toBe(0x4d424154);
    expect(decoded.version).toBe(1);

    const createOps = decoded.commands.filter((c) => c.opcode === MasonBatchOpcode.OP_CREATE_NODE);
    expect(createOps.map((c) => (c.opcode === MasonBatchOpcode.OP_CREATE_NODE ? c.kind : -1))).toEqual([
      MasonBatchNodeKind.View,
      MasonBatchNodeKind.Text,
      MasonBatchNodeKind.Image,
      MasonBatchNodeKind.Scroll,
      MasonBatchNodeKind.Input,
      MasonBatchNodeKind.Button,
    ]);
    expect(
      decoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'Batch Fast Path'),
    ).toBe(true);
    expect(
      decoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_IMAGE_SRC && c.value === '~/hero.png'),
    ).toBe(true);
    expect(decoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_SCROLL_OPTIONS)).toBe(true);
    expect(
      decoded.commands.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_INPUT_PROP &&
          c.propId === MasonBatchInputProp.Placeholder &&
          c.value === 'Search',
      ),
    ).toBe(true);
    expect(
      decoded.commands.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_EVENT_MASK &&
          (c.eventMask & MasonBatchEventMask.TapClick) !== 0,
      ),
    ).toBe(true);
    expect(barrierLog).toEqual(['ExecBatch:1', 'SetRoot:1']);

    // Mutate pseudo-state, ARIA, and text, then hit a synchronous read barrier (getBoundingClientRect) -> flushes BEFORE read!
    barrierLog.length = 0;
    btn.disabled = true;
    root.ariaLabel = 'Main Shell';
    title.text = 'Updated';
    const rect = root.getBoundingClientRect();
    expect(rect.width).toBe(400);
    expect(rect.height).toBe(240);
    expect(barrierLog).toEqual(['ExecBatch:2', 'GetBoundingRectJson:1']);

    const batch2 = decodeMasonBatch(batches[1]!.cmds, batches[1]!.strs);
    expect(
      batch2.commands.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_PSEUDO_STATE &&
          (c.pseudoMask & MasonBatchPseudoState.Disabled) !== 0,
      ),
    ).toBe(true);
    expect(
      batch2.commands.some(
        (c) =>
          c.opcode === MasonBatchOpcode.OP_SET_ARIA &&
          c.propId === MasonBatchAriaProp.Label &&
          c.value === 'Main Shell',
      ),
    ).toBe(true);
    expect(
      batch2.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'Updated'),
    ).toBe(true);

    // Additional read barriers: scrollOffset, captureRootPng, dumpTreeJson, simulateEvent
    barrierLog.length = 0;
    scroll.scrollTo(10, 20, true);
    expect(scroll.scrollLeft).toBe(16);
    expect(barrierLog).toEqual(['ExecBatch:3', 'GetScrollOffsetJson:4']);

    barrierLog.length = 0;
    title.text = 'Before Capture';
    expect(captureMasonRootPng('out.png')).toBe('out.png');
    expect(barrierLog).toEqual(['ExecBatch:4', 'CaptureRootPng:out.png']);

    barrierLog.length = 0;
    title.text = 'Before Dump';
    expect(dumpMasonTreeJson()).toBe('[{"nodeId":1}]');
    expect(barrierLog).toEqual(['ExecBatch:5', 'DumpTreeJson']);

    barrierLog.length = 0;
    let seenScrollY = -1;
    scroll.addEventListener('scroll', (ev: any) => {
      seenScrollY = ev.scrollY;
    });
    expect(simulateMasonEvent(4, 'scroll', JSON.stringify({ scrollLeft: 12, scrollTop: 340 }))).toBe(true);
    expect(barrierLog[0]).toBe('ExecBatch:6');
    expect(barrierLog[1]).toBe('SimulateEvent:4:scroll');
    expect(seenScrollY).toBe(340);

    root._tearDownUI(true);
    flushMasonBatchQueue();
    const lastBatch = decodeMasonBatch(batches[batches.length - 1]!.cmds, batches[batches.length - 1]!.strs);
    expect(lastBatch.commands.some((c) => c.opcode === MasonBatchOpcode.OP_DESTROY_NODE)).toBe(true);
  });

  it('wires Android (NsMasonBatchAndroid), Linux (MasonLinuxBatchBridge), and iOS (NsMasonBatchIOS) 1-crossing batch hooks with graceful fallback', async () => {
    // 0. When no native batch bridge is loaded, falls back gracefully to headless (`null`)
    expect(getMasonHostAdapter()).toBeNull();

    // 1. Android NsMasonBatchAndroid
    const androidBatches: Array<{ cmds: Uint8Array; strs: Uint8Array }> = [];
    const mockAndroidBatch: RawAndroidBatchBridge = {
      exec: (cmdBytes: unknown, strBytes: unknown) => {
        const c = cmdBytes as Uint8Array;
        const s = (strBytes as Uint8Array) ?? new Uint8Array(0);
        androidBatches.push({ cmds: c.slice(), strs: s.slice() });
        return decodeMasonBatch(c, s).commands.length;
      },
      getView: (id) => ({ androidViewId: id }),
      getRectArray: () => [2, 4, 320, 64],
    };
    (globalThis as Record<string, unknown>)['__nsMasonAndroidBatch'] = mockAndroidBatch;
    expect(getMasonHostAdapter()?.kind).toBe('android-batch');

    const aRoot = new MasonView();
    const aText = new MasonText();
    aText.text = 'Android Modular';
    aRoot.addChild(aText);
    aRoot._setupUI(null);
    expect(androidBatches).toHaveLength(0);
    // Synchronous getBoundingClientRect flushes batch first
    const aRect = aRoot.getBoundingClientRect();
    expect(androidBatches).toHaveLength(1);
    expect(aRect.width).toBe(320);
    expect(aRect.height).toBe(64);
    const aDecoded = decodeMasonBatch(androidBatches[0]!.cmds, androidBatches[0]!.strs);
    expect(
      aDecoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'Android Modular'),
    ).toBe(true);
    aRoot._tearDownUI(true);
    flushMasonBatchQueue();

    // 1b. Modular NsMasonBatchAndroid takes priority even when StandardSabSession (without legacy BACKEND_MASON) is active!
    const sabSession = new StandardSabSession({
      ring: {
        push: () => true,
        pushString: () => true,
        getCount: () => 0,
        reset() {},
      } as any,
      transport: { flush: () => 0 },
      provider: { hasBackend: (id: number) => id !== BACKEND_MASON },
    });
    installStandardSabSession(sabSession);
    expect(getMasonHostAdapter()?.kind).toBe('android-batch');
    const aSabCoexist = new MasonView();
    const aSabText = new MasonText();
    aSabText.text = 'Coexist With Standard SAB';
    aSabCoexist.addChild(aSabText);
    aSabCoexist._setupUI(null);
    flushMasonBatchQueue();
    expect(androidBatches.length).toBeGreaterThanOrEqual(3);
    aSabCoexist._tearDownUI(true);
    flushMasonBatchQueue();
    installStandardSabSession(null);

    // 2. Linux MasonLinuxBatchBridge
    cleanupGlobals();
    const linuxBatches: Array<{ cmds: Uint8Array; strs: Uint8Array }> = [];
    const mockLinuxBatch: MasonBatchLinuxBridge = {
      exec: (cmds, strs = new Uint8Array(0)) => {
        linuxBatches.push({ cmds: cmds.slice(), strs: strs.slice() });
        return decodeMasonBatch(cmds, strs).commands.length;
      },
      getWidget: (id) => ({ gtkBatchId: id }),
      getRect: () => ({ x: 1, y: 2, width: 256, height: 128 }),
    };
    (globalThis as Record<string, unknown>)['__nsMasonLinuxBatch'] = mockLinuxBatch;
    expect(getMasonHostAdapter()?.kind).toBe('linux-gtk4');

    const lRoot = new MasonView();
    const lText = new MasonText();
    lText.text = 'Linux Modular';
    lRoot.addChild(lText);
    lRoot._setupUI(null);
    await Promise.resolve();
    expect(linuxBatches).toHaveLength(1);
    expect(lRoot.getBoundingClientRect().width).toBe(256);
    const lDecoded = decodeMasonBatch(linuxBatches[0]!.cmds, linuxBatches[0]!.strs);
    expect(
      lDecoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'Linux Modular'),
    ).toBe(true);
    lRoot._tearDownUI(true);
    flushMasonBatchQueue();

    // 3. iOS NsMasonBatchIOS
    cleanupGlobals();
    const iosBatches: Array<{ cmds: Uint8Array; strs: Uint8Array }> = [];
    const mockIOSBatch: RawIOSBatchBridge = {
      exec: (cmds, strs = new Uint8Array(0)) => {
        iosBatches.push({ cmds: cmds.slice(), strs: strs.slice() });
        return decodeMasonBatch(cmds, strs).commands.length;
      },
      getView: (id) => ({ iosViewId: id }),
      getRectForNodeId: () => ({ origin: { x: 0, y: 12 }, size: { width: 390, height: 84 } }),
    };
    (globalThis as Record<string, unknown>)['NsMasonBatchIOS'] = mockIOSBatch;
    expect(getMasonHostAdapter()?.kind).toBe('ios-batch');

    const iRoot = new MasonView();
    const iText = new MasonText();
    iText.text = 'iOS Modular';
    iRoot.addChild(iText);
    iRoot._setupUI(null);
    await Promise.resolve();
    expect(iosBatches).toHaveLength(1);
    expect(iRoot.getBoundingClientRect().width).toBe(390);
    expect(iRoot.getBoundingClientRect().height).toBe(84);
    const iDecoded = decodeMasonBatch(iosBatches[0]!.cmds, iosBatches[0]!.strs);
    expect(
      iDecoded.commands.some((c) => c.opcode === MasonBatchOpcode.OP_SET_TEXT && c.value === 'iOS Modular'),
    ).toBe(true);
    iRoot._tearDownUI(true);
    flushMasonBatchQueue();

    // 4. Verify MasonBatchEncoder round-trip for every core opcode directly
    const enc = new MasonBatchEncoder();
    enc
      .createNode(1, MasonBatchNodeKind.View)
      .createNode(2, MasonBatchNodeKind.Text)
      .insertChild(1, 2, 0)
      .applyCssDecls(1, 'display:flex;gap:8px;')
      .setText(2, 'Hello')
      .setPseudoState(1, MasonBatchPseudoState.Hover | MasonBatchPseudoState.Focus)
      .setAria(1, MasonBatchAriaProp.Role, 'button')
      .removeChild(1, 2)
      .destroyNode(2);
    const encoded = enc.finish();
    const roundTrip = decodeMasonBatch(encoded.commands, encoded.strings);
    expect(roundTrip.commands).toHaveLength(9);
  });

  it('prefers 5-arg ByteBuffer exec over execBytes for Kotlin NsMasonBatchAndroid proxies and handles CSV events and Java null views', async () => {
    const execCalls: Array<{
      ctx: unknown;
      cmdBuf: Uint8Array;
      cmdLen: number;
      strBuf: Uint8Array | null;
      strLen: number;
    }> = [];
    let execBytesCalled = 0;
    let listener: { onEvent(nodeId: number, evType: string, payload: string | null): void } | null = null;
    const fakeCtx = { androidContext: true };

    // Simulate NativeScript Android V8 Java static proxy: both `exec` (length===0) and `execBytes` exist.
    const kotlinProxy: RawAndroidBatchBridge = {
      exec: (...args: unknown[]) => {
        const [ctx, cmdBuf, cmdLen, strBuf, strLen] = args as [
          unknown,
          Uint8Array,
          number,
          Uint8Array | null,
          number,
        ];
        expect(cmdBuf.byteOffset).toBe(0);
        expect(cmdBuf.byteLength).toBe(cmdBuf.buffer.byteLength);
        expect(cmdLen).toBe(cmdBuf.byteLength);
        if (strBuf !== null) {
          expect(strBuf.byteOffset).toBe(0);
          expect(strBuf.byteLength).toBe(strBuf.buffer.byteLength);
          expect(strLen).toBe(strBuf.byteLength);
        } else {
          expect(strLen).toBe(0);
        }
        execCalls.push({ ctx, cmdBuf: cmdBuf.slice(), cmdLen, strBuf: strBuf ? strBuf.slice() : null, strLen });
        return decodeMasonBatch(cmdBuf, strBuf ?? new Uint8Array(0)).commands.length;
      },
      execBytes: () => {
        execBytesCalled++;
        return -1;
      },
      getView: (id) => (id === 999 ? null : { nativeViewId: id }),
      setEventListener: (l: unknown) => {
        listener = l as typeof listener;
      },
    };
    const g = globalThis as Record<string, unknown>;
    installNativeViewBridge({
      platform: 'android',
      context: fakeCtx,
      registerNativeView: () => 0,
    });
    g['__nsMasonAndroidBatch'] = kotlinProxy;
    expect(kotlinProxy.exec!.length).toBe(0);
    expect(getMasonHostAdapter()?.kind).toBe('android-batch');

    const root = new MasonView();
    const scroll = new MasonScroll();
    const input = new MasonInput();
    const events: string[] = [];
    root.on('layoutChanged', (ev: any) => events.push(`layout:${ev.x},${ev.y},${ev.width},${ev.height}`));
    root.on('pointerdown', (ev: any) => events.push(`ptr:${ev.clientX},${ev.clientY},${ev.pointerId}`));
    scroll.on('scroll', (ev: any) => events.push(`scroll:${ev.scrollX},${ev.scrollY}`));
    input.on('textChange', (ev: any) => events.push(`text:${ev.value}`));
    root.addChild(scroll);
    root.addChild(input);
    root._setupUI(null);
    flushMasonBatchQueue();

    expect(execBytesCalled).toBe(0);
    expect(execCalls.length).toBeGreaterThanOrEqual(1);
    expect(execCalls[0]!.ctx).toBe(fakeCtx);
    expect(listener).not.toBeNull();

    // Verify Android BatchEventBinder compact CSV & raw string payloads dispatch cleanly
    listener!.onEvent(1, 'layout', '4,8,360,640');
    listener!.onEvent(1, 'pointerdown', '12,24,2');
    listener!.onEvent(2, 'scroll', '10,120');
    listener!.onEvent(3, 'change', 'hello-dyad');
    expect(events).toEqual([
      'layout:4,8,360,640',
      'ptr:12,24,2',
      'scroll:10,120',
      'text:hello-dyad',
    ]);

    // Verify Page (Standard SAB without BACKEND_MASON) -> ProxyViewContainer -> MasonView
    // delegates to android-batch and attaches the Mason root view to Page's native ViewGroup
    const attachedToPage: unknown[] = [];
    const fakePageNative = {
      addView: (child: unknown) => attachedToPage.push(child),
      getChildCount: () => attachedToPage.length,
    };
    const sabNodesCreated: Array<{ id: number; backend: number }> = [];
    const sabSession = new StandardSabSession({
      ring: {
        push: (op: number, id: number, _a0: number, _a1: number, flags: number) => {
          if (op === StandardKernelOpcode.CREATE_NODE) {
            sabNodesCreated.push({ id, backend: flags & 0xff });
          }
          return true;
        },
        pushString: () => true,
        getCount: () => 0,
        reset() {},
      } as any,
      transport: { flush: () => 0 },
      provider: {
        hasBackend: (id: number) => id !== BACKEND_MASON,
        getNativeView: () => fakePageNative,
      },
    });
    installStandardSabSession(sabSession);
    kotlinProxy.getView = (id) => ({ nativeMasonViewId: id });
    const page = new Page();
    const proxy = new ProxyViewContainer();
    const shell = new MasonView();
    const header = new MasonView();
    shell.addChild(header);
    proxy.addChild(shell);
    page.content = proxy;
    page._setupUI(null);
    flushMasonBatchQueue();

    expect(sabNodesCreated.some((n) => n.backend === BACKEND_MASON)).toBe(false);
    expect(attachedToPage).toHaveLength(1);
    expect(attachedToPage[0]).toEqual({ nativeMasonViewId: expect.any(Number) });

    page._tearDownUI(true);
    installStandardSabSession(null);

    // Verify Java `null` from getView does not poison `_nativeView` or crash `_endAndroidResumeBatch`
    kotlinProxy.getView = () => null;
    const orphan = new MasonView();
    orphan._setupUI(null);
    expect(orphan.nativeViewProtected).toBeUndefined();

    root._tearDownUI(true);
    orphan._tearDownUI(true);
    flushMasonBatchQueue();
    installNativeViewBridge(null);
  });

  it('wires Android touch gestures on android-batch MasonViews while keeping tap-only views zero-proxy and preventing double-fire', () => {
    const g = globalThis as Record<string, any>;
    const prevAndroid = g['android'];
    const prevBatch = g['__nsMasonAndroidBatch'];

    const eventMasks = new Map<number, number>();
    const nativeViews = new Map<
      number,
      {
        id: number;
        touchListener: { onTouch(v: unknown, ev: unknown): boolean } | null;
        clickListener: unknown;
        setOnTouchListener: (l: any) => void;
        setOnClickListener: (l: any) => void;
        setClickable: (v: boolean) => void;
        getResources: () => { getDisplayMetrics: () => { density: number } };
        getParent: () => { requestDisallowInterceptTouchEvent: (b: boolean) => void };
      }
    >();
    const getViewCalls: number[] = [];

    const makeFakeAndroidView = (id: number) => {
      const v = {
        id,
        touchListener: null as { onTouch(v: unknown, ev: unknown): boolean } | null,
        clickListener: null as unknown,
        setOnTouchListener(l: any) {
          v.touchListener = l;
        },
        setOnClickListener(l: any) {
          v.clickListener = l;
        },
        setClickable() {},
        getResources: () => ({ getDisplayMetrics: () => ({ density: 1 }) }),
        getParent: () => ({ requestDisallowInterceptTouchEvent() {} }),
      };
      return v;
    };

    const makeMotionEvent = (action: number, x: number, y: number) => ({
      getActionMasked: () => action,
      getAction: () => action,
      getRawX: () => x,
      getRawY: () => y,
      getX: () => x,
      getY: () => y,
      getPointerCount: () => 1,
      getActionIndex: () => 0,
    });

    g['android'] = {
      view: {
        View: {
          OnTouchListener: class {
            onTouch: (v: unknown, ev: unknown) => boolean;
            constructor(impl: { onTouch(v: unknown, ev: unknown): boolean }) {
              this.onTouch = impl.onTouch;
            }
          },
          OnClickListener: class {
            onClick: () => void;
            constructor(impl: { onClick(): void }) {
              this.onClick = impl.onClick;
            }
          },
        },
      },
    };

    const batchBridge: RawAndroidBatchBridge = {
      exec: (...args: unknown[]) => {
        const [, cmdBuf, , strBuf] = args as [unknown, Uint8Array, number, Uint8Array | null];
        const decoded = decodeMasonBatch(cmdBuf, strBuf ?? new Uint8Array(0));
        for (const cmd of decoded.commands) {
          if (cmd.opcode === MasonBatchOpcode.OP_CREATE_NODE) {
            nativeViews.set(cmd.nodeId, makeFakeAndroidView(cmd.nodeId));
          } else if (cmd.opcode === MasonBatchOpcode.OP_SET_EVENT_MASK) {
            eventMasks.set(cmd.nodeId, cmd.eventMask);
          }
        }
        return decoded.commands.length;
      },
      execBytes: () => -1,
      getView: (id: number) => {
        getViewCalls.push(id);
        return nativeViews.get(id) ?? null;
      },
      setEventListener: () => {},
    };

    try {
      installNativeViewBridge({
        platform: 'android',
        context: { androidContext: true },
        registerNativeView: () => 0,
      });
      g['__nsMasonAndroidBatch'] = batchBridge;

      const root = new MasonView();
      const tapOnly = new MasonView();
      const panOnly = new MasonView();
      const miniPlayer = new MasonView();

      const tapOnlyEvents: string[] = [];
      const panOnlyEvents: Array<{ state: number; dx: number; dy: number }> = [];
      const miniEvents: string[] = [];

      tapOnly.on('tap', () => tapOnlyEvents.push('tap'));
      panOnly.on('pan', (ev: any) => panOnlyEvents.push({ state: ev.state, dx: ev.deltaX, dy: ev.deltaY }));
      miniPlayer.on('tap', () => miniEvents.push('tap'));
      miniPlayer.on('pan', (ev: any) => miniEvents.push(`pan:${ev.state}:${ev.deltaX}`));

      root.addChild(tapOnly);
      root.addChild(panOnly);
      root.addChild(miniPlayer);
      root._setupUI(null);
      flushMasonBatchQueue();

      // Node IDs: root=1, tapOnly=2, panOnly=3, miniPlayer=4
      // 1. Tap-only view stays zero-proxy (getView NOT called) and uses EVENT_TAP
      expect(getViewCalls).not.toContain(2);
      expect(eventMasks.get(2)! & MasonBatchEventMask.TapClick).toBe(MasonBatchEventMask.TapClick);
      // Even after nativeView is lazily read (e.g. by animations) and another tap listener added,
      // no duplicate OnClickListener is installed.
      const tapOnlyNative = tapOnly.nativeView as ReturnType<typeof makeFakeAndroidView>;
      expect(tapOnlyNative.id).toBe(2);
      tapOnly.on('tap', () => tapOnlyEvents.push('tap2'));
      expect(tapOnlyNative.clickListener).toBeNull();
      expect(tapOnlyNative.touchListener).toBeNull();

      // 2. Pan-only view materializes on mount, installs OnTouchListener, and dispatches pan
      const panNative = nativeViews.get(3)!;
      expect(panNative.touchListener).not.toBeNull();
      expect(panNative.touchListener!.onTouch(panNative, makeMotionEvent(0, 100, 100))).toBe(true);
      expect(panNative.touchListener!.onTouch(panNative, makeMotionEvent(2, 100, 160))).toBe(true);
      expect(panNative.touchListener!.onTouch(panNative, makeMotionEvent(1, 100, 180))).toBe(true);
      expect(panOnlyEvents).toEqual([
        { state: 1, dx: 0, dy: 0 },
        { state: 2, dx: 0, dy: 60 },
        { state: 3, dx: 0, dy: 80 },
      ]);

      // 3. Combined tap + pan (mini-player) omits EVENT_TAP so tap never double-fires and pan suppresses tap
      expect((eventMasks.get(4) ?? 0) & MasonBatchEventMask.TapClick).toBe(0);
      const miniNative = nativeViews.get(4)!;
      expect(miniNative.touchListener).not.toBeNull();
      // Short touch -> single tap
      miniNative.touchListener!.onTouch(miniNative, makeMotionEvent(0, 50, 50));
      miniNative.touchListener!.onTouch(miniNative, makeMotionEvent(1, 52, 51));
      expect(miniEvents).toEqual(['tap']);
      // Horizontal drag -> pan only, no tap
      miniEvents.length = 0;
      miniNative.touchListener!.onTouch(miniNative, makeMotionEvent(0, 200, 50));
      miniNative.touchListener!.onTouch(miniNative, makeMotionEvent(2, 120, 50));
      miniNative.touchListener!.onTouch(miniNative, makeMotionEvent(1, 100, 50));
      expect(miniEvents).toEqual(['pan:1:0', 'pan:2:-80', 'pan:3:-100']);

      // 4. Dynamic upgrade & downgrade on tapOnly view toggles EVENT_TAP and OnTouchListener cleanly
      const dynPan = () => {};
      tapOnly.on('pan', dynPan);
      flushMasonBatchQueue();
      expect(tapOnlyNative.touchListener).not.toBeNull();
      expect((eventMasks.get(2) ?? 0) & MasonBatchEventMask.TapClick).toBe(0);

      tapOnly.off('pan', dynPan);
      flushMasonBatchQueue();
      expect(tapOnlyNative.touchListener).toBeNull();
      expect((eventMasks.get(2) ?? 0) & MasonBatchEventMask.TapClick).toBe(MasonBatchEventMask.TapClick);

      // 5. getBoundingClientRect returns window-relative CSS DIPs (matching PointerDispatch clientX/clientY)
      // and setPointerCapture/releasePointerCapture forward to the native Mason Element.
      const capturedIds: number[] = [];
      const releasedIds: number[] = [];
      const sliderView = new MasonView();
      root.addChild(sliderView);
      sliderView._setupUI(null);
      flushMasonBatchQueue();
      const sliderNodeId = 5;
      nativeViews.set(sliderNodeId, {
        ...makeFakeAndroidView(sliderNodeId),
        getResources: () => ({ getDisplayMetrics: () => ({ density: 2.5 }) }),
        getWidth: () => 70, // 28 dp * 2.5
        getHeight: () => 350, // 140 dp * 2.5
        getLocationInWindow: (out: number[]) => {
          out[0] = 100; // 40 dp * 2.5
          out[1] = 1500; // 600 dp * 2.5
        },
        setPointerCapture: (id: number) => {
          capturedIds.push(id);
          return true;
        },
        releasePointerCapture: (id: number) => {
          releasedIds.push(id);
        },
      } as any);
      const rect = sliderView.getBoundingClientRect();
      expect(rect.left).toBeCloseTo(40, 4);
      expect(rect.top).toBeCloseTo(600, 4);
      expect(rect.width).toBeCloseTo(28, 4);
      expect(rect.height).toBeCloseTo(140, 4);
      expect(sliderView.setPointerCapture(7)).toBe(true);
      sliderView.releasePointerCapture(7);
      expect(capturedIds).toEqual([7]);
      expect(releasedIds).toEqual([7]);

      root._tearDownUI(true);
      flushMasonBatchQueue();
    } finally {
      installNativeViewBridge(null);
      if (prevAndroid === undefined) delete g['android'];
      else g['android'] = prevAndroid;
      if (prevBatch === undefined) delete g['__nsMasonAndroidBatch'];
      else g['__nsMasonAndroidBatch'] = prevBatch;
    }
  });
});
