import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface WebFetchWindowsMetadata {
  readonly packageName: '@ns-experiment/web-fetch-windows';
  readonly platform: 'windows';
  readonly cmakeTarget: 'ns_web_fetch_windows';
  readonly nativeBackend: 'winhttp';
  readonly transports: readonly ['winhttp-http', 'winhttp-websocket'];
}

export const WEB_FETCH_WINDOWS_METADATA: WebFetchWindowsMetadata = Object.freeze({
  packageName: '@ns-experiment/web-fetch-windows',
  platform: 'windows',
  cmakeTarget: 'ns_web_fetch_windows',
  nativeBackend: 'winhttp',
  transports: Object.freeze(['winhttp-http', 'winhttp-websocket'] as const),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getWebFetchWindowsPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getWebFetchWindowsPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows');
}

export function getWebFetchWindowsCppSourcePath(): string {
  return path.join(getWebFetchWindowsPlatformDir(), 'src', 'NsWebFetchWindows.cpp');
}

export interface WindowsFetchAbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface WindowsFetchRequestLike {
  readonly url: string;
  readonly method: string;
  readonly headers: Iterable<[string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
  readonly signal: WindowsFetchAbortSignalLike | null;
}

export interface WindowsFetchTransportResponse {
  status: number;
  statusText?: string | undefined;
  headers?: ReadonlyArray<readonly [string, string]> | undefined;
  body?: Uint8Array | string | ArrayBuffer | null | undefined;
  url?: string | undefined;
  redirected?: boolean | undefined;
}

export interface WindowsFetchTransport {
  send(request: WindowsFetchRequestLike): Promise<WindowsFetchTransportResponse>;
}

export type WindowsWebSocketData = string | ArrayBuffer | ArrayBufferView;

export interface WindowsWebSocketCallbacks {
  onOpen(protocol?: string, extensions?: string): void;
  onMessage(data: string | ArrayBuffer | Uint8Array): void;
  onError(error?: unknown): void;
  onClose(code: number, reason: string, wasClean: boolean): void;
}

export interface WindowsWebSocketConnection {
  send(data: WindowsWebSocketData): void;
  close(code?: number, reason?: string): void;
}

export type WindowsWebSocketTransportFactory = (
  url: string,
  protocols: readonly string[],
  callbacks: WindowsWebSocketCallbacks,
) => WindowsWebSocketConnection;

export interface WinHttpRequestPayload {
  readonly requestId: number;
  readonly url: string;
  readonly method: string;
  readonly headers: ReadonlyArray<readonly [string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
}

export interface WinHttpFetchBinding {
  executeRequest(payload: WinHttpRequestPayload): Promise<WindowsFetchTransportResponse>;
  cancelRequest(requestId: number): void;
}

export interface WinHttpWebSocketBinding {
  connect(
    url: string,
    protocols: readonly string[],
    callbacks: WindowsWebSocketCallbacks,
  ): WindowsWebSocketConnection;
}

export interface WindowsWebFetchPlatformRegistrar {
  registerPlatformFetchTransport(transport: WindowsFetchTransport | undefined): void;
  registerPlatformWebSocketTransport(factory: WindowsWebSocketTransportFactory | undefined): void;
}

/** Backwards-compatible registrar shape using legacy fallback method names. */
export interface WindowsWebFetchFallbackRegistrar {
  registerNativeFetchFallback(transport: WindowsFetchTransport | undefined): void;
  registerNativeWebSocketFallback(factory: WindowsWebSocketTransportFactory | undefined): void;
}

let nextWindowsRequestId = 1;

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export function createWindowsFetchTransport(
  binding: WinHttpFetchBinding,
): WindowsFetchTransport {
  return {
    async send(request: WindowsFetchRequestLike): Promise<WindowsFetchTransportResponse> {
      const signal = request.signal;
      if (signal?.aborted) {
        throw createAbortError(signal.reason);
      }

      const requestId = nextWindowsRequestId++;
      const headers: Array<readonly [string, string]> = [];
      for (const entry of request.headers) {
        headers.push([entry[0], entry[1]]);
      }

      const onAbort = (): void => {
        binding.cancelRequest(requestId);
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        return await binding.executeRequest({
          requestId,
          url: request.url,
          method: request.method,
          headers,
          body: request.body ? request.body.slice() : null,
          redirect: request.redirect,
        });
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }
    },
  };
}

export function createWindowsWebSocketTransport(
  binding: WinHttpWebSocketBinding,
): WindowsWebSocketTransportFactory {
  return (url, protocols, callbacks) => binding.connect(url, protocols, callbacks);
}

/**
 * Registers Windows WinHTTP fetch and WebSocket transports as platform-first
 * backends (preferred over host `globalThis.fetch` / `globalThis.WebSocket`).
 */
export function installWindowsWebFetchPlatform(
  registrar: WindowsWebFetchPlatformRegistrar,
  bindings: {
    readonly fetchBinding?: WinHttpFetchBinding | undefined;
    readonly webSocketBinding?: WinHttpWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerPlatformFetchTransport(createWindowsFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerPlatformWebSocketTransport(
      createWindowsWebSocketTransport(bindings.webSocketBinding),
    );
  }
}

/** Backwards-compatible alias for {@link installWindowsWebFetchPlatform}. */
export function installWindowsWebFetchFallback(
  registrar: WindowsWebFetchFallbackRegistrar,
  bindings: {
    readonly fetchBinding?: WinHttpFetchBinding | undefined;
    readonly webSocketBinding?: WinHttpWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerNativeFetchFallback(createWindowsFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerNativeWebSocketFallback(
      createWindowsWebSocketTransport(bindings.webSocketBinding),
    );
  }
}
