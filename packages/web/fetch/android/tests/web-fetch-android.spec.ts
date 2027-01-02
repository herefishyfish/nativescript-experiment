import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WebSocket,
  fetch,
  registerPlatformFetchTransport,
  registerPlatformWebSocketTransport,
  setFetchTransport,
  setWebSocketTransport,
} from '../../core/src/index.js';
import {
  WEB_FETCH_ANDROID_METADATA,
  createAndroidFetchTransport,
  createAndroidWebSocketTransport,
  getWebFetchAndroidNdkCppDir,
  getWebFetchAndroidTlsBridgePath,
  installAndroidWebFetchPlatform,
  type AndroidNdkRequestPayload,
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

describe('@ns-experiment/web-fetch-android', () => {
  afterEach(() => {
    setFetchTransport(undefined);
    setWebSocketTransport(undefined);
    registerPlatformFetchTransport(undefined);
    registerPlatformWebSocketTransport(undefined);
    restoreGlobals();
  });

  it('ships Android NDK C++17 sources, CMakeLists.txt, and Kotlin TLS TrustStore bridge', () => {
    expect(WEB_FETCH_ANDROID_METADATA.packageName).toBe('@ns-experiment/web-fetch-android');
    expect(WEB_FETCH_ANDROID_METADATA.ndkLibraryName).toBe('ns_web_fetch_ndk');

    const cppDir = getWebFetchAndroidNdkCppDir();
    expect(existsSync(path.join(cppDir, 'ns_web_fetch_ndk.h'))).toBe(true);
    expect(existsSync(path.join(cppDir, 'ns_web_fetch_ndk.cpp'))).toBe(true);
    expect(existsSync(path.join(cppDir, 'ns_web_fetch_ndk_http.cpp'))).toBe(true);
    expect(existsSync(path.join(cppDir, 'ns_web_fetch_ndk_ws.cpp'))).toBe(true);
    expect(existsSync(path.join(cppDir, 'CMakeLists.txt'))).toBe(true);
    expect(existsSync(getWebFetchAndroidTlsBridgePath())).toBe(true);
  });

  it('bridges NDK HTTP/1.1 requests and forwards AbortSignal cancellations', async () => {
    const seen: AndroidNdkRequestPayload[] = [];
    const cancelled: number[] = [];

    const transport = createAndroidFetchTransport({
      executeHttp1(payload) {
        seen.push(payload);
        if (payload.url.endsWith('/hang')) {
          return new Promise(() => {
            // stays pending until aborted
          });
        }
        return Promise.resolve({
          status: 200,
          statusText: 'OK',
          headers: [['x-ndk', 'posix']],
          body: new TextEncoder().encode('android-ndk-ok'),
          url: payload.url,
          redirected: false,
        });
      },
      cancelRequest(requestId) {
        cancelled.push(requestId);
      },
    });

    registerPlatformFetchTransport(transport);

    const res = await fetch('https://api.example.test/ndk', {
      method: 'POST',
      headers: { 'x-client': 'ns-android' },
      body: 'payload-bytes',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-ndk')).toBe('posix');
    expect(await res.text()).toBe('android-ndk-ok');
    expect(seen[0]?.method).toBe('POST');
    expect(seen[0]?.headers).toContainEqual(['x-client', 'ns-android']);

    const ac = new AbortController();
    const pending = fetch('https://api.example.test/hang', { signal: ac.signal });
    ac.abort('cancel-ndk');
    await expect(pending).rejects.toThrow('cancel-ndk');
    expect(cancelled.length).toBe(1);
  });

  it('installs as platform-first transport over host globalThis.fetch and globalThis.WebSocket', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: async () => {
        throw new Error('host globalThis.fetch should not be called when Android NDK transport is registered');
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'WebSocket', {
      value: class {
        constructor() {
          throw new Error('host globalThis.WebSocket should not be called when Android NDK transport is registered');
        }
      },
      writable: true,
      configurable: true,
    });

    const wsReceived: string[] = [];
    installAndroidWebFetchPlatform(
      { registerPlatformFetchTransport, registerPlatformWebSocketTransport },
      {
        fetchBinding: {
          async executeHttp1() {
            return { status: 200, body: 'ndk-platform-hit' };
          },
        },
        webSocketBinding: {
          connect(_url, protocols, callbacks) {
            queueMicrotask(() => callbacks.onOpen(protocols[0] ?? ''));
            return {
              send(data) {
                callbacks.onMessage(`ndk-ws:${String(data)}`);
              },
              close(code = 1000, reason = '') {
                callbacks.onClose(code, reason, true);
              },
            };
          },
        },
      },
    );

    const res = await fetch('https://platform.android.test/ok');
    expect(await res.text()).toBe('ndk-platform-hit');

    const ws = new WebSocket('wss://ws.android.test/chat', 'rfc6455.v1');
    await new Promise<void>((resolve) => {
      ws.onopen = () => {
        ws.send('ping');
      };
      ws.onmessage = (ev) => {
        wsReceived.push(String(ev.data));
        ws.close(1000, 'done');
      };
      ws.onclose = () => resolve();
    });

    expect(wsReceived).toEqual(['ndk-ws:ping']);
    expect(createAndroidWebSocketTransport).toBeTypeOf('function');
  });
});
