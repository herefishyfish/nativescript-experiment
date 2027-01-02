import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Opcode,
  WidgetOpcode,
  createKernel,
  resetWireRegistry,
  syncWireRegistry,
  type NodeId,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import {
  ACTIVITY_INDICATOR_WIDGET_NAME,
  ActivityIndicatorController,
  BOTTOM_SHEET_WIDGET_NAME,
  BottomSheetController,
  DATE_PICKER_WIDGET_NAME,
  DatePickerController,
  FORMATTED_STRING_PROP_ID,
  LIST_PICKER_WIDGET_NAME,
  ListPickerController,
  PROGRESS_WIDGET_NAME,
  ProgressController,
  SPAN_TAP_EVENT,
  TEXT_VIEW_WIDGET_NAME,
  TextViewController,
  WEB_VIEW_WIDGET_NAME,
  WebViewController,
  applyFormattedSpans,
  dispatchCoreWidgetEvent,
  encodeFormattedSpans,
  installAndroidV8Globals,
  parseMarkdownToSpans,
} from '../src/index.js';

interface RecordedProp {
  nodeId: number;
  opcode: number;
  propId: number;
  arg0: number;
  arg1: number;
  str?: string;
}

function createTestKernelHarness() {
  const createdViews: Array<{ nodeId: number; opcode: number; flags: number }> = [];
  const props: RecordedProp[] = [];
  const valueListeners = new Map<number, Set<(eventName: string, rawValue: string) => void>>();

  const decoder = new TextDecoder();
  const widgetHandler: WidgetHandler = (nodeId, propId, arg0, arg1, slabBytes) => {
    const entry: RecordedProp = {
      nodeId: Number(nodeId),
      opcode: WidgetOpcode.DYNAMIC,
      propId,
      arg0,
      arg1,
      ...(slabBytes !== undefined ? { str: decoder.decode(slabBytes) } : {}),
    };
    props.push(entry);
  };
  const textHandler: WidgetHandler = (nodeId, propId, arg0, arg1, slabBytes) => {
    props.push({
      nodeId: Number(nodeId),
      opcode: WidgetOpcode.TEXT,
      propId,
      arg0,
      arg1,
      ...(slabBytes !== undefined ? { str: decoder.decode(slabBytes) } : {}),
    });
  };

  const kernel = createKernel({
    host: {
      createView(nodeId, opcode, flags) {
        createdViews.push({ nodeId: Number(nodeId), opcode, flags });
      },
      destroyView() {},
      attachChild() {},
      detachChild() {},
      applyFrame() {},
      dispatchOp() {},
    },
    widgets: {
      [WidgetOpcode.DYNAMIC]: widgetHandler,
      [WidgetOpcode.TEXT]: textHandler,
    },
  });

  const registerNodeValueListener = (
    nodeId: NodeId,
    listener: (eventName: string, rawValue: string) => void,
  ): (() => void) => {
    const key = Number(nodeId);
    let set = valueListeners.get(key);
    if (!set) {
      set = new Set();
      valueListeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) valueListeners.delete(key);
    };
  };

  const emitNativeValue = (nodeId: NodeId | number, eventName: string, rawValue: string): void => {
    const set = valueListeners.get(Number(nodeId));
    if (!set) return;
    for (const fn of [...set]) fn(eventName, rawValue);
  };

  return { kernel, createdViews, props, registerNodeValueListener, emitNativeValue, valueListeners };
}

describe('@ns-experiment/core universal widgets & helpers', () => {
  afterEach(() => {
    resetWireRegistry({ keepSchemas: true });
    vi.restoreAllMocks();
  });

  it('drives TextViewController across real kernel commands and value events', () => {
    const h = createTestKernelHarness();
    const onText = vi.fn();
    const onFocus = vi.fn();

    const ctrl = new TextViewController(h.kernel, {
      hint: 'Write a comment...',
      text: 'Hello\nWorld',
      textColor: '#F8FAFC',
      hintColor: '#94A3B8',
      fontSize: 15,
      minLines: 4,
      maxLines: 10,
      editable: true,
      backgroundColor: '#1E293B',
      cornerRadius: 12,
      registerNodeValueListener: h.registerNodeValueListener,
      onTextChange: onText,
      onFocusChange: onFocus,
    });
    h.kernel.flush();

    expect(ctrl.headless).toBe(false);
    expect(ctrl.text).toBe('Hello\nWorld');
    expect(h.createdViews.some((v) => v.nodeId === Number(ctrl.nodeId))).toBe(true);
    expect(h.props.some((p) => p.nodeId === Number(ctrl.nodeId) && p.str === 'Hello\nWorld')).toBe(true);
    expect(h.props.some((p) => p.nodeId === Number(ctrl.nodeId) && p.str === 'Write a comment...')).toBe(
      true,
    );

    h.emitNativeValue(ctrl.nodeId, 'textChange', 'Updated body');
    h.emitNativeValue(ctrl.nodeId, 'focusChange', 'true');
    expect(ctrl.text).toBe('Updated body');
    expect(ctrl.focused).toBe(true);
    expect(onText).toHaveBeenCalledWith('Updated body');
    expect(onFocus).toHaveBeenCalledWith(true);

    // Global dispatcher also routes to active controllers
    expect(dispatchCoreWidgetEvent(ctrl.nodeId, 'textChange', 'Via global')).toBe(true);
    expect(ctrl.text).toBe('Via global');

    ctrl.dispose();
    expect(h.valueListeners.has(Number(ctrl.nodeId))).toBe(false);
    expect(dispatchCoreWidgetEvent(ctrl.nodeId, 'textChange', 'Ignored')).toBe(false);
    h.kernel.destroy();
  });

  it('drives ActivityIndicatorController and ProgressController (kernel + headless)', () => {
    const h = createTestKernelHarness();
    const spinner = new ActivityIndicatorController(h.kernel, { busy: true, color: '#38BDF8' });
    const bar = new ProgressController(h.kernel, {
      value: 25,
      maxValue: 100,
      color: '#22C55E',
      backgroundColor: '#1E293B',
    });
    h.kernel.flush();

    expect(spinner.busy).toBe(true);
    spinner.setBusy(false);
    expect(spinner.busy).toBe(false);

    expect(bar.value).toBe(25);
    expect(bar.maxValue).toBe(100);
    expect(bar.progress).toBeCloseTo(0.25, 4);
    bar.setValue(150);
    expect(bar.progress).toBe(1);

    // Pure headless fallback (null producer)
    const headlessSpinner = new ActivityIndicatorController(null, { busy: false });
    const headlessBar = new ProgressController(undefined, { value: 3, maxValue: 6 });
    expect(headlessSpinner.headless).toBe(true);
    expect(headlessSpinner.busy).toBe(false);
    expect(headlessBar.headless).toBe(true);
    expect(headlessBar.progress).toBeCloseTo(0.5, 4);

    spinner.dispose();
    bar.dispose();
    headlessSpinner.dispose();
    headlessBar.dispose();
    h.kernel.destroy();
  });

  it('drives WebViewController navigation commands and load lifecycle events', () => {
    const h = createTestKernelHarness();
    const started = vi.fn();
    const finished = vi.fn();
    const errored = vi.fn();

    const wv = new WebViewController(h.kernel, {
      src: 'https://github.com/NativeScript/NativeScript',
      javascriptEnabled: true,
      registerNodeValueListener: h.registerNodeValueListener,
      onLoadStarted: started,
      onLoadFinished: finished,
      onLoadError: errored,
    });
    wv.reload().goBack().goForward();
    h.kernel.flush();

    expect(h.props.some((p) => p.str === 'https://github.com/NativeScript/NativeScript')).toBe(true);

    h.emitNativeValue(wv.nodeId, 'loadStarted', 'https://github.com/NativeScript/NativeScript');
    h.emitNativeValue(wv.nodeId, 'loadFinished', 'https://github.com/NativeScript/NativeScript');
    h.emitNativeValue(
      wv.nodeId,
      'loadError',
      JSON.stringify({ url: 'https://example.invalid', code: -2, message: 'ERR_NAME_NOT_RESOLVED' }),
    );

    expect(started).toHaveBeenCalledWith('https://github.com/NativeScript/NativeScript');
    expect(finished).toHaveBeenCalledWith('https://github.com/NativeScript/NativeScript');
    expect(errored).toHaveBeenCalledWith({
      url: 'https://example.invalid',
      code: -2,
      message: 'ERR_NAME_NOT_RESOLVED',
    });

    wv.setHtml('<h1>Offline Preview</h1>');
    h.kernel.flush();
    expect(h.props.some((p) => p.str === '<h1>Offline Preview</h1>')).toBe(true);

    wv.dispose();
    h.kernel.destroy();
  });

  it('drives BottomSheetController actions, open/close state, and dismiss reasons', () => {
    const h = createTestKernelHarness();
    const onAction = vi.fn();
    const onDismiss = vi.fn();

    const sheet = new BottomSheetController(h.kernel, {
      title: 'Sleep Timer',
      subtitle: 'Pause audio automatically',
      cancelText: 'Cancel',
      actions: [
        { id: '15m', title: '15 minutes' },
        { id: '30m', title: '30 minutes' },
        { id: 'off', title: 'Turn off', destructive: true },
      ],
      registerNodeValueListener: h.registerNodeValueListener,
      onActionTap: onAction,
      onDismiss: onDismiss,
    });

    expect(sheet.isOpen).toBe(false);
    sheet.show();
    expect(sheet.isOpen).toBe(true);
    h.kernel.flush();

    const actionsProp = h.props.find((p) => p.str && p.str.includes('"15m"'));
    expect(actionsProp).toBeDefined();
    expect(JSON.parse(actionsProp!.str!)).toHaveLength(3);

    h.emitNativeValue(sheet.nodeId, 'actionTap', '30m');
    h.emitNativeValue(sheet.nodeId, 'dismiss', 'action');
    expect(onAction).toHaveBeenCalledWith('30m');
    expect(onDismiss).toHaveBeenCalledWith('action');
    expect(sheet.isOpen).toBe(false);

    sheet.dispose();
    h.kernel.destroy();
  });

  it('drives universal ListPickerController and DatePickerController cleanly', () => {
    const h = createTestKernelHarness();
    const onIndex = vi.fn();
    const onDate = vi.fn();

    const listPicker = new ListPickerController(h.kernel, {
      items: ['Alpha', 'Beta', 'Gamma'],
      selectedIndex: 1,
      registerNodeValueListener: h.registerNodeValueListener,
      onSelectedIndexChange: onIndex,
    });
    const datePicker = new DatePickerController(h.kernel, {
      year: 2026,
      month: 12,
      day: 24,
      registerNodeValueListener: h.registerNodeValueListener,
      onDateChange: onDate,
    });
    h.kernel.flush();

    h.emitNativeValue(listPicker.nodeId, 'selectedIndexChange', '2');
    h.emitNativeValue(datePicker.nodeId, 'dateChange', '2027-1-15');
    expect(onIndex).toHaveBeenCalledWith(2);
    expect(listPicker.selectedIndex).toBe(2);
    expect(onDate).toHaveBeenCalledWith({ year: 2027, month: 1, day: 15 });
    expect(datePicker.value).toEqual({ year: 2027, month: 1, day: 15 });

    listPicker.dispose();
    datePicker.dispose();
    h.kernel.destroy();
  });

  it('encodes FormattedSpan and parses Markdown/social text to propId=120 JSON', () => {
    expect(FORMATTED_STRING_PROP_ID).toBe(120);
    expect(SPAN_TAP_EVENT).toBe('spanTap');

    const encoded = encodeFormattedSpans([
      { text: 'Fixed ', color: '#E2E8F0' },
      { text: '#42', color: '#58A6FF', bold: true, link: 'issue:42' },
      { t: ' via ', b: false },
      { text: 'ns_flush()', monospace: true, backgroundColor: '#1F2937', fontSize: 13 },
    ]);

    expect(JSON.parse(encoded)).toEqual([
      { t: 'Fixed ', c: '#E2E8F0' },
      { t: '#42', c: '#58A6FF', b: true, link: 'issue:42' },
      { t: ' via ' },
      { t: 'ns_flush()', s: 13, bg: '#1F2937', mono: true },
    ]);

    const spans = parseMarkdownToSpans(
      'See **release** *notes* ~~old~~ `v9.2` by @dylan.bsky.social on #128 #nativescript [docs](https://docs.nativescript.org) and https://nativescript.org. Jump to 12:34!',
      { detectTimestamps: true },
    );

    expect(spans).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: 'release', bold: true }),
        expect.objectContaining({ text: 'notes', italic: true }),
        expect.objectContaining({ text: 'old', strikethrough: true }),
        expect.objectContaining({ text: 'v9.2', monospace: true }),
        expect.objectContaining({ text: '@dylan.bsky.social', link: 'mention:dylan.bsky.social' }),
        expect.objectContaining({ text: '#128', link: 'issue:128' }),
        expect.objectContaining({ text: '#nativescript', link: 'hashtag:nativescript' }),
        expect.objectContaining({ text: 'docs', underline: true, link: 'https://docs.nativescript.org' }),
        expect.objectContaining({
          text: 'https://nativescript.org',
          underline: true,
          link: 'https://nativescript.org',
        }),
        expect.objectContaining({ text: '12:34', link: 'timestamp:754' }),
      ]),
    );

    const h = createTestKernelHarness();
    const textNodeId = h.kernel.createNode(WidgetOpcode.TEXT);
    applyFormattedSpans(h.kernel, textNodeId, spans);
    h.kernel.flush();

    const richProp = h.props.find(
      (p) =>
        p.nodeId === Number(textNodeId) &&
        p.opcode === WidgetOpcode.TEXT &&
        p.propId === FORMATTED_STRING_PROP_ID,
    );
    expect(richProp).toBeDefined();
    expect(JSON.parse(richProp!.str!)).toHaveLength(spans.length);
    h.kernel.destroy();
  });

  it('installAndroidV8Globals polyfills globalThis.fetch via NsHttpHelper.requestDirect', async () => {
    const g = globalThis as Record<string, any>;
    const origFetch = g['fetch'];
    const origOrg = g['org'];
    const calls: unknown[][] = [];

    class MockDirectCallback {
      constructor(
        public readonly impl: {
          onResponse(
            statusCode: number,
            headersJson: string | null,
            bodyBuf: unknown,
            bodyUtf8: string | null,
            error: string | null,
          ): void;
        },
      ) {}
    }

    try {
      // Does nothing when fetch already exists and force is false
      expect(installAndroidV8Globals()).toBe(false);

      delete g['fetch'];
      g['org'] = {
        nativescript: {
          experiment: {
            NsHttpDirectCallback: MockDirectCallback,
            NsHttpHelper: {
              requestDirect(...args: unknown[]) {
                calls.push(args);
                const cb = args[args.length - 1] as MockDirectCallback;
                cb.impl.onResponse(
                  200,
                  JSON.stringify({ 'Content-Type': 'application/json', 'X-Test': 'ok' }),
                  null,
                  '{"hello":"v8"}',
                  null,
                );
              },
            },
          },
        },
      };

      expect(installAndroidV8Globals()).toBe(true);
      expect(typeof g['fetch']).toBe('function');

      const res = await g['fetch']('https://api.example.com/v1', {
        method: 'POST',
        headers: { Authorization: 'Bearer tok' },
        body: JSON.stringify({ ping: 1 }),
      });

      expect(res.ok).toBe(true);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-test')).toBe('ok');
      expect(await res.json()).toEqual({ hello: 'v8' });
      expect(calls).toHaveLength(1);
      expect(calls[0]![0]).toBe('POST');
      expect(calls[0]![1]).toBe('https://api.example.com/v1');
      expect(JSON.parse(String(calls[0]![2]))).toEqual({ Authorization: 'Bearer tok' });
    } finally {
      g['fetch'] = origFetch;
      if (origOrg === undefined) {
        delete g['org'];
      } else {
        g['org'] = origOrg;
      }
    }
  });

  it('installAndroidV8Globals prefers NsOkHttpFetchBridge and wires NsAndroidCryptoBridge onto globalThis', async () => {
    const g = globalThis as Record<string, unknown>;
    const origFetch = g['fetch'];
    const origCryptoDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    const origOrg = g['org'];
    let okHttpCalls = 0;
    let cryptoCalls = 0;

    try {
      delete g['fetch'];
      Object.defineProperty(globalThis, 'crypto', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      g['org'] = {
        nativescript: {
          experiment: {
            webfetch: {
              NsOkHttpFetchBridge: {
                fetch(
                  requestId: number,
                  url: string,
                  _method: string,
                  _headersJson: string | null,
                  _body: Uint8Array | null,
                  _redirect: string,
                  cb: {
                    onResponse(
                      id: number,
                      status: number,
                      statusText: string,
                      finalUrl: string,
                      redirected: boolean,
                      headersJson: string,
                      body: Uint8Array | null,
                    ): void;
                  },
                ) {
                  okHttpCalls += 1;
                  cb.onResponse(
                    requestId,
                    200,
                    'OK',
                    url,
                    false,
                    JSON.stringify([['x-bridge', 'okhttp']]),
                    new TextEncoder().encode('{"okhttp":true}'),
                  );
                },
                cancelRequest() {
                  return true;
                },
              },
            },
            webcrypto: {
              NsAndroidCryptoBridge: {
                getRandomValues(len: number) {
                  cryptoCalls += 1;
                  const out = new Uint8Array(len);
                  out.fill(0x5a);
                  return out;
                },
              },
            },
          },
        },
      };

      expect(installAndroidV8Globals()).toBe(true);
      const res = await (g['fetch'] as typeof fetch)('https://okhttp.example/check');
      expect(okHttpCalls).toBe(1);
      expect(res.headers.get('x-bridge')).toBe('okhttp');
      expect(await res.json()).toEqual({ okhttp: true });

      const globalCrypto = g['crypto'] as {
        getRandomValues(arr: Uint8Array): Uint8Array;
        randomUUID(): string;
      };
      const buf = new Uint8Array(4);
      globalCrypto.getRandomValues(buf);
      expect(Array.from(buf)).toEqual([0x5a, 0x5a, 0x5a, 0x5a]);
      expect(globalCrypto.randomUUID()).toBe('5a5a5a5a-5a5a-4a5a-9a5a-5a5a5a5a5a5a');
      expect(cryptoCalls).toBe(2);
    } finally {
      g['fetch'] = origFetch;
      if (origCryptoDesc) {
        Object.defineProperty(globalThis, 'crypto', origCryptoDesc);
      } else {
        delete g['crypto'];
      }
      if (origOrg === undefined) {
        delete g['org'];
      } else {
        g['org'] = origOrg;
      }
    }
  });

  it('ships all 5 Android NsWidgetPlugin SPI providers in host-android under ns/* without standard/* collisions', () => {
    const spiPath = resolve(
      import.meta.dirname,
      '..',
      '..',
      '..',
      '..',
      'hosts',
      'android',
      'platforms',
      'android',
      'src',
      'main',
      'resources',
      'META-INF',
      'services',
      'org.nativescript.experiment.NsWidgetPlugin',
    );
    expect(existsSync(spiPath)).toBe(true);
    const providers = readFileSync(spiPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    expect(providers).toEqual([
      'org.nativescript.experiment.core.NsTextViewWidgetPlugin',
      'org.nativescript.experiment.core.NsProgressWidgetPlugin',
      'org.nativescript.experiment.core.NsWebViewWidgetPlugin',
      'org.nativescript.experiment.core.NsBottomSheetWidgetPlugin',
      'org.nativescript.experiment.core.NsPickerUniversalPlugin',
    ]);

    const kotlinDir = resolve(
      import.meta.dirname,
      '..',
      '..',
      '..',
      '..',
      'hosts',
      'android',
      'platforms',
      'android',
      'src',
      'main',
      'java',
      'org',
      'nativescript',
      'experiment',
      'core',
    );

    for (const fqcn of providers) {
      const simpleName = fqcn.split('.').pop()!;
      const ktPath = resolve(kotlinDir, `${simpleName}.kt`);
      expect(existsSync(ktPath)).toBe(true);
      const src = readFileSync(ktPath, 'utf8');
      expect(src).toContain(`class ${simpleName} : NsWidgetPlugin`);
      expect(src).not.toMatch(/const val WIDGET_\w+\s*=\s*"standard\//);
      expect(src).not.toMatch(/registerWidget\(\s*"standard\//);
    }

    // Verify all dynamic widget names are strictly in the universal ns/* namespace
    const names = [
      TEXT_VIEW_WIDGET_NAME,
      ACTIVITY_INDICATOR_WIDGET_NAME,
      PROGRESS_WIDGET_NAME,
      WEB_VIEW_WIDGET_NAME,
      BOTTOM_SHEET_WIDGET_NAME,
      LIST_PICKER_WIDGET_NAME,
      DATE_PICKER_WIDGET_NAME,
    ];
    for (const name of names) {
      expect(name.startsWith('ns/')).toBe(true);
    }

    // Verify handshake sync works cleanly with native widget names
    const handshake = syncWireRegistry({
      version: 1,
      backends: { dynamic: 15 },
      widgets: {
        'ns/TextView': {
          id: 1,
          backendId: 15,
          props: {
            text: 1,
            hint: 2,
            textColor: 3,
            hintColor: 4,
            fontSize: 5,
            minLines: 6,
            maxLines: 7,
            editable: 8,
            backgroundColor: 9,
            cornerRadius: 10,
            maxLength: 11,
            focus: 12,
          },
        },
      },
    });
    expect(handshake.widgets['ns/TextView']?.id).toBe(1);
    expect(Opcode.CREATE_DYNAMIC).toBe(0x09);
  });
});
