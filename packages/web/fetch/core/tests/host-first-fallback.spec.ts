import { afterEach, describe, expect, it } from 'vitest';
import {
  WebSocket,
  fetch,
  getNativeFetchFallback,
  getNativeWebSocketFallback,
  getPlatformFetchTransport,
  getPlatformWebSocketTransport,
  registerNativeFetchFallback,
  registerNativeWebSocketFallback,
  registerPlatformFetchTransport,
  registerPlatformWebSocketTransport,
  setFetchTransport,
  setWebSocketTransport,
  type WebSocketTransportCallbacks,
} from '../src/index.js';

const originalGlobalFetch = globalThis.fetch;
const originalGlobalWebSocket = globalThis.WebSocket;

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
}

function installMockHostFetch(onCall: () => void, body = 'from-host'): void {
  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string) => {
      onCall();
      return {
        status: 200,
        statusText: 'OK',
        url,
        redirected: false,
        headers: {
          forEach(cb: (value: string, key: string) => void) {
            cb('text/plain', 'content-type');
          },
        },
        async arrayBuffer() {
          return new TextEncoder().encode(body).buffer;
        },
      };
    },
    writable: true,
    configurable: true,
  });
}

function createMockHostWebSocket(onCreate: () => void) {
  return class MockHostWebSocket {
    protocol = 'host.v1';
    extensions = '';
    binaryType: 'blob' | 'arraybuffer' = 'arraybuffer';
    onopen: ((ev: { data?: unknown }) => void) | null = null;
    onmessage: ((ev: { data?: unknown }) => void) | null = null;
    onerror: ((ev: { data?: unknown }) => void) | null = null;
    onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
    readonly sent: unknown[] = [];

    constructor(_url: string, _protocols?: string | string[]) {
      onCreate();
      queueMicrotask(() => {
        this.onopen?.({});
      });
    }

    send(data: string | ArrayBuffer | ArrayBufferView): void {
      this.sent.push(data);
      this.onmessage?.({ data: `host-echo:${String(data)}` });
    }

    close(code = 1000, reason = ''): void {
      this.onclose?.({ code, reason, wasClean: true });
    }
  };
}

describe('Platform-first resolution with JS/host fallback: fetch()', () => {
  afterEach(() => {
    setFetchTransport(undefined);
    registerPlatformFetchTransport(undefined);
    restoreGlobals();
  });

  it('prefers registered native platform transport OVER globalThis.fetch', async () => {
    let hostCalls = 0;
    let platformCalls = 0;

    installMockHostFetch(() => {
      hostCalls += 1;
    });

    registerPlatformFetchTransport({
      async send(request) {
        platformCalls += 1;
        return {
          status: 201,
          statusText: 'Created',
          headers: { 'x-transport': 'platform-native' },
          body: `platform:${request.url}`,
        };
      },
    });
    expect(getPlatformFetchTransport()).toBeDefined();
    expect(getNativeFetchFallback()).toBe(getPlatformFetchTransport());

    const res = await fetch('https://platform-first.example/ping');
    expect(res.status).toBe(201);
    expect(res.headers.get('x-transport')).toBe('platform-native');
    expect(await res.text()).toBe('platform:https://platform-first.example/ping');
    expect(platformCalls).toBe(1);
    expect(hostCalls).toBe(0);
  });

  it('falls back cleanly to globalThis.fetch when no platform transport is registered', async () => {
    let hostCalls = 0;
    installMockHostFetch(() => {
      hostCalls += 1;
    }, 'from-host-fallback');

    expect(getPlatformFetchTransport()).toBeUndefined();
    const res = await fetch('https://host-fallback.example/data');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('from-host-fallback');
    expect(hostCalls).toBe(1);
  });

  it('supports legacy registerNativeFetchFallback alias as platform-first registration', async () => {
    let hostCalls = 0;
    installMockHostFetch(() => {
      hostCalls += 1;
    });

    registerNativeFetchFallback({
      async send() {
        return { status: 200, body: 'via-legacy-alias' };
      },
    });

    const res = await fetch('https://alias.example/ok');
    expect(await res.text()).toBe('via-legacy-alias');
    expect(hostCalls).toBe(0);
  });

  it('avoids recursion when globalThis.fetch is our own exported fetch', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: fetch,
      writable: true,
      configurable: true,
    });

    await expect(fetch('https://self-polyfill.example/no-backend')).rejects.toThrow(TypeError);

    registerPlatformFetchTransport({
      async send() {
        return { status: 200, body: 'no-recursion' };
      },
    });

    const res = await fetch('https://self-polyfill.example/ok');
    expect(await res.text()).toBe('no-recursion');
  });

  it('honors explicit setFetchTransport() override above both platform transport and globalThis.fetch', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: async () => {
        throw new Error('host should not be called');
      },
      writable: true,
      configurable: true,
    });

    registerPlatformFetchTransport({
      async send() {
        throw new Error('platform transport should not be called');
      },
    });

    setFetchTransport({
      async send() {
        return { status: 200, body: 'explicit-override' };
      },
    });

    const res = await fetch('https://override.example/test');
    expect(await res.text()).toBe('explicit-override');
  });

  it('rejects clearly when neither override, platform transport, nor host globalThis.fetch exists', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: undefined,
      writable: true,
      configurable: true,
    });

    await expect(fetch('https://missing.example/fail')).rejects.toThrow(TypeError);
  });
});

describe('Platform-first resolution with JS/host fallback: WebSocket', () => {
  afterEach(() => {
    setWebSocketTransport(undefined);
    registerPlatformWebSocketTransport(undefined);
    restoreGlobals();
  });

  it('prefers registered native platform WebSocket transport OVER globalThis.WebSocket', () => {
    let hostCreated = 0;
    let platformCreated = 0;
    let capturedCallbacks: WebSocketTransportCallbacks | undefined;

    Object.defineProperty(globalThis, 'WebSocket', {
      value: createMockHostWebSocket(() => {
        hostCreated += 1;
      }),
      writable: true,
      configurable: true,
    });

    registerPlatformWebSocketTransport((_url, _protos, cb) => {
      platformCreated += 1;
      capturedCallbacks = cb;
      return {
        send(data) {
          cb.onMessage(`platform-ws:${String(data)}`);
        },
        close(code = 1000, reason = '') {
          cb.onClose(code, reason, true);
        },
      };
    });
    expect(getPlatformWebSocketTransport()).toBeDefined();
    expect(getNativeWebSocketFallback()).toBe(getPlatformWebSocketTransport());

    const received: string[] = [];
    const ws = new WebSocket('wss://platform-ws.example/socket', ['sub.v1']);
    ws.onmessage = (ev) => received.push(String(ev.data));
    capturedCallbacks!.onOpen('sub.v1');
    ws.send('ping');
    expect(received).toEqual(['platform-ws:ping']);
    expect(platformCreated).toBe(1);
    expect(hostCreated).toBe(0);
    ws.close(1000, 'bye');
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it('falls back cleanly to globalThis.WebSocket when no platform transport is registered', () => {
    let hostCreated = 0;

    Object.defineProperty(globalThis, 'WebSocket', {
      value: createMockHostWebSocket(() => {
        hostCreated += 1;
      }),
      writable: true,
      configurable: true,
    });

    expect(getPlatformWebSocketTransport()).toBeUndefined();
    const ws = new WebSocket('wss://host-ws.example/chat', 'host.v1');
    expect(hostCreated).toBe(1);
    ws.close(1000, 'done');
  });

  it('supports legacy registerNativeWebSocketFallback alias as platform-first registration', () => {
    let hostCreated = 0;
    let aliasCreated = 0;

    Object.defineProperty(globalThis, 'WebSocket', {
      value: createMockHostWebSocket(() => {
        hostCreated += 1;
      }),
      writable: true,
      configurable: true,
    });

    registerNativeWebSocketFallback((_url, _protos, cb) => {
      aliasCreated += 1;
      return {
        send() {},
        close(code = 1000, reason = '') {
          cb.onClose(code, reason, true);
        },
      };
    });

    const ws = new WebSocket('wss://alias-ws.example/socket');
    expect(aliasCreated).toBe(1);
    expect(hostCreated).toBe(0);
    ws.close(1000);
  });

  it('avoids recursion when globalThis.WebSocket is our own WebSocket class', () => {
    Object.defineProperty(globalThis, 'WebSocket', {
      value: WebSocket,
      writable: true,
      configurable: true,
    });

    expect(() => new WebSocket('wss://self-ws.example/no-backend')).toThrow(TypeError);

    let usedPlatform = false;
    registerPlatformWebSocketTransport((_url, _protos, cb) => {
      usedPlatform = true;
      return {
        send() {},
        close(code = 1000, reason = '') {
          cb.onClose(code, reason, true);
        },
      };
    });

    const ws = new WebSocket('wss://self-ws.example/socket');
    expect(usedPlatform).toBe(true);
    ws.close(1000);
  });

  it('honors explicit setWebSocketTransport() override above platform transport and globalThis.WebSocket', () => {
    let usedOverride = false;
    Object.defineProperty(globalThis, 'WebSocket', {
      value: createMockHostWebSocket(() => {
        throw new Error('host WebSocket should not run');
      }),
      writable: true,
      configurable: true,
    });
    registerPlatformWebSocketTransport(() => {
      throw new Error('platform transport should not run');
    });
    setWebSocketTransport((_url, _protos, cb) => {
      usedOverride = true;
      return {
        send() {},
        close(code = 1000, reason = '') {
          cb.onClose(code, reason, true);
        },
      };
    });

    const ws = new WebSocket('wss://override-ws.example/socket');
    expect(usedOverride).toBe(true);
    ws.close(1000);
  });
});
