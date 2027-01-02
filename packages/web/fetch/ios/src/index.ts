import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface WebFetchIOSMetadata {
  readonly packageName: '@ns-experiment/web-fetch-ios';
  readonly platform: 'ios';
  readonly podspecName: 'NsWebFetchIOS';
  readonly nativeClass: 'NsWebFetchIOS';
  readonly transports: readonly ['urlsession-http', 'urlsession-websocket'];
}

export const WEB_FETCH_IOS_METADATA: WebFetchIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/web-fetch-ios',
  platform: 'ios',
  podspecName: 'NsWebFetchIOS',
  nativeClass: 'NsWebFetchIOS',
  transports: Object.freeze(['urlsession-http', 'urlsession-websocket'] as const),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getWebFetchIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getWebFetchIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}

export function getWebFetchIOSPodspecPath(): string {
  return path.join(getWebFetchIOSPlatformDir(), 'NsWebFetchIOS.podspec');
}

export function getWebFetchIOSSwiftSourcePath(): string {
  return path.join(getWebFetchIOSPlatformDir(), 'src', 'NsWebFetchIOS.swift');
}

export interface IOSFetchAbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface IOSFetchRequestLike {
  readonly url: string;
  readonly method: string;
  readonly headers: Iterable<[string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
  readonly signal: IOSFetchAbortSignalLike | null;
}

export interface IOSFetchTransportResponse {
  status: number;
  statusText?: string | undefined;
  headers?: ReadonlyArray<readonly [string, string]> | undefined;
  body?: Uint8Array | string | ArrayBuffer | null | undefined;
  url?: string | undefined;
  redirected?: boolean | undefined;
}

export interface IOSFetchTransport {
  send(request: IOSFetchRequestLike): Promise<IOSFetchTransportResponse>;
}

export type IOSWebSocketData = string | ArrayBuffer | ArrayBufferView;

export interface IOSWebSocketCallbacks {
  onOpen(protocol?: string, extensions?: string): void;
  onMessage(data: string | ArrayBuffer | Uint8Array): void;
  onError(error?: unknown): void;
  onClose(code: number, reason: string, wasClean: boolean): void;
}

export interface IOSWebSocketConnection {
  send(data: IOSWebSocketData): void;
  close(code?: number, reason?: string): void;
}

export type IOSWebSocketTransportFactory = (
  url: string,
  protocols: readonly string[],
  callbacks: IOSWebSocketCallbacks,
) => IOSWebSocketConnection;

export interface IOSURLSessionRequestPayload {
  readonly requestId: number;
  readonly url: string;
  readonly method: string;
  readonly headers: ReadonlyArray<readonly [string, string]>;
  readonly body: Uint8Array | null;
  readonly redirect: 'follow' | 'error' | 'manual';
}

export interface IOSURLSessionFetchBinding {
  sendRequest(payload: IOSURLSessionRequestPayload): Promise<IOSFetchTransportResponse>;
  cancelRequest(requestId: number): void;
}

export interface IOSURLSessionWebSocketBinding {
  openWebSocket(
    url: string,
    protocols: readonly string[],
    callbacks: IOSWebSocketCallbacks,
  ): IOSWebSocketConnection;
}

export interface IOSWebFetchPlatformRegistrar {
  registerPlatformFetchTransport(transport: IOSFetchTransport | undefined): void;
  registerPlatformWebSocketTransport(factory: IOSWebSocketTransportFactory | undefined): void;
}

/** Backwards-compatible registrar shape using legacy fallback method names. */
export interface IOSWebFetchFallbackRegistrar {
  registerNativeFetchFallback(transport: IOSFetchTransport | undefined): void;
  registerNativeWebSocketFallback(factory: IOSWebSocketTransportFactory | undefined): void;
}

let nextIOSRequestId = 1;

function createAbortError(reason?: unknown): Error {
  if (reason !== undefined) {
    return reason instanceof Error ? reason : new Error(String(reason));
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export function createIOSFetchTransport(
  binding: IOSURLSessionFetchBinding,
): IOSFetchTransport {
  return {
    async send(request: IOSFetchRequestLike): Promise<IOSFetchTransportResponse> {
      const signal = request.signal;
      if (signal?.aborted) {
        throw createAbortError(signal.reason);
      }

      const requestId = nextIOSRequestId++;
      const headers: Array<readonly [string, string]> = [];
      for (const entry of request.headers) {
        headers.push([entry[0], entry[1]]);
      }

      const onAbort = (): void => {
        binding.cancelRequest(requestId);
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        return await binding.sendRequest({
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

export function createIOSWebSocketTransport(
  binding: IOSURLSessionWebSocketBinding,
): IOSWebSocketTransportFactory {
  return (url, protocols, callbacks) => binding.openWebSocket(url, protocols, callbacks);
}

/**
 * Registers iOS URLSession fetch and WebSocket transports as platform-first
 * backends (preferred over host `globalThis.fetch` / `globalThis.WebSocket`).
 */
export function installIOSWebFetchPlatform(
  registrar: IOSWebFetchPlatformRegistrar,
  bindings: {
    readonly fetchBinding?: IOSURLSessionFetchBinding | undefined;
    readonly webSocketBinding?: IOSURLSessionWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerPlatformFetchTransport(createIOSFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerPlatformWebSocketTransport(
      createIOSWebSocketTransport(bindings.webSocketBinding),
    );
  }
}

/** Backwards-compatible alias for {@link installIOSWebFetchPlatform}. */
export function installIOSWebFetchFallback(
  registrar: IOSWebFetchFallbackRegistrar,
  bindings: {
    readonly fetchBinding?: IOSURLSessionFetchBinding | undefined;
    readonly webSocketBinding?: IOSURLSessionWebSocketBinding | undefined;
  },
): void {
  if (bindings.fetchBinding !== undefined) {
    registrar.registerNativeFetchFallback(createIOSFetchTransport(bindings.fetchBinding));
  }
  if (bindings.webSocketBinding !== undefined) {
    registrar.registerNativeWebSocketFallback(
      createIOSWebSocketTransport(bindings.webSocketBinding),
    );
  }
}
