import { existsSync, readFileSync } from 'node:fs';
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
  WEB_FETCH_IOS_METADATA,
  getWebFetchIOSPodspecPath,
  getWebFetchIOSSwiftSourcePath,
  installIOSWebFetchPlatform,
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

describe('@ns-experiment/web-fetch-ios', () => {
  afterEach(() => {
    setFetchTransport(undefined);
    setWebSocketTransport(undefined);
    registerPlatformFetchTransport(undefined);
    registerPlatformWebSocketTransport(undefined);
    restoreGlobals();
  });

  it('ships URLSession Swift source and CocoaPods podspec', () => {
    expect(WEB_FETCH_IOS_METADATA.packageName).toBe('@ns-experiment/web-fetch-ios');
    expect(existsSync(getWebFetchIOSPodspecPath())).toBe(true);
    expect(existsSync(getWebFetchIOSSwiftSourcePath())).toBe(true);

    const swiftSource = readFileSync(getWebFetchIOSSwiftSourcePath(), 'utf8');
    expect(swiftSource).toContain('URLSession');
    expect(swiftSource).toContain('URLSessionWebSocketTask');
    expect(swiftSource).toContain('cancelRequest');
  });

  it('registers as platform-first transport over host globals and cancels URLSession tasks on AbortSignal', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: async () => {
        throw new Error('host globalThis.fetch should not be called when iOS URLSession transport is registered');
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'WebSocket', {
      value: class {
        constructor() {
          throw new Error('host globalThis.WebSocket should not be called when iOS URLSession transport is registered');
        }
      },
      writable: true,
      configurable: true,
    });

    const cancelledIds: number[] = [];
    installIOSWebFetchPlatform(
      { registerPlatformFetchTransport, registerPlatformWebSocketTransport },
      {
        fetchBinding: {
          sendRequest(payload) {
            if (payload.url.endsWith('/slow')) {
              return new Promise(() => {
                // canceled by AbortSignal
              });
            }
            return Promise.resolve({
              status: 200,
              statusText: 'OK',
              headers: [['x-ios', 'urlsession']],
              body: `ios:${payload.method}:${payload.url}`,
            });
          },
          cancelRequest(requestId) {
            cancelledIds.push(requestId);
          },
        },
        webSocketBinding: {
          openWebSocket(_url, protocols, callbacks) {
            queueMicrotask(() => callbacks.onOpen(protocols[0] ?? ''));
            return {
              send(data) {
                callbacks.onMessage(`ios-ws:${String(data)}`);
              },
              close(code = 1000, reason = '') {
                callbacks.onClose(code, reason, true);
              },
            };
          },
        },
      },
    );

    const res = await fetch('https://ios.example.test/data');
    expect(res.headers.get('x-ios')).toBe('urlsession');
    expect(await res.text()).toBe('ios:GET:https://ios.example.test/data');

    const ac = new AbortController();
    const slowPromise = fetch('https://ios.example.test/slow', { signal: ac.signal });
    ac.abort('ios-abort');
    await expect(slowPromise).rejects.toThrow('ios-abort');
    expect(cancelledIds.length).toBe(1);

    const messages: string[] = [];
    const ws = new WebSocket('wss://ios.example.test/ws', 'apple.v1');
    await new Promise<void>((resolve) => {
      ws.onopen = () => ws.send('hello-ios');
      ws.onmessage = (ev) => {
        messages.push(String(ev.data));
        ws.close(1000, 'bye');
      };
      ws.onclose = () => resolve();
    });
    expect(messages).toEqual(['ios-ws:hello-ios']);
  });
});
