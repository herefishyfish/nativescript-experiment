import { afterEach, describe, expect, it } from 'vitest';
import {
  ActionBar,
  BACKEND_MASON,
  CssScope,
  Frame,
  MASON_OPCODE_TEXTAREA,
  MASON_V2_WEB_BASE_CSS,
  MASON_V2_WEB_STYLE_ID,
  MasonA,
  MasonB,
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
  cubicBezier,
  flushMasonObservers,
  flushPendingMasonCssSyncs,
  getActiveMasonTransitionCount,
  getMasonV2HostAdapter,
  installMasonV2,
  installMasonV2Web,
  installStandardSabSession,
  isMasonPassthroughElement,
  normalizeMasonCssValue,
  parseMasonEasing,
  parseMasonTransitionSpecs,
  resetMasonComponentHostConfig,
  setMasonV2HostAdapter,
  splitMasonTransition,
  startMasonTransition,
  stepMasonTransitions,
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
  type AngularMasonV2Adapter,
  type MasonV2LinuxBridge,
  type MasonV2WinUIBridge,
} from '../src/index.js';

function cleanupGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  delete g['NativeScript'];
  delete g['Microsoft'];
  delete g['__nsMasonLinux'];
  for (const key of Object.keys(g)) {
    if (key.startsWith('ns_mason_linux_')) {
      delete g[key];
    }
  }
  setMasonV2HostAdapter(null);
  installStandardSabSession(null);
  MasonView.preflight = false;
  resetMasonComponentHostConfig();
}

describe('Mason v2 Cross-Platform Host Adapters, Elements, CSS, Angular & Web Compat', () => {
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
    expect(getMasonV2HostAdapter().kind).toBe('headless');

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

  it('auto-detects and drives Windows WinUI 3 NsMasonWinUIBackend bridge end-to-end', () => {
    let nextId = 1;
    const calls: Array<{ fn: string; args: unknown[] }> = [];
    let eventCallback: ((nodeId: number, evType: string, payloadJson: string) => void) | null = null;

    const mockWinUI: MasonV2WinUIBridge = {
      CreateNode(opcode: number) {
        const id = nextId++;
        calls.push({ fn: 'CreateNode', args: [opcode, id] });
        return id;
      },
      AdoptForeignElement(el: unknown) {
        const id = nextId++;
        calls.push({ fn: 'AdoptForeignElement', args: [el, id] });
        return id;
      },
      DestroyNode(nodeId: number) {
        calls.push({ fn: 'DestroyNode', args: [nodeId] });
      },
      GetNativeView(nodeId: number) {
        return { winuiNodeId: nodeId };
      },
      AppendChild(p: number, c: number) {
        calls.push({ fn: 'AppendChild', args: [p, c] });
      },
      InsertChild(p: number, c: number, idx: number) {
        calls.push({ fn: 'InsertChild', args: [p, c, idx] });
      },
      RemoveChild(p: number, c: number) {
        calls.push({ fn: 'RemoveChild', args: [p, c] });
      },
      SetRoot(nodeId: number) {
        calls.push({ fn: 'SetRoot', args: [nodeId] });
      },
      ApplyCssBlock(nodeId: number, css: string) {
        calls.push({ fn: 'ApplyCssBlock', args: [nodeId, css] });
      },
      SetOpacity(nodeId: number, opacity: number) {
        calls.push({ fn: 'SetOpacity', args: [nodeId, opacity] });
      },
      SetClip(nodeId: number, clip: boolean) {
        calls.push({ fn: 'SetClip', args: [nodeId, clip] });
      },
      SetTransform(nodeId: number, tx: number, ty: number, sx: number, sy: number, rot: number) {
        calls.push({ fn: 'SetTransform', args: [nodeId, tx, ty, sx, sy, rot] });
      },
      SetText(nodeId: number, text: string) {
        calls.push({ fn: 'SetText', args: [nodeId, text] });
      },
      SetFontFamily(nodeId: number, family: string) {
        calls.push({ fn: 'SetFontFamily', args: [nodeId, family] });
      },
      SetImageSrc(nodeId: number, src: string) {
        calls.push({ fn: 'SetImageSrc', args: [nodeId, src] });
      },
      SetImageStretch(nodeId: number, stretch: string) {
        calls.push({ fn: 'SetImageStretch', args: [nodeId, stretch] });
      },
      SetScrollOptions(nodeId: number, orient: string, show: boolean) {
        calls.push({ fn: 'SetScrollOptions', args: [nodeId, orient, show] });
      },
      ScrollTo(nodeId: number, x: number, y: number, anim: boolean) {
        calls.push({ fn: 'ScrollTo', args: [nodeId, x, y, anim] });
      },
      GetScrollOffsetJson() {
        return JSON.stringify({ x: 12, y: 84 });
      },
      SetInputProps(nodeId, text, hint, editable, secure, multiline, rows) {
        calls.push({ fn: 'SetInputProps', args: [nodeId, text, hint, editable, secure, multiline, rows] });
      },
      SetInputText(nodeId, text) {
        calls.push({ fn: 'SetInputText', args: [nodeId, text] });
      },
      SetInputHint(nodeId, hint) {
        calls.push({ fn: 'SetInputHint', args: [nodeId, hint] });
      },
      GetBoundingRectJson() {
        return JSON.stringify({ x: 10, y: 20, width: 320, height: 48 });
      },
      SetPointerCapture(nodeId, pointerId) {
        calls.push({ fn: 'SetPointerCapture', args: [nodeId, pointerId] });
        return true;
      },
      ReleasePointerCapture(nodeId, pointerId) {
        calls.push({ fn: 'ReleasePointerCapture', args: [nodeId, pointerId] });
      },
      SetEventCallback(cb) {
        eventCallback = cb;
      },
      EnableEvents(nodeId, mask) {
        calls.push({ fn: 'EnableEvents', args: [nodeId, mask] });
      },
    };

    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { MasonV2: { NsMasonWinUIBackend: mockWinUI } },
    };

    expect(getMasonV2HostAdapter().kind).toBe('windows-winui');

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

    expect(calls.some((c) => c.fn === 'CreateNode' && c.args[0] === MasonSabOpcode.VIEW)).toBe(true);
    expect(calls.some((c) => c.fn === 'CreateNode' && c.args[0] === MasonSabOpcode.SCROLL)).toBe(true);
    expect(calls.some((c) => c.fn === 'CreateNode' && c.args[0] === MasonSabOpcode.TEXT)).toBe(true);
    expect(calls.some((c) => c.fn === 'CreateNode' && c.args[0] === MasonSabOpcode.IMAGE)).toBe(true);
    expect(calls.some((c) => c.fn === 'CreateNode' && c.args[0] === MasonSabOpcode.INPUT)).toBe(true);
    expect(calls.some((c) => c.fn === 'CreateNode' && c.args[0] === MASON_OPCODE_TEXTAREA)).toBe(true);
    expect(calls.some((c) => c.fn === 'AdoptForeignElement')).toBe(true);
    expect(calls.some((c) => c.fn === 'SetText' && c.args[1] === 'Now Playing')).toBe(true);
    expect(calls.some((c) => c.fn === 'SetFontFamily' && c.args[1] === 'Inter')).toBe(true);
    expect(calls.some((c) => c.fn === 'SetImageSrc' && c.args[1] === '~/assets/cover.png')).toBe(true);
    expect(calls.some((c) => c.fn === 'SetScrollOptions' && c.args[1] === 'horizontal' && c.args[2] === false)).toBe(true);
    expect(calls.some((c) => c.fn === 'SetInputProps' && c.args[4] === true && c.args[5] === false)).toBe(true);
    expect(calls.some((c) => c.fn === 'SetInputProps' && c.args[5] === true && c.args[6] === 4)).toBe(true);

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
    expect(calls.some((c) => c.fn === 'ScrollTo' && c.args[1] === 20 && c.args[2] === 40 && c.args[3] === true)).toBe(true);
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

    // Dynamic CSS sync via WinUI adapter
    root.style.opacity = 0.5;
    expect(calls.some((c) => c.fn === 'SetOpacity' && c.args[1] === 0.5)).toBe(true);
    root.style.backgroundColor = '#112233';
    flushPendingMasonCssSyncs();
    expect(calls.some((c) => c.fn === 'ApplyCssBlock' && String(c.args[1]).includes('background-color:#112233'))).toBe(true);

    root._tearDownUI(true);
    expect(calls.some((c) => c.fn === 'DestroyNode' && c.args[0] === rootNodeId)).toBe(true);
  });

  it('prefers static methods over .Instance proxy on DotNetBridge WinUI backend class', () => {
    const staticCalls: string[] = [];
    let nextId = 100;

    // Simulate DotNetBridge's instance proxy: returns a function for any property access
    // that throws when invoked because C# bridge methods are `public static`.
    const throwingInstanceProxy = new Proxy(
      {},
      {
        get(_target, prop) {
          return () => {
            throw new Error(
              `Method '${String(prop)}' not found on NativeScript.Experiment.MasonV2.NsMasonWinUIBackend (isStatic: false)`,
            );
          };
        },
      },
    );

    class DotNetBridgeNsMasonWinUIBackend {
      static readonly Instance = throwingInstanceProxy;
      static SetEventCallback(_cb: unknown) {
        staticCalls.push('SetEventCallback');
      }
      static CreateNode(opcode: number) {
        staticCalls.push(`CreateNode:${opcode}`);
        return nextId++;
      }
      static DestroyNode(nodeId: number) {
        staticCalls.push(`DestroyNode:${nodeId}`);
      }
      static GetNativeView(nodeId: number) {
        staticCalls.push(`GetNativeView:${nodeId}`);
        return { winuiPanelId: nodeId };
      }
      static AppendChild(p: number, c: number) {
        staticCalls.push(`AppendChild:${p}:${c}`);
      }
      static InsertChild(p: number, c: number, idx: number) {
        staticCalls.push(`InsertChild:${p}:${c}:${idx}`);
      }
      static RemoveChild(p: number, c: number) {
        staticCalls.push(`RemoveChild:${p}:${c}`);
      }
      static SetRoot(nodeId: number) {
        staticCalls.push(`SetRoot:${nodeId}`);
      }
      static ApplyCssBlock(nodeId: number, css: string) {
        staticCalls.push(`ApplyCssBlock:${nodeId}:${css}`);
      }
    }

    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { MasonV2: { NsMasonWinUIBackend: DotNetBridgeNsMasonWinUIBackend } },
    };

    expect(getMasonV2HostAdapter().kind).toBe('windows-winui');

    const root = new MasonView();
    const child = new MasonView();
    root.addChild(child);

    expect(() => root._setupUI(null)).not.toThrow();
    expect(staticCalls).toContain('SetEventCallback');
    expect(staticCalls).toContain(`CreateNode:${MasonSabOpcode.VIEW}`);
    expect(
      staticCalls.some((c) => c.startsWith('InsertChild:') || c.startsWith('AppendChild:')),
    ).toBe(true);

    root._tearDownUI(true);
    expect(staticCalls.some((c) => c.startsWith('DestroyNode:'))).toBe(true);

    // Also verify explicit mock instance holders (without static CreateNode) still fall back to `.Instance`
    cleanupGlobals();
    const holderCalls: string[] = [];
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: {
        MasonV2: {
          NsMasonWinUIBackend: {
            Instance: {
              CreateNode: (op: number) => {
                holderCalls.push(`inst:CreateNode:${op}`);
                return 42;
              },
              DestroyNode: () => {},
              AppendChild: () => {},
              InsertChild: () => {},
              RemoveChild: () => {},
              ApplyCssBlock: () => {},
            },
          },
        },
      },
    };
    const fallbackRoot = new MasonView();
    expect(() => fallbackRoot._setupUI(null)).not.toThrow();
    expect(holderCalls).toContain(`inst:CreateNode:${MasonSabOpcode.VIEW}`);
  });

  it('never invokes Android native methods on WinUI 3 DotNetBridge proxies during CSS/layout updates', () => {
    let nextId = 200;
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
        MasonV2: {
          NsMasonWinUIBackend: {
            SetEventCallback: () => {},
            CreateNode: () => nextId++,
            DestroyNode: () => {},
            GetNativeView: () => winuiPanelProxy,
            AppendChild: () => {},
            InsertChild: () => {},
            RemoveChild: () => {},
            SetRoot: () => {},
            ApplyCssBlock: () => {},
            SetOpacity: () => {},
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

  it('mounts Mason v2 children through nested ProxyViewContainers on WinUI 3 (initial + dynamic router insert)', () => {
    let nextId = 300;
    const ops: string[] = [];
    (globalThis as Record<string, unknown>)['Microsoft'] = { UI: { Xaml: {} } };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: {
        MasonV2: {
          NsMasonWinUIBackend: {
            SetEventCallback: () => {},
            CreateNode: (op: number) => {
              const id = nextId++;
              ops.push(`create:${op}:${id}`);
              return id;
            },
            DestroyNode: (id: number) => ops.push(`destroy:${id}`),
            GetNativeView: (id: number) => ({ winuiNodeId: id }),
            AppendChild: (p: number, c: number) => ops.push(`append:${p}:${c}`),
            InsertChild: (p: number, c: number, idx: number) => ops.push(`insert:${p}:${c}:${idx}`),
            RemoveChild: (p: number, c: number) => ops.push(`remove:${p}:${c}`),
            SetRoot: (id: number) => ops.push(`root:${id}`),
            ApplyCssBlock: () => {},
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

  it('auto-detects and drives Linux GTK4 bridge via both __nsMasonLinux and flat ns_mason_linux_* FFI', () => {
    // 1. Structured __nsMasonLinux
    let nextId = 10;
    const gtkCalls: string[] = [];
    let gtkEventCb: ((nodeId: number, evType: string, payloadJson: string) => void) | null = null;

    const linuxBridge: MasonV2LinuxBridge = {
      createNode(op) {
        const id = nextId++;
        gtkCalls.push(`create:${op}:${id}`);
        return id;
      },
      destroyNode(id) {
        gtkCalls.push(`destroy:${id}`);
      },
      getWidget(id) {
        return { gtkWidgetId: id };
      },
      appendChild(p, c) {
        gtkCalls.push(`append:${p}:${c}`);
      },
      insertChild(p, c, idx) {
        gtkCalls.push(`insert:${p}:${c}:${idx}`);
      },
      removeChild(p, c) {
        gtkCalls.push(`remove:${p}:${c}`);
      },
      applyCssBlock(id, css) {
        gtkCalls.push(`css:${id}:${css}`);
      },
      setText(id, t) {
        gtkCalls.push(`text:${id}:${t}`);
      },
      getRect() {
        return { x: 5, y: 15, width: 200, height: 60 };
      },
      setPointerCapture(id, pid) {
        gtkCalls.push(`cap:${id}:${pid}`);
        return 1;
      },
      setEventCallback(cb) {
        gtkEventCb = cb;
      },
      enableEvents(id, mask) {
        gtkCalls.push(`events:${id}:${mask}`);
      },
    };
    (globalThis as Record<string, unknown>)['__nsMasonLinux'] = linuxBridge;

    expect(getMasonV2HostAdapter().kind).toBe('linux-gtk4');

    const box = new MasonView();
    const txt = new MasonText();
    txt.text = 'GTK4 Hello';
    box.addChild(txt);
    let wheelDelta = 0;
    box.addEventListener('wheel', (ev: any) => {
      wheelDelta = ev.deltaY;
    });
    box._setupUI(null);

    expect(gtkCalls).toContain('create:160:10');
    expect(gtkCalls).toContain('create:161:11');
    expect(gtkCalls).toContain('text:11:GTK4 Hello');
    expect(gtkCalls).toContain(`events:10:${MasonEventMask.WHEEL}`);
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
    expect(box.setPointerCapture(3)).toBe(true);
    gtkEventCb!(10, 'wheel', JSON.stringify({ deltaY: -120 }));
    expect(wheelDelta).toBe(-120);

    // 2. Flat C-FFI globals (`ns_mason_linux_*`)
    cleanupGlobals();
    const flatCalls: string[] = [];
    const g = globalThis as Record<string, unknown>;
    g['ns_mason_linux_create'] = () => ({ engineHandle: 99 });
    g['ns_mason_linux_create_node'] = (_eng: unknown, op: number) => {
      flatCalls.push(`ffi_create:${op}`);
      return 501;
    };
    g['ns_mason_linux_apply_css_block'] = (_eng: unknown, id: number, css: string) => {
      flatCalls.push(`ffi_css:${id}:${css}`);
    };
    g['ns_mason_linux_get_rect'] = (_eng: unknown, _id: number, out: any) => {
      out.x = 1;
      out.y = 2;
      out.width = 100;
      out.height = 50;
      return 1;
    };

    expect(getMasonV2HostAdapter().kind).toBe('linux-gtk4');
    const flatView = new MasonView();
    flatView.style.width = 100;
    flatView._setupUI(null);
    expect(flatCalls.some((c) => c === 'ffi_create:160')).toBe(true);
    expect(flatCalls.some((c) => c.startsWith('ffi_css:501:') && c.includes('width:100px'))).toBe(true);
    expect(flatView.getBoundingClientRect().width).toBe(100);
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

  it('installs Angular Mason v2 with componentHosts, passthrough matchers, app-root & auto-detected Frame/Page/ActionBar', () => {
    // 1. Backward-compatible registerElement function form
    const legacyTags = new Map<string, new () => any>();
    installMasonV2((tag, resolver) => {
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

    const angularAdapter: AngularMasonV2Adapter = {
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

    installMasonV2({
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

  it('provides pure browser/build-time Mason v2 Web Compat utilities', () => {
    expect(MASON_V2_WEB_BASE_CSS).toContain('scroll');
    expect(MASON_V2_WEB_BASE_CSS).toContain('GridLayout');
    expect(MASON_V2_WEB_BASE_CSS).toContain('box-sizing: border-box');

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

    // installMasonV2Web idempotency + click->tap bridge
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

    const s1 = installMasonV2Web(mockDoc);
    const s2 = installMasonV2Web(mockDoc);
    expect(s1).toBe(s2);
    expect(s1?.id).toBe(MASON_V2_WEB_STYLE_ID);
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
    let nextId = 1;
    let eventCb: ((nodeId: number, evType: string, payloadJson: string) => void) | null = null;
    const enabledMasks = new Map<number, number>();
    const scrollCalls: Array<{ id: number; x: number; y: number; animated: boolean }> = [];
    let currentRect = { x: 0, y: 0, width: 400, height: 600 };

    const mockWinUI: MasonV2WinUIBridge = {
      CreateNode: () => nextId++,
      DestroyNode: () => {},
      GetNativeView: (id) => ({ id }),
      AppendChild: () => {},
      InsertChild: () => {},
      RemoveChild: () => {},
      SetRoot: () => {},
      ApplyCssBlock: () => {},
      ScrollTo: (id, x, y, animated) => {
        scrollCalls.push({ id, x, y, animated });
      },
      GetBoundingRectJson: () => JSON.stringify(currentRect),
      SetEventCallback: (cb) => {
        eventCb = cb;
      },
      EnableEvents: (id, mask) => {
        enabledMasks.set(id, mask);
      },
    };
    (globalThis as Record<string, unknown>)['NativeScript'] = {
      Experiment: { MasonV2: { NsMasonWinUIBackend: mockWinUI } },
    };

    const backdrop = new MasonView();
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

    const backdropId = (backdrop.nativeViewProtected as { id: number }).id;
    const itemId = (menuItem.nativeViewProtected as { id: number }).id;
    const inputId = (searchInput.nativeViewProtected as { id: number }).id;
    const scrollId = (scroller.nativeViewProtected as { id: number }).id;

    // 1. CSS :hover automatically enabled on classed views and buttons
    expect((enabledMasks.get(backdropId) ?? 0) & MasonEventMask.HOVER).toBe(MasonEventMask.HOVER);
    expect((enabledMasks.get(itemId) ?? 0) & MasonEventMask.HOVER).toBe(MasonEventMask.HOVER);
    // 2. LAYOUT mask (256) automatically enabled on MasonScroll & layoutChanged listeners
    expect(MasonEventMask.LAYOUT).toBe(256);
    expect((enabledMasks.get(scrollId) ?? 0) & MasonEventMask.LAYOUT).toBe(MasonEventMask.LAYOUT);
    // 3. INPUT mask enabled when keydown listener is attached
    expect((enabledMasks.get(inputId) ?? 0) & MasonEventMask.INPUT).toBe(MasonEventMask.INPUT);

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
    expect(scrollCalls).toEqual([
      { id: scrollId, x: 0, y: 240, animated: true },
      { id: scrollId, x: 32, y: 240, animated: false },
      { id: scrollId, x: 10, y: 20, animated: true },
    ]);

    ro.disconnect();
    backdrop._tearDownUI(true);
  });
});
