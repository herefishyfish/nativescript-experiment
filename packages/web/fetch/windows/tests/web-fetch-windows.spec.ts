import { existsSync, readFileSync } from 'node:fs';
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
  WEB_FETCH_WINDOWS_METADATA,
  getWebFetchWindowsCppSourcePath,
  getWebFetchWindowsPlatformDir,
  installWindowsWebFetchPlatform,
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

describe('@ns-experiment/web-fetch-windows', () => {
  afterEach(() => {
    setFetchTransport(undefined);
    setWebSocketTransport(undefined);
    registerPlatformFetchTransport(undefined);
    registerPlatformWebSocketTransport(undefined);
    restoreGlobals();
  });

  it('ships WinHTTP C++ source and CMakeLists.txt', () => {
    expect(WEB_FETCH_WINDOWS_METADATA.packageName).toBe('@ns-experiment/web-fetch-windows');
    expect(WEB_FETCH_WINDOWS_METADATA.nativeBackend).toBe('winhttp');
    expect(existsSync(getWebFetchWindowsCppSourcePath())).toBe(true);
    expect(existsSync(path.join(getWebFetchWindowsPlatformDir(), 'CMakeLists.txt'))).toBe(true);

    const cpp = readFileSync(getWebFetchWindowsCppSourcePath(), 'utf8');
    expect(cpp).toContain('WinHttpOpen');
    expect(cpp).toContain('WinHttpConnect');
    expect(cpp).toContain('WinHttpSendRequest');
    expect(cpp).toContain('WinHttpWebSocketCompleteUpgrade');
  });

  it('registers as platform-first transport over host globals and cancels WinHTTP handles on AbortSignal', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: async () => {
        throw new Error('host globalThis.fetch should not be called when Windows WinHTTP transport is registered');
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'WebSocket', {
      value: class {
        constructor() {
          throw new Error('host globalThis.WebSocket should not be called when Windows WinHTTP transport is registered');
        }
      },
      writable: true,
      configurable: true,
    });

    const cancelled: number[] = [];
    installWindowsWebFetchPlatform(
      { registerPlatformFetchTransport, registerPlatformWebSocketTransport },
      {
        fetchBinding: {
          executeRequest(payload) {
            if (payload.url.endsWith('/abort-me')) {
              return new Promise(() => {
                // waits for cancelRequest
              });
            }
            return Promise.resolve({
              status: 200,
              statusText: 'OK',
              headers: [['x-win', 'winhttp']],
              body: `win:${payload.method}:${payload.url}`,
            });
          },
          cancelRequest(requestId) {
            cancelled.push(requestId);
          },
        },
        webSocketBinding: {
          connect(_url, protocols, callbacks) {
            queueMicrotask(() => callbacks.onOpen(protocols[0] ?? ''));
            return {
              send(data) {
                callbacks.onMessage(`win-ws:${String(data)}`);
              },
              close(code = 1000, reason = '') {
                callbacks.onClose(code, reason, true);
              },
            };
          },
        },
      },
    );

    const res = await fetch('https://win.example.test/status');
    expect(res.headers.get('x-win')).toBe('winhttp');
    expect(await res.text()).toBe('win:GET:https://win.example.test/status');

    const ac = new AbortController();
    const pending = fetch('https://win.example.test/abort-me', { signal: ac.signal });
    ac.abort('win-cancel');
    await expect(pending).rejects.toThrow('win-cancel');
    expect(cancelled.length).toBe(1);

    const msgs: string[] = [];
    const ws = new WebSocket('wss://win.example.test/socket', 'winhttp.v1');
    await new Promise<void>((resolve) => {
      ws.onopen = () => ws.send('hello-win');
      ws.onmessage = (ev) => {
        msgs.push(String(ev.data));
        ws.close(1000, 'closed');
      };
      ws.onclose = () => resolve();
    });
    expect(msgs).toEqual(['win-ws:hello-win']);
  });
});
