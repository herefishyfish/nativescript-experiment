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
  WEB_FETCH_LINUX_METADATA,
  getWebFetchLinuxCppSourcePath,
  getWebFetchLinuxPlatformDir,
  installLinuxWebFetchPlatform,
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

describe('@ns-experiment/web-fetch-linux', () => {
  afterEach(() => {
    setFetchTransport(undefined);
    setWebSocketTransport(undefined);
    registerPlatformFetchTransport(undefined);
    registerPlatformWebSocketTransport(undefined);
    restoreGlobals();
  });

  it('ships libcurl dlopen + POSIX fallback C++ source and CMakeLists.txt', () => {
    expect(WEB_FETCH_LINUX_METADATA.packageName).toBe('@ns-experiment/web-fetch-linux');
    expect(WEB_FETCH_LINUX_METADATA.dlopenLibrary).toBe('libcurl.so.4');
    expect(existsSync(getWebFetchLinuxCppSourcePath())).toBe(true);
    expect(existsSync(path.join(getWebFetchLinuxPlatformDir(), 'CMakeLists.txt'))).toBe(true);

    const cpp = readFileSync(getWebFetchLinuxCppSourcePath(), 'utf8');
    expect(cpp).toContain('dlopen("libcurl.so.4"');
    expect(cpp).toContain('execute_posix_http1_fallback');
    expect(cpp).toContain('build_posix_ws_client_frame');
  });

  it('registers as platform-first transport over host globals and cancels libcurl requests on AbortSignal', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      value: async () => {
        throw new Error('host globalThis.fetch should not be called when Linux libcurl transport is registered');
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'WebSocket', {
      value: class {
        constructor() {
          throw new Error('host globalThis.WebSocket should not be called when Linux libcurl transport is registered');
        }
      },
      writable: true,
      configurable: true,
    });

    const cancelled: number[] = [];
    installLinuxWebFetchPlatform(
      { registerPlatformFetchTransport, registerPlatformWebSocketTransport },
      {
        fetchBinding: {
          executeRequest(payload) {
            if (payload.url.endsWith('/cancel')) {
              return new Promise(() => {
                // waits for cancelRequest
              });
            }
            return Promise.resolve({
              status: 200,
              statusText: 'OK',
              headers: [['x-linux', 'libcurl']],
              body: `linux:${payload.method}:${payload.url}`,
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
                callbacks.onMessage(`linux-ws:${String(data)}`);
              },
              close(code = 1000, reason = '') {
                callbacks.onClose(code, reason, true);
              },
            };
          },
        },
      },
    );

    const res = await fetch('https://linux.example.test/info');
    expect(res.headers.get('x-linux')).toBe('libcurl');
    expect(await res.text()).toBe('linux:GET:https://linux.example.test/info');

    const ac = new AbortController();
    const pending = fetch('https://linux.example.test/cancel', { signal: ac.signal });
    ac.abort('linux-abort');
    await expect(pending).rejects.toThrow('linux-abort');
    expect(cancelled.length).toBe(1);

    const msgs: string[] = [];
    const ws = new WebSocket('wss://linux.example.test/ws', 'posix.v1');
    await new Promise<void>((resolve) => {
      ws.onopen = () => ws.send('hello-linux');
      ws.onmessage = (ev) => {
        msgs.push(String(ev.data));
        ws.close(1000, 'done');
      };
      ws.onclose = () => resolve();
    });
    expect(msgs).toEqual(['linux-ws:hello-linux']);
  });
});
