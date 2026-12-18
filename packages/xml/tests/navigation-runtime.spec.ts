import { afterEach, describe, expect, it } from 'vitest';
import { JsKernelBackend } from '@ns-experiment/kernel';
import {
  Dialogs,
  NsXmlFrame,
  clearXmlModules,
  createNsXmlHostContext,
  fromObject,
  getActiveNsXmlHostContext,
  registerXmlModules,
  runNativeScriptXmlApp,
  setDialogAdapter,
  type AndroidRuntimeBridge,
  type XmlNavigatedData,
} from '../src/index.js';

describe('@ns-experiment/xml navigation & host runtime', () => {
  afterEach(() => {
    clearXmlModules();
    setDialogAdapter(null);
  });

  it('supports <Frame defaultPage>, navigate/goBack, lifecycle hooks, zero node leaks, and hardware Back', () => {
    const lifecycleLog: string[] = [];

    registerXmlModules({
      'app-root': {
        xml: `<Frame defaultPage="./home/home-page.xml" />`,
      },
      'home/home-page': {
        xml: `
          <Page navigatingTo="onNavigatingTo" loaded="onLoaded" navigatingFrom="onNavigatingFrom">
            <StackLayout padding="16">
              <Label id="home-title" text="{{ title }}" />
              <Button id="go-details" text="Open Details" tap="onOpenDetails" />
            </StackLayout>
          </Page>
        `,
        codeBehind: {
          onNavigatingTo(args: XmlNavigatedData) {
            lifecycleLog.push(`home:navigatingTo`);
            args.object.bindingContext = fromObject({ title: 'Home Screen' });
          },
          onLoaded() {
            lifecycleLog.push(`home:loaded`);
          },
          navigatedTo() {
            lifecycleLog.push(`home:navigatedTo`);
          },
          onNavigatingFrom() {
            lifecycleLog.push(`home:navigatingFrom`);
          },
          unloaded() {
            lifecycleLog.push(`home:unloaded`);
          },
          onOpenDetails(ev: { object: { page: { frame: NsXmlFrame } } }) {
            ev.object.page.frame.navigate({
              moduleName: 'demos/details-page',
              context: { item: 'MasonKit' },
            });
          },
        },
      },
      'demos/details-page': {
        xml: `
          <Page navigatingTo="onNavigatingTo">
            <StackLayout padding="16">
              <Label id="detail-label" text="{{ label }}" />
            </StackLayout>
          </Page>
        `,
        codeBehind: {
          onNavigatingTo(args: XmlNavigatedData) {
            lifecycleLog.push(`details:navigatingTo:${args.isBackNavigation}`);
            const ctx = args.context as { item?: string } | undefined;
            args.object.bindingContext = fromObject({ label: `Detail: ${ctx?.item ?? ''}` });
          },
          navigatedTo(args: XmlNavigatedData) {
            lifecycleLog.push(`details:navigatedTo:${args.isBackNavigation}`);
          },
          unloaded() {
            lifecycleLog.push(`details:unloaded`);
          },
        },
      },
    });

    // Importing without headless/Android returns null cleanly
    expect(runNativeScriptXmlApp('app-root')).toBeNull();

    const host = runNativeScriptXmlApp('app-root', {
      headless: true,
      viewport: { width: 360, height: 640 },
    })!;

    expect(host).toBe(getActiveNsXmlHostContext());
    expect(host.frame).not.toBeNull();
    const frame = host.frame!;
    expect(frame.currentPage?.moduleName).toBe('home/home-page');
    expect(frame.depth).toBe(1);
    expect(frame.canGoBack()).toBe(false);
    // At root page, hardware back is cleared (returns false)
    expect(host.triggerBack()).toBe(false);

    const homeTitle = frame.currentPage!.getViewById('home-title')!;
    expect(homeTitle.text).toBe('Home Screen');
    const homeTitleId = homeTitle.id;

    // Navigate via button tap
    const goDetailsBtn = frame.currentPage!.getViewById('go-details')!;
    expect(host.dispatchNodeEvent(goDetailsBtn.id, 'tap')).toBe(true);

    expect(frame.currentPage?.moduleName).toBe('demos/details-page');
    expect(frame.depth).toBe(2);
    expect(frame.canGoBack()).toBe(true);

    const backend = host.kernel.backend as JsKernelBackend;
    // Outgoing page nodes were cleanly destroyed
    expect(backend.hasNode(homeTitleId)).toBe(false);

    const detailLabel = frame.currentPage!.getViewById('detail-label')!;
    expect(detailLabel.text).toBe('Detail: MasonKit');
    const detailLabelId = detailLabel.id;

    // Hardware back pops to home page and clears back handler once back at root
    expect(host.triggerBack()).toBe(true);
    expect(frame.currentPage?.moduleName).toBe('home/home-page');
    expect(frame.depth).toBe(1);
    expect(frame.canGoBack()).toBe(false);
    expect(backend.hasNode(detailLabelId)).toBe(false);
    expect(host.triggerBack()).toBe(false);

    expect(lifecycleLog).toEqual([
      'home:navigatingTo',
      'home:loaded',
      'home:navigatedTo',
      'home:navigatingFrom',
      'home:unloaded',
      'details:navigatingTo:false',
      'details:navigatedTo:false',
      'details:unloaded',
      'home:navigatingTo',
      'home:loaded',
      'home:navigatedTo',
    ]);

    host.destroy();
  });

  it('auto-flushes Observable updates via microtask, supports manual flush, viewport resize, dialogs, and Android bridge', async () => {
    expect((globalThis as Record<string, unknown>)['window']).toBeUndefined();
    expect((globalThis as Record<string, unknown>)['document']).toBeUndefined();

    const clickableChanges: Array<{ nodeId: number; clickable: boolean }> = [];
    let uiListener: {
      onNodeEvent(nodeId: number, eventName: string): void;
      onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
    } | null = null;
    let vpListener: { onViewportChanged(w: number, h: number): void } | null = null;
    let backListener: { run(): void } | null = null;
    let verifyLogTag = '';

    const mockAndroidRuntime: AndroidRuntimeBridge = {
      installNapiBindings: () => true,
      attachRootContainer: () => null,
      setRootNodeId: () => {},
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchHostOp: () => {},
      onWidgetProp: () => {},
      onWidgetStringPropStr: () => {},
      verifyRenderedTree: () => true,
      snapshotStateJson: () => '{}',
      emitVerificationLog: (tag = '') => {
        verifyLogTag = tag;
      },
      getViewportWidthDp: () => 400,
      getViewportHeightDp: () => 820,
      setNodeClickable: (nodeId, clickable) => clickableChanges.push({ nodeId, clickable }),
      setUiEventListener: (l) => {
        uiListener = l as typeof uiListener;
      },
      setViewportListener: (l) => {
        vpListener = l as typeof vpListener;
      },
      setBackPressListener: (l) => {
        backListener = l as typeof backListener;
      },
    };

    const vm = fromObject({ count: 0 });
    const host = runNativeScriptXmlApp(
      {
        xml: `
          <StackLayout padding="10">
            <Label id="lbl" height="40" text="Count: {{ count }}" />
            <Button id="inc" height="44" text="Inc" tap="onInc" />
          </StackLayout>
        `,
        bindingContext: vm,
        codeBehind: {
          onInc() {
            vm.set('count', Number(vm.get('count')) + 1);
          },
        },
      },
      { androidRuntime: mockAndroidRuntime },
    )!;

    expect(verifyLogTag).toBe('NS_EXPERIMENT_XML_ANDROID');
    expect(host.viewport).toEqual({ width: 400, height: 820 });

    const lbl = host.root.getViewById('lbl')!;
    const inc = host.root.getViewById('inc')!;
    expect(clickableChanges).toContainEqual({ nodeId: inc.id, clickable: true });
    expect(host.getRect(lbl.id)).toEqual({ x: 10, y: 10, width: 380, height: 40 });

    const flushesBefore = host.flushCount;
    uiListener!.onNodeEvent(inc.id, 'tap');
    expect(vm.get('count')).toBe(1);
    expect(lbl.text).toBe('Count: 1');

    // Coalesced microtask auto-flush
    await Promise.resolve();
    expect(host.flushCount).toBe(flushesBefore + 1);

    // Viewport listener resize
    vpListener!.onViewportChanged(320, 600);
    expect(host.getRect(lbl.id)).toEqual({ x: 10, y: 10, width: 300, height: 40 });

    // Benchmark smoke test
    const bench = host.runLayoutBenchmark(25);
    expect(bench.nodeCount).toBe(25);
    expect(bench.sabCommands).toBeGreaterThan(0);

    // Dialogs re-export integration
    let alertTitle = '';
    setDialogAdapter({
      alert: async (opts) => {
        alertTitle = opts.title ?? '';
      },
      confirm: async () => true,
      prompt: async () => ({ result: true, text: 'ok' }),
      action: async () => 'Cancel',
    });
    await Dialogs.alert({ title: 'XML Alert', message: 'Works' });
    expect(alertTitle).toBe('XML Alert');

    expect(backListener).toBeNull();
    host.destroy();

    // Manual flush mode (autoFlush: false)
    const manualVm = fromObject({ status: 'Initial' });
    const manualHost = createNsXmlHostContext({
      autoFlush: false,
      viewport: { width: 200, height: 100 },
    });
    manualHost.mount({
      xml: `<Label id="m" height="30" text="{{ status }}" />`,
      bindingContext: manualVm,
    });
    const flushesAtMount = manualHost.flushCount;
    manualVm.set('status', 'Updated');
    await Promise.resolve();
    expect(manualHost.flushCount).toBe(flushesAtMount);
    expect(manualHost.flush()).toBeGreaterThan(0);
    expect(manualHost.flushCount).toBe(flushesAtMount + 1);
    manualHost.destroy();
  });

  it('mounts { moduleName: "app-root" } when app-root.xml has <Frame defaultPage="..." /> without double-wrapping', () => {
    registerXmlModules({
      'app-root': {
        xml: `<Frame defaultPage="home/home-page" />`,
      },
      'home/home-page': {
        xml: `<Page><Label id="title" height="32" text="XML App Root" /></Page>`,
      },
    });

    const host = createNsXmlHostContext({ viewport: { width: 390, height: 800 } });
    host.mount({ moduleName: 'app-root' });

    expect(host.frame).not.toBeNull();
    expect(host.currentPage?.moduleName).toBe('home/home-page');
    const title = host.currentPage?.getViewById('title');
    expect(title?.text).toBe('XML App Root');
    expect(host.currentPage?.host?.getRect?.(title!.id)).toEqual({
      x: 0,
      y: 0,
      width: 390,
      height: 32,
    });

    host.destroy();
  });
});
