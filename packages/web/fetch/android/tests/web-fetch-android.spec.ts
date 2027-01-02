import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WebSocket,
  fetch,
  getPlatformFetchTransport,
  getPlatformWebSocketTransport,
  registerPlatformFetchTransport,
  registerPlatformWebSocketTransport,
  setFetchTransport,
  setWebSocketTransport,
} from '../../core/src/index.js';
import {
  WEB_FETCH_ANDROID_METADATA,
  createAndroidFetchBackend,
  createAndroidFetchTransport,
  createAndroidWebSocketTransport,
  getWebFetchAndroidGradlePath,
  getWebFetchAndroidOkHttpBridgePath,
  getWebFetchAndroidPlatformDir,
  installAndroidWebFetchPlatform,
  registerAndroidFetchBackend,
  resolveAndroidOkHttpBridge,
  type NsOkHttpBridgeLike,
  type NsOkHttpByteArrayLike,
  type NsOkHttpFetchCallbackHandlers,
  type NsOkHttpWebSocketCallbackHandlers,
} from '../src/index.js';

const originalGlobalFetch = globalThis.fetch;
const originalGlobalWebSocket = globalThis.WebSocket;
const originalOrg = Reflect.get(globalThis, 'org');

function restoreGlobals(): void {
  Object.defineProperty(globalThis, 'fetch', {
    value: originalGlobalFetch,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'WebSocket', {
    value: originalGlobalWebSocket,
    writable: true,
    configurable: true,
  });
  if (originalOrg === undefined) {
    Reflect.deleteProperty(globalThis, 'org');
  } else {
    Object.defineProperty(globalThis, 'org', {
      value: originalOrg,
      writable: true,
      configurable: true,
    });
  }
}

interface RecordedFetchCall {
  readonly requestId: number;
  readonly url: string;
  readonly method: string;
  readonly headersJson: string | null;
  readonly body: Uint8Array | null;
  readonly redirect: string;
  readonly callback: NsOkHttpFetchCallbackHandlers;
}

interface RecordedWsCall {
  readonly id: number;
  readonly url: string;
  readonly protocols: readonly string[] | null;
  readonly headersJson: string | null;
  readonly callback: NsOkHttpWebSocketCallbackHandlers;
}

function toUint8Array(raw: NsOkHttpByteArrayLike | null): Uint8Array | null {
  if (raw === null) return null;
  if (raw instanceof Uint8Array) return raw.slice();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw.slice(0));
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = Number(raw[i]) & 0xff;
  }
  return out;
}

interface MockOkHttpHarness {
  readonly bridge: NsOkHttpBridgeLike;
  readonly fetchCalls: RecordedFetchCall[];
  readonly cancelledIds: number[];
  readonly wsCalls: RecordedWsCall[];
  readonly sentText: Array<{ readonly id: number; readonly text: string }>;
  readonly sentBinary: Array<{ readonly id: number; readonly bytes: Uint8Array }>;
  readonly closedWs: Array<{ readonly id: number; readonly code: number; readonly reason: string | null }>;
}

function createMockOkHttpBridge(handlers?: {
  readonly onFetch?: (call: RecordedFetchCall) => void;
  readonly onWsConnect?: (call: RecordedWsCall) => void;
}): MockOkHttpHarness {
  const fetchCalls: RecordedFetchCall[] = [];
  const cancelledIds: number[] = [];
  const wsCalls: RecordedWsCall[] = [];
  const sentText: Array<{ readonly id: number; readonly text: string }> = [];
  const sentBinary: Array<{ readonly id: number; readonly bytes: Uint8Array }> = [];
  const closedWs: Array<{ readonly id: number; readonly code: number; readonly reason: string | null }> = [];

  const bridge: NsOkHttpBridgeLike = {
    fetch(requestId, url, method, headersJson, body, redirect, callback) {
      const record: RecordedFetchCall = {
        requestId,
        url,
        method,
        headersJson,
        body: toUint8Array(body),
        redirect,
        callback,
      };
      fetchCalls.push(record);
      handlers?.onFetch?.(record);
    },
    cancelRequest(requestId) {
      cancelledIds.push(requestId);
      return true;
    },
    wsConnect(id, url, protocols, headersJson, callback) {
      const record: RecordedWsCall = {
        id,
        url,
        protocols: protocols ? Array.from(protocols) : null,
        headersJson,
        callback,
      };
      wsCalls.push(record);
      handlers?.onWsConnect?.(record);
    },
    wsSendText(id, text) {
      sentText.push({ id, text });
      return true;
    },
    wsSendBinary(id, bytes) {
      const decoded = toUint8Array(bytes) ?? new Uint8Array(0);
      sentBinary.push({ id, bytes: decoded });
      return true;
    },
    wsClose(id, code, reason) {
      closedWs.push({ id, code, reason });
      return true;
    },
  };

  return { bridge, fetchCalls, cancelledIds, wsCalls, sentText, sentBinary, closedWs };
}

describe('@ns-experiment/web-fetch-android (OkHttp)', () => {
  afterEach(() => {
    setFetchTransport(undefined);
    setWebSocketTransport(undefined);
    registerPlatformFetchTransport(undefined);
    registerPlatformWebSocketTransport(undefined);
    restoreGlobals();
  });

  it('ships OkHttp Gradle dependency and Kotlin bridge with legacy C++ and TLS bridge removed', () => {
    expect(WEB_FETCH_ANDROID_METADATA.packageName).toBe('@ns-experiment/web-fetch-android');
    expect(WEB_FETCH_ANDROID_METADATA.platform).toBe('android');
    expect(WEB_FETCH_ANDROID_METADATA.nativeBackend).toBe('okhttp');
    expect(WEB_FETCH_ANDROID_METADATA.okhttpDependency).toBe('com.squareup.okhttp3:okhttp:4.12.0');
    expect(WEB_FETCH_ANDROID_METADATA.bridgeClass).toBe(
      'org.nativescript.experiment.webfetch.NsOkHttpFetchBridge',
    );
    expect(WEB_FETCH_ANDROID_METADATA.transports).toEqual(['okhttp-http2', 'okhttp-websocket']);

    const platformDir = getWebFetchAndroidPlatformDir();
    const gradlePath = getWebFetchAndroidGradlePath();
    const bridgePath = getWebFetchAndroidOkHttpBridgePath();

    expect(existsSync(gradlePath)).toBe(true);
    expect(existsSync(bridgePath)).toBe(true);
    expect(existsSync(path.join(platformDir, 'src', 'main', 'cpp'))).toBe(false);
    expect(
      existsSync(
        path.join(
          platformDir,
          'src',
          'main',
          'java',
          'org',
          'nativescript',
          'experiment',
          'webfetch',
          'NsAndroidTlsBridge.kt',
        ),
      ),
    ).toBe(false);

    const gradleText = readFileSync(gradlePath, 'utf8');
    expect(gradleText).toContain('com.squareup.okhttp3:okhttp:4.12.0');
    expect(gradleText).not.toContain('CMakeLists.txt');

    const kotlinText = readFileSync(bridgePath, 'utf8');
    const lineCount = kotlinText.split(/\r?\n/).length;
    expect(lineCount).toBeLessThan(850);
    expect(kotlinText).toContain('object NsOkHttpFetchBridge');
    expect(kotlinText).toContain('OkHttpClient');
    expect(kotlinText).toContain('newWebSocket');
    expect(kotlinText).toContain('fun cancelRequest');
    expect(kotlinText).toContain('fun wsConnect');
    expect(kotlinText).toContain('fun wsSendText');
    expect(kotlinText).toContain('fun wsSendBinary');
    expect(kotlinText).toContain('fun wsClose');
    expect(kotlinText).toContain('res.body?.bytes() ?: ByteArray(0)');
    expect(kotlinText).not.toContain('if (raw != null && raw.isNotEmpty()) raw else null');
  });

  it('falls back gracefully to undefined / host JS fetch when OkHttp bridge is absent', async () => {
    const emptyGlobal = {};
    expect(resolveAndroidOkHttpBridge(emptyGlobal)).toBeUndefined();
    expect(createAndroidFetchBackend({ globalObject: emptyGlobal })).toBeUndefined();

    const registered = registerAndroidFetchBackend(
      { registerPlatformFetchTransport, registerPlatformWebSocketTransport },
      { globalObject: emptyGlobal },
    );
    expect(registered).toBeUndefined();
    expect(getPlatformFetchTransport()).toBeUndefined();
    expect(getPlatformWebSocketTransport()).toBeUndefined();

    Object.defineProperty(globalThis, 'fetch', {
      value: async (url: string) => ({
        status: 200,
        statusText: 'OK',
        url,
        redirected: false,
        headers: new Map([['x-fallback', 'host-js']]),
        async arrayBuffer() {
          return new TextEncoder().encode('host-fallback-ok').buffer;
        },
      }),
      writable: true,
      configurable: true,
    });

    const res = await fetch('https://fallback.example.test/data');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-fallback')).toBe('host-js');
    expect(await res.text()).toBe('host-fallback-ok');
  });

  it('supports GET, POST, headers, raw binary bodies, signed Java byte[], and 204 responses', async () => {
    const harness = createMockOkHttpBridge({
      onFetch(call) {
        if (call.url.endsWith('/json')) {
          queueMicrotask(() => {
            call.callback.onResponse(
              call.requestId,
              200,
              'OK',
              call.url,
              false,
              JSON.stringify([
                ['content-type', 'application/json'],
                ['set-cookie', 'a=1'],
                ['set-cookie', 'b=2'],
              ]),
              new TextEncoder().encode(JSON.stringify({ ok: true })),
            );
          });
          return;
        }
        if (call.url.endsWith('/binary')) {
          // Simulate Java signed byte[] (-128..127) containing 0x00, 0x7f, 0x80 (-128), 0xff (-1)
          const signedJavaBytes: ArrayLike<number> = {
            0: 0,
            1: 127,
            2: -128,
            3: -1,
            length: 4,
          };
          queueMicrotask(() => {
            call.callback.onResponse(
              call.requestId,
              201,
              'Created',
              call.url,
              false,
              JSON.stringify([['content-type', 'application/octet-stream']]),
              signedJavaBytes,
            );
          });
          return;
        }
        if (call.url.endsWith('/empty')) {
          queueMicrotask(() => {
            call.callback.onResponse(call.requestId, 204, 'No Content', call.url, false, '[]', null);
          });
          return;
        }
        queueMicrotask(() => {
          call.callback.onError(call.requestId, 'DNS lookup failed', false);
        });
      },
    });

    const backend = registerAndroidFetchBackend(
      { registerPlatformFetchTransport, registerPlatformWebSocketTransport },
      { bridge: harness.bridge },
    );
    expect(backend).toBeDefined();

    // GET + headers + multi-value response headers
    const getRes = await fetch('https://api.example.test/json', {
      headers: { 'x-client': 'ns-android-okhttp', accept: 'application/json' },
    });
    expect(getRes.status).toBe(200);
    expect(getRes.statusText).toBe('OK');
    expect(getRes.headers.get('content-type')).toBe('application/json');
    expect(getRes.headers.get('set-cookie')).toBe('a=1, b=2');
    expect(await getRes.json()).toEqual({ ok: true });
    expect(harness.fetchCalls[0]?.method).toBe('GET');
    expect(harness.fetchCalls[0]?.body).toBeNull();
    expect(JSON.parse(harness.fetchCalls[0]?.headersJson ?? '[]')).toContainEqual([
      'x-client',
      'ns-android-okhttp',
    ]);

    // POST raw binary body & receive signed Java byte[]
    const payload = new Uint8Array([0x00, 0x01, 0x7f, 0x80, 0xfe, 0xff]);
    const postRes = await fetch('https://api.example.test/binary', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: payload,
    });
    expect(postRes.status).toBe(201);
    expect(postRes.statusText).toBe('Created');
    expect(Array.from(harness.fetchCalls[1]?.body ?? [])).toEqual([0x00, 0x01, 0x7f, 0x80, 0xfe, 0xff]);
    const resBytes = await postRes.bytes();
    expect(Array.from(resBytes)).toEqual([0x00, 0x7f, 0x80, 0xff]);

    // 204 No Content must yield null body
    const emptyRes = await fetch('https://api.example.test/empty', { method: 'DELETE' });
    expect(emptyRes.status).toBe(204);
    expect(emptyRes.body).toBeNull();

    // Network error rejects with TypeError
    await expect(fetch('https://api.example.test/fail')).rejects.toThrow('DNS lookup failed');
  });

  it('handles follow, manual, and error redirect modes', async () => {
    const harness = createMockOkHttpBridge({
      onFetch(call) {
        queueMicrotask(() => {
          if (call.redirect === 'follow') {
            call.callback.onResponse(
              call.requestId,
              200,
              'OK',
              'https://api.example.test/final',
              true,
              JSON.stringify([['content-type', 'text/plain']]),
              new TextEncoder().encode('landed'),
            );
          } else if (call.redirect === 'manual') {
            call.callback.onResponse(
              call.requestId,
              302,
              'Found',
              call.url,
              false,
              JSON.stringify([['location', 'https://api.example.test/final']]),
              null,
            );
          } else {
            call.callback.onError(call.requestId, "Redirect mode is 'error' (HTTP 302)", false);
          }
        });
      },
    });

    registerPlatformFetchTransport(createAndroidFetchTransport(harness.bridge));

    const followed = await fetch('https://api.example.test/old', { redirect: 'follow' });
    expect(followed.status).toBe(200);
    expect(followed.url).toBe('https://api.example.test/final');
    expect(followed.redirected).toBe(true);
    expect(await followed.text()).toBe('landed');

    const manual = await fetch('https://api.example.test/old', { redirect: 'manual' });
    expect(manual.status).toBe(302);
    expect(manual.redirected).toBe(false);
    expect(manual.headers.get('location')).toBe('https://api.example.test/final');

    await expect(
      fetch('https://api.example.test/old', { redirect: 'error' }),
    ).rejects.toThrow("Redirect mode is 'error'");

    expect(harness.fetchCalls.map((c) => c.redirect)).toEqual(['follow', 'manual', 'error']);
  });

  it('forwards AbortSignal cancellation to cancelRequest and rejects pre-aborted signals', async () => {
    const harness = createMockOkHttpBridge({
      onFetch(call) {
        if (call.url.endsWith('/native-cancel')) {
          queueMicrotask(() => {
            call.callback.onError(call.requestId, 'Canceled', true);
          });
        }
        // /hang stays pending until aborted
      },
    });

    registerPlatformFetchTransport(createAndroidFetchTransport(harness.bridge));

    // Pre-aborted signal must not invoke native fetch at all
    const preAborted = new AbortController();
    preAborted.abort('already-aborted');
    await expect(
      fetch('https://api.example.test/never-called', { signal: preAborted.signal }),
    ).rejects.toThrow('already-aborted');
    expect(harness.fetchCalls).toHaveLength(0);

    // In-flight abort calls cancelRequest(requestId) and ignores late response
    const ac = new AbortController();
    const pending = fetch('https://api.example.test/hang', { signal: ac.signal });
    expect(harness.fetchCalls).toHaveLength(1);
    const inFlight = harness.fetchCalls[0]!;
    ac.abort('cancel-okhttp');
    await expect(pending).rejects.toThrow('cancel-okhttp');
    expect(harness.cancelledIds).toEqual([inFlight.requestId]);

    // Late native callback after abort must not throw
    inFlight.callback.onResponse(inFlight.requestId, 200, 'OK', inFlight.url, false, '[]', null);

    // Native cancellation surfaces AbortError
    await expect(fetch('https://api.example.test/native-cancel')).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('auto-discovers globalThis.org.nativescript.experiment.webfetch.NsOkHttpFetchBridge platform-first', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: async () => {
        throw new Error('host globalThis.fetch must not run when OkHttp backend is registered');
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'WebSocket', {
      value: class {
        constructor() {
          throw new Error('host globalThis.WebSocket must not run when OkHttp backend is registered');
        }
      },
      writable: true,
      configurable: true,
    });

    let fetchCallbackWrapped = 0;
    let wsCallbackWrapped = 0;

    class MockFetchCallbackCtor {
      onResponse: NsOkHttpFetchCallbackHandlers['onResponse'];
      onError: NsOkHttpFetchCallbackHandlers['onError'];
      constructor(handlers: NsOkHttpFetchCallbackHandlers) {
        fetchCallbackWrapped += 1;
        this.onResponse = handlers.onResponse;
        this.onError = handlers.onError;
      }
    }

    class MockWsCallbackCtor {
      onOpen: NsOkHttpWebSocketCallbackHandlers['onOpen'];
      onTextMessage: NsOkHttpWebSocketCallbackHandlers['onTextMessage'];
      onBinaryMessage: NsOkHttpWebSocketCallbackHandlers['onBinaryMessage'];
      onClosed: NsOkHttpWebSocketCallbackHandlers['onClosed'];
      onFailure: NsOkHttpWebSocketCallbackHandlers['onFailure'];
      constructor(handlers: NsOkHttpWebSocketCallbackHandlers) {
        wsCallbackWrapped += 1;
        this.onOpen = handlers.onOpen;
        this.onTextMessage = handlers.onTextMessage;
        this.onBinaryMessage = handlers.onBinaryMessage;
        this.onClosed = handlers.onClosed;
        this.onFailure = handlers.onFailure;
      }
    }

    const harness = createMockOkHttpBridge({
      onFetch(call) {
        queueMicrotask(() => {
          call.callback.onResponse(
            call.requestId,
            200,
            'OK',
            call.url,
            false,
            JSON.stringify([['x-engine', 'okhttp']]),
            new TextEncoder().encode('okhttp-global-hit'),
          );
        });
      },
      onWsConnect(call) {
        queueMicrotask(() => {
          call.callback.onOpen(call.id, call.protocols?.[0] ?? '', 'permessage-deflate');
        });
      },
    });

    Object.defineProperty(globalThis, 'org', {
      value: {
        nativescript: {
          experiment: {
            webfetch: {
              NsOkHttpFetchBridge: harness.bridge,
              NsOkHttpFetchCallback: MockFetchCallbackCtor,
              NsOkHttpWebSocketCallback: MockWsCallbackCtor,
            },
          },
        },
      },
      writable: true,
      configurable: true,
    });

    const installed = installAndroidWebFetchPlatform({
      registerPlatformFetchTransport,
      registerPlatformWebSocketTransport,
    });
    expect(installed).toBeDefined();

    const res = await fetch('https://global.android.test/ok');
    expect(res.headers.get('x-engine')).toBe('okhttp');
    expect(await res.text()).toBe('okhttp-global-hit');
    expect(fetchCallbackWrapped).toBe(1);

    const ws = new WebSocket('wss://global.android.test/ws', ['chat.v1']);
    await new Promise<void>((resolve) => {
      ws.onopen = () => {
        expect(ws.protocol).toBe('chat.v1');
        expect(ws.extensions).toBe('permessage-deflate');
        ws.close(1000, 'done');
        const wsRecord = harness.wsCalls[0]!;
        wsRecord.callback.onClosed(wsRecord.id, 1000, 'done');
      };
      ws.onclose = () => resolve();
    });
    expect(wsCallbackWrapped).toBe(1);
  });

  it('bridges WebSocket open, text, binary, clean close, and failure events via OkHttp', async () => {
    const harness = createMockOkHttpBridge({
      onWsConnect(call) {
        if (call.url.endsWith('/fail')) {
          queueMicrotask(() => {
            call.callback.onFailure(call.id, 'Handshake 503', 503);
            // Duplicate close after failure must be ignored
            call.callback.onClosed(call.id, 1000, 'ignored');
          });
          return;
        }
        queueMicrotask(() => {
          call.callback.onOpen(call.id, call.protocols?.[0] ?? '', '');
        });
      },
    });

    registerPlatformWebSocketTransport(createAndroidWebSocketTransport(harness.bridge));

    const received: Array<string | number[]> = [];
    const ws = new WebSocket('wss://ws.example.test/stream', ['v1', 'v2']);

    await new Promise<void>((resolve) => {
      ws.onopen = () => {
        expect(ws.protocol).toBe('v1');
        ws.send('hello-okhttp');
        // Send a subarray view to verify byteOffset/byteLength handling
        const full = new Uint8Array([9, 10, 0x80, 0xff, 99]);
        ws.send(full.subarray(1, 4));

        const active = harness.wsCalls[0]!;
        active.callback.onTextMessage(active.id, 'echo:hello-okhttp');
        active.callback.onBinaryMessage(active.id, { 0: 10, 1: -128, 2: -1, length: 3 });
        ws.close(1000, 'normal-close');
        active.callback.onClosed(active.id, 1000, 'normal-close');
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') {
          received.push(ev.data);
        } else if (ev.data instanceof Uint8Array) {
          received.push(Array.from(ev.data));
        }
      };
      ws.onclose = (ev) => {
        expect(ev.code).toBe(1000);
        expect(ev.reason).toBe('normal-close');
        expect(ev.wasClean).toBe(true);
        resolve();
      };
    });

    expect(harness.wsCalls[0]?.protocols).toEqual(['v1', 'v2']);
    expect(harness.sentText).toEqual([{ id: harness.wsCalls[0]!.id, text: 'hello-okhttp' }]);
    expect(Array.from(harness.sentBinary[0]?.bytes ?? [])).toEqual([10, 0x80, 0xff]);
    expect(harness.closedWs).toEqual([
      { id: harness.wsCalls[0]!.id, code: 1000, reason: 'normal-close' },
    ]);
    expect(received).toEqual(['echo:hello-okhttp', [10, 0x80, 0xff]]);

    // Failure path: emits error + unclean 1006 close once
    let errorCount = 0;
    let closeCount = 0;
    const failingWs = new WebSocket('wss://ws.example.test/fail');
    await new Promise<void>((resolve) => {
      failingWs.onerror = () => {
        errorCount += 1;
      };
      failingWs.onclose = (ev) => {
        closeCount += 1;
        expect(ev.code).toBe(1006);
        expect(ev.wasClean).toBe(false);
        resolve();
      };
    });
    expect(errorCount).toBe(1);
    expect(closeCount).toBe(1);
    expect(failingWs.readyState).toBe(WebSocket.CLOSED);
  });

  it('preserves empty Uint8Array body for 200 OK while keeping 204 and HEAD bodies null', async () => {
    const harness = createMockOkHttpBridge({
      onFetch(call) {
        queueMicrotask(() => {
          if (call.url.endsWith('/empty-200-u8')) {
            call.callback.onResponse(call.requestId, 200, 'OK', call.url, false, '[]', new Uint8Array(0));
            return;
          }
          if (call.url.endsWith('/empty-200-java')) {
            const emptyJavaBytes: ArrayLike<number> = { length: 0 };
            call.callback.onResponse(call.requestId, 200, 'OK', call.url, false, '[]', emptyJavaBytes);
            return;
          }
          if (call.url.endsWith('/no-content-204')) {
            call.callback.onResponse(call.requestId, 204, 'No Content', call.url, false, '[]', null);
            return;
          }
          call.callback.onResponse(call.requestId, 200, 'OK', call.url, false, '[]', new Uint8Array(0));
        });
      },
    });

    registerPlatformFetchTransport(createAndroidFetchTransport(harness.bridge));

    const okEmptyU8 = await fetch('https://api.example.test/empty-200-u8');
    expect(okEmptyU8.status).toBe(200);
    expect(okEmptyU8.body).toBeInstanceOf(Uint8Array);
    expect(okEmptyU8.body?.byteLength).toBe(0);
    expect(await okEmptyU8.text()).toBe('');

    const okEmptyJava = await fetch('https://api.example.test/empty-200-java');
    expect(okEmptyJava.status).toBe(200);
    expect(okEmptyJava.body).toBeInstanceOf(Uint8Array);
    expect(okEmptyJava.body?.byteLength).toBe(0);
    expect((await okEmptyJava.bytes()).byteLength).toBe(0);

    const noContent = await fetch('https://api.example.test/no-content-204');
    expect(noContent.status).toBe(204);
    expect(noContent.body).toBeNull();

    const headRes = await fetch('https://api.example.test/head', { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(headRes.body).toBeNull();
  });

  it('lazily auto-registers globalThis.org.nativescript.experiment.webfetch.NsOkHttpFetchBridge without manual setup', async () => {
    const harness = createMockOkHttpBridge({
      onFetch(call) {
        queueMicrotask(() => {
          call.callback.onResponse(
            call.requestId,
            200,
            'OK',
            call.url,
            false,
            JSON.stringify([['x-auto', 'okhttp-lazy']]),
            new TextEncoder().encode('auto-okhttp-ok'),
          );
        });
      },
      onWsConnect(call) {
        queueMicrotask(() => {
          call.callback.onOpen(call.id, call.protocols?.[0] ?? '', '');
        });
      },
    });

    Object.defineProperty(globalThis, 'org', {
      value: {
        nativescript: {
          experiment: {
            webfetch: {
              NsOkHttpFetchBridge: harness.bridge,
            },
          },
        },
      },
      writable: true,
      configurable: true,
    });

    const res = await fetch('https://auto.android.test/ping');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-auto')).toBe('okhttp-lazy');
    expect(await res.text()).toBe('auto-okhttp-ok');

    const ws = new WebSocket('wss://auto.android.test/ws', ['auto.v1']);
    await new Promise<void>((resolve) => {
      ws.onopen = () => {
        expect(ws.protocol).toBe('auto.v1');
        const wsRecord = harness.wsCalls[0]!;
        wsRecord.callback.onClosed(wsRecord.id, 1000, 'done');
      };
      ws.onclose = () => resolve();
    });
  });
});
